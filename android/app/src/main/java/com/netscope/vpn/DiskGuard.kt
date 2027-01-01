package com.netscope.vpn

import android.content.Context
import android.os.StatFs
import java.io.File

data class DiskStatus(
    val freeBytes: Long,
    val totalBytes: Long,
    val captureUsedBytes: Long,
    val belowFloor: Boolean
)

/**
 * Monitors free storage against a configurable safety floor (default 200 MB).
 * Prevents SQLite corruption or OS instability when recording full un-truncated captures.
 */
class DiskGuard(
    private val context: Context,
    private val floorBytes: Long = 200L * 1024L * 1024L
) {
    private val captureDir = File(context.filesDir, "captures").apply { mkdirs() }

    fun check(): DiskStatus {
        val stat = StatFs(captureDir.absolutePath)
        val free = stat.availableBytes
        val total = stat.totalBytes
        val used = dirSize(captureDir)
        return DiskStatus(
            freeBytes = free,
            totalBytes = total,
            captureUsedBytes = used,
            belowFloor = free <= floorBytes
        )
    }

    private fun dirSize(dir: File): Long {
        if (!dir.exists()) return 0L
        var sum = 0L
        dir.walkTopDown().forEach { f ->
            if (f.isFile) sum += f.length()
        }
        return sum
    }
}
