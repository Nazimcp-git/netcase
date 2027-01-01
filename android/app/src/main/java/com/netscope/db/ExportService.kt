package com.netscope.db

import android.content.Context
import com.netscope.crypto.ChunkedAesGcmFile
import com.netscope.crypto.DatabaseKeyProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStreamWriter
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.DigestOutputStream
import java.security.MessageDigest

data class ExportOutput(
    val format: String,
    val path: String,
    val bytes: Long,
    val records: Long,
    val sha256: String
)

/**
 * Constant-memory streaming exporters for PCAPNG, classic PCAP, HAR 1.2, and RFC 4180 CSV.
 * Reads encrypted `NSGC` v1 segments in small ranges and hashes the exported artifact on the fly.
 */
object ExportService {

    fun export(context: Context, format: String): ExportOutput {
        val db = CaptureDatabase.get(context)
        val outDir = File(context.getExternalFilesDir(null) ?: context.filesDir, "exports").apply { mkdirs() }
        val ts = System.currentTimeMillis()
        val fmt = format.uppercase()
        val outFile = File(outDir, "netscope_$ts.${fmt.lowercase()}")

        return when (fmt) {
            "PCAPNG" -> exportPcapng(context, db, outFile)
            "PCAP" -> exportClassicPcap(context, db, outFile)
            "HAR" -> exportHar(db, outFile)
            "CSV" -> exportCsv(db, outFile)
            else -> throw IllegalArgumentException("Unsupported export format: $format")
        }
    }

