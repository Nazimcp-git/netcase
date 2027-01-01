package com.netscope.crypto

import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Random-access AES-256-GCM decryptor matching Go's `NSGC` v1 binary format
 * (native-engine/engine/crypto_chunked.go). Allows hex viewing, image preview, and streaming
 * PCAP/HAR export of 100 MB+ encrypted files in constant RAM.
 */
object ChunkedAesGcmFile {
    private const val MAGIC = "NSGC"
    private const val VERSION = 1
    private const val HEADER_SIZE = 24
    private const val TAG_SIZE = 16

    fun readRange(file: File, key: ByteArray, offset: Long, length: Long): ByteArray {
        require(key.size == 32) { "Expected 32-byte AES-256 key" }
        require(offset >= 0 && length >= 0) { "Negative offset or length" }

        val secretKey = SecretKeySpec(key, "AES")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")

        RandomAccessFile(file, "r").use { raf ->
            val hdr = ByteArray(HEADER_SIZE)
            raf.readFully(hdr)
            val magic = String(hdr, 0, 4, Charsets.US_ASCII)
            require(magic == MAGIC && hdr[4].toInt() == VERSION) { "Invalid NSGC v1 header" }
            val baseNonce = hdr.copyOfRange(12, 24)

            val fileSize = raf.length()
            var pos = HEADER_SIZE.toLong()
            var plainOffset = 0L
            var chunkIndex = 0
            val wantEnd = if (length == 0L) Long.MAX_VALUE else offset + length
            val out = java.io.ByteArrayOutputStream()
            val lenBuf = ByteArray(4)

            while (pos < fileSize) {
                raf.seek(pos)
                raf.readFully(lenBuf)
                val plainLen = ByteBuffer.wrap(lenBuf).order(ByteOrder.BIG_ENDIAN).int.toLong() and 0xFFFFFFFFL
                val frameSize = 4L + plainLen + TAG_SIZE
                val isFinal = pos + frameSize >= fileSize
                val chunkEnd = plainOffset + plainLen

                if (chunkEnd > offset && plainOffset < wantEnd) {
                    val ct = ByteArray((plainLen + TAG_SIZE).toInt())
                    raf.readFully(ct)
                    val nonce = deriveNonce(baseNonce, chunkIndex)
                    val aad = buildAAD(chunkIndex, isFinal)

                    cipher.init(Cipher.DECRYPT_MODE, secretKey, GCMParameterSpec(128, nonce))
                    cipher.updateAAD(aad)
                    val pt = cipher.doFinal(ct)

                    val start = if (offset > plainOffset) (offset - plainOffset).toInt() else 0
                    val end = if (length > 0L && wantEnd < chunkEnd) (wantEnd - plainOffset).toInt() else pt.size
                    out.write(pt, start, end - start)
                }

                pos += frameSize
                plainOffset = chunkEnd
                chunkIndex++
                if (length > 0L && plainOffset >= wantEnd) break
            }
            return out.toByteArray()
        }
    }

    private fun deriveNonce(base: ByteArray, index: Int): ByteArray {
        val out = base.copyOf()
        val tail = ByteBuffer.wrap(base, 8, 4).order(ByteOrder.BIG_ENDIAN).int xor index
        ByteBuffer.wrap(out, 8, 4).order(ByteOrder.BIG_ENDIAN).putInt(tail)
        return out
    }

    private fun buildAAD(index: Int, isFinal: Boolean): ByteArray {
        return ByteBuffer.allocate(6)
            .order(ByteOrder.BIG_ENDIAN)
            .put(VERSION.toByte())
            .putInt(index)
            .put(if (isFinal) 1.toByte() else 0.toByte())
            .array()
    }
}
