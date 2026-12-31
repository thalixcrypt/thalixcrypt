// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.media

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.MediaDataSource
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

// Sprachnachrichten, Dateien und Videos (0.51, Nacht 15.10.) – Verbindung zur App: src/lib/media.ts
//  recordStart/recordStop/recordCancel/recordLevel → Sprachnachricht (AAC, mono, klein); die Datei liegt nur
//    während der Aufnahme im Cache und wird beim Stoppen sofort gelöscht (danach nur noch verschlüsselt)
//  play/pause/stopPlay/playStatus → Abspielen direkt aus dem Arbeitsspeicher (MediaDataSource, nie entschlüsselt auf die Platte)
//  pickFile/pickVideo → {status, data (Base64), name, mime, size, [ms, width, height, thumb]} · "cancel" · "toolarge"
//  saveFile(data, name, mime) → Android „Speichern unter“
//  playVideo(data) → Vollbild-Player (VideoPlayerActivity), ebenfalls aus dem Arbeitsspeicher
// Große Dateien (0.56, über 4 MB bis 100 MB): werden schon beim Auswählen in Stücken verschlüsselt (SealedFile) und
//  liegen als files/media/<Nachrichten-id>. Hoch-/Herunterladen, Abspielen und Speichern laufen direkt aus dieser Datei –
//  nichts Großes geht durch JavaScript oder den Arbeitsspeicher. uploadBig/downloadBig/transferProgress/copyMedia/
//  playVideoFile/saveBigFile.
class MediaModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {
  companion object {
    const val MAX_BYTES = 4_400_000 // passt verschlüsselt ins Fotofach des Servers (6 MB Base64)
    const val BIG_MAX = 1024L * 1024 * 1024 // große Dateien (0.56; 0.124: 500 statt 100 MB; 20.12.: 1 GB), Server erlaubt das + Prüfwerte
    private val validName = Regex("^[A-Za-z0-9_-]{6,64}$")
    const val MAX_RECORD_MS = 5 * 60 * 1000
  }

  private val worker = Executors.newSingleThreadExecutor()
  private var recorder: MediaRecorder? = null
  private var recFile: File? = null
  private var recStart = 0L
  private var player: MediaPlayer? = null
  private var playingId: String? = null
  private var pending: Promise? = null
  private var saveData: ByteArray? = null
  private var saveSealed: Pair<File, ByteArray>? = null // große Datei speichern (0.56)
  private var bigName: String? = null // Name für eine große Datei, die gerade ausgewählt wird
  private val net = Executors.newFixedThreadPool(3)
  private val progress = ConcurrentHashMap<String, Double>()
  private val reqFile = 4911
  private val reqVideo = 4912
  private val reqVideos = 4914 // mehrere Videos (0.124)
  private var multiNames: List<String>? = null
  private val reqSave = 4913

  init {
    ctx.addActivityEventListener(this)
    // Reste abgebrochener großer Dateien wegräumen
    worker.execute {
      val old = System.currentTimeMillis() - 86_400_000
      mediaDir().listFiles()?.filter { (it.name.endsWith(".part") || it.name.endsWith(".tmp")) && it.lastModified() < old }?.forEach { it.delete() }
      // Prüfung 25.12.: unverschlüsselte Sprachaufnahmen eines abgebrochenen Laufs (Absturz, Akku) – gehören zu keiner Nachricht mehr
      val rec = System.currentTimeMillis() - 2 * 60_000L
      ctx.cacheDir.listFiles()?.filter { (it.name.startsWith("rec_") || it.name.startsWith("recm_")) && it.lastModified() < rec }?.forEach { it.delete() }
    }
  }

  private fun mediaDir() = File(ctx.filesDir, "media").apply { mkdirs() }

  override fun getName() = "Media"

  // ---------------------------------------------------------------- Aufnahme
  // Sprache der Android-Teile (0.55), siehe com.cipher.Tr
  @ReactMethod
  fun setLang(pref: String) {
    com.cipher.Tr.setPref(ctx, pref)
  }

  // Anhalten (12.11., wie WhatsApp): jede Aufnahme-Strecke ist eine eigene fertige Datei (segments),
  // beim Anhören/Senden werden sie ohne Neu-Kodieren zu einer zusammengesetzt (merged, MediaMuxer).
  private val segments = mutableListOf<File>()
  private var segMs = 0L // Länge der fertigen Strecken

  @ReactMethod
  fun recordStart(promise: Promise) {
    stopRecorder()
    promise.resolve(startSegment())
  }

