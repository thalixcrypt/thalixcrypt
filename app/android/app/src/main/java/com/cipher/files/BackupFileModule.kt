// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.files

import android.app.Activity
import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Sicherungsdatei speichern / öffnen (0.24) über das normale Android-Fenster "Speichern unter" / "Datei öffnen".
// Der User wählt selbst den Ort (z.B. Downloads). Die App bekommt nur Zugriff auf genau diese eine Datei.
// Der Inhalt ist bereits mit dem Sicherungs-Passwort verschlüsselt (src/notes/backup.ts).
class BackupFileModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {
  private var pending: Promise? = null
  private var content: String? = null
  private val reqSave = 4801
  private val reqOpen = 4802
  private val maxBytes = 20 * 1024 * 1024

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName() = "BackupFile"

  @ReactMethod
  fun save(fileName: String, text: String, promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    content = text
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "text/plain"
      putExtra(Intent.EXTRA_TITLE, fileName)
    }
    activity.startActivityForResult(intent, reqSave)
  }

  @ReactMethod
  fun open(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "gerade nicht möglich")
      return
    }
    pending = promise
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
    }
    activity.startActivityForResult(intent, reqOpen)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != reqSave && requestCode != reqOpen) {
      return
    }
    val p = pending ?: return
    pending = null
    val uri: Uri? = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null) {
      content = null
      p.resolve(null) // abgebrochen
      return
    }
    try {
      if (requestCode == reqSave) {
        ctx.contentResolver.openOutputStream(uri, "wt")?.use { it.write((content ?: "").toByteArray(Charsets.UTF_8)) }
          ?: throw IllegalStateException("Datei nicht beschreibbar")
        p.resolve(true)
      } else {
        val bytes = ctx.contentResolver.openInputStream(uri)?.use { input ->
          val out = java.io.ByteArrayOutputStream()
          val buf = ByteArray(64 * 1024)
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            if (out.size() > maxBytes) throw IllegalStateException("Datei zu groß")
          }
          out.toByteArray()
        } ?: throw IllegalStateException("Datei nicht lesbar")
        p.resolve(String(bytes, Charsets.UTF_8))
      }
    } catch (e: Exception) {
      p.reject("io", e.message ?: "Fehler")
    } finally {
      content = null
    }
  }

  override fun onNewIntent(intent: Intent) {}
}
