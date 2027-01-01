package com.netscope.bridge

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.netscope.crypto.AppLockManager
import com.netscope.crypto.ChunkedAesGcmFile
import com.netscope.crypto.DatabaseKeyProvider
import com.netscope.crypto.UserCaManager
import com.netscope.db.CaptureDatabase
import com.netscope.db.ExportService
import com.netscope.vpn.NetScopeVpnService
import androidx.fragment.app.FragmentActivity
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * React Native bridge exposed as `NativeModules.NetScopeModule`.
 * Communicates with the isolated `:capture` VpnService via Intent commands
 * and reads indexed metadata directly from encrypted SQLCipher.
 */
class NetScopeModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "NetScopeModule"
        private const val REQ_VPN_PERMISSION = 4201
    }

    private var vpnPermissionPromise: Promise? = null

    private val activityListener: ActivityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode == REQ_VPN_PERMISSION) {
                val p = vpnPermissionPromise
                vpnPermissionPromise = null
                p?.resolve(resultCode == Activity.RESULT_OK)
            }
        }
    }

    init {
        reactContext.addActivityEventListener(activityListener)
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun prepareVpn(promise: Promise) {
        val intent = VpnService.prepare(reactApplicationContext)
        if (intent == null) {
            promise.resolve(true)
            return
        }
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Cannot launch VPN permission dialog without an active Activity.")
            return
        }
        vpnPermissionPromise = promise
        activity.startActivityForResult(intent, REQ_VPN_PERMISSION)
    }

    @ReactMethod
    fun startCapture(options: ReadableMap, promise: Promise) {
        val intent = Intent(reactApplicationContext, NetScopeVpnService::class.java).apply {
            action = NetScopeVpnService.ACTION_START
            putExtra(NetScopeVpnService.EXTRA_CA_ENABLED, options.hasKey("caEnabled") && options.getBoolean("caEnabled"))
            putExtra(NetScopeVpnService.EXTRA_IPV6_ENABLED, !options.hasKey("ipv6Enabled") || options.getBoolean("ipv6Enabled"))
            putExtra(NetScopeVpnService.EXTRA_HTTP3_ENABLED, !options.hasKey("http3Enabled") || options.getBoolean("http3Enabled"))
        }
        reactApplicationContext.startForegroundService(intent)
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve((db.getLatestSessionJson() ?: defaultIdleSession()).toString())
    }

    @ReactMethod
    fun stopCapture(promise: Promise) {
        val intent = Intent(reactApplicationContext, NetScopeVpnService::class.java).apply {
            action = NetScopeVpnService.ACTION_STOP
        }
        reactApplicationContext.startService(intent)
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve((db.getLatestSessionJson() ?: defaultIdleSession()).toString())
    }

    @ReactMethod
    fun getSession(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve((db.getLatestSessionJson() ?: defaultIdleSession()).toString())
    }

    @ReactMethod
    fun getCounters(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        val raw = db.getLatestCountersJson() ?: JSONObject().apply {
            put("tunPacketsRead", 0)
            put("tunBytesRead", 0)
            put("flowsTotal", 0)
            put("transactionsTotal", 0)
            put("droppedPackets", 0)
            put("diskFreeBytes", 0)
            put("diskUsedByCapturesBytes", 0)
            put("diskFloorBytes", 200L * 1024L * 1024L)
            put("reasons", org.json.JSONArray())
        }.toString()
        promise.resolve(raw)
    }

    @ReactMethod
    fun getApps(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve(db.getAppsJson().toString())
    }

    @ReactMethod
    fun getPcapSegments(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve(db.getPcapSegmentsJson().toString())
    }

    @ReactMethod
    fun getAlerts(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve(db.getAlertsJson().toString())
    }

    @ReactMethod
    fun acknowledgeAlert(id: String, promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        db.acknowledgeAlert(id)
        promise.resolve(true)
    }

    @ReactMethod
    fun getHexChunk(relPath: String, offset: Double, length: Int, promise: Promise) {
        try {
            val base = File(reactApplicationContext.filesDir, "captures").canonicalFile
            val target = File(base, relPath).canonicalFile
            if (!target.path.startsWith(base.path)) {
                promise.reject("PATH_TRAVERSAL", "Refused path outside capture directory")
                return
            }
            val key = DatabaseKeyProvider.getOrCreateDatabaseKey(reactApplicationContext)
            val slice = ChunkedAesGcmFile.readRange(target, key, offset.toLong(), length.toLong())
            val bytesArr = JSONArray()
            for (b in slice) bytesArr.put(b.toInt() and 0xFF)
            val res = JSONObject().apply {
                put("offset", offset.toLong())
                put("totalBytes", target.length())
                put("bytes", bytesArr)
                put("isEncryptedOnDisk", true)
            }
            promise.resolve(res.toString())
        } catch (t: Throwable) {
            promise.reject("HEX_READ_ERROR", t.message, t)
        }
    }

    @ReactMethod
    fun getUserCaStatus(promise: Promise) {
        val st = UserCaManager.status(reactApplicationContext)
        promise.resolve(
            JSONObject().apply {
                put("exists", st.exists)
                put("certPath", st.certPath)
                put("exportedPublicCertPath", st.exportedPublicCertPath ?: JSONObject.NULL)
            }.toString()
        )
    }

    @ReactMethod
    fun generateUserCa(promise: Promise) {
        try {
            val st = UserCaManager.generateIfMissing(reactApplicationContext)
            promise.resolve(
                JSONObject().apply {
                    put("exists", st.exists)
                    put("certPath", st.certPath)
                    put("exportedPublicCertPath", st.exportedPublicCertPath ?: JSONObject.NULL)
                }.toString()
            )
        } catch (t: Throwable) {
            promise.reject("CA_GEN_ERROR", t.message, t)
        }
    }

    @ReactMethod
    fun setPin(pin: String, promise: Promise) {
        try {
            AppLockManager.setPin(reactApplicationContext, pin)
            promise.resolve(true)
        } catch (t: Throwable) {
            promise.reject("PIN_ERROR", t.message, t)
        }
    }

    @ReactMethod
    fun verifyPin(pin: String, promise: Promise) {
        promise.resolve(AppLockManager.verifyPin(reactApplicationContext, pin))
    }

    @ReactMethod
    fun authenticateBiometric(promise: Promise) {
        val act = reactApplicationContext.currentActivity as? FragmentActivity
        if (act == null) {
            promise.reject("NO_FRAGMENT_ACTIVITY", "BiometricPrompt requires a FragmentActivity")
            return
        }
        if (!AppLockManager.isBiometricAvailable(act)) {
            promise.resolve(false)
            return
        }
        AppLockManager.promptBiometric(act) { ok, err ->
            if (err != null && !ok) promise.resolve(false) else promise.resolve(ok)
        }
    }

    @ReactMethod
    fun getInsights(promise: Promise) {
        val db = CaptureDatabase.get(reactApplicationContext)
        promise.resolve(db.getInsightsJson().toString())
    }

    @ReactMethod
    fun exportCapture(format: String, promise: Promise) {
        try {
            val out = ExportService.export(reactApplicationContext, format)
            promise.resolve(
                JSONObject().apply {
                    put("format", out.format)
                    put("path", out.path)
                    put("bytes", out.bytes)
                    put("records", out.records)
                    put("sha256", out.sha256)
                    put("isMockPreview", false)
                }.toString()
            )
        } catch (t: Throwable) {
            promise.reject("EXPORT_ERROR", t.message, t)
        }
    }

    @ReactMethod
    fun queryTransactions(filtersJson: String, cursorStartedMs: Double, limit: Int, promise: Promise) {
        try {
            val f = JSONObject(filtersJson)
            val search = if (f.isNull("search")) null else f.optString("search", null)
            val appUid = if (f.has("appUid") && !f.isNull("appUid")) f.getInt("appUid") else null
            val cursorUs = if (cursorStartedMs > 0) (cursorStartedMs * 1000.0).toLong() else null
            val db = CaptureDatabase.get(reactApplicationContext)
            promise.resolve(db.queryFlowsKeysetJson(cursorUs, limit, search, appUid).toString())
        } catch (t: Throwable) {
            promise.reject("QUERY_ERROR", t.message, t)
        }
    }

    @ReactMethod
    fun deleteAllCaptures(promise: Promise) {
        CaptureDatabase.resetForDeleteAll(reactApplicationContext)
        UserCaManager.deleteCa(reactApplicationContext)
        promise.resolve(true)
    }

    private fun defaultIdleSession(): JSONObject = JSONObject().apply {
        put("id", "idle")
        put("state", "idle")
        put("startedAtMs", JSONObject.NULL)
        put("endedAtMs", JSONObject.NULL)
        put("stopReason", JSONObject.NULL)
        put("networkType", "Offline")
        put("caEnabled", false)
        put("ipv6Enabled", true)
        put("http3Enabled", true)
        put("modeLabel", "NATIVE VPN CAPTURE")
    }
}
