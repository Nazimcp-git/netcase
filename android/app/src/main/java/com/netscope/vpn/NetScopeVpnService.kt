package com.netscope.vpn

import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import com.netscope.db.CaptureDatabase
import engine.Engine_
import engine.EventSink
import engine.SocketProtector
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.UUID

/**
 * Runs in an isolated `:capture` foreground service process, fully independent of the JS thread.
 * Handles TUN creation (IPv4 + IPv6), gVisor netstack lifecycle, UID resolution, network switches,
 * DiskGuard safety floor pausing, OS revocation, and crash-safe SQLCipher persistence.
 */
class NetScopeVpnService : VpnService(), SocketProtector, EventSink {

    companion object {
        const val ACTION_START = "com.netscope.action.START_CAPTURE"
        const val ACTION_STOP = "com.netscope.action.STOP_CAPTURE"
        const val EXTRA_CA_ENABLED = "caEnabled"
        const val EXTRA_IPV6_ENABLED = "ipv6Enabled"
        const val EXTRA_HTTP3_ENABLED = "http3Enabled"
        const val EXTRA_DISK_FLOOR_MB = "diskFloorMb"

        private const val TUN_IPV4 = "10.215.173.2"
        private const val TUN_IPV6 = "fd00:4e53::2"
        private const val TUN_MTU = 1500
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var monitorJob: Job? = null
    private var tunInterface: ParcelFileDescriptor? = null
    private var goEngine: Engine_? = null
    private var uidResolver: UidResolver? = null
    private var networkMonitor: NetworkMonitor? = null
    private var diskGuard: DiskGuard? = null
    private lateinit var notifications: VpnNotificationHelper
    private lateinit var db: CaptureDatabase

    private var sessionId: String = ""
    private var startedAtMs: Long = 0L
    private var caEnabled = false
    private var ipv6Enabled = true
    private var http3Enabled = true

    override fun onCreate() {
        super.onCreate()
        notifications = VpnNotificationHelper(this)
        db = CaptureDatabase.get(this)
        uidResolver = UidResolver(this)
        db.reconcileInterruptedSessions()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopCapture("Stopped by user", "stopped")
                return START_NOT_STICKY
            }
            ACTION_START -> {
                caEnabled = intent.getBooleanExtra(EXTRA_CA_ENABLED, false)
                ipv6Enabled = intent.getBooleanExtra(EXTRA_IPV6_ENABLED, true)
                http3Enabled = intent.getBooleanExtra(EXTRA_HTTP3_ENABLED, true)
                val floorMb = intent.getLongExtra(EXTRA_DISK_FLOOR_MB, 200L)
                diskGuard = DiskGuard(this, floorMb * 1024L * 1024L)
                startCapture()
                return START_STICKY
            }
            else -> return START_NOT_STICKY
        }
    }

    private fun startCapture() {
        if (goEngine?.isRunning == true) return

        sessionId = "sess-${UUID.randomUUID().toString().take(12)}"
        startedAtMs = System.currentTimeMillis()
        networkMonitor = NetworkMonitor(this) { nextNetType ->
            goEngine?.onNetworkChanged(nextNetType)
        }.also { it.start() }

        val netType = networkMonitor?.currentNetworkType() ?: "Unknown"
        val initialNotif = notifications.buildForegroundNotification(0L, 0L, 0L, netType)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                VpnNotificationHelper.NOTIFICATION_ID_CAPTURE,
                initialNotif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(VpnNotificationHelper.NOTIFICATION_ID_CAPTURE, initialNotif)
        }

        val builder = Builder()
            .setSession("NetScope Local Capture")
            .setMtu(TUN_MTU)
            .addAddress(TUN_IPV4, 30)
            .addRoute("0.0.0.0", 0)
            .addDnsServer("8.8.8.8")
            .addDisallowedApplication(packageName) // never route NetScope's own sockets through TUN

        if (ipv6Enabled) {
            builder.addAddress(TUN_IPV6, 126)
            builder.addRoute("::", 0)
        }

        val pfd = builder.establish()
        if (pfd == null) {
            db.upsertSession(
                sessionId, "vpn_revoked", startedAtMs, System.currentTimeMillis(),
                "VpnService.Builder.establish() returned null (permission revoked or denied)",
                netType, caEnabled, ipv6Enabled, http3Enabled
            )
            stopSelf()
            return
        }
        tunInterface = pfd

        db.upsertSession(
            sessionId, "running", startedAtMs, null, null,
            netType, caEnabled, ipv6Enabled, http3Enabled
        )

        val engine = Engine_()
        goEngine = engine
        try {
            // Detach fd ownership to Go os.File so closing happens cleanly inside TunBridge.Close().
            val detachedFd = pfd.detachFd()
            tunInterface = null
            val storageDir = java.io.File(filesDir, "captures").apply { mkdirs() }.absolutePath
            val keyBytes = com.netscope.crypto.DatabaseKeyProvider.getOrCreateDatabaseKey(this)
            val keyHex = keyBytes.joinToString("") { "%02x".format(it) }
            val caCertPath = if (caEnabled && com.netscope.crypto.UserCaManager.certFile(this).exists()) {
                com.netscope.crypto.UserCaManager.certFile(this).absolutePath
            } else ""
            val caKeyPath = if (caEnabled && com.netscope.crypto.UserCaManager.keyFile(this).exists()) {
                com.netscope.crypto.UserCaManager.keyFile(this).absolutePath
            } else ""
            engine.start(
                sessionId,
                detachedFd.toLong(),
                TUN_MTU.toLong(),
                ipv6Enabled,
                http3Enabled,
                storageDir,
                keyHex,
                64L, // 64 MiB plaintext per encrypted PCAPNG segment
                caCertPath,
                caKeyPath,
                this,
                uidResolver!!,
                this
            )
        } catch (t: Throwable) {
            onEngineError("engine_start_failed", t.message ?: "Failed to start gVisor netstack")
            stopCapture(t.message ?: "Engine start failure", "interrupted_by_os")
            return
        }

        startMonitorLoop()
    }

    private fun startMonitorLoop() {
        monitorJob?.cancel()
        monitorJob = scope.launch {
            while (isActive && goEngine?.isRunning == true) {
                val disk = diskGuard?.check()
                val countersRaw = goEngine?.countersJSON ?: "{}"
                db.saveCountersJson(sessionId, enrichCountersJson(countersRaw, disk))

                val parsed = JSONObject(countersRaw)
                val pkts = parsed.optLong("tunPacketsRead", 0L)
                val bytes = parsed.optLong("tunBytesRead", 0L)
                val dropped = parsed.optLong("droppedPackets", 0L)
                val netType = networkMonitor?.currentNetworkType() ?: "Unknown"
                notifications.updateStatus(pkts, bytes, dropped, netType)

                if (disk?.belowFloor == true) {
                    goEngine?.pauseDiskFull()
                    notifications.postCriticalAlert(
                        "NetScope paused: disk safety floor",
                        "Free space fell below configured floor. Existing captures are intact."
                    )
                    stopCapture(
                        "Disk free space reached safety floor; capture paused cleanly",
                        "stopped_disk_full"
                    )
                    return@launch
                }
                delay(1500L)
            }
        }
    }

    private fun stopCapture(reason: String, finalState: String) {
        monitorJob?.cancel()
        networkMonitor?.stop()
        networkMonitor = null

        goEngine?.stop(reason)
        goEngine?.let {
            db.saveCountersJson(sessionId, enrichCountersJson(it.countersJSON, diskGuard?.check()))
        }
        goEngine = null

        try {
            tunInterface?.close()
        } catch (_: Throwable) {}
        tunInterface = null

        if (sessionId.isNotEmpty()) {
            db.upsertSession(
                sessionId, finalState, startedAtMs, System.currentTimeMillis(),
                reason, "Offline", caEnabled, ipv6Enabled, http3Enabled
            )
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onRevoke() {
        notifications.postCriticalAlert(
            "NetScope VPN revoked",
            "Another VPN or system setting revoked NetScope. Open flows flushed as interrupted."
        )
        stopCapture("VPN permission revoked by Android or another VPN app", "vpn_revoked")
        super.onRevoke()
    }

    override fun onDestroy() {
        if (goEngine?.isRunning == true) {
            stopCapture("Foreground service destroyed by Android", "interrupted_by_os")
        }
        super.onDestroy()
    }

    // SocketProtector callback from Go netstack
    override fun protect(fd: Long): Boolean {
        return protect(fd.toInt())
    }

    // EventSink callbacks from Go netstack
    override fun onFlowUpdate(flowJSON: String) {
        scope.launch {
            try {
                val uid = JSONObject(flowJSON).optInt("uid", -1)
                val appInfo = uidResolver?.getAppInfo(uid)
                db.upsertFlowFromJson(flowJSON, appInfo)
            } catch (_: Throwable) {
                // Never crash capture loop on single bad metadata emit
            }
        }
    }

    override fun onSegmentUpdate(segmentJSON: String) {
        scope.launch {
            try {
                db.upsertPcapSegmentFromJson(segmentJSON)
            } catch (_: Throwable) {
                // Segment file remains intact on disk even if metadata emit fails
            }
        }
    }

    override fun onHttpTransaction(txJSON: String) {
        scope.launch {
            try {
                db.upsertHttpTransactionFromJson(txJSON)
            } catch (_: Throwable) {}
        }
    }

    override fun onWsFrame(frameJSON: String) {
        scope.launch {
            try {
                db.insertWsFrameFromJson(frameJSON)
            } catch (_: Throwable) {}
        }
    }

    override fun onDnsRecord(dnsJSON: String) {
        scope.launch {
            try {
                db.insertDnsRecordFromJson(dnsJSON)
            } catch (_: Throwable) {}
        }
    }

    override fun onAlert(alertJSON: String) {
        scope.launch {
            try {
                db.upsertAlertFromJson(alertJSON)
            } catch (_: Throwable) {}
        }
    }

    override fun onCountersUpdate(countersJSON: String) {
        scope.launch {
            db.saveCountersJson(sessionId, enrichCountersJson(countersJSON, diskGuard?.check()))
        }
    }

    override fun onEngineError(code: String, message: String) {
        notifications.postCriticalAlert("NetScope engine error ($code)", message)
    }

    private fun enrichCountersJson(rawJson: String, disk: DiskStatus?): String {
        val obj = JSONObject(rawJson.ifBlank { "{}" })
        obj.put("diskFreeBytes", disk?.freeBytes ?: 0L)
        obj.put("diskUsedByCapturesBytes", disk?.captureUsedBytes ?: 0L)
        obj.put("diskFloorBytes", 200L * 1024L * 1024L)
        return obj.toString()
    }
}
