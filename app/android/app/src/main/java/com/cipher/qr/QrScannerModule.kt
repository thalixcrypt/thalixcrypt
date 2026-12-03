// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.qr

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Verbindung zur App (JavaScript): QrScanner.scan() öffnet die Kamera und liefert
// {status: "ok", text} · {status: "cancel"} · {status: "denied"} (Kamera nicht erlaubt)
class QrScannerModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {
  private var pending: Promise? = null
  private val requestCode = 4711

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName() = "QrScanner"

  @ReactMethod
  fun scan(promise: Promise) {
    val activity = ctx.currentActivity
    if (activity == null || pending != null) {
      promise.reject("busy", "Scanner gerade nicht verfügbar")
      return
    }
    pending = promise
    activity.startActivityForResult(Intent(activity, QrScanActivity::class.java), requestCode)
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != this.requestCode) {
      return
    }
    val p = pending ?: return
    pending = null
    val map = Arguments.createMap()
    when (resultCode) {
      Activity.RESULT_OK -> {
        map.putString("status", "ok")
        map.putString("text", data?.getStringExtra(QrScanActivity.EXTRA_TEXT) ?: "")
      }
      QrScanActivity.RESULT_DENIED -> map.putString("status", "denied")
      else -> map.putString("status", "cancel")
    }
    p.resolve(map)
  }

  override fun onNewIntent(intent: Intent) {}
}
