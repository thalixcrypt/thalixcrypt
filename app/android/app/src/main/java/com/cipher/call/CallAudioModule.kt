// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.call

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.Build
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Anrufe (0.33) – alles rund um den Ton (JavaScript: src/calls/callAudio.ts):
//  ring()/stopRing()      eingehender Anruf: Klingelton + Vibration
//  ringback()/stopRing()  ausgehender Anruf: "Tuuut" im Hörer, bis der andere annimmt
//  start()/stop()         Gesprächsmodus (Hörer am Ohr, Bildschirm aus wenn nah am Ohr)
//  speaker(on)            Lautsprecher an/aus
// Das Gespräch selbst (Mikrofon, verschlüsselte Übertragung) macht WebRTC.
class CallAudioModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private val audio get() = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  private var ringtone: Ringtone? = null
  private var tone: ToneGenerator? = null
  private var proximity: PowerManager.WakeLock? = null

  override fun getName() = "CallAudio"

  @ReactMethod
  fun ring() {
    stopRing()
    try {
      ringtone = RingtoneManager.getRingtone(ctx, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))?.apply {
        audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build()
        if (Build.VERSION.SDK_INT >= 28) {
          isLooping = true
        }
        play()
      }
    } catch (e: Exception) {
      // kein Klingelton verfügbar → nur Vibration
    }
    vibrator()?.let { v ->
      if (Build.VERSION.SDK_INT >= 26) {
        v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 600), 0))
      }
    }
  }

  @ReactMethod
  fun ringback() {
    stopRing()
    try {
      tone = ToneGenerator(AudioManager.STREAM_VOICE_CALL, 70).apply { startTone(ToneGenerator.TONE_SUP_RINGTONE) }
    } catch (e: Exception) {
      // ohne Freizeichen weiter
    }
  }

  @ReactMethod
  fun stopRing() {
    ringtone?.stop()
    ringtone = null
    tone?.stopTone()
    tone?.release()
    tone = null
    vibrator()?.cancel()
  }

  @ReactMethod
  fun start() {
    audio.mode = AudioManager.MODE_IN_COMMUNICATION
    audio.isSpeakerphoneOn = false
    val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    if (proximity == null && pm.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)) {
      proximity = pm.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, "thalixcrypt:call").apply { acquire(4 * 60 * 60 * 1000L) }
    }
    keepScreen(true)
  }

  // Bildschirm bleibt während des Anrufs an (15.12.: Videoanruf ging nach der Sperrzeit dunkel, Lautsprecher = kein Ohr-Sensor)
  private fun keepScreen(on: Boolean) {
    val a = ctx.currentActivity ?: return
    a.runOnUiThread {
      if (on) a.window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else a.window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }
  }

  @ReactMethod
  fun speaker(on: Boolean) {
    audio.isSpeakerphoneOn = on
    // mit Lautsprecher soll der Bildschirm nicht ausgehen
    if (on) {
      proximity?.let { if (it.isHeld) it.release() }
      proximity = null
    } else if (proximity == null) {
      start()
    }
  }

  @ReactMethod
  fun stop() {
    stopRing()
    audio.isSpeakerphoneOn = false
    audio.mode = AudioManager.MODE_NORMAL
    proximity?.let { if (it.isHeld) it.release() }
    proximity = null
    keepScreen(false)
  }

  @Suppress("DEPRECATION")
  private fun vibrator(): Vibrator? = ctx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator

  // Anruf bei gesperrtem Handy (0.51): App über dem Sperrbildschirm zeigen (an) bzw. wieder normal (aus)
  @ReactMethod
  fun overLock(on: Boolean) {
    val a = ctx.currentActivity ?: return
    a.runOnUiThread {
      if (Build.VERSION.SDK_INT >= 27) {
        a.setShowWhenLocked(on)
        a.setTurnScreenOn(on)
      }
    }
    if (!on) {
      CallRingReceiver.cancel(ctx)
    }
  }
}
