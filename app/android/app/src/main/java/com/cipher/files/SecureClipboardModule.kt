// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.files

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Passwort kopieren (0.24): als "sensibel" markiert → Android zeigt in der Vorschau nur Punkte statt des Passworts
// und Tastaturen merken es sich nicht. clearIf: nach 30 s löschen, aber nur, wenn noch genau das Passwort drin ist.
class SecureClipboardModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "SecureClipboard"

  private val cm get() = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager

  @ReactMethod
  fun copySecret(text: String, promise: Promise) {
    try {
      val clip = ClipData.newPlainText("thalixcrypt", text)
      clip.description.extras = PersistableBundle().apply {
        if (Build.VERSION.SDK_INT >= 33) {
          putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
        } else {
          putBoolean("android.content.extra.IS_SENSITIVE", true)
        }
      }
      cm.setPrimaryClip(clip)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("clip", e.message ?: "Fehler")
    }
  }

  @ReactMethod
  fun clearIf(text: String, promise: Promise) {
    try {
      val cur = cm.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(ctx)?.toString()
      if (cur == text) {
        if (Build.VERSION.SDK_INT >= 28) cm.clearPrimaryClip() else cm.setPrimaryClip(ClipData.newPlainText("", ""))
        promise.resolve(true)
      } else {
        promise.resolve(false)
      }
    } catch (e: Exception) {
      promise.resolve(false)
    }
  }
}
