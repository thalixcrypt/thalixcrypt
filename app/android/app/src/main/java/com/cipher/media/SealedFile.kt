// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.media

import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Große Videos und Dateien (0.56): in Stücken verschlüsselt, damit nie die ganze Datei in den Arbeitsspeicher muss.
// Aufbau:  8 Byte Zufall (Anfang der Nonce) ‖ Stück 0 ‖ Stück 1 ‖ … – jedes Stück = 256 KB Inhalt, AES-256-GCM,
//          Nonce = Zufall(8) ‖ Stücknummer (4 Byte), Zusatzdaten = 1 Byte „letztes Stück?“ (1/0).
// Damit fällt auf: verändertes Stück (GCM), vertauschte Stücke (Nummer in der Nonce), abgeschnittenes Ende (Kennzeichen).
// Ein Stück lässt sich einzeln entschlüsseln → Video spulen direkt aus der verschlüsselten Datei.
object SealedFile {
  const val CHUNK = 256 * 1024
  private const val TAG = 16
  private const val HEAD = 8
  private const val FULL = CHUNK + TAG
  private val rng = SecureRandom()

  class TooLarge : Exception()

  fun newKey(): ByteArray = ByteArray(32).also { rng.nextBytes(it) }

  private fun cipher(mode: Int, key: ByteArray, prefix: ByteArray, index: Int, last: Boolean): Cipher {
    val nonce = ByteArray(12)
    System.arraycopy(prefix, 0, nonce, 0, HEAD)
    nonce[8] = (index ushr 24).toByte()
    nonce[9] = (index ushr 16).toByte()
    nonce[10] = (index ushr 8).toByte()
    nonce[11] = index.toByte()
    return Cipher.getInstance("AES/GCM/NoPadding").apply {
      init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
      updateAAD(byteArrayOf(if (last) 1 else 0))
    }
  }

  private fun readFull(input: InputStream, buf: ByteArray): Int {
    var n = 0
    while (n < buf.size) {
      val r = input.read(buf, n, buf.size - n)
      if (r < 0) break
      n += r
    }
    return n
  }

  // Inhalt → verschlüsselte Datei (erst .tmp, dann umbenannt). Gibt die Größe des Inhalts zurück.
  fun seal(input: InputStream, out: File, key: ByteArray, maxBytes: Long, progress: (Long) -> Unit = {}): Long {
    val tmp = File(out.path + ".tmp")
    val prefix = ByteArray(HEAD).also { rng.nextBytes(it) }
    var total = 0L
    try {
      tmp.outputStream().buffered(FULL).use { o ->
        o.write(prefix)
        var cur = ByteArray(CHUNK)
        var next = ByteArray(CHUNK)
        var curLen = readFull(input, cur)
        var index = 0
        while (true) {
          val nextLen = if (curLen == CHUNK) readFull(input, next) else 0
          val last = nextLen == 0
          total += curLen
          if (total > maxBytes) throw TooLarge()
          o.write(cipher(Cipher.ENCRYPT_MODE, key, prefix, index, last).doFinal(cur, 0, curLen))
          progress(total)
          if (last) break
          val t = cur
          cur = next
          next = t
          curLen = nextLen
          index++
        }
      }
      if (!tmp.renameTo(out)) throw IllegalStateException("rename")
      return total
    } catch (e: Exception) {
      tmp.delete()
      throw e
    }
  }

  fun chunks(sealedSize: Long): Int {
    val body = sealedSize - HEAD
    if (body < TAG) return 0
    return ((body + FULL - 1) / FULL).toInt()
  }

  fun plainSize(sealedSize: Long): Long {
    val n = chunks(sealedSize)
    return if (n == 0) -1 else sealedSize - HEAD - n.toLong() * TAG
  }

  // Zum Lesen an beliebiger Stelle (Video-Player); merkt sich das zuletzt entschlüsselte Stück.
  class Reader(file: File, private val key: ByteArray) : AutoCloseable {
    private val raf = RandomAccessFile(file, "r")
    private val prefix = ByteArray(HEAD)
    val count: Int
    val size: Long
    private var cachedIndex = -1
    private var cached = ByteArray(0)

    init {
      val len = raf.length()
      count = chunks(len)
      if (count == 0 || plainSize(len) < 0) {
        raf.close()
        throw IllegalArgumentException("kaputt")
      }
      raf.readFully(prefix)
      size = plainSize(len)
    }

    @Synchronized
    fun chunk(i: Int): ByteArray {
      if (i == cachedIndex) return cached
      val start = HEAD + i.toLong() * FULL
      val len = minOf(FULL.toLong(), raf.length() - start).toInt()
      val buf = ByteArray(len)
      raf.seek(start)
      raf.readFully(buf)
      cached = cipher(Cipher.DECRYPT_MODE, key, prefix, i, i == count - 1).doFinal(buf)
      cachedIndex = i
      return cached
    }

    // wie MediaDataSource.readAt
    fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
      if (position >= this.size) return -1
      val i = (position / CHUNK).toInt()
      val c = chunk(i)
      val inChunk = (position - i.toLong() * CHUNK).toInt()
      val n = minOf(size, c.size - inChunk)
      if (n <= 0) return -1
      System.arraycopy(c, inChunk, buffer, offset, n)
      return n
    }

    fun writeAll(out: OutputStream) {
      for (i in 0 until count) out.write(chunk(i))
    }

    override fun close() = raf.close()
  }

  // Alle Stücke prüfen (nach dem Abholen) – wirft bei falschem Schlüssel/veränderter/abgeschnittener Datei
  fun verify(file: File, key: ByteArray): Boolean =
    try {
      Reader(file, key).use { r -> for (i in 0 until r.count) r.chunk(i) }
      true
    } catch (e: Exception) {
      false
    }
}
