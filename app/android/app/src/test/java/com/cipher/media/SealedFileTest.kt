// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.media

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile
import kotlin.random.Random

// Große Dateien in Stücken verschlüsselt (0.56).
// Ausführen: cd android && ./gradlew :app:testDebugUnitTest --tests com.cipher.media.SealedFileTest
class SealedFileTest {
  private fun roundTrip(size: Int) {
    val data = Random(size).nextBytes(size)
    val key = SealedFile.newKey()
    val f = File.createTempFile("sealed", ".bin")
    try {
      assertEquals(size.toLong(), SealedFile.seal(data.inputStream(), f, key, Long.MAX_VALUE))
      assertEquals(size.toLong(), SealedFile.plainSize(f.length()))
      assertTrue(SealedFile.verify(f, key))
      SealedFile.Reader(f, key).use { r ->
        val out = ByteArrayOutputStream()
        r.writeAll(out)
        assertArrayEquals(data, out.toByteArray())
        // an beliebiger Stelle lesen (wie beim Spulen)
        val rnd = Random(1)
        repeat(20) {
          if (size == 0) return@repeat
          val pos = rnd.nextInt(size)
          val buf = ByteArray(1000)
          val n = r.readAt(pos.toLong(), buf, 0, buf.size)
          assertTrue(n > 0)
          assertArrayEquals(data.copyOfRange(pos, pos + n), buf.copyOf(n))
        }
        assertEquals(-1, r.readAt(size.toLong(), ByteArray(10), 0, 10))
      }
      assertFalse("falscher Schlüssel", SealedFile.verify(f, SealedFile.newKey()))
    } finally {
      f.delete()
    }
  }

  @Test fun leer() = roundTrip(0)
  @Test fun klein() = roundTrip(1234)
  @Test fun genauEinStueck() = roundTrip(SealedFile.CHUNK)
  @Test fun genauZweiStuecke() = roundTrip(2 * SealedFile.CHUNK)
  @Test fun mehrereStuecke() = roundTrip(5 * SealedFile.CHUNK + 777)

  @Test fun veraendertOderAbgeschnitten() {
    val data = Random(3).nextBytes(3 * SealedFile.CHUNK + 10)
    val key = SealedFile.newKey()
    val f = File.createTempFile("sealed", ".bin")
    try {
      SealedFile.seal(data.inputStream(), f, key, Long.MAX_VALUE)
      val len = f.length()
      // ein Bit kippen
      RandomAccessFile(f, "rw").use { it.seek(100); val b = it.read(); it.seek(100); it.write(b xor 1) }
      assertFalse(SealedFile.verify(f, key))
      RandomAccessFile(f, "rw").use { it.seek(100); val b = it.read(); it.seek(100); it.write(b xor 1) }
      assertTrue(SealedFile.verify(f, key))
      // letztes Stück abschneiden → das vorletzte ist nicht als „letztes“ verschlüsselt
      RandomAccessFile(f, "rw").use { it.setLength(8 + 3L * (SealedFile.CHUNK + 16)) }
      assertFalse(SealedFile.verify(f, key))
      assertTrue(len > f.length())
    } finally {
      f.delete()
    }
  }

  @Test(expected = SealedFile.TooLarge::class)
  fun zuGross() {
    val f = File.createTempFile("sealed", ".bin")
    try {
      SealedFile.seal(ByteArray(SealedFile.CHUNK * 2).inputStream(), f, SealedFile.newKey(), SealedFile.CHUNK.toLong())
    } finally {
      f.delete()
      assertFalse(File(f.path + ".tmp").exists())
    }
  }
}
