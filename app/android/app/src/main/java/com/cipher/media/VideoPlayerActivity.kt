// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.media

import android.app.Activity
import com.cipher.Tr
import android.content.ContentValues
import android.graphics.Color
import android.graphics.SurfaceTexture
import android.graphics.drawable.GradientDrawable
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import java.util.concurrent.Executors

// Vollbild-Video (0.51, Bedienung 0.54): spielt ein entschlüsseltes Video direkt aus dem Arbeitsspeicher ab (nie
// unverschlüsselt auf die Platte – außer man tippt auf „Speichern“, dann landet es in der Galerie: Filme/thalixcrypt).
// Große Videos (0.56): kommen als verschlüsselte Datei + Schlüssel; jedes Stück wird erst beim Abspielen entschlüsselt.
// Bedienung: Schiebe-Leiste zum Spulen, ‹‹ 10 s / 10 s ››, Play/Pause, Zeit. Tipp aufs Bild = Bedienung ein-/ausblenden.
class VideoPlayerActivity : Activity(), TextureView.SurfaceTextureListener {
  companion object {
    @Volatile var pendingBytes: ByteArray? = null
    @Volatile var pendingFile: java.io.File? = null
    @Volatile var pendingKey: ByteArray? = null
    @Volatile var pendingCanSave: Boolean = false
    @Volatile var pendingMime: String = "video/mp4"
    private const val GREEN = 0xFFBDFC4D.toInt()
  }

  private var player: MediaPlayer? = null
  private var bytes: ByteArray? = null
  private var sealed: SealedFile.Reader? = null
  private var canSave = false
  private var mime = "video/mp4"
  private lateinit var texture: TextureView
  private lateinit var root: FrameLayout
  private lateinit var controls: LinearLayout
  private lateinit var seek: SeekBar
  private lateinit var time: TextView
  private lateinit var playBtn: TextView
  private val ui = Handler(Looper.getMainLooper())
  private var dragging = false
  private val tick = object : Runnable {
    override fun run() {
      val p = player
      if (p != null && !dragging) {
        try {
          seek.max = p.duration.coerceAtLeast(1)
          seek.progress = p.currentPosition
          time.text = "${clock(p.currentPosition)} / ${clock(p.duration)}"
          playBtn.text = if (p.isPlaying) "❚❚" else "▶"
        } catch (e: Exception) {
        }
      }
      ui.postDelayed(this, 250)
    }
  }

  private class SealedSource(private val r: SealedFile.Reader) : MediaDataSource() {
    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int =
      synchronized(r) { r.readAt(position, buffer, offset, size) }

    override fun getSize() = r.size
    override fun close() {}
  }

  private class MemSource(private val b: ByteArray) : MediaDataSource() {
    override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
      if (position >= b.size) return -1
      val n = minOf(size, b.size - position.toInt())
      System.arraycopy(b, position.toInt(), buffer, offset, n)
      return n
    }

