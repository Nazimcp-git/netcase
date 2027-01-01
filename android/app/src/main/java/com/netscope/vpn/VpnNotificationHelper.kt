package com.netscope.vpn

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.netscope.MainActivity

class VpnNotificationHelper(private val context: Context) {

    companion object {
        const val CHANNEL_CAPTURE = "netscope_capture_channel"
        const val CHANNEL_ALERTS = "netscope_alerts_channel"
        const val NOTIFICATION_ID_CAPTURE = 4101
        const val NOTIFICATION_ID_ALERT = 4102
    }

    private val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    init {
        ensureChannels()
    }

    private fun ensureChannels() {
        val captureChannel = NotificationChannel(
            CHANNEL_CAPTURE,
            "Active Capture",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Persistent status while NetScope local VPN capture is running."
            setShowBadge(false)
        }
        val alertChannel = NotificationChannel(
            CHANNEL_ALERTS,
            "Capture Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Disk safety floor, VPN revocation, and capture interruption notices."
        }
        nm.createNotificationChannel(captureChannel)
        nm.createNotificationChannel(alertChannel)
    }

    fun buildForegroundNotification(
        packets: Long,
        bytes: Long,
        dropped: Long,
        networkType: String
    ): Notification {
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(context, NetScopeVpnService::class.java).apply {
            action = NetScopeVpnService.ACTION_STOP
        }
        val stopPi = PendingIntent.getService(
            context,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val text = "$networkType · $packets pkts · ${formatBytes(bytes)} · $dropped dropped"

        return NotificationCompat.Builder(context, CHANNEL_CAPTURE)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("NetScope capturing locally")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPi)
            .addAction(android.R.drawable.ic_media_pause, "Stop", stopPi)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    fun updateStatus(packets: Long, bytes: Long, dropped: Long, networkType: String) {
        nm.notify(
            NOTIFICATION_ID_CAPTURE,
            buildForegroundNotification(packets, bytes, dropped, networkType)
        )
    }

    fun postCriticalAlert(title: String, message: String) {
        val n = NotificationCompat.Builder(context, CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle(title)
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        nm.notify(NOTIFICATION_ID_ALERT, n)
    }

    private fun formatBytes(b: Long): String {
        if (b < 1024) return "$b B"
        val kb = b / 1024.0
        if (kb < 1024) return String.format("%.1f KB", kb)
        val mb = kb / 1024.0
        if (mb < 1024) return String.format("%.1f MB", mb)
        return String.format("%.2f GB", mb / 1024.0)
    }
}
