package com.netscope.crypto

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Generates and stores a 256-bit SQLCipher passphrase wrapped by an Android Keystore AES-256-GCM key.
 * Phase 5 adds BiometricPrompt user-authentication gating and chunked blob/PCAPNG file encryption.
 */
object DatabaseKeyProvider {
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val MASTER_ALIAS = "netscope_db_master_key_v1"
    private const val PREFS_NAME = "netscope_keystore_prefs"
    private const val KEY_WRAPPED_DB = "wrapped_sqlcipher_key"
    private const val KEY_IV = "wrapped_sqlcipher_iv"

    fun getOrCreateDatabaseKey(context: Context): ByteArray {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val wrappedB64 = prefs.getString(KEY_WRAPPED_DB, null)
        val ivB64 = prefs.getString(KEY_IV, null)
        val masterKey = getOrCreateMasterKey()

        if (wrappedB64 != null && ivB64 != null) {
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                masterKey,
                GCMParameterSpec(128, Base64.decode(ivB64, Base64.NO_WRAP))
            )
            return cipher.doFinal(Base64.decode(wrappedB64, Base64.NO_WRAP))
        }

        val rawKey = ByteArray(32)
        SecureRandom().nextBytes(rawKey)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, masterKey)
        val wrapped = cipher.doFinal(rawKey)

        prefs.edit()
            .putString(KEY_WRAPPED_DB, Base64.encodeToString(wrapped, Base64.NO_WRAP))
            .putString(KEY_IV, Base64.encodeToString(cipher.iv, Base64.NO_WRAP))
            .apply()

        return rawKey
    }

    fun rotateKeyOnDeleteAll(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().clear().apply()
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        if (ks.containsAlias(MASTER_ALIAS)) {
            ks.deleteEntry(MASTER_ALIAS)
        }
    }

    private fun getOrCreateMasterKey(): SecretKey {
        val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = ks.getKey(MASTER_ALIAS, null)
        if (existing is SecretKey) return existing

        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            MASTER_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        gen.init(spec)
        return gen.generateKey()
    }
}