    override fun getSize() = b.size.toLong()
    override fun close() {}
  }

  private fun clock(ms: Int): String {
    val s = (ms.coerceAtLeast(0) + 500) / 1000
    return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
  }

  private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

  private fun round(color: Int, radius: Int) = GradientDrawable().apply {
    setColor(color)
    cornerRadius = dp(radius).toFloat()
  }

  private fun button(label: String, size: Float, onClick: () -> Unit) = TextView(this).apply {
    text = label
    textSize = size
    setTextColor(Color.WHITE)
    gravity = Gravity.CENTER
    setPadding(dp(14), dp(8), dp(14), dp(8))
    setOnClickListener { onClick() }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    bytes = pendingBytes
    canSave = pendingCanSave
    mime = pendingMime
    // 0.140 (Sicherheitsprüfung 03.12.): Videos aus dem Geheimen Bereich (dort kein Speichern) wie der Rest des Geheimen Bereichs
    // schützen – keine Bildschirmfotos/-aufnahmen, kein Bild in der App-Übersicht
    if (!canSave) {
      window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    }
    val f = pendingFile
    val k = pendingKey
    pendingBytes = null
    pendingFile = null
    pendingKey = null
    if (f != null && k != null) {
      sealed = try {
        SealedFile.Reader(f, k)
      } catch (e: Exception) {
        null
      }
    }
    if (bytes == null && sealed == null) {
      finish()
      return
    }
    root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
    texture = TextureView(this)
    texture.surfaceTextureListener = this
    root.addView(texture, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER))

    // oben: ✕ links, Speichern rechts
    val top = FrameLayout(this).apply { setPadding(dp(8), dp(36), dp(8), dp(8)) }
    top.addView(button("✕", 24f) { finish() }, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.START))
    if (canSave) {
      val save = button(Tr.t(this, "Speichern", "Save"), 15f) { save() }.apply {
        setTextColor(0xFF0E0E0C.toInt())
        background = round(GREEN, 14)
      }
      top.addView(save, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.END or Gravity.CENTER_VERTICAL))
    }

    // unten: Leiste + Knöpfe
    controls = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(dp(16), dp(10), dp(16), dp(28))
      setBackgroundColor(0xAA000000.toInt())
    }
    seek = SeekBar(this).apply {
      progressTintList = android.content.res.ColorStateList.valueOf(GREEN)
      thumbTintList = android.content.res.ColorStateList.valueOf(GREEN)
      setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
        override fun onProgressChanged(sb: SeekBar, value: Int, fromUser: Boolean) {
          if (fromUser) time.text = "${clock(value)} / ${clock(sb.max)}"
        }

        override fun onStartTrackingTouch(sb: SeekBar) {
          dragging = true
        }

        override fun onStopTrackingTouch(sb: SeekBar) {
          dragging = false
          player?.seekTo(sb.progress)
        }
      })
    }
    controls.addView(seek)
    val row = LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
    }
    time = TextView(this).apply {
      setTextColor(0xFFDDDDDD.toInt())
      textSize = 14f
      typeface = android.graphics.Typeface.MONOSPACE
      text = "0:00 / 0:00"
    }
    row.addView(time, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
    row.addView(button("‹‹ 10 s", 15f) { jump(-10_000) })
    playBtn = button("▶", 20f) { toggle() }.apply { background = round(0x33FFFFFF, 22) }
    row.addView(playBtn, LinearLayout.LayoutParams(dp(56), dp(44)).apply { setMargins(dp(8), 0, dp(8), 0) })
    row.addView(button("10 s ››", 15f) { jump(10_000) })
    controls.addView(row)
    root.addView(controls, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
    root.addView(top, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))

    // Tipp aufs Bild: Bedienung ein-/ausblenden
    texture.setOnClickListener {
      val show = controls.visibility != View.VISIBLE
      controls.visibility = if (show) View.VISIBLE else View.GONE
      top.visibility = if (show) View.VISIBLE else View.GONE
    }
    setContentView(root)
  }

  private fun toggle() {
    val p = player ?: return
    if (p.isPlaying) p.pause() else p.start()
  }

  private fun jump(ms: Int) {
    val p = player ?: return
    p.seekTo((p.currentPosition + ms).coerceIn(0, p.duration))
  }

  // In die Galerie (Filme/thalixcrypt) – nur, wenn erlaubt (nicht im Geheimen Bereich)
  private fun save() {
    val b = bytes
    val r = sealed
    if (b == null && r == null) return
    if (Build.VERSION.SDK_INT < 29) {
      Toast.makeText(this, Tr.t(this, "Speichern geht erst ab Android 10", "Saving needs Android 10 or newer"), Toast.LENGTH_SHORT).show()
      return
    }
    Executors.newSingleThreadExecutor().execute {
      val ok = try {
        val ext = if (mime.contains("quicktime")) "mov" else if (mime.contains("webm")) "webm" else "mp4"
        val values = ContentValues().apply {
          put(MediaStore.Video.Media.DISPLAY_NAME, "thalixcrypt_${System.currentTimeMillis()}.$ext")
          put(MediaStore.Video.Media.MIME_TYPE, mime)
          put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/thalixcrypt")
          put(MediaStore.Video.Media.IS_PENDING, 1)
        }
        val uri = contentResolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values) ?: throw IllegalStateException()
        contentResolver.openOutputStream(uri).use { o -> if (b != null) o!!.write(b) else synchronized(r!!) { r.writeAll(o!!) } }
        values.clear()
        values.put(MediaStore.Video.Media.IS_PENDING, 0)
        contentResolver.update(uri, values, null, null)
        true
      } catch (e: Exception) {
        false
      }
      runOnUiThread {
        Toast.makeText(this, if (ok) Tr.t(this, "In der Galerie gespeichert (Filme/thalixcrypt).", "Saved to your gallery (Movies/thalixcrypt).") else Tr.t(this, "Speichern hat nicht geklappt.", "Saving failed."), Toast.LENGTH_SHORT).show()
      }
    }
  }

  override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
    val src: MediaDataSource = bytes?.let { MemSource(it) } ?: sealed?.let { SealedSource(it) } ?: return
    try {
      val p = MediaPlayer()
      p.setDataSource(src)
      p.setSurface(Surface(st))
      p.setOnVideoSizeChangedListener { _, vw, vh -> fit(vw, vh) }
      p.prepare()
      p.start()
      player = p
      ui.post(tick)
    } catch (e: Exception) {
      finish()
    }
  }

  // Seitenverhältnis halten
  private fun fit(vw: Int, vh: Int) {
    if (vw <= 0 || vh <= 0) return
    val rw = root.width.toFloat()
    val rh = root.height.toFloat()
    val s = minOf(rw / vw, rh / vh)
    texture.layoutParams = FrameLayout.LayoutParams((vw * s).toInt(), (vh * s).toInt(), Gravity.CENTER)
  }

  override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) {}
  override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
    ui.removeCallbacks(tick)
    player?.release()
    player = null
    return true
  }

  override fun onSurfaceTextureUpdated(st: SurfaceTexture) {}

  override fun onPause() {
    super.onPause()
    player?.pause()
  }

  override fun onDestroy() {
    ui.removeCallbacks(tick)
    player?.release()
    player = null
    bytes = null
    try {
      sealed?.close()
    } catch (e: Exception) {
    }
    sealed = null
    super.onDestroy()
  }
}
