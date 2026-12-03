// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher

import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "cipher"

  /**
   * Von react-native-screens verlangt: verhindert Abstuerze, wenn Android die App
   * nach dem Hintergrund neu aufbaut.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    overLockForCall(intent)
    ShareInbox.take(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    overLockForCall(intent)
    ShareInbox.take(intent)
  }

  // Anruf bei gesperrtem Handy (0.51): über dem Sperrbildschirm zeigen und Bildschirm einschalten.
  // Nach dem Anruf schaltet callManager das wieder aus (CallAudio.overLock(false)).
  private fun overLockForCall(i: Intent?) {
    // nur mit dem Einmal-Schlüssel aus der eigenen Anruf-Benachrichtigung (Sicherheitsprüfung 16.11.)
    val tok = try { i?.getStringExtra(com.cipher.call.CallRingReceiver.EXTRA_CALL) } catch (e: Exception) { null }
    if (tok != null && com.cipher.call.CallRingReceiver.takeToken(this, tok)) {
      if (Build.VERSION.SDK_INT >= 27) {
        setShowWhenLocked(true)
        setTurnScreenOn(true)
      }
      com.cipher.call.CallRingReceiver.cancel(this)
    }
  }

  /** App ist offen → "Neue Nachricht"-Hinweise oben in der Leiste wegräumen (0.12). */
  override fun onResume() {
    super.onResume()
    getSystemService(NotificationManager::class.java)?.cancelAll()
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}
