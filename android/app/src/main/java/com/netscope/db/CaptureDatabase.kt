package com.netscope.db

import android.content.ContentValues
import android.content.Context
import com.netscope.crypto.DatabaseKeyProvider
import com.netscope.vpn.ResolvedAppInfo
import net.zetetic.database.sqlcipher.SQLiteDatabase
import net.zetetic.database.sqlcipher.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Encrypted SQLCipher metadata store (Community Edition, BSD-style license) in WAL mode.
 * Designed for 100,000+ rows with keyset pagination and crash/OS-kill session reconciliation.
 */
class CaptureDatabase private constructor(
    context: Context,
    dbFile: File,
    passphrase: ByteArray
) : SQLiteOpenHelper(context, dbFile.absolutePath, passphrase, null, DB_VERSION, 0, null, null, false) {

    companion object {
        private const val DB_VERSION = 3
        private const val DB_NAME = "netscope_meta.db"

        @Volatile
        private var instance: CaptureDatabase? = null

        fun get(context: Context): CaptureDatabase {
            return instance ?: synchronized(this) {
                instance ?: run {
                    System.loadLibrary("sqlcipher")
                    val dir = File(context.filesDir, "captures").apply { mkdirs() }
                    val file = File(dir, DB_NAME)
                    val key = DatabaseKeyProvider.getOrCreateDatabaseKey(context)
                    CaptureDatabase(context.applicationContext, file, key).also {
                        instance = it
                    }
                }
            }
        }

        fun resetForDeleteAll(context: Context) {
            synchronized(this) {
                instance?.close()
                instance = null
                val dir = File(context.filesDir, "captures")
                if (dir.exists()) {
                    dir.deleteRecursively()
                }
                File(context.filesDir, "app_icons").deleteRecursively()
                DatabaseKeyProvider.rotateKeyOnDeleteAll(context)
            }
        }
    }

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
        db.rawExecSQL("PRAGMA synchronous = NORMAL;")
        db.rawExecSQL("PRAGMA foreign_keys = ON;")
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE sessions (
                id TEXT PRIMARY KEY,
                state TEXT NOT NULL,
                started_at_ms INTEGER,
                ended_at_ms INTEGER,
                stop_reason TEXT,
                network_type TEXT NOT NULL,
                ca_enabled INTEGER NOT NULL,
                ipv6_enabled INTEGER NOT NULL,
                http3_enabled INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE capture_counters (
                session_id TEXT PRIMARY KEY,
                json_payload TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE apps (
                uid INTEGER PRIMARY KEY,
                package_name TEXT NOT NULL,
                label TEXT NOT NULL,
                icon_path TEXT,
                is_system INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE flows (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                uid INTEGER NOT NULL,
                ip_version INTEGER NOT NULL,
                l4_proto TEXT NOT NULL,
                l7_proto TEXT NOT NULL,
                src_ip TEXT NOT NULL,
                src_port INTEGER NOT NULL,
                dst_ip TEXT NOT NULL,
                dst_port INTEGER NOT NULL,
                host TEXT,
                tls_sni TEXT,
                bytes_tx INTEGER NOT NULL DEFAULT 0,
                bytes_rx INTEGER NOT NULL DEFAULT 0,
                packets_tx INTEGER NOT NULL DEFAULT 0,
                packets_rx INTEGER NOT NULL DEFAULT 0,
                started_at_us INTEGER NOT NULL,
                ended_at_us INTEGER,
                status TEXT NOT NULL,
                error_reason TEXT
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_flows_keyset ON flows(started_at_us DESC, id DESC);")
        db.execSQL("CREATE INDEX idx_flows_uid ON flows(uid, started_at_us DESC);")
        db.execSQL("CREATE INDEX idx_flows_l7 ON flows(l7_proto);")
        db.execSQL("CREATE INDEX idx_flows_dst ON flows(dst_ip);")
        createStorageTables(db)
        createProtocolTables(db)
    }

    private fun createStorageTables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS pcap_segments (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                first_ts_us INTEGER NOT NULL,
                last_ts_us INTEGER NOT NULL,
                packet_count INTEGER NOT NULL,
                size_bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                is_encrypted INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_pcap_session ON pcap_segments(session_id, first_ts_us ASC);")
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS blobs (
                id TEXT PRIMARY KEY,
                session_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                rel_path TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                is_encrypted INTEGER NOT NULL,
                created_at_us INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_blobs_session ON blobs(session_id, kind);")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            createStorageTables(db)
        }
        if (oldVersion < 3) {
            createProtocolTables(db)
        }
    }

    private fun createProtocolTables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS http_transactions (
                id TEXT PRIMARY KEY,
                flow_id TEXT NOT NULL,
                session_id TEXT NOT NULL,
                uid INTEGER NOT NULL,
                scheme TEXT NOT NULL,
                http_version TEXT NOT NULL,
                method TEXT NOT NULL,
                host TEXT NOT NULL,
                path TEXT NOT NULL,
                url TEXT NOT NULL,
                status_code INTEGER,
                reason_phrase TEXT,
                is_websocket INTEGER NOT NULL DEFAULT 0,
                is_streaming INTEGER NOT NULL DEFAULT 0,
                is_chunked INTEGER NOT NULL DEFAULT 0,
                req_headers_json TEXT NOT NULL,
                res_headers_json TEXT NOT NULL,
                req_raw_blob TEXT,
                req_decoded_blob TEXT,
                req_size_raw INTEGER NOT NULL DEFAULT 0,
                req_size_dec INTEGER NOT NULL DEFAULT 0,
                req_encoding TEXT,
                req_sha256_raw TEXT,
                req_sha256_dec TEXT,
                res_raw_blob TEXT,
                res_decoded_blob TEXT,
                res_size_raw INTEGER NOT NULL DEFAULT 0,
                res_size_dec INTEGER NOT NULL DEFAULT 0,
                res_encoding TEXT,
                res_sha256_raw TEXT,
                res_sha256_dec TEXT,
                res_content_type TEXT,
                ttfb_ms REAL NOT NULL DEFAULT 0,
                total_ms REAL NOT NULL DEFAULT 0,
                decrypt_state TEXT NOT NULL,
                error_reason TEXT,
                started_at_us INTEGER NOT NULL,
                ended_at_us INTEGER
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_http_keyset ON http_transactions(started_at_us DESC, id DESC);")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_http_host ON http_transactions(host, started_at_us DESC);")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_http_status ON http_transactions(status_code);")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_http_uid ON http_transactions(uid, started_at_us DESC);")

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS ws_frames (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                transaction_id TEXT NOT NULL,
                seq INTEGER NOT NULL,
                direction TEXT NOT NULL,
                opcode TEXT NOT NULL,
                fin INTEGER NOT NULL,
                masked INTEGER NOT NULL,
                payload_size INTEGER NOT NULL,
                preview TEXT,
                sha256 TEXT,
                timestamp_us INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_ws_tx ON ws_frames(transaction_id, seq ASC);")

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS dns_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                flow_id TEXT NOT NULL,
                query_name TEXT NOT NULL,
                qtype TEXT NOT NULL,
                rcode TEXT NOT NULL,
                answers_json TEXT NOT NULL,
                ttl_sec INTEGER NOT NULL,
                rtt_ms REAL NOT NULL,
                timestamp_us INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_dns_query ON dns_records(query_name, timestamp_us DESC);")

        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS alerts (
                id TEXT PRIMARY KEY,
                transaction_id TEXT,
                severity TEXT NOT NULL,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                app_name TEXT NOT NULL,
                host TEXT NOT NULL,
                created_at_ms INTEGER NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_alerts_time ON alerts(created_at_ms DESC);")
    }

    fun upsertHttpTransactionFromJson(txJson: String) {
        val o = JSONObject(txJson)
        val cv = ContentValues().apply {
            put("id", o.getString("id"))
            put("flow_id", o.getString("flowId"))
            put("session_id", o.getString("sessionId"))
            put("uid", o.optInt("uid", -1))
            put("scheme", o.optString("scheme", "http"))
            put("http_version", o.optString("httpVersion", "HTTP/1.1"))
            put("method", o.optString("method", "GET"))
            put("host", o.optString("host", ""))
            put("path", o.optString("path", "/"))
            put("url", o.optString("url", ""))
            put("status_code", o.optInt("statusCode", 0))
            put("reason_phrase", o.optString("reasonPhrase", ""))
            put("is_websocket", if (o.optBoolean("isWebSocket", false)) 1 else 0)
            put("is_streaming", if (o.optBoolean("isStreaming", false)) 1 else 0)
            put("is_chunked", if (o.optBoolean("isChunked", false)) 1 else 0)
            put("req_headers_json", (o.optJSONArray("reqHeaders") ?: JSONArray()).toString())
            put("res_headers_json", (o.optJSONArray("resHeaders") ?: JSONArray()).toString())
            put("req_raw_blob", o.optString("reqRawBlob", null))
            put("req_decoded_blob", o.optString("reqDecodedBlob", null))
            put("req_size_raw", o.optLong("reqBodySizeRaw", 0L))
            put("req_size_dec", o.optLong("reqBodySizeDec", 0L))
            put("req_encoding", o.optString("reqEncoding", "identity"))
            put("req_sha256_raw", o.optString("reqSha256Raw", ""))
            put("req_sha256_dec", o.optString("reqSha256Dec", ""))
            put("res_raw_blob", o.optString("resRawBlob", null))
            put("res_decoded_blob", o.optString("resDecodedBlob", null))
            put("res_size_raw", o.optLong("resBodySizeRaw", 0L))
            put("res_size_dec", o.optLong("resBodySizeDec", 0L))
            put("res_encoding", o.optString("resEncoding", "identity"))
            put("res_sha256_raw", o.optString("resSha256Raw", ""))
            put("res_sha256_dec", o.optString("resSha256Dec", ""))
            put("res_content_type", o.optString("resContentType", ""))
            put("ttfb_ms", o.optDouble("ttfbMs", 0.0))
            put("total_ms", o.optDouble("totalMs", 0.0))
            put("decrypt_state", o.optString("decryptState", "plaintext"))
            put("error_reason", o.optString("errorReason", null))
            put("started_at_us", o.optLong("startedAtUs", 0L))
            val ended = o.optLong("endedAtUs", 0L)
            if (ended > 0L) put("ended_at_us", ended) else putNull("ended_at_us")
        }
        writableDatabase.insertWithOnConflict("http_transactions", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun insertWsFrameFromJson(frameJson: String) {
        val o = JSONObject(frameJson)
        val cv = ContentValues().apply {
            put("transaction_id", o.getString("transactionId"))
            put("seq", o.optLong("seq", 0L))
            put("direction", o.optString("direction", "rx"))
            put("opcode", o.optString("opcode", "text"))
            put("fin", if (o.optBoolean("fin", true)) 1 else 0)
            put("masked", if (o.optBoolean("masked", false)) 1 else 0)
            put("payload_size", o.optLong("payloadSize", 0L))
            put("preview", o.optString("preview", ""))
            put("sha256", o.optString("sha256", ""))
            put("timestamp_us", o.optLong("timestampUs", 0L))
        }
        writableDatabase.insert("ws_frames", null, cv)
    }

    fun insertDnsRecordFromJson(dnsJson: String) {
        val o = JSONObject(dnsJson)
        val cv = ContentValues().apply {
            put("flow_id", o.getString("flowId"))
            put("query_name", o.optString("queryName", ""))
            put("qtype", o.optString("qtype", "A"))
            put("rcode", o.optString("rcode", "NOERROR"))
            put("answers_json", (o.optJSONArray("answers") ?: JSONArray()).toString())
            put("ttl_sec", o.optInt("ttlSec", 0))
            put("rtt_ms", o.optDouble("rttMs", 0.0))
            put("timestamp_us", o.optLong("timestampUs", 0L))
        }
        writableDatabase.insert("dns_records", null, cv)
    }

    fun upsertAlertFromJson(alertJson: String) {
        val o = JSONObject(alertJson)
        val cv = ContentValues().apply {
            put("id", o.getString("id"))
            put("transaction_id", o.optString("transactionId", null))
            put("severity", o.optString("severity", "warning"))
            put("kind", o.optString("kind", "failed_request"))
            put("title", o.optString("title", ""))
            put("message", o.optString("message", ""))
            put("app_name", o.optString("appName", ""))
            put("host", o.optString("host", ""))
            put("created_at_ms", o.optLong("createdAtMs", System.currentTimeMillis()))
            put("acknowledged", 0)
        }
        writableDatabase.insertWithOnConflict("alerts", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getAlertsJson(): JSONArray {
        val arr = JSONArray()
        val c = readableDatabase.rawQuery(
            "SELECT id, transaction_id, severity, kind, title, message, app_name, host, created_at_ms, acknowledged FROM alerts ORDER BY created_at_ms DESC LIMIT 200",
            null
        )
        c.use {
            while (it.moveToNext()) {
                arr.put(
                    JSONObject().apply {
                        put("id", it.getString(0))
                        put("transactionId", if (it.isNull(1)) JSONObject.NULL else Math.abs(it.getString(1).hashCode()))
                        put("severity", it.getString(2))
                        put("kind", it.getString(3))
                        put("title", it.getString(4))
                        put("message", it.getString(5))
                        put("appName", it.getString(6))
                        put("host", it.getString(7))
                        put("createdAtMs", it.getLong(8))
                        put("acknowledged", it.getInt(9) == 1)
                    }
                )
            }
        }
        return arr
    }

    fun acknowledgeAlert(id: String) {
        val cv = ContentValues().apply { put("acknowledged", 1) }
        writableDatabase.update("alerts", cv, "id = ?", arrayOf(id))
    }

    data class HttpExportRow(
        val id: String,
        val startedAtUs: Long,
        val uid: Int,
        val httpVersion: String,
        val method: String,
        val host: String,
        val path: String,
        val url: String,
        val statusCode: Int,
        val reasonPhrase: String,
        val reqHeadersJson: String,
        val resHeadersJson: String,
        val reqSizeRaw: Long,
        val resSizeRaw: Long,
        val resSizeDec: Long,
        val resContentType: String,
        val totalMs: Double,
        val decryptState: String,
        val reqSha256Raw: String,
        val resSha256Raw: String,
        val resSha256Dec: String
    )

    fun forEachHttpTransactionForExport(consumer: (HttpExportRow) -> Unit) {
        val c = readableDatabase.rawQuery(
            """
            SELECT id, started_at_us, uid, http_version, method, host, path, url,
                   COALESCE(status_code, 0), COALESCE(reason_phrase, ''),
                   req_headers_json, res_headers_json, req_size_raw, res_size_raw, res_size_dec,
                   COALESCE(res_content_type, ''), total_ms, decrypt_state,
                   COALESCE(req_sha256_raw, ''), COALESCE(res_sha256_raw, ''), COALESCE(res_sha256_dec, '')
            FROM http_transactions
            ORDER BY started_at_us ASC, id ASC
            """.trimIndent(),
            null
        )
        c.use {
            while (it.moveToNext()) {
                consumer(
                    HttpExportRow(
                        id = it.getString(0),
                        startedAtUs = it.getLong(1),
                        uid = it.getInt(2),
                        httpVersion = it.getString(3),
                        method = it.getString(4),
                        host = it.getString(5),
                        path = it.getString(6),
                        url = it.getString(7),
                        statusCode = it.getInt(8),
                        reasonPhrase = it.getString(9),
                        reqHeadersJson = it.getString(10),
                        resHeadersJson = it.getString(11),
                        reqSizeRaw = it.getLong(12),
                        resSizeRaw = it.getLong(13),
                        resSizeDec = it.getLong(14),
                        resContentType = it.getString(15),
                        totalMs = it.getDouble(16),
                        decryptState = it.getString(17),
                        reqSha256Raw = it.getString(18),
                        resSha256Raw = it.getString(19),
                        resSha256Dec = it.getString(20)
                    )
                )
            }
        }
    }

    fun getInsightsJson(): JSONObject {
        val topApps = JSONArray()
        readableDatabase.rawQuery(
            """
            SELECT COALESCE(a.label, 'Unknown'), COALESCE(a.package_name, 'unknown'),
                   COALESCE(SUM(f.bytes_tx), 0), COALESCE(SUM(f.bytes_rx), 0)
            FROM flows f LEFT JOIN apps a ON a.uid = f.uid
            GROUP BY f.uid
            ORDER BY (SUM(f.bytes_tx) + SUM(f.bytes_rx)) DESC
            LIMIT 6
            """.trimIndent(),
            null
        ).use { c ->
            while (c.moveToNext()) {
                topApps.put(JSONObject().apply {
                    put("name", c.getString(0))
                    put("packageName", c.getString(1))
                    put("bytesTx", c.getLong(2))
                    put("bytesRx", c.getLong(3))
                    put("color", "#14B8A6")
                })
            }
        }

        val topDomains = JSONArray()
        readableDatabase.rawQuery(
            """
            SELECT COALESCE(tls_sni, dst_ip) AS dom, COUNT(*), COALESCE(SUM(bytes_tx + bytes_rx), 0),
                   SUM(CASE WHEN status IN ('failed','interrupted') THEN 1 ELSE 0 END)
            FROM flows GROUP BY dom ORDER BY COUNT(*) DESC LIMIT 6
            """.trimIndent(),
            null
        ).use { c ->
            while (c.moveToNext()) {
                topDomains.put(JSONObject().apply {
                    put("host", c.getString(0))
                    put("requests", c.getInt(1))
                    put("bytes", c.getLong(2))
                    put("errors", c.getInt(3))
                })
            }
        }

        val protos = JSONArray()
        readableDatabase.rawQuery(
            "SELECT l7_proto, COUNT(*), COALESCE(SUM(bytes_tx + bytes_rx), 0) FROM flows GROUP BY l7_proto ORDER BY COUNT(*) DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                protos.put(JSONObject().apply {
                    put("protocol", c.getString(0))
                    put("count", c.getInt(1))
                    put("bytes", c.getLong(2))
                })
            }
        }

        var totalReq = 0
        var totalErr = 0
        readableDatabase.rawQuery(
            "SELECT COUNT(*), SUM(CASE WHEN status IN ('failed','interrupted') THEN 1 ELSE 0 END) FROM flows",
            null
        ).use { c ->
            if (c.moveToFirst()) {
                totalReq = c.getInt(0)
                totalErr = c.getInt(1)
            }
        }
        val errPct = if (totalReq == 0) 0.0 else (totalErr * 100.0) / totalReq

        val statusBuckets = JSONArray()
        readableDatabase.rawQuery(
            """
            SELECT
              SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END),
              SUM(CASE WHEN status_code BETWEEN 300 AND 399 THEN 1 ELSE 0 END),
              SUM(CASE WHEN status_code BETWEEN 400 AND 499 THEN 1 ELSE 0 END),
              SUM(CASE WHEN status_code >= 500 THEN 1 ELSE 0 END)
            FROM http_transactions
            """.trimIndent(),
            null
        ).use { c ->
            if (c.moveToFirst()) {
                statusBuckets.put(JSONObject().put("label", "2xx").put("count", c.getInt(0)).put("isError", false).put("isWarning", false))
                statusBuckets.put(JSONObject().put("label", "3xx").put("count", c.getInt(1)).put("isError", false).put("isWarning", false))
                statusBuckets.put(JSONObject().put("label", "4xx").put("count", c.getInt(2)).put("isError", false).put("isWarning", true))
                statusBuckets.put(JSONObject().put("label", "5xx").put("count", c.getInt(3)).put("isError", true).put("isWarning", false))
            }
        }

        return JSONObject().apply {
            put("topApps", topApps)
            put("topDomains", topDomains)
            put("errorRatePercent", errPct)
            put("totalRequests", totalReq)
            put("totalErrors", totalErr)
            put("totalWarnings", 0)
            put("protocolBreakdown", protos)
            put("statusBuckets", statusBuckets)
        }
    }

    fun upsertPcapSegmentFromJson(segmentJson: String) {
        val obj = JSONObject(segmentJson)
        val cv = ContentValues().apply {
            put("id", obj.getString("segmentId"))
            put("session_id", obj.getString("sessionId"))
            put("rel_path", obj.getString("relPath"))
            put("first_ts_us", obj.optLong("firstTsUs", 0L))
            put("last_ts_us", obj.optLong("lastTsUs", 0L))
            put("packet_count", obj.optLong("packetCount", 0L))
            put("size_bytes", obj.optLong("sizeBytes", 0L))
            put("sha256", obj.optString("sha256", ""))
            put("is_encrypted", if (obj.optBoolean("isEncrypted", true)) 1 else 0)
        }
        writableDatabase.insertWithOnConflict("pcap_segments", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getPcapSegmentsJson(): JSONArray {
        val arr = JSONArray()
        val c = readableDatabase.rawQuery(
            "SELECT id, session_id, rel_path, first_ts_us, last_ts_us, packet_count, size_bytes, sha256, is_encrypted FROM pcap_segments ORDER BY first_ts_us DESC",
            null
        )
        c.use {
            while (it.moveToNext()) {
                arr.put(
                    JSONObject().apply {
                        put("segmentId", it.getString(0))
                        put("sessionId", it.getString(1))
                        put("relPath", it.getString(2))
                        put("firstTsUs", it.getLong(3))
                        put("lastTsUs", it.getLong(4))
                        put("packetCount", it.getLong(5))
                        put("sizeBytes", it.getLong(6))
                        put("sha256", it.getString(7))
                        put("isEncrypted", it.getInt(8) == 1)
                    }
                )
            }
        }
        return arr
    }

    /**
     * Crash recovery: any session left in 'running' state after process death is marked
     * 'interrupted_by_os', and its open flows are reconciled to 'interrupted'.
     */
    fun reconcileInterruptedSessions(): Int {
        val db = writableDatabase
        val nowMs = System.currentTimeMillis()
        val nowUs = nowMs * 1000L
        db.beginTransaction()
        return try {
            val sVals = ContentValues().apply {
                put("state", "interrupted_by_os")
                put("ended_at_ms", nowMs)
                put("stop_reason", "Process terminated unexpectedly by Android; WAL recovered")
            }
            val affected = db.update("sessions", sVals, "state = ?", arrayOf("running"))

            val fVals = ContentValues().apply {
                put("status", "interrupted")
                put("ended_at_us", nowUs)
                put("error_reason", "Capture service interrupted by OS kill")
            }
            db.update("flows", fVals, "status = ?", arrayOf("open"))
            db.setTransactionSuccessful()
            affected
        } finally {
            db.endTransaction()
        }
    }

    fun upsertSession(
        id: String,
        state: String,
        startedAtMs: Long?,
        endedAtMs: Long?,
        stopReason: String?,
        networkType: String,
        caEnabled: Boolean,
        ipv6Enabled: Boolean,
        http3Enabled: Boolean
    ) {
        val cv = ContentValues().apply {
            put("id", id)
            put("state", state)
            put("started_at_ms", startedAtMs)
            put("ended_at_ms", endedAtMs)
            put("stop_reason", stopReason)
            put("network_type", networkType)
            put("ca_enabled", if (caEnabled) 1 else 0)
            put("ipv6_enabled", if (ipv6Enabled) 1 else 0)
            put("http3_enabled", if (http3Enabled) 1 else 0)
        }
        writableDatabase.insertWithOnConflict("sessions", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun upsertApp(app: ResolvedAppInfo) {
        val cv = ContentValues().apply {
            put("uid", app.uid)
            put("package_name", app.packageName)
            put("label", app.label)
            put("icon_path", app.iconPath)
            put("is_system", if (app.isSystem) 1 else 0)
            put("updated_at_ms", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("apps", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun upsertFlowFromJson(flowJson: String, appInfo: ResolvedAppInfo?) {
        val obj = JSONObject(flowJson)
        if (appInfo != null) {
            upsertApp(appInfo)
        }
        val cv = ContentValues().apply {
            put("id", obj.getString("flowId"))
            put("session_id", obj.getString("sessionId"))
            put("uid", obj.optInt("uid", -1))
            put("ip_version", obj.optInt("ipVersion", 4))
            put("l4_proto", obj.optString("l4Proto", "TCP"))
            put("l7_proto", obj.optString("l7Proto", "TCP"))
            put("src_ip", obj.optString("srcIp", ""))
            put("src_port", obj.optInt("srcPort", 0))
            put("dst_ip", obj.optString("dstIp", ""))
            put("dst_port", obj.optInt("dstPort", 0))
            put("tls_sni", obj.optString("tlsSni", null))
            put("bytes_tx", obj.optLong("bytesTx", 0L))
            put("bytes_rx", obj.optLong("bytesRx", 0L))
            put("packets_tx", obj.optLong("packetsTx", 0L))
            put("packets_rx", obj.optLong("packetsRx", 0L))
            put("started_at_us", obj.optLong("startedAtUs", 0L))
            val ended = obj.optLong("endedAtUs", 0L)
            if (ended > 0L) put("ended_at_us", ended) else putNull("ended_at_us")
            put("status", obj.optString("status", "open"))
            put("error_reason", obj.optString("errorReason", null))
        }
        writableDatabase.insertWithOnConflict("flows", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun saveCountersJson(sessionId: String, countersJson: String) {
        val cv = ContentValues().apply {
            put("session_id", sessionId)
            put("json_payload", countersJson)
            put("updated_at_ms", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("capture_counters", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getLatestSessionJson(): JSONObject? {
        val c = readableDatabase.rawQuery(
            "SELECT id, state, started_at_ms, ended_at_ms, stop_reason, network_type, ca_enabled, ipv6_enabled, http3_enabled FROM sessions ORDER BY started_at_ms DESC LIMIT 1",
            null
        )
        c.use {
            if (!it.moveToFirst()) return null
            return JSONObject().apply {
                put("id", it.getString(0))
                put("state", it.getString(1))
                put("startedAtMs", if (it.isNull(2)) JSONObject.NULL else it.getLong(2))
                put("endedAtMs", if (it.isNull(3)) JSONObject.NULL else it.getLong(3))
                put("stopReason", if (it.isNull(4)) JSONObject.NULL else it.getString(4))
                put("networkType", it.getString(5))
                put("caEnabled", it.getInt(6) == 1)
                put("ipv6Enabled", it.getInt(7) == 1)
                put("http3Enabled", it.getInt(8) == 1)
                put("modeLabel", "NATIVE VPN CAPTURE")
            }
        }
    }

    fun getAppsJson(): JSONArray {
        val arr = JSONArray()
        val sql = """
            SELECT a.uid, a.package_name, a.label, a.is_system, a.icon_path,
                   COALESCE(SUM(f.bytes_tx), 0), COALESCE(SUM(f.bytes_rx), 0),
                   COALESCE(SUM(f.packets_tx + f.packets_rx), 0), COUNT(f.id),
                   COALESCE(SUM(CASE WHEN f.status IN ('failed','interrupted') THEN 1 ELSE 0 END), 0),
                   COALESCE(MAX(COALESCE(f.started_at_us, 0)), 0) / 1000
            FROM apps a
            LEFT JOIN flows f ON f.uid = a.uid
            GROUP BY a.uid
            ORDER BY (COALESCE(SUM(f.bytes_tx), 0) + COALESCE(SUM(f.bytes_rx), 0)) DESC
        """.trimIndent()
        val c = readableDatabase.rawQuery(sql, null)
        c.use {
            while (it.moveToNext()) {
                val label = it.getString(2)
                val iconPath = if (it.isNull(4)) null else it.getString(4)
                val iconUri = if (!iconPath.isNullOrBlank() && File(iconPath).exists()) "file://$iconPath" else null
                arr.put(
                    JSONObject().apply {
                        put("uid", it.getInt(0))
                        put("packageName", it.getString(1))
                        put("name", label)
                        put("iconUri", iconUri ?: JSONObject.NULL)
                        put("color", "#14B8A6")
                        put("initials", label.take(2).uppercase())
                        put("isSystem", it.getInt(3) == 1)
                        put("bytesTx", it.getLong(5))
                        put("bytesRx", it.getLong(6))
                        put("packetCount", it.getLong(7))
                        put("requestCount", it.getLong(8))
                        put("errorCount", it.getLong(9))
                        put("decryptedCount", 0)
                        put("pinnedOrRejectedCount", 0)
                        put("encryptedNoCaCount", it.getLong(8))
                        put("lastActiveMs", it.getLong(10))
                    }
                )
            }
        }
        return arr
    }

    fun queryFlowsKeysetJson(cursorStartedUs: Long?, limit: Int, search: String?, appUid: Int?): JSONObject {
        val t0 = System.currentTimeMillis()
        val where = mutableListOf<String>()
        val args = mutableListOf<String>()

        if (cursorStartedUs != null) {
            where.add("f.started_at_us < ?")
            args.add(cursorStartedUs.toString())
        }
        if (appUid != null) {
            where.add("f.uid = ?")
            args.add(appUid.toString())
        }
        if (!search.isNullOrBlank()) {
            val like = "%${search.trim()}%"
            where.add("(f.dst_ip LIKE ? OR COALESCE(f.tls_sni,'') LIKE ? OR COALESCE(a.label,'') LIKE ?)")
            args.add(like); args.add(like); args.add(like)
        }

        val whereClause = if (where.isEmpty()) "" else "WHERE ${where.joinToString(" AND ")}"
        val sql = """
            SELECT f.rowid, f.id, f.session_id, f.uid, COALESCE(a.label, 'Unknown'), COALESCE(a.package_name, 'unknown'),
                   a.icon_path,
                   f.ip_version, f.src_ip, f.src_port, f.dst_ip, f.dst_port, f.l7_proto, f.tls_sni,
                   f.bytes_tx, f.bytes_rx, f.packets_tx, f.packets_rx, f.started_at_us, f.ended_at_us,
                   f.status, f.error_reason
            FROM flows f
            LEFT JOIN apps a ON a.uid = f.uid
            $whereClause
            ORDER BY f.started_at_us DESC, f.rowid DESC
            LIMIT ?
        """.trimIndent()
        args.add(limit.toString())

        val items = JSONArray()
        var lastTsUs: Long? = null
        val c = readableDatabase.rawQuery(sql, args.toTypedArray())
        c.use {
            while (it.moveToNext()) {
                val rowId = it.getLong(0)
                val flowId = it.getString(1)
                val appName = it.getString(4)
                val iconPath = if (it.isNull(6)) null else it.getString(6)
                val appIconUri = if (!iconPath.isNullOrBlank() && File(iconPath).exists()) "file://$iconPath" else null
                val dstIp = it.getString(10)
                val sni = if (it.isNull(13)) null else it.getString(13)
                val host = if (!sni.isNullOrBlank()) sni else dstIp
                val startUs = it.getLong(18)
                val endUs = if (it.isNull(19)) null else it.getLong(19)
                lastTsUs = startUs
                items.put(
                    JSONObject().apply {
                        put("id", rowId)
                        put("flowId", flowId)
                        put("sessionId", it.getString(2))
                        put("uid", it.getInt(3))
                        put("appName", appName)
                        put("appPackage", it.getString(5))
                        put("appIconUri", appIconUri ?: JSONObject.NULL)
                        put("appColor", "#14B8A6")
                        put("appInitials", appName.take(2).uppercase())
                        put("ipVersion", it.getInt(7))
                        put("srcIp", it.getString(8))
                        put("srcPort", it.getInt(9))
                        put("dstIp", dstIp)
                        put("dstPort", it.getInt(11))
                        put("protocol", it.getString(12))
                        put("scheme", if (it.getInt(11) == 443) "https" else if (it.getInt(11) == 53) "dns" else "tcp")
                        put("method", "NONE")
                        put("host", host)
                        put("path", ":${it.getInt(11)}")
                        put("url", "$host:${it.getInt(11)}")
                        put("tlsSni", sni ?: JSONObject.NULL)
                        put("tlsVersion", JSONObject.NULL)
                        put("tlsCipher", JSONObject.NULL)
                        put("alpn", JSONObject.NULL)
                        put("statusCode", JSONObject.NULL)
                        put("reasonPhrase", "")
                        put("bytesTx", it.getLong(14))
                        put("bytesRx", it.getLong(15))
                        put("packetsTx", it.getLong(16))
                        put("packetsRx", it.getLong(17))
                        put("durationMs", if (endUs != null) Math.max(0.0, (endUs - startUs) / 1000.0) else 0.0)
                        put("startedAtMs", startUs / 1000L)
                        put("endedAtMs", if (endUs != null) endUs / 1000L else JSONObject.NULL)
                        put("flowStatus", it.getString(20))
                        put("decryptState", if (it.getInt(11) == 443) "encrypted_no_ca" else "not_applicable")
                        put("errorReason", if (it.isNull(21)) JSONObject.NULL else it.getString(21))
                        put("isWebSocket", false)
                        put("isStreaming", false)
                        put("isChunked", false)
                        put("contentEncoding", "identity")
                        put("contentType", "application/octet-stream")
                        put("hasWarning", it.getInt(11) == 443)
                        put("hasError", it.getString(20) == "failed" || it.getString(20) == "interrupted")
                    }
                )
            }
        }

        val countCursor = readableDatabase.rawQuery("SELECT COUNT(*) FROM flows", null)
        val totalMatching = countCursor.use { if (it.moveToFirst()) it.getInt(0) else 0 }

        return JSONObject().apply {
            put("items", items)
            put("nextCursor", if (items.length() == limit && lastTsUs != null) {
                JSONObject().apply {
                    put("startedAtMs", lastTsUs!! / 1000L)
                    put("id", items.getJSONObject(items.length() - 1).getInt("id"))
                }
            } else JSONObject.NULL)
            put("totalMatching", totalMatching)
            put("queryDurationMs", Math.max(0.5, (System.currentTimeMillis() - t0).toDouble()))
        }
    }

    fun getLatestCountersJson(): String? {
        val c = readableDatabase.rawQuery(
            "SELECT json_payload FROM capture_counters ORDER BY updated_at_ms DESC LIMIT 1",
            null
        )
        c.use {
            return if (it.moveToFirst()) it.getString(0) else null
        }
    }
}
