// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.qr

import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.nio.ByteBuffer

// Liest einen QR-Code aus der Helligkeits-Ebene (Y) eines Kamerabildes.
// rowStride = Bytes pro Zeile im Kamera-Speicher (oft größer als die Bildbreite).
// Eigene Klasse, damit es ohne Handy getestet werden kann (app/src/test/…/QrDecoderTest.kt).
class QrDecoder {
  private val reader = QRCodeReader()
  private val hints = mapOf(
    DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
    DecodeHintType.TRY_HARDER to true,
  )

  fun decode(buf: ByteBuffer, width: Int, height: Int, rowStride: Int): String? {
    val data = ByteArray(width * height)
    for (y in 0 until height) {
      buf.position(y * rowStride)
      buf.get(data, y * width, width)
    }
    val src = PlanarYUVLuminanceSource(data, width, height, 0, 0, width, height, false)
    return attempt(src) ?: attempt(src.invert()) // auch helle Codes auf dunklem Grund
  }

  private fun attempt(src: com.google.zxing.LuminanceSource): String? =
    try {
      reader.decode(BinaryBitmap(HybridBinarizer(src)), hints).text
    } catch (e: Exception) {
      null
    } finally {
      reader.reset()
    }
}
