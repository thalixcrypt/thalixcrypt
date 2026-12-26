// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.photo

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.io.File

// Foto direkt in thalixcrypt aufnehmen (0.30). Das Bild landet nur im privaten Zwischenspeicher der App,
// NICHT in der Galerie. PhotoModule verkleinert es danach und löscht die Datei wieder.
class PhotoCaptureActivity : AppCompatActivity() {
  companion object {
    const val EXTRA_PATH = "path"
    const val RESULT_DENIED = 2
    private const val REQ_CAMERA = 42
  }

  private lateinit var preview: PreviewView
  private var capture: ImageCapture? = null
  private var camera: Camera? = null
  private var zoom = 1f
  private lateinit var zoomLabel: TextView
  private val hideZoom = Runnable { zoomLabel.animate().alpha(0f).setDuration(300).start() }
  private var back = true
  private var busy = false

  private fun dp(v: Float) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, resources.displayMetrics)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.statusBarColor = Color.BLACK
    val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
    preview = PreviewView(this).apply { scaleType = PreviewView.ScaleType.FIT_CENTER }
    root.addView(preview, FrameLayout.LayoutParams(-1, -1))

    // Zoomen mit zwei Fingern (User 05.12.); Anzeige „2,0×“ nur während des Zoomens
    val pinch = ScaleGestureDetector(this, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
      override fun onScale(d: ScaleGestureDetector): Boolean {
        val cam = camera ?: return true
        val z = cam.cameraInfo.zoomState.value ?: return true
        // eigener Stand: zoomState hinkt beim schnellen Ziehen hinterher
        zoom = (zoom * d.scaleFactor).coerceIn(z.minZoomRatio, z.maxZoomRatio)
        cam.cameraControl.setZoomRatio(zoom)
        showZoom(zoom)
        return true
      }
    })
    preview.setOnTouchListener { v, e ->
      pinch.onTouchEvent(e)
      if (e.action == MotionEvent.ACTION_UP) v.performClick()
      true
    }
    zoomLabel = TextView(this).apply {
      setTextColor(Color.WHITE)
      textSize = 15f
      gravity = Gravity.CENTER
      setPadding(dp(14f).toInt(), 0, dp(14f).toInt(), 0)
      alpha = 0f
      background = GradientDrawable().apply {
        cornerRadius = dp(16f)
        setColor(Color.parseColor("#99131514"))
      }
    }
    root.addView(zoomLabel, FrameLayout.LayoutParams(-2, dp(32f).toInt(), Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
      bottomMargin = dp(150f).toInt()
    })

    // Auslöser: weißer Kreis mit neongrünem Ring
    val shutter = View(this).apply {
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(Color.WHITE)
        setStroke(dp(5f).toInt(), Color.parseColor("#BDFC4D"))
      }
      contentDescription = com.cipher.Tr.t(this@PhotoCaptureActivity, "Foto aufnehmen", "Take photo")
      setOnClickListener { takePhoto() }
    }
    root.addView(shutter, FrameLayout.LayoutParams(dp(78f).toInt(), dp(78f).toInt(), Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply {
      bottomMargin = dp(56f).toInt()
    })
    root.addView(textButton(com.cipher.Tr.t(this, "Abbrechen", "Cancel")) { finishWith(Activity.RESULT_CANCELED, null) },
      FrameLayout.LayoutParams(-2, dp(48f).toInt(), Gravity.BOTTOM or Gravity.START).apply {
        bottomMargin = dp(71f).toInt()
        leftMargin = dp(20f).toInt()
      })
    root.addView(textButton(com.cipher.Tr.t(this, "Drehen", "Flip")) {
      back = !back
      startCamera()
    }, FrameLayout.LayoutParams(-2, dp(48f).toInt(), Gravity.BOTTOM or Gravity.END).apply {
      bottomMargin = dp(71f).toInt()
      rightMargin = dp(20f).toInt()
    })
    setContentView(root)

    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
      startCamera()
    } else {
      ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), REQ_CAMERA)
    }
  }

  private fun showZoom(ratio: Float) {
    val txt = String.format(java.util.Locale.US, "%.1f×", ratio)
    zoomLabel.text = if (com.cipher.Tr.lang(this) == "en") txt else txt.replace('.', ',')
    zoomLabel.removeCallbacks(hideZoom)
    zoomLabel.animate().cancel()
    zoomLabel.alpha = 1f
    zoomLabel.postDelayed(hideZoom, 1200)
  }

  private fun textButton(label: String, onClick: () -> Unit) = TextView(this).apply {
    text = label
    setTextColor(Color.WHITE)
    textSize = 16f
    gravity = Gravity.CENTER
    setPadding(dp(16f).toInt(), 0, dp(16f).toInt(), 0)
    background = GradientDrawable().apply {
      cornerRadius = dp(18f)
      setColor(Color.parseColor("#99131514"))
    }
    setOnClickListener { onClick() }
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
      val ic = ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY).build()
      capture = ic
      try {
        provider.unbindAll()
        zoom = 1f
        camera = provider.bindToLifecycle(this, if (back) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA, pv, ic)
      } catch (e: Exception) {
        if (!back) {
          back = true
          startCamera()
        } else {
          finishWith(Activity.RESULT_CANCELED, null)
        }
      }
    }, ContextCompat.getMainExecutor(this))
  }

  private fun takePhoto() {
    val ic = capture ?: return
    if (busy) {
      return
    }
    busy = true
    val dir = File(cacheDir, "capture").apply { mkdirs() }
    val file = File(dir, "foto_${System.currentTimeMillis()}.jpg")
    ic.takePicture(
      ImageCapture.OutputFileOptions.Builder(file).build(),
      ContextCompat.getMainExecutor(this),
      object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(output: ImageCapture.OutputFileResults) = finishWith(Activity.RESULT_OK, file.absolutePath)

        override fun onError(exc: ImageCaptureException) {
          busy = false
          file.delete()
        }
      },
    )
  }

  private fun finishWith(code: Int, path: String?) {
    setResult(code, Intent().apply { if (path != null) putExtra(EXTRA_PATH, path) })
    finish()
  }
}
