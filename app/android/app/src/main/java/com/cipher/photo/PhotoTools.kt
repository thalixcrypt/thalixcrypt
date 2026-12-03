// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.photo

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.ByteArrayOutputStream

// Fotos verkleinern (0.30, User 12.10.): längste Seite höchstens 1600 px, JPEG-Qualität 82.
// Das neue JPEG wird aus den reinen Bildpunkten erzeugt → KEINE Metadaten (kein Aufnahmeort, kein Gerät, keine Zeit).
object PhotoTools {
  const val MAX_SIDE = 1600
  private const val QUALITY = 82

  class Result(val jpeg: ByteArray, val width: Int, val height: Int)

  fun shrink(ctx: Context, uri: Uri, maxSide: Int = MAX_SIDE): Result {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    ctx.contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
      throw IllegalArgumentException("kein Bild")
    }
    // grob vorverkleinern (spart Speicher beim Laden), danach genau skalieren
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) {
      sample *= 2
    }
    val opts = BitmapFactory.Options().apply { inSampleSize = sample }
    val raw = ctx.contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it, null, opts) }
      ?: throw IllegalArgumentException("kein Bild")
    val rotation = ctx.contentResolver.openInputStream(uri).use { input ->
      if (input == null) 0 else when (ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90
        ExifInterface.ORIENTATION_ROTATE_180 -> 180
        ExifInterface.ORIENTATION_ROTATE_270 -> 270
        else -> 0
      }
    }
    val scale = minOf(1f, maxSide.toFloat() / maxOf(raw.width, raw.height))
    val m = Matrix().apply {
      postScale(scale, scale)
      postRotate(rotation.toFloat())
    }
    val bmp = if (scale < 1f || rotation != 0) Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, m, true) else raw
    if (bmp !== raw) {
      raw.recycle()
    }
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, QUALITY, out)
    val result = Result(out.toByteArray(), bmp.width, bmp.height)
    bmp.recycle()
    return result
  }
}
