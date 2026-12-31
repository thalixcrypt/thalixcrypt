// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.photo

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.util.concurrent.Executors

// Fotos (0.30) – Verbindung zur App (JavaScript, src/lib/photo.ts):
//  pick() / capture() → {status: "ok", data (JPEG Base64, verkleinert, ohne Metadaten), width, height} · "cancel" · "denied"
//  saveToGallery(data) → speichert ein JPEG in Bilder/thalixcrypt (nur offener Bereich, entscheidet die App)
//  writeMedia/readMedia/deleteMedia/listMedia/wipeMedia → privater Ordner der App für die VERSCHLÜSSELTEN Fotos
class PhotoModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {
  private var pending: Promise? = null
  private var maxSide = PhotoTools.MAX_SIDE // Profilbild (0.37): kleiner
  private val reqPick = 4901
  private val reqCapture = 4902
  private val reqPickMany = 4903
  private val worker = Executors.newSingleThreadExecutor()
  private val validName = Regex("^[A-Za-z0-9_-]{6,64}$")

  init {
    ctx.addActivityEventListener(this)
    // kopierte Bilder vom letzten Mal (älter als 10 Minuten) wegräumen
    worker.execute {
      File(ctx.cacheDir, "clip").listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 10 * 60_000L) it.delete() }
      // Prüfung 25.12.: unverschlüsselte Kamera-Fotos, die ein Absturz/leerer Akku vor dem Verkleinern liegen ließ
      File(ctx.cacheDir, "capture").listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 2 * 60_000L) it.delete() }
    }
  }

  override fun getName() = "Photo"

  // Woher kommt die App? (27.10.) „play“ = Google Play (de.thalixcrypt.app) → keine eigenen Update-Hinweise, sonst „web“
  override fun getConstants(): Map<String, Any> = mapOf("store" to if (ctx.packageName == "de.thalixcrypt.app") "play" else "web")

  private fun mediaDir() = File(ctx.filesDir, "media").apply { mkdirs() }

  // Screenshot-Sperre im Geheimen Bereich (01.11., User: „Kopieren ja, Screenshots nicht“) – auch kein Bild in der App-Übersicht
  @ReactMethod
  fun setSecure(on: Boolean) {
    val activity = ctx.currentActivity ?: return
    activity.runOnUiThread {
      if (on) {
        activity.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }

  // Schalter „Vorschau beim App-Wechsel verdecken“ (0.132): kein Vorschaubild in der App-Übersicht, Screenshots bleiben
  // erlaubt. Erst ab Android 13 möglich (davor bleibt nur FLAG_SECURE, das wäre zugleich eine Screenshot-Sperre).
  @ReactMethod
  fun setCoverAll(on: Boolean) {
    val activity = ctx.currentActivity ?: return
    if (android.os.Build.VERSION.SDK_INT >= 33) {
      activity.runOnUiThread { activity.setRecentsScreenshotEnabled(!on) }
    }
  }

  @ReactMethod
  fun pick(side: Int, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    maxSide = side.coerceIn(128, PhotoTools.MAX_SIDE)
    // Android-Bildauswahl (ab Android 13 ohne Zugriff auf die ganze Galerie), sonst Datei-Auswahl
    val intent = if (Build.VERSION.SDK_INT >= 33) {
      Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "image/*" }
    } else {
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "image/*"
      }
    }
    activity.startActivityForResult(intent, reqPick)
  }

  // Mehrere Fotos auf einmal (0.82, User 23.10.): bis max Stück, jedes verkleinert ohne Metadaten
  @ReactMethod
  fun pickMany(side: Int, max: Int, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    maxSide = side.coerceIn(128, PhotoTools.MAX_SIDE)
    val n = max.coerceIn(2, 10)
    val intent = if (Build.VERSION.SDK_INT >= 33) {
      Intent(MediaStore.ACTION_PICK_IMAGES).apply {
        type = "image/*"
        putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(n, MediaStore.getPickImagesMaxLimit()))
      }
    } else {
      Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = "image/*"
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
      }
    }
    activity.startActivityForResult(intent, reqPickMany)
  }

  @ReactMethod
  fun capture(side: Int, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    maxSide = side.coerceIn(128, PhotoTools.MAX_SIDE)
    activity.startActivityForResult(Intent(activity, PhotoCaptureActivity::class.java), reqCapture)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != reqPick && requestCode != reqCapture && requestCode != reqPickMany) {
      return
    }
    val p = pending ?: return
    pending = null
    if (requestCode == reqPickMany) {
      val uris = mutableListOf<Uri>()
      data?.clipData?.let { c -> for (i in 0 until c.itemCount) c.getItemAt(i).uri?.let { uris.add(it) } }
      if (uris.isEmpty()) data?.data?.let { uris.add(it) }
      if (resultCode != Activity.RESULT_OK || uris.isEmpty()) {
        p.resolve(Arguments.createMap().apply { putString("status", "cancel") })
        return
      }
      worker.execute {
        val items = Arguments.createArray()
        for (u in uris.take(10)) {
          try {
            val r = PhotoTools.shrink(ctx, u, maxSide)
            items.pushMap(Arguments.createMap().apply {
              putString("data", Base64.encodeToString(r.jpeg, Base64.NO_WRAP))
              putInt("width", r.width)
              putInt("height", r.height)
            })
          } catch (e: Exception) {
            // unlesbares Bild überspringen
          }
        }
        p.resolve(Arguments.createMap().apply {
          putString("status", if (items.size() > 0) "ok" else "cancel")
          putArray("items", items)
        })
      }
      return
    }
    if (resultCode == PhotoCaptureActivity.RESULT_DENIED) {
      p.resolve(Arguments.createMap().apply { putString("status", "denied") })
      return
    }
    val tmp = if (requestCode == reqCapture) data?.getStringExtra(PhotoCaptureActivity.EXTRA_PATH)?.let { File(it) } else null
    val uri: Uri? = if (requestCode == reqPick) data?.data else tmp?.let { Uri.fromFile(it) }
    if (resultCode != Activity.RESULT_OK || uri == null) {
      tmp?.delete()
      p.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    worker.execute {
      try {
        val r = PhotoTools.shrink(ctx, uri, maxSide)
        p.resolve(Arguments.createMap().apply {
          putString("status", "ok")
          putString("data", Base64.encodeToString(r.jpeg, Base64.NO_WRAP))
          putInt("width", r.width)
          putInt("height", r.height)
        })
      } catch (e: Exception) {
        p.reject("photo", "Foto konnte nicht gelesen werden")
      } finally {
        tmp?.delete() // aufgenommenes Original sofort wieder weg
      }
    }
  }

  override fun onNewIntent(intent: Intent) {}

  // Optik gewechselt (0.78): App-Oberfläche neu laden, damit jede Seite die neuen Farben hat
  @ReactMethod
  fun reloadApp() {
    // echter Neustart statt reactHost.reload (19.12.): nach reload blieben Text-Änderungen liegen
    com.cipher.RestartActivity.restart(ctx)
  }

  // Bild aus der Zwischenablage (0.74, Tester 21.10.): nur auf Knopfdruck im „+“-Menü. clipboardHasImage schaut nur
  // auf die Art des Inhalts (kein Lesen), clipboardImage liest das Bild und verkleinert es wie jedes Foto (ohne Metadaten).
  private fun clipUri(): Uri? {
    val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
    val clip = cm.primaryClip ?: return null
    for (i in 0 until clip.itemCount) {
      val u = clip.getItemAt(i).uri ?: continue
      val type = ctx.contentResolver.getType(u) ?: clip.description?.let { d -> (0 until d.mimeTypeCount).map { d.getMimeType(it) }.firstOrNull { it.startsWith("image/") } }
      if (type != null && type.startsWith("image/")) {
        return u
      }
    }
    return null
  }

  // Bild ins Textfeld einfügen (27.10., User): solange der Chat ein Bild erwartet (waitPaste), nimmt das Eingabefeld
  // eingefügte Bilder an (lange drücken → Einfügen, auch Bilder aus der Tastatur) und gibt sie an die App weiter –
  // verkleinert und ohne Metadaten wie jedes Foto. Text wird weiter normal eingefügt.
  private var pasteWaiter: Promise? = null
  private var pasteSide = PhotoTools.MAX_SIDE
  private val pasteListener = androidx.core.view.OnReceiveContentListener { _, payload ->
    val waiter = pasteWaiter
    if (waiter == null) {
      payload
    } else {
      val split = payload.partition { it.uri != null }
      val images = split.first
      if (images == null) {
        payload
      } else {
        val uri = images.clip.getItemAt(0).uri
        pasteWaiter = null
        worker.execute {
          try {
            val r = PhotoTools.shrink(ctx, uri, pasteSide)
            waiter.resolve(Arguments.createMap().apply {
              putString("status", "ok")
              putString("data", Base64.encodeToString(r.jpeg, Base64.NO_WRAP))
              putInt("width", r.width)
              putInt("height", r.height)
            })
          } catch (e: Exception) {
            waiter.resolve(Arguments.createMap().apply { putString("status", "cancel") })
          }
        }
        split.second
      }
    }
  }

  @ReactMethod
  fun waitPaste(tag: Int, side: Int, promise: Promise) {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      pasteWaiter?.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      pasteWaiter = promise
      pasteSide = side.coerceIn(128, PhotoTools.MAX_SIDE)
      try {
        val view = com.facebook.react.uimanager.UIManagerHelper.getUIManagerForReactTag(ctx, tag)?.resolveView(tag)
        if (view is android.widget.EditText) {
          androidx.core.view.ViewCompat.setOnReceiveContentListener(view, arrayOf("image/*"), pasteListener)
        }
      } catch (e: Exception) {}
    }
  }

  // „Teil kopieren“ (24.11.): ganzen Text markieren UND die Griffe zeigen – eine Auswahl per JS (selection) markiert nur,
  // Android zeigt die Griffe sonst erst nach eigenem langem Drücken. „Alles auswählen“ des Textfelds startet den Auswahlmodus.
  @ReactMethod
  fun selectWithHandles(tag: Int) {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      try {
        val view = com.facebook.react.uimanager.UIManagerHelper.getUIManagerForReactTag(ctx, tag)?.resolveView(tag)
        if (view is android.widget.EditText && view.text.isNotEmpty()) {
          view.requestFocus()
          // langes Drücken aufs erste Wort nachstellen → Android startet den Auswahlmodus mit Griffen,
          // danach die Auswahl auf den ganzen Text ziehen (Griffe wandern mit an Anfang und Ende)
          val x = view.totalPaddingLeft + 4f
          val y = view.totalPaddingTop + view.lineHeight / 2f
          val t0 = android.os.SystemClock.uptimeMillis()
          // Griffe gibt es nur bei Fingern – ohne Quelle „Bildschirm“ hält Android es für eine Maus
          val ev = { t1: Long, a: Int -> android.view.MotionEvent.obtain(t0, t1, a, x, y, 0).apply { source = android.view.InputDevice.SOURCE_TOUCHSCREEN } }
          view.dispatchTouchEvent(ev(t0, android.view.MotionEvent.ACTION_DOWN))
          view.postDelayed({
            view.dispatchTouchEvent(ev(android.os.SystemClock.uptimeMillis(), android.view.MotionEvent.ACTION_UP))
            view.postDelayed({ view.setSelection(0, view.text.length) }, 80)
          }, android.view.ViewConfiguration.getLongPressTimeout().toLong() + 120)
        }
      } catch (e: Exception) {}
    }
  }

  @ReactMethod
  fun stopPaste() {
    com.facebook.react.bridge.UiThreadUtil.runOnUiThread {
      pasteWaiter?.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      pasteWaiter = null
    }
  }

  // Bild kopieren (0.81, User 23.10.): entschlüsseltes JPEG (ohne Metadaten) als Datei im Cache-Ordner clip/ ablegen und
  // per FileProvider in die Zwischenablage. Immer nur EIN kopiertes Bild – das vorige wird gelöscht.
  @ReactMethod
  fun copyImage(data: String, promise: Promise) {
    worker.execute {
      try {
        val dir = java.io.File(ctx.cacheDir, "clip").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val f = java.io.File(dir, "thalixcrypt_${System.currentTimeMillis()}.jpg")
        f.writeBytes(Base64.decode(data, Base64.DEFAULT))
        // nach 10 Minuten wieder weg (Sicherheitsprüfung 16.11.): das Bild liegt unverschlüsselt im Cache
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ worker.execute { f.delete() } }, 10 * 60_000L)
        val uri = androidx.core.content.FileProvider.getUriForFile(ctx, ctx.packageName + ".clip", f)
        val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
        val clip = android.content.ClipData.newUri(ctx.contentResolver, "thalixcrypt", uri)
        android.os.Handler(android.os.Looper.getMainLooper()).post {
          try {
            cm.setPrimaryClip(clip)
            promise.resolve(true)
          } catch (e: Exception) {
            promise.resolve(false)
          }
        }
      } catch (e: Exception) {
        promise.resolve(false)
      }
    }
  }

  // Kennung des Zwischenablage-Inhalts (0.82): Zeitpunkt des Kopierens (Android 8+) – siehe iOS changeCount
  @ReactMethod
  fun clipboardStamp(promise: Promise) {
    val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
    val d = cm.primaryClipDescription
    promise.resolve(if (d == null) "" else if (Build.VERSION.SDK_INT >= 26) d.timestamp.toString() else d.label?.toString() ?: "")
  }

  // 16.11. (User, Android: Leiste „Kopiertes Bild senden“ bei jedem Öffnen): Alter des Kopiervorgangs laut System
  // (-1 = unbekannt) + ob das Bild aus thalixcrypt selbst stammt (copyImage, Kennzeichen „thalixcrypt“).
  // Nur die Beschreibung lesen – getPrimaryClip würde ab Android 12 „App hat eingefügt“ melden.
  @ReactMethod
  fun clipboardMeta(promise: Promise) {
    val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
    val d = cm.primaryClipDescription
    val ts = if (d != null && Build.VERSION.SDK_INT >= 26) d.timestamp else 0L
    // Zeitstempel ist Uhrzeit (System.currentTimeMillis); sehr kleine Werte = seit Gerätestart
    val age = when {
      ts <= 0L -> -1.0
      ts > 1_000_000_000_000L -> (System.currentTimeMillis() - ts).toDouble()
      else -> (android.os.SystemClock.elapsedRealtime() - ts).toDouble()
    }
    promise.resolve(Arguments.createMap().apply {
      putDouble("age", age)
      putBoolean("own", d?.label?.toString() == "thalixcrypt")
      // 24.11. (Nutzer, Galaxy S10+: Leiste kam trotz 0.132 bei jedem Chat): Merkmal ohne Zeitstempel (Bezeichnung +
      // Dateiarten) – manche Tastaturen legen das Bild bei jedem Öffnen neu ab, dann ist der Zeitstempel jedes Mal neu
      putString("sig", if (d == null) "" else (d.label?.toString() ?: "") + "#" + (0 until d.mimeTypeCount).joinToString(",") { d.getMimeType(it) })
    })
  }

  @ReactMethod
  fun clipboardHasImage(promise: Promise) {
    val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
    val d = cm.primaryClipDescription
    promise.resolve(d != null && (0 until d.mimeTypeCount).any { d.getMimeType(it).startsWith("image/") })
  }

  @ReactMethod
  fun clipboardImage(side: Int, promise: Promise) {
    val uri = try { clipUri() } catch (e: Exception) { null }
    if (uri == null) {
      promise.resolve(Arguments.createMap().apply { putString("status", "cancel") })
      return
    }
    worker.execute {
      try {
        val r = PhotoTools.shrink(ctx, uri, side.coerceIn(128, PhotoTools.MAX_SIDE))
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

  // Profilbild zuschneiden (0.41): quadratischer Ausschnitt (x, y, Kantenlänge in Bildpunkten des JPEG) → out×out JPEG.
  // Neu erzeugt aus den reinen Bildpunkten → keine Metadaten.
  @ReactMethod
  fun crop(data: String, x: Double, y: Double, size: Double, out: Int, promise: Promise) {
    worker.execute {
      try {
        val bytes = Base64.decode(data, Base64.DEFAULT)
        val src = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
          ?: throw IllegalArgumentException("kein Bild")
        val side = size.toInt().coerceIn(1, minOf(src.width, src.height))
        val left = x.toInt().coerceIn(0, src.width - side)
        val top = y.toInt().coerceIn(0, src.height - side)
        val part = android.graphics.Bitmap.createBitmap(src, left, top, side, side)
        val target = out.coerceIn(64, 1024)
        val scaled = android.graphics.Bitmap.createScaledBitmap(part, target, target, true)
        val buf = java.io.ByteArrayOutputStream()
        scaled.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, buf)
        if (scaled !== part) scaled.recycle()
        if (part !== src) part.recycle()
        src.recycle()
        promise.resolve(Base64.encodeToString(buf.toByteArray(), Base64.NO_WRAP))
      } catch (e: Exception) {
        promise.reject("crop", "Zuschneiden fehlgeschlagen")
      }
    }
  }

  @ReactMethod
  fun saveToGallery(data: String, promise: Promise) {
    worker.execute {
      try {
        if (Build.VERSION.SDK_INT < 29) {
          promise.reject("old", "Speichern geht erst ab Android 10")
          return@execute
        }
        val bytes = Base64.decode(data, Base64.DEFAULT)
        val resolver = ctx.contentResolver
        val values = ContentValues().apply {
          put(MediaStore.Images.Media.DISPLAY_NAME, "thalixcrypt_${System.currentTimeMillis()}.jpg")
          put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
          put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/thalixcrypt")
          put(MediaStore.Images.Media.IS_PENDING, 1)
        }
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
          ?: throw IllegalStateException("kein Speicherplatz")
        resolver.openOutputStream(uri).use { it!!.write(bytes) }
        values.clear()
        values.put(MediaStore.Images.Media.IS_PENDING, 0)
        resolver.update(uri, values, null, null)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("save", "Speichern fehlgeschlagen")
      }
    }
  }

  @ReactMethod
  fun writeMedia(name: String, data: String, promise: Promise) {
    if (!validName.matches(name)) {
      promise.reject("name", "ungültiger Name")
      return
    }
    worker.execute {
      try {
        val f = File(mediaDir(), name)
        val tmp = File(mediaDir(), "$name.tmp")
        tmp.writeText(data)
        tmp.renameTo(f)
        promise.resolve(true)
      } catch (e: Exception) {
        promise.reject("write", "Speichern fehlgeschlagen")
      }
    }
  }

  @ReactMethod
  fun readMedia(name: String, promise: Promise) {
    if (!validName.matches(name)) {
      promise.resolve(null)
      return
    }
    worker.execute {
      val f = File(mediaDir(), name)
      promise.resolve(if (f.exists()) f.readText() else null)
    }
  }

  @ReactMethod
  fun deleteMedia(name: String, promise: Promise) {
    if (validName.matches(name)) {
      File(mediaDir(), name).delete()
    }
    promise.resolve(true)
  }

  @ReactMethod
  fun listMedia(promise: Promise) {
    worker.execute {
      val arr = Arguments.createArray()
      mediaDir().list()?.filter { validName.matches(it) }?.forEach { arr.pushString(it) }
      promise.resolve(arr)
    }
  }

  @ReactMethod
  fun wipeMedia(promise: Promise) {
    worker.execute {
      mediaDir().listFiles()?.forEach { it.delete() }
      promise.resolve(true)
    }
  }
}
