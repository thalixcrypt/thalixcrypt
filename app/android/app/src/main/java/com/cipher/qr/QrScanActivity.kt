// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.qr

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.Bundle
import android.util.Size
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

// QR-Code-Scanner (0.21) – ohne Google-Dienste: Kamera über CameraX, Erkennung mit ZXing (freie Lizenz).
// Alles passiert nur auf dem Handy, nichts wird verschickt. Liefert den gelesenen Text an QrScannerModule.
class QrScanActivity : AppCompatActivity() {
  companion object {
    const val EXTRA_TEXT = "text"
    const val RESULT_DENIED = 2
    private const val REQ_CAMERA = 41
  }

  private lateinit var preview: PreviewView
  private val worker: ExecutorService = Executors.newSingleThreadExecutor()
  private val done = AtomicBoolean(false)
  private val decoder = QrDecoder()

  private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.statusBarColor = Color.BLACK
    val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
    preview = PreviewView(this).apply { scaleType = PreviewView.ScaleType.FILL_CENTER }
    root.addView(preview, FrameLayout.LayoutParams(-1, -1))
    root.addView(Frame(this), FrameLayout.LayoutParams(-1, -1))
    root.addView(
      TextView(this).apply {
        text = com.cipher.Tr.t(this@QrScanActivity, "QR-Code in den Rahmen halten", "Hold the QR code inside the frame")
        setTextColor(Color.WHITE)
        textSize = 16f
        gravity = Gravity.CENTER
      },
      FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM).apply { bottomMargin = dp(150f).toInt() },
    )
    root.addView(
      TextView(this).apply {
        text = com.cipher.Tr.t(this@QrScanActivity, "Abbrechen", "Cancel")
        setTextColor(Color.parseColor("#0E0E0C"))
        textSize = 16f
        setTypeface(typeface, android.graphics.Typeface.BOLD)
        gravity = Gravity.CENTER
        background = android.graphics.drawable.GradientDrawable().apply {
          cornerRadius = dp(18f)
          setColor(Color.parseColor("#BDFC4D"))
        }
        setOnClickListener { finishWith(Activity.RESULT_CANCELED, null) }
      },
      FrameLayout.LayoutParams(dp(220f).toInt(), dp(56f).toInt(), Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
        bottomMargin = dp(60f).toInt()
      },
    )
    setContentView(root)

    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      startCamera()
    } else {
      ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA)
    }
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == REQ_CAMERA) {
      if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
        startCamera()
      } else {
        finishWith(RESULT_DENIED, null)
      }
    }
  }

  private fun startCamera() {
    val future = ProcessCameraProvider.getInstance(this)
    future.addListener({
      val provider = future.get()
      val pv = Preview.Builder().build().also { it.surfaceProvider = preview.surfaceProvider }
      val analysis = ImageAnalysis.Builder()
        .setResolutionSelector(
          ResolutionSelector.Builder()
            .setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
            .build(),
        )
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .build()
      analysis.setAnalyzer(worker) { image ->
        try {
          if (!done.get()) {
            val plane = image.planes[0] // nur die Helligkeit (Y-Ebene) wird gebraucht
            val text = decoder.decode(plane.buffer, image.width, image.height, plane.rowStride)
            if (text != null && done.compareAndSet(false, true)) {
              runOnUiThread { finishWith(Activity.RESULT_OK, text) }
            }
          }
        } catch (e: Exception) {
          // einzelnes Bild nicht lesbar → nächstes
        } finally {
          image.close()
        }
      }
      try {
        provider.unbindAll()
        provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, pv, analysis)
      } catch (e: Exception) {
        finishWith(Activity.RESULT_CANCELED, null)
      }
    }, ContextCompat.getMainExecutor(this))
  }

  private fun finishWith(code: Int, text: String?) {
    setResult(code, Intent().apply { if (text != null) putExtra(EXTRA_TEXT, text) })
    finish()
  }

  override fun onDestroy() {
    super.onDestroy()
    worker.shutdown()
  }

  // Abgedunkelter Hintergrund mit hellem Fenster und neongrünem Rahmen
  private class Frame(ctx: Context) : View(ctx) {
    private val dim = Paint().apply { color = Color.argb(150, 0, 0, 0) }
    private val border = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#BDFC4D")
      style = Paint.Style.STROKE
      strokeWidth = 4f * ctx.resources.displayMetrics.density
    }

    override fun onDraw(canvas: Canvas) {
      val side = width * 0.7f
      val left = (width - side) / 2
      val top = height * 0.42f - side / 2
      val r = RectF(left, top, left + side, top + side)
      val radius = 24f * resources.displayMetrics.density
      val path = Path().apply {
        fillType = Path.FillType.EVEN_ODD
        addRect(0f, 0f, width.toFloat(), height.toFloat(), Path.Direction.CW)
        addRoundRect(r, radius, radius, Path.Direction.CW)
      }
      canvas.drawPath(path, dim)
      canvas.drawRoundRect(r, radius, radius, border)
    }
  }
}
