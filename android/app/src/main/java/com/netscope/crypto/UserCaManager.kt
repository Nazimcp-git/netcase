package com.netscope.crypto

import android.content.Context
import engine.Engine
import java.io.File

data class UserCaStatus(
    val exists: Boolean,
    val certPath: String,
    val exportedPublicCertPath: String?
)

/**
 * Manages the on-device generated NetScope ECDSA P-256 User CA.
 * Only the PUBLIC certificate (.crt) is ever exported for user installation; the private key
 * stays strictly inside private app storage (`filesDir/ca/netscope-ca.key`).
 */
object UserCaManager {
    private const val CA_DIR = "ca"
    private const val CERT_FILE = "netscope-ca.crt"
    private const val KEY_FILE = "netscope-ca.key"

    fun certFile(context: Context): File = File(File(context.filesDir, CA_DIR), CERT_FILE)
    fun keyFile(context: Context): File = File(File(context.filesDir, CA_DIR), KEY_FILE)

    fun status(context: Context): UserCaStatus {
        val c = certFile(context)
        val k = keyFile(context)
        val exists = c.exists() && k.exists()
        return UserCaStatus(
            exists = exists,
            certPath = c.absolutePath,
            exportedPublicCertPath = if (exists) exportPublicCert(context).absolutePath else null
        )
    }

    fun generateIfMissing(context: Context): UserCaStatus {
        val c = certFile(context)
        val k = keyFile(context)
        c.parentFile?.mkdirs()
        if (!c.exists() || !k.exists()) {
            // gomobile maps package-level Go functions in package `engine` to static methods on `engine.Engine`.
            Engine.generateUserCA(c.absolutePath, k.absolutePath)
        }
        return status(context)
    }

    fun exportPublicCert(context: Context): File {
        val outDir = File(context.getExternalFilesDir(null) ?: context.filesDir, "exports").apply { mkdirs() }
        val dst = File(outDir, "NetScope_User_CA.crt")
        val src = certFile(context)
        if (src.exists()) {
            src.copyTo(dst, overwrite = true)
        }
        return dst
    }

    fun deleteCa(context: Context) {
        File(context.filesDir, CA_DIR).deleteRecursively()
    }
}