  private fun startSegment(): Boolean {
    try {
      val left = MAX_RECORD_MS - segMs
      if (left < 500) return false
      val f = File(ctx.cacheDir, "rec_${System.currentTimeMillis()}.m4a")
      val r = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(ctx) else @Suppress("DEPRECATION") MediaRecorder()
      r.setAudioSource(MediaRecorder.AudioSource.MIC)
      r.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
      r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
      r.setAudioChannels(1)
      r.setAudioSamplingRate(22050)
      r.setAudioEncodingBitRate(32000)
      r.setMaxDuration(left.toInt())
      r.setOutputFile(f.absolutePath)
      r.prepare()
      r.start()
      recorder = r
      recFile = f
      recStart = System.currentTimeMillis()
      keepAwake(true)
      return true
    } catch (e: Exception) {
      recorder?.release()
      recorder = null
      recFile?.delete()
      recFile = null
      return false
    }
  }

  // laufende Strecke abschließen und merken (zu kurze Strecken ohne Ton fallen weg)
  private fun endSegment() {
    val r = recorder ?: return
    val f = recFile
    val ms = (System.currentTimeMillis() - recStart).coerceAtMost(MAX_RECORD_MS - segMs)
    var ok = true
    try {
      r.stop()
    } catch (e: Exception) {
      ok = false // zu kurz → nichts aufgenommen
    }
    r.release()
    recorder = null
    recFile = null
    keepAwake(false)
    if (ok && f != null && f.exists() && f.length() >= 200) {
      segments.add(f)
      segMs += ms
    } else {
      f?.delete()
    }
  }

  // Lautstärke 0…1 für die Anzeige
  @ReactMethod
  fun recordLevel(promise: Promise) {
    val r = recorder
    promise.resolve(if (r == null) 0.0 else try { (r.maxAmplitude / 32767.0).coerceIn(0.0, 1.0) } catch (e: Exception) { 0.0 })
  }

  @ReactMethod
  fun recordPause(promise: Promise) {
    endSegment()
    promise.resolve(segMs.toDouble())
  }

  @ReactMethod
  fun recordResume(promise: Promise) {
    worker.execute {
      stopPlayer() // Anhören beenden
      promise.resolve(recorder != null || startSegment())
    }
  }