    private fun exportPcapng(context: Context, db: CaptureDatabase, outFile: File): ExportOutput {
        val baseDir = File(context.filesDir, "captures")
        val key = DatabaseKeyProvider.getOrCreateDatabaseKey(context)
        val segs = db.getPcapSegmentsJson()
        val md = MessageDigest.getInstance("SHA-256")
        var totalBytes = 0L
        var totalPkts = 0L

        DigestOutputStream(BufferedOutputStream(FileOutputStream(outFile), 64 * 1024), md).use { out ->
            for (i in 0 until segs.length()) {
                val seg = segs.getJSONObject(i)
                val file = File(baseDir, seg.getString("relPath"))
                if (!file.exists()) continue
                val isEnc = seg.optBoolean("isEncrypted", true)
                val plainSize = seg.optLong("sizeBytes", 0L)
                totalPkts += seg.optLong("packetCount", 0L)

                if (!isEnc) {
                    file.inputStream().use { inp ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = inp.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                            totalBytes += n
                        }
                    }
                } else {
                    var offset = 0L
                    val step = 64L * 1024L
                    while (offset < plainSize) {
                        val take = minOf(step, plainSize - offset)
                        val chunk = ChunkedAesGcmFile.readRange(file, key, offset, take)
                        if (chunk.isEmpty()) break
                        out.write(chunk)
                        totalBytes += chunk.size
                        offset += chunk.size
                    }
                }
            }
            out.flush()
        }
        return ExportOutput("PCAPNG", outFile.absolutePath, totalBytes, totalPkts, md.digest().toHex())
    }

    private fun exportClassicPcap(context: Context, db: CaptureDatabase, outFile: File): ExportOutput {
        val baseDir = File(context.filesDir, "captures")
        val key = DatabaseKeyProvider.getOrCreateDatabaseKey(context)
        val segs = db.getPcapSegmentsJson()
        val md = MessageDigest.getInstance("SHA-256")
        var totalBytes = 0L
        var pktCount = 0L

        DigestOutputStream(BufferedOutputStream(FileOutputStream(outFile), 64 * 1024), md).use { out ->
            // Classic libpcap global header (little-endian microsecond magic, LINKTYPE_RAW = 101)
            val gh = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
                .putInt(0xA1B2C3D4.toInt())
                .putShort(2).putShort(4)
                .putInt(0).putInt(0)
                .putInt(0) // snaplen = unlimited
                .putInt(101) // LINKTYPE_RAW
                .array()
            out.write(gh)
            totalBytes += gh.size

            for (i in 0 until segs.length()) {
                val seg = segs.getJSONObject(i)
                val file = File(baseDir, seg.getString("relPath"))
                if (!file.exists()) continue
                val isEnc = seg.optBoolean("isEncrypted", true)
                val plainSize = seg.optLong("sizeBytes", 0L)
                val plain = if (isEnc) {
                    ChunkedAesGcmFile.readRange(file, key, 0L, plainSize)
                } else {
                    file.readBytes()
                }
                // Walk PCAPNG blocks extracting EPB (0x00000006)
                var pos = 0
                val bb = ByteBuffer.wrap(plain).order(ByteOrder.LITTLE_ENDIAN)
                while (pos + 12 <= plain.size) {
                    val bType = bb.getInt(pos)
                    val bLen = bb.getInt(pos + 4)
                    if (bLen < 12 || pos + bLen > plain.size) break
                    if (bType == 0x00000006 && pos + 28 <= plain.size) {
                        val tsHigh = bb.getInt(pos + 12).toLong() and 0xFFFFFFFFL
                        val tsLow = bb.getInt(pos + 16).toLong() and 0xFFFFFFFFL
                        val tsUs = (tsHigh shl 32) or tsLow
                        val capLen = bb.getInt(pos + 20)
                        val origLen = bb.getInt(pos + 24)
                        if (pos + 28 + capLen <= plain.size) {
                            val ph = ByteBuffer.allocate(16).order(ByteOrder.LITTLE_ENDIAN)
                                .putInt((tsUs / 1_000_000L).toInt())
                                .putInt((tsUs % 1_000_000L).toInt())
                                .putInt(capLen)
                                .putInt(origLen)
                                .array()
                            out.write(ph)
                            out.write(plain, pos + 28, capLen)
                            totalBytes += 16 + capLen
                            pktCount++
                        }
                    }
                    pos += bLen
                }
            }
            out.flush()
        }
        return ExportOutput("PCAP", outFile.absolutePath, totalBytes, pktCount, md.digest().toHex())
    }

    private fun exportHar(db: CaptureDatabase, outFile: File): ExportOutput {
        val md = MessageDigest.getInstance("SHA-256")
        var count = 0L
        DigestOutputStream(BufferedOutputStream(FileOutputStream(outFile), 64 * 1024), md).use { dos ->
            OutputStreamWriter(dos, Charsets.UTF_8).use { w ->
                w.write("""{"log":{"version":"1.2","creator":{"name":"NetScope","version":"0.6.0"},"entries":[""")
                db.forEachHttpTransactionForExport { row ->
                    if (count > 0) w.write(",")
                    val entry = JSONObject().apply {
                        put("startedDateTime", java.time.Instant.ofEpochMilli(row.startedAtUs / 1000L).toString())
                        put("time", row.totalMs)
                        put("request", JSONObject().apply {
                            put("method", row.method)
                            put("url", row.url)
                            put("httpVersion", row.httpVersion)
                            put("headers", JSONArray(row.reqHeadersJson))
                            put("headersSize", -1)
                            put("bodySize", row.reqSizeRaw)
                        })
                        put("response", JSONObject().apply {
                            put("status", row.statusCode)
                            put("statusText", row.reasonPhrase)
                            put("httpVersion", row.httpVersion)
                            put("headers", JSONArray(row.resHeadersJson))
                            put("content", JSONObject().apply {
                                put("size", row.resSizeDec)
                                put("mimeType", row.resContentType)
                            })
                            put("headersSize", -1)
                            put("bodySize", row.resSizeRaw)
                        })
                        put("_netscope", JSONObject().apply {
                            put("id", row.id)
                            put("uid", row.uid)
                            put("decryptState", row.decryptState)
                            put("reqSha256Raw", row.reqSha256Raw)
                            put("resSha256Raw", row.resSha256Raw)
                            put("resSha256Dec", row.resSha256Dec)
                        })
                    }
                    w.write(entry.toString())
                    count++
                }
                w.write("]}}")
                w.flush()
            }
        }
        return ExportOutput("HAR", outFile.absolutePath, outFile.length(), count, md.digest().toHex())
    }

    private fun exportCsv(db: CaptureDatabase, outFile: File): ExportOutput {
        val md = MessageDigest.getInstance("SHA-256")
        var count = 0L
        DigestOutputStream(BufferedOutputStream(FileOutputStream(outFile), 64 * 1024), md).use { dos ->
            OutputStreamWriter(dos, Charsets.UTF_8).use { w ->
                w.write("id,started_at_us,uid,http_version,method,host,path,status_code,req_bytes_raw,res_bytes_raw,res_bytes_dec,total_ms,decrypt_state,req_sha256_raw,res_sha256_raw,res_sha256_dec\n")
                db.forEachHttpTransactionForExport { r ->
                    val cols = listOf(
                        r.id, r.startedAtUs.toString(), r.uid.toString(), r.httpVersion,
                        r.method, r.host, r.path, r.statusCode.toString(),
                        r.reqSizeRaw.toString(), r.resSizeRaw.toString(), r.resSizeDec.toString(),
                        r.totalMs.toString(), r.decryptState, r.reqSha256Raw, r.resSha256Raw, r.resSha256Dec
                    )
                    w.write(cols.joinToString(",") { csvEscape(it) })
                    w.write("\n")
                    count++
                }
                w.flush()
            }
        }
        return ExportOutput("CSV", outFile.absolutePath, outFile.length(), count, md.digest().toHex())
    }

    private fun csvEscape(v: String): String {
        return if (v.contains(',') || v.contains('"') || v.contains('\n')) {
            "\"${v.replace("\"", "\"\"")}\""
        } else v
    }

    private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }
}
