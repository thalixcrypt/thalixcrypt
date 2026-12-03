// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.qr

import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.nio.ByteBuffer
import kotlin.random.Random

// Prüft das Lesen von QR-Codes aus einem nachgebauten Kamerabild (Y-Ebene mit Zeilen-Überstand, Rauschen).
// Ausführen: cd android && ./gradlew :app:testDebugUnitTest --tests com.cipher.qr.QrDecoderTest
class QrDecoderTest {
  private fun frame(text: String, w: Int, h: Int, stride: Int, dark: Int, light: Int, noise: Int, scale: Int): ByteBuffer {
    val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0)
    val buf = ByteArray(stride * h) { light.toByte() }
    val rnd = Random(7)
    val size = m.width * scale
    val ox = (w - size) / 2
    val oy = (h - size) / 2
    for (y in 0 until h) {
      for (x in 0 until w) {
        val mx = (x - ox) / scale
        val my = (y - oy) / scale
        val on = x >= ox && y >= oy && mx < m.width && my < m.height && m.get(mx, my)
        val v = (if (on) dark else light) + rnd.nextInt(-noise, noise + 1)
        buf[y * stride + x] = v.coerceIn(0, 255).toByte()
      }
      for (x in w until stride) {
        buf[y * stride + x] = 0x55 // Überstand mit Müll – darf nicht stören
      }
    }
    return ByteBuffer.wrap(buf)
  }

  private val invite = "http://192.168.1.42:8787/i/hQZPrtdHhdxQg5baB4i8vQ"
  private val safety = "orbicrypt:sn:1:3d536241dd03eaae4863ded3a5db86abacf7d0f93f26b78f"

  @Test fun einladungMitZeilenUeberstand() {
    assertEquals(invite, QrDecoder().decode(frame(invite, 1280, 720, 1344, 20, 230, 10, 8), 1280, 720, 1344))
  }

  @Test fun sicherheitsnummerNeongruenAufSchwarz() {
    // App zeigt schwarzen Code auf neongrünem Feld (Helligkeit ca. 200) – mit kräftigem Rauschen
    assertEquals(safety, QrDecoder().decode(frame(safety, 1280, 720, 1280, 15, 200, 25, 9), 1280, 720, 1280))
  }

  @Test fun hellerCodeAufDunklemGrund() {
    assertEquals(invite, QrDecoder().decode(frame(invite, 640, 480, 704, 235, 25, 8, 6), 640, 480, 704))
  }

  @Test fun keinCodeImBild() {
    val empty = ByteBuffer.wrap(ByteArray(1280 * 720) { (it % 251).toByte() })
    assertNull(QrDecoder().decode(empty, 1280, 720, 1280))
  }
}