  // bisher Aufgenommenes zum Anhören (Aufnahme muss angehalten sein)
  @ReactMethod
  fun recordPreview(promise: Promise) {
    val files = segments.toList()
    val ms = segMs
    worker.execute {
      val bytes = try { merged(files) } catch (e: Exception) { null }
      promise.resolve(if (bytes == null) null else Arguments.createMap().apply {
        putString("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
        putDouble("ms", ms.toDouble())
      })
    }
  }

  @ReactMethod
  fun recordStop(promise: Promise) {
    endSegment()
    val files = segments.toList()
    val ms = segMs
    segments.clear()
    segMs = 0
    worker.execute {
      try {
        val bytes = if (files.isEmpty()) null else merged(files)
        if (bytes == null || bytes.size < 200 || ms < 600) {
          promise.resolve(null)
        } else {
          promise.resolve(Arguments.createMap().apply {
            putString("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
            putDouble("ms", ms.toDouble())
          })
        }
      } catch (e: Exception) {
        promise.resolve(null)
      } finally {
        files.forEach { it.delete() }
      }
    }
  }

  // Strecken aneinanderhängen: AAC-Pakete nur umpacken (MediaExtractor → MediaMuxer)
  private fun merged(files: List<File>): ByteArray? {
    if (files.isEmpty()) return null
    if (files.size == 1) return files[0].readBytes()
    val out = File(ctx.cacheDir, "recm_${System.currentTimeMillis()}.m4a")
    val mux = android.media.MediaMuxer(out.absolutePath, android.media.MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
    try {
      var track = -1
      var offset = 0L
      val buf = java.nio.ByteBuffer.allocate(256 * 1024)
      val info = android.media.MediaCodec.BufferInfo()
      for (f in files) {
        val ex = android.media.MediaExtractor()
        try {
          ex.setDataSource(f.absolutePath)
          val ti = (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(android.media.MediaFormat.KEY_MIME)?.startsWith("audio/") == true } ?: continue
          ex.selectTrack(ti)
          val fmt = ex.getTrackFormat(ti)
          if (track < 0) {
            track = mux.addTrack(fmt)
            mux.start()
          }
          val rate = if (fmt.containsKey(android.media.MediaFormat.KEY_SAMPLE_RATE)) fmt.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE) else 22050
          val frameUs = 1024L * 1_000_000L / rate
          var last = -1L
          while (true) {
            val n = ex.readSampleData(buf, 0)
            if (n < 0) break
            last = ex.sampleTime
            info.set(0, n, offset + last, if (ex.sampleFlags and android.media.MediaExtractor.SAMPLE_FLAG_SYNC != 0) android.media.MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
            mux.writeSampleData(track, buf, info)
            ex.advance()
          }
          if (last >= 0) offset += last + frameUs
        } finally {
          ex.release()
        }
      }
      if (track < 0) return null
      mux.stop()
      return out.readBytes()
    } finally {
      try { mux.release() } catch (e: Exception) {}
      out.delete()
    }
  }

  @ReactMethod
  fun recordCancel(promise: Promise) {
    stopRecorder()
    promise.resolve(true)
  }

  // Bildschirm an lassen, solange aufgenommen wird (30.11., Nutzerbericht: ab 1:06 Stille bis kurz vor Schluss):
  //  geht der Bildschirm aus, liefert Android Apps im Hintergrund nur noch Stille, die Aufnahme läuft aber weiter.
  // 06.12.: dazu Vordergrund-Dienst (RecordService) – sonst wird es trotzdem stumm, sobald man selbst sperrt oder die App wechselt.
  private fun keepAwake(on: Boolean) {
    if (on) RecordService.start(ctx) else RecordService.stop(ctx)
    val a = ctx.currentActivity ?: return
    a.runOnUiThread {
      if (on) a.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else a.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  private fun stopRecorder() {
    try {
      recorder?.stop()
    } catch (e: Exception) {
    }
    recorder?.release()
    recorder = null
    recFile?.delete()
    recFile = null
    keepAwake(false)
    segments.forEach { it.delete() }
    segments.clear()
    segMs = 0
  }

  // ---------------------------------------------------------------- Abspielen (Sprachnachrichten)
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

  @ReactMethod
  fun play(data: String, id: String, promise: Promise) {
    worker.execute {
      try {
        stopPlayer()
        val bytes = Base64.decode(data, Base64.DEFAULT)
        val p = newPlayer(bytes, false)
        p.start()
        player = p
        playBytes = bytes
        playingId = id
        earStart()
        promise.resolve(p.duration.toDouble())
      } catch (e: Exception) {
        stopPlayer()
        promise.resolve(-1.0)
      }
    }
  }

  private fun newPlayer(bytes: ByteArray, ear: Boolean): MediaPlayer {
    val p = MediaPlayer()
    p.setAudioAttributes(AudioAttributes.Builder()
      .setUsage(if (ear) AudioAttributes.USAGE_VOICE_COMMUNICATION else AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
    p.setDataSource(MemSource(bytes))
    p.setOnCompletionListener { worker.execute { if (player === it) stopPlayer() } }
    p.prepare()
    return p
  }

  // Am Ohr (User 03.11.: „Sprachnachrichten sind beim Abhören immer laut“): Annäherungssensor wie bei Telefonaten –
  //  nah = leise über die Hörmuschel + Bildschirm aus, weg = wieder Lautsprecher. Mit Kopfhörern bleibt alles, wie es ist.
  private val audio by lazy { ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager }
  private val sensors by lazy { ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager }
  private var playBytes: ByteArray? = null
  private var nearEar = false
  private var earWake: PowerManager.WakeLock? = null
  private val earListener = object : SensorEventListener {
    override fun onSensorChanged(e: SensorEvent) {
      val near = e.values[0] < minOf(e.sensor.maximumRange, 5f)
      if (near != nearEar) worker.execute { reroute(near) }
    }
    override fun onAccuracyChanged(s: Sensor?, a: Int) {}
  }

  private fun headphones(): Boolean = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
    it.type in setOf(AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_USB_HEADSET) || (Build.VERSION.SDK_INT >= 31 && it.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
  }

  private fun earStart() {
    if (earWake != null || headphones()) return
    val s = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return
    sensors.registerListener(earListener, s, SensorManager.SENSOR_DELAY_NORMAL)
    val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    if (pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
      earWake = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "thalixcrypt:voice").apply { acquire(10 * 60 * 1000L) }
    }
  }

  private fun earStop() {
    sensors.unregisterListener(earListener)
    earWake?.let { if (it.isHeld) it.release() }
    earWake = null
    if (nearEar) setEarRoute(false)
    nearEar = false
  }

  @Suppress("DEPRECATION")
  private fun setEarRoute(ear: Boolean) {
    audio.mode = if (ear) AudioManager.MODE_IN_COMMUNICATION else AudioManager.MODE_NORMAL
    if (Build.VERSION.SDK_INT >= 31) {
      if (ear) audio.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }?.let { audio.setCommunicationDevice(it) }
      else audio.clearCommunicationDevice()
    } else {
      audio.isSpeakerphoneOn = false
    }
  }

  // Player mit passender Ausgabe neu aufbauen und kurz vor der alten Stelle weitermachen
  private fun reroute(near: Boolean) {
    val old = player ?: return
    val bytes = playBytes ?: return
    if (near == nearEar) return
    nearEar = near
    try {
      val pos = old.currentPosition
      val wasPlaying = old.isPlaying
      old.setOnCompletionListener(null)
      old.stop()
      old.release()
      setEarRoute(near)
      val p = newPlayer(bytes, near)
      p.seekTo(maxOf(0, pos - (if (near) 700 else 0)))
      if (wasPlaying) p.start()
      player = p
    } catch (e: Exception) {
      stopPlayer()
    }
  }

  @ReactMethod
  fun pause(promise: Promise) {
    try {
      val p = player
      if (p != null && p.isPlaying) p.pause() else p?.start()
    } catch (e: Exception) {
    }
    promise.resolve(true)
  }

  // Vorspulen (12.11.): an Stelle ms springen, Abspielen/Pause bleibt wie es ist
  @ReactMethod
  fun seek(ms: Double, promise: Promise) {
    worker.execute {
      try {
        val p = player
        if (p != null) {
          val to = ms.toLong().coerceIn(0L, maxOf(0L, p.duration.toLong() - 50))
          if (Build.VERSION.SDK_INT >= 26) p.seekTo(to, MediaPlayer.SEEK_CLOSEST) else p.seekTo(to.toInt())
        }
      } catch (e: Exception) {
      }
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun stopPlay(promise: Promise) {
    stopPlayer()
    promise.resolve(true)
  }

  @ReactMethod
  fun playStatus(promise: Promise) {
    val p = player
    promise.resolve(Arguments.createMap().apply {
      putString("id", playingId)
      try {
        putDouble("pos", (p?.currentPosition ?: 0).toDouble())
        putDouble("dur", (p?.duration ?: 0).toDouble())
        putBoolean("playing", p?.isPlaying ?: false)
      } catch (e: Exception) {
        putDouble("pos", 0.0)
        putDouble("dur", 0.0)
        putBoolean("playing", false)
      }
    })
  }

  private fun stopPlayer() {
    try {
      player?.stop()
    } catch (e: Exception) {
    }
    player?.release()
    player = null
    playBytes = null
    playingId = null
    earStop()
  }

  // ---------------------------------------------------------------- Dateien + Videos auswählen
  // name: Nachrichten-Kennung – unter diesem Namen landet eine GROSSE Datei gleich verschlüsselt in files/media
  @ReactMethod
  fun pickFile(name: String, promise: Promise) {
    val a = ctx.currentActivity
    if (a == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    bigName = name.takeIf { validName.matches(it) }
    a.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
    }, reqFile)
  }

  @ReactMethod
  fun pickVideo(name: String, promise: Promise) {
    val a = ctx.currentActivity
    if (a == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    bigName = name.takeIf { validName.matches(it) }
    val intent = if (Build.VERSION.SDK_INT >= 33) {
      Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "video/*" }
    } else {
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "video/*"
      }
    }
    a.startActivityForResult(intent, reqVideo)
  }

  // ---------------------------------------------------------------- mehrere Videos (0.124, User 07.11.)
  // Auswahl kommt sofort zurück ({status, jobs}), vorbereitet (verschlüsselt) wird danach nacheinander im Hintergrund.
  // Stand per videoJob abfragen, videoJobEnd räumt auf bzw. bricht ab. Android verkleinert Videos (wie bisher) nicht.
  private class VideoJob(val name: String, val uri: Uri) {
    @Volatile var stage = "wait"
    @Volatile var pct = 0.0
    @Volatile var thumb: String? = null
    @Volatile var result: HashMap<String, Any?>? = null
    @Volatile var cancelled = false
  }
  private class Cancelled : Exception()
  private val jobs = ConcurrentHashMap<String, VideoJob>()
  private val jobWorker = Executors.newSingleThreadExecutor()

  @ReactMethod
  fun pickVideos(names: com.facebook.react.bridge.ReadableArray, promise: Promise) {
    val a = ctx.currentActivity
    val ok = (0 until names.size()).mapNotNull { names.getString(it) }.filter { validName.matches(it) }.take(10)
    if (a == null || pending != null || ok.isEmpty()) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    multiNames = ok
    val intent = if (Build.VERSION.SDK_INT >= 33) {
      Intent(MediaStore.ACTION_PICK_IMAGES).apply {
        type = "video/*"
        if (ok.size > 1) putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(ok.size, MediaStore.getPickImagesMaxLimit()))
      }
    } else {
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "video/*"
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, ok.size > 1)
      }
    }
    a.startActivityForResult(intent, reqVideos)
  }

  private fun pickedMany(p: Promise, resultCode: Int, data: Intent?) {
    val names = multiNames ?: emptyList()
    multiNames = null
    val uris = mutableListOf<Uri>()
    if (resultCode == Activity.RESULT_OK && data != null) {
      val clip = data.clipData
      if (clip != null) {
        for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { uris.add(it) }
      } else {
        data.data?.let { uris.add(it) }
      }
    }
    if (uris.isEmpty()) {
      p.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    val used = Arguments.createArray()
    uris.take(names.size).forEachIndexed { i, u ->
      val j = VideoJob(names[i], u)
      jobs[j.name] = j
      used.pushString(j.name)
      jobWorker.execute { runJob(j) }
    }
    p.resolve(Arguments.createMap().apply {
      putString("status", "ok")
      putArray("jobs", used)
    })
  }

  private fun runJob(j: VideoJob) {
    if (j.cancelled) {
      jobs.remove(j.name)
      return
    }
    j.stage = "prep"
    try {
      val t = Arguments.createMap()
      videoInfo(j.uri, t)
      if (t.hasKey("thumb")) j.thumb = t.getString("thumb")
      val r = readPicked(j.uri, j.name, true) { v ->
        if (j.cancelled) throw Cancelled()
        j.pct = v
      }
      val st = r.getString("status")
      j.result = if (st == "ok") (r as com.facebook.react.bridge.ReadableNativeMap).toHashMap() else null
      j.stage = if (st == "ok") "done" else if (st == "toolarge") "toolarge" else "fail"
    } catch (e: SealedFile.TooLarge) {
      j.stage = "toolarge"
    } catch (e: Exception) {
      j.stage = if (j.cancelled) "gone" else "fail"
    }
    j.pct = 1.0
    if (j.stage != "done") File(mediaDir(), j.name).delete()
    if (j.cancelled) jobs.remove(j.name)
  }

  @ReactMethod
  fun videoJob(name: String, promise: Promise) {
    val j = jobs[name]
    if (j == null) {
      promise.resolve(Arguments.createMap().apply {
        putString("stage", "gone")
        putDouble("pct", 0.0)
      })
      return
    }
    promise.resolve(Arguments.createMap().apply {
      putString("stage", j.stage)
      putDouble("pct", j.pct)
      j.thumb?.let { putString("thumb", it) }
      j.result?.let { putMap("result", Arguments.makeNativeMap(it)) }
    })
  }

  // fertig abgeholt oder abgebrochen
  @ReactMethod
  fun videoJobEnd(name: String) {
    val j = jobs[name] ?: return
    when (j.stage) {
      "wait" -> {
        j.cancelled = true // runJob räumt beim Start auf
      }
      "prep" -> j.cancelled = true
      else -> {
        if (j.stage != "done") File(mediaDir(), name).delete()
        jobs.remove(name)
      }
    }
  }

  // Speichern unter (Datei aus einem Chat)
  @ReactMethod
  fun saveFile(data: String, name: String, mime: String, promise: Promise) {
    val a = ctx.currentActivity
    if (a == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    saveData = Base64.decode(data, Base64.DEFAULT)
    a.startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mime.ifBlank { "application/octet-stream" }
      putExtra(Intent.EXTRA_TITLE, name.take(120))
    }, reqSave)
  }

  @ReactMethod
  fun playVideo(data: String, canSave: Boolean, mime: String, promise: Promise) {
    val a = ctx.currentActivity
    if (a == null) {
      promise.resolve(false)
      return
    }
    worker.execute {
      VideoPlayerActivity.pendingBytes = Base64.decode(data, Base64.DEFAULT)
      VideoPlayerActivity.pendingCanSave = canSave
      VideoPlayerActivity.pendingMime = if (mime.startsWith("video/")) mime else "video/mp4"
      a.runOnUiThread { a.startActivity(Intent(a, VideoPlayerActivity::class.java)) }
      promise.resolve(true)
    }
  }

  // ---------------------------------------------------------------- große Dateien (0.56)
  private fun conn(url: String, token: String, method: String): HttpURLConnection =
    (URL(url).openConnection() as HttpURLConnection).apply {
      com.cipher.net.ServerTrust.apply(this) // eigener Server (30.11.)
      requestMethod = method
      connectTimeout = 15_000
      readTimeout = 120_000
      setRequestProperty("Authorization", "Bearer $token")
    }

  // → {status: HTTP-Code (0 = kein Netz, -2 = Datei fehlt), body}
  @ReactMethod
  fun uploadBig(name: String, url: String, token: String, promise: Promise) {
    net.execute {
      val map = Arguments.createMap()
      val f = File(mediaDir(), name)
      if (!validName.matches(name) || !f.exists()) {
        map.putInt("status", -2)
        promise.resolve(map)
        return@execute
      }
      try {
        val total = f.length()
        val c = conn(url, token, "POST")
        c.doOutput = true
        c.setFixedLengthStreamingMode(total)
        c.setRequestProperty("Content-Type", "application/octet-stream")
        progress[name] = 0.0
        c.outputStream.use { o ->
          f.inputStream().use { i ->
            val buf = ByteArray(64 * 1024)
            var sent = 0L
            while (true) {
              val n = i.read(buf)
              if (n < 0) break
              o.write(buf, 0, n)
              sent += n
              progress[name] = sent.toDouble() / total
            }
          }
        }
        val code = c.responseCode
        val body = (if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        c.disconnect()
        map.putInt("status", code)
        map.putString("body", body.take(2000))
      } catch (e: IOException) {
        map.putInt("status", 0)
      } finally {
        progress.remove(name)
      }
      promise.resolve(map)
    }
  }

  // Abholen + vollständig prüfen. → HTTP-Code (200 = da und echt), 0 = kein Netz, -1 = falscher Schlüssel/verändert
  @ReactMethod
  fun downloadBig(name: String, url: String, token: String, key: String, promise: Promise) {
    net.execute {
      if (!validName.matches(name)) {
        promise.resolve(-1)
        return@execute
      }
      val f = File(mediaDir(), name)
      val part = File(mediaDir(), "$name.part")
      try {
        val c = conn(url, token, "GET")
        val code = c.responseCode
        if (code != 200) {
          c.disconnect()
          promise.resolve(code)
          return@execute
        }
        val total = c.contentLengthLong
        if (total > BIG_MAX + 2 * 1024 * 1024) {
          c.disconnect()
          promise.resolve(-1)
          return@execute
        }
        progress[name] = 0.0
        c.inputStream.use { i ->
          part.outputStream().use { o ->
            val buf = ByteArray(64 * 1024)
            var got = 0L
            while (true) {
              val n = i.read(buf)
              if (n < 0) break
              got += n
              if (got > BIG_MAX + 2 * 1024 * 1024) {
                throw java.io.IOException("zu groß") // 0.140: auch ohne Längenangabe nie mehr als erlaubt auf die Platte
              }
              o.write(buf, 0, n)
              if (total > 0) progress[name] = got.toDouble() / total
            }
          }
        }
        c.disconnect()
        if (!SealedFile.verify(part, Base64.decode(key, Base64.DEFAULT))) {
          part.delete()
          promise.resolve(-1)
          return@execute
        }
        f.delete()
        promise.resolve(if (part.renameTo(f)) 200 else 0)
      } catch (e: IOException) {
        part.delete()
        promise.resolve(0)
      } finally {
        progress.remove(name)
      }
    }
  }

  // 0..1 während Hoch-/Herunterladen, sonst -1
  @ReactMethod
  fun transferProgress(name: String, promise: Promise) {
    promise.resolve(progress[name] ?: -1.0)
  }

  // Weiterleiten: verschlüsselte Datei unter neuem Namen kopieren
  @ReactMethod
  fun copyMedia(from: String, to: String, promise: Promise) {
    worker.execute {
      try {
        if (!validName.matches(from) || !validName.matches(to)) throw IllegalArgumentException()
        val tmp = File(mediaDir(), "$to.tmp")
        File(mediaDir(), from).copyTo(tmp, overwrite = true)
        promise.resolve(tmp.renameTo(File(mediaDir(), to)))
      } catch (e: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun playVideoFile(name: String, key: String, canSave: Boolean, mime: String, promise: Promise) {
    val a = ctx.currentActivity
    val f = File(mediaDir(), name)
    if (a == null || !validName.matches(name) || !f.exists()) {
      promise.resolve(false)
      return
    }
    VideoPlayerActivity.pendingFile = f
    VideoPlayerActivity.pendingKey = Base64.decode(key, Base64.DEFAULT)
    VideoPlayerActivity.pendingCanSave = canSave
    VideoPlayerActivity.pendingMime = if (mime.startsWith("video/")) mime else "video/mp4"
    a.runOnUiThread { a.startActivity(Intent(a, VideoPlayerActivity::class.java)) }
    promise.resolve(true)
  }

  // Speichern unter – entschlüsselt Stück für Stück direkt in die gewählte Datei
  @ReactMethod
  fun saveBigFile(name: String, key: String, title: String, mime: String, promise: Promise) {
    val a = ctx.currentActivity
    val f = File(mediaDir(), name)
    if (a == null || pending != null || !validName.matches(name) || !f.exists()) {
      promise.resolve(false)
      return
    }
    pending = promise
    saveSealed = Pair(f, Base64.decode(key, Base64.DEFAULT))
    a.startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = mime.ifBlank { "application/octet-stream" }
      putExtra(Intent.EXTRA_TITLE, title.take(120))
    }, reqSave)
  }

  private fun info(uri: Uri): Pair<String, Long> {
    var name = "Datei"
    var size = -1L
    ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        val ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        val si = c.getColumnIndex(OpenableColumns.SIZE)
        if (ni >= 0) name = c.getString(ni) ?: name
        if (si >= 0 && !c.isNull(si)) size = c.getLong(si)
      }
    }
    return Pair(name, size)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != reqFile && requestCode != reqVideo && requestCode != reqVideos && requestCode != reqSave) {
      return
    }
    val p = pending ?: return
    pending = null
    if (requestCode == reqVideos) {
      pickedMany(p, resultCode, data)
      return
    }
    val uri = data?.data
    if (requestCode == reqSave) {
      val bytes = saveData
      val sealed = saveSealed
      saveData = null
      saveSealed = null
      if (resultCode != Activity.RESULT_OK || uri == null || (bytes == null && sealed == null)) {
        p.resolve(false)
        return
      }
      worker.execute {
        try {
          ctx.contentResolver.openOutputStream(uri)?.use { o ->
            if (bytes != null) o.write(bytes) else SealedFile.Reader(sealed!!.first, sealed.second).use { it.writeAll(o) }
          }
          p.resolve(true)
        } catch (e: Exception) {
          p.resolve(false)
        }
      }
      return
    }
    if (resultCode != Activity.RESULT_OK || uri == null) {
      p.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    val big = bigName
    bigName = null
    worker.execute {
      try {
        p.resolve(readPicked(uri, big, requestCode == reqVideo))
      } catch (e: SealedFile.TooLarge) {
        p.resolve(Arguments.createMap().apply { putString("status", "toolarge") })
      } catch (e: Exception) {
        p.reject("media", "Datei konnte nicht gelesen werden")
      }
    }
  }

  // Ausgewählte oder geteilte Datei lesen (0.81 aus onActivityResult herausgelöst – auch fürs Teilen an thalixcrypt):
  // bis 4,4 MB direkt als Base64, darüber (bis 100 MB) gleich verschlüsselt in Stücken unter files/media/<big>
  private fun readPicked(uri: Uri, big: String?, video: Boolean, onProgress: ((Double) -> Unit)? = null): com.facebook.react.bridge.WritableMap {
    val (name, size) = info(uri)
    val mime = ctx.contentResolver.getType(uri) ?: "application/octet-stream"
    if (size > BIG_MAX || (size > MAX_BYTES && big == null)) {
      return Arguments.createMap().apply { putString("status", "toolarge") }
    }
    val sealBig = {
      val key = SealedFile.newKey()
      val plain = ctx.contentResolver.openInputStream(uri)!!.use { SealedFile.seal(it, File(mediaDir(), big!!), key, BIG_MAX) { n -> onProgress?.invoke(if (size > 0) minOf(1.0, n.toDouble() / size) else 0.0) } }
      val map = Arguments.createMap().apply {
        putString("status", "ok")
        putBoolean("big", true)
        putString("key", Base64.encodeToString(key, Base64.NO_WRAP))
        putString("name", name)
        putString("mime", mime)
        putDouble("size", plain.toDouble())
      }
      if (video) videoInfo(uri, map)
      map
    }
    if (size > MAX_BYTES) {
      return sealBig()
    }
    val buf = ByteArrayOutputStream()
    ctx.contentResolver.openInputStream(uri)?.use { input ->
      val chunk = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(chunk)
        if (n < 0) break
        buf.write(chunk, 0, n)
        if (buf.size() > MAX_BYTES) break
      }
    }
    if (buf.size() > MAX_BYTES) {
      // Größe war unbekannt: doch groß
      return if (big != null) sealBig() else Arguments.createMap().apply { putString("status", "toolarge") }
    }
    val bytes = buf.toByteArray()
    val map = Arguments.createMap().apply {
      putString("status", "ok")
      putString("data", Base64.encodeToString(bytes, Base64.NO_WRAP))
      putString("name", name)
      putString("mime", mime)
      putDouble("size", bytes.size.toDouble())
    }
    if (video) videoInfo(uri, map)
    return map
  }

  // ---------------------------------------------------------------- Teilen an thalixcrypt (0.81, User 23.10.)
  // MainActivity legt Geteiltes in ShareInbox ab; die App holt es nach der Chat-Auswahl Stück für Stück ab.
  @ReactMethod
  fun getShare(promise: Promise) {
    val s = com.cipher.ShareInbox.current
    if (s == null) {
      promise.resolve(null)
      return
    }
    worker.execute {
      val items = Arguments.createArray()
      s.uris.forEachIndexed { i, u ->
        val mime = try { ctx.contentResolver.getType(u) } catch (e: Exception) { null } ?: s.mime ?: "application/octet-stream"
        val (name, size) = try { info(u) } catch (e: Exception) { Pair("Datei", -1L) }
        items.pushMap(Arguments.createMap().apply {
          putInt("index", i)
          putString("mime", mime)
          putString("name", name)
          putDouble("size", size.toDouble())
        })
      }
      promise.resolve(Arguments.createMap().apply {
        putString("id", s.id)
        putString("text", s.text)
        putArray("items", items)
      })
    }
  }

  @ReactMethod
  fun clearShare() {
    com.cipher.ShareInbox.current = null
  }

  // Geteiltes Bild: verkleinert, ohne Metadaten (wie jedes Foto)
  @ReactMethod
  fun shareImage(index: Int, side: Int, promise: Promise) {
    val u = com.cipher.ShareInbox.current?.uris?.getOrNull(index)
    if (u == null) {
      promise.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    worker.execute {
      try {
        val r = com.cipher.photo.PhotoTools.shrink(ctx, u, side.coerceIn(128, com.cipher.photo.PhotoTools.MAX_SIDE))
        promise.resolve(Arguments.createMap().apply {
          putString("status", "ok")
          putString("data", Base64.encodeToString(r.jpeg, Base64.NO_WRAP))
          putInt("width", r.width)
          putInt("height", r.height)
        })
      } catch (e: Exception) {
        promise.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      }
    }
  }

  // Geteilte Datei/Video: wie über das „+“-Menü ausgewählt
  @ReactMethod
  fun shareFile(index: Int, name: String, video: Boolean, promise: Promise) {
    val u = com.cipher.ShareInbox.current?.uris?.getOrNull(index)
    if (u == null) {
      promise.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    worker.execute {
      try {
        promise.resolve(readPicked(u, name.takeIf { validName.matches(it) }, video))
      } catch (e: SealedFile.TooLarge) {
        promise.resolve(Arguments.createMap().apply { putString("status", "toolarge") })
      } catch (e: Exception) {
        promise.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      }
    }
  }

  // Dauer, Größe und kleines Vorschaubild eines Videos (ohne Metadaten neu erzeugt)
  private fun videoInfo(uri: Uri, map: com.facebook.react.bridge.WritableMap) {
    val r = MediaMetadataRetriever()
    try {
      r.setDataSource(ctx, uri)
      map.putDouble("ms", (r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull() ?: 0.0))
      var w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      var h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      val rot = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      if (rot == 90 || rot == 270) {
        val t = w
        w = h
        h = t
      }
      map.putInt("width", w)
      map.putInt("height", h)
      // kleines Vorschaubild (ohne Metadaten neu erzeugt)
      r.getFrameAtTime(0)?.let { frame ->
        val side = 240.0 / maxOf(frame.width, frame.height)
        val small = Bitmap.createScaledBitmap(frame, maxOf(1, (frame.width * side).toInt()), maxOf(1, (frame.height * side).toInt()), true)
        val out = ByteArrayOutputStream()
        small.compress(Bitmap.CompressFormat.JPEG, 60, out)
        map.putString("thumb", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
        if (small !== frame) small.recycle()
        frame.recycle()
      }
    } catch (e: Exception) {
    } finally {
      r.release()
    }
  }

  override fun onNewIntent(intent: Intent) {}

  override fun invalidate() {
    stopRecorder()
    stopPlayer()
    super.invalidate()
  }
}
