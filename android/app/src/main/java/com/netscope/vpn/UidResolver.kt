package com.netscope.vpn

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.net.ConnectivityManager
import android.os.Process
import java.io.File
import java.io.FileOutputStream
import java.net.InetSocketAddress
import java.util.concurrent.ConcurrentHashMap

data class ResolvedAppInfo(
    val uid: Int,
    val packageName: String,
    val label: String,
    val iconPath: String?,
    val isSystem: Boolean
)

/**
 * Resolves connection owner UIDs via ConnectivityManager.getConnectionOwnerUid (API 29+)
 * and caches per-app name/package/icon PNGs locally inside the private app directory.
 */
class UidResolver(private val context: Context) : engine.UidResolver {

    private val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val pm = context.packageManager
    private val appCache = ConcurrentHashMap<Int, ResolvedAppInfo>()
    private val iconDir = File(context.filesDir, "app_icons").apply { mkdirs() }

    override fun resolveUID(
        protocol: Long,
        srcIP: String,
        srcPort: Long,
        dstIP: String,
        dstPort: Long
    ): Long {
        return try {
            val local = InetSocketAddress(srcIP, srcPort.toInt())
            val remote = InetSocketAddress(dstIP, dstPort.toInt())
            val uid = cm.getConnectionOwnerUid(protocol.toInt(), local, remote)
            if (uid == Process.INVALID_UID) -1L else uid.toLong()
        } catch (_: SecurityException) {
            -1L
        } catch (_: IllegalArgumentException) {
            -1L
        } catch (_: Throwable) {
            -1L
        }
    }

    fun getAppInfo(uid: Int): ResolvedAppInfo {
        if (uid < 0) {
            return ResolvedAppInfo(
                uid = -1,
                packageName = "unknown.uid",
                label = "Unknown (UID unavailable)",
                iconPath = null,
                isSystem = true
            )
        }
        return appCache.getOrPut(uid) {
            val packages = pm.getPackagesForUid(uid)
            val pkg = packages?.firstOrNull()
            if (pkg == null) {
                ResolvedAppInfo(uid, "uid.$uid", "System UID $uid", null, true)
            } else {
                try {
                    val info = pm.getApplicationInfo(pkg, 0)
                    val label = pm.getApplicationLabel(info).toString()
                    val isSys = (info.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                    val iconPath = cacheIcon(pkg, pm.getApplicationIcon(info))
                    ResolvedAppInfo(uid, pkg, label, iconPath, isSys)
                } catch (_: PackageManager.NameNotFoundException) {
                    ResolvedAppInfo(uid, pkg, pkg, null, false)
                }
            }
        }
    }

    private fun cacheIcon(pkg: String, drawable: Drawable): String? {
        return try {
            val safeName = pkg.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            val file = File(iconDir, "$safeName.png")
            if (!file.exists()) {
                val bmp = if (drawable is BitmapDrawable && drawable.bitmap != null) {
                    drawable.bitmap
                } else {
                    val w = drawable.intrinsicWidth.coerceIn(72, 128)
                    val h = drawable.intrinsicHeight.coerceIn(72, 128)
                    val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
                    val canvas = Canvas(b)
                    drawable.setBounds(0, 0, canvas.width, canvas.height)
                    drawable.draw(canvas)
                    b
                }
                FileOutputStream(file).use { out ->
                    bmp.compress(Bitmap.CompressFormat.PNG, 92, out)
                }
            }
            file.absolutePath
        } catch (_: Throwable) {
            null
        }
    }
}
