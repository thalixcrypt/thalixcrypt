// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.media

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import com.cipher.MainActivity
import com.cipher.Tr

// Vordergrund-Dienst während der Aufnahme einer Sprachnachricht (06.12., Nutzerin: ab 1:06 Stille bis kurz vor Schluss).
// Ohne ihn liefert Android einer App, die nicht mehr vorne ist (Bildschirm gesperrt, andere App), beim Mikrofon nur Stille –
// die Aufnahme läuft dann zwar weiter, ist aber stumm. Mit dem Dienst (Art „microphone“) bleibt der Ton echt.
// Gestartet von MediaModule.startSegment (App ist dabei vorne, wie Android es verlangt), beendet bei jedem Ende einer Strecke.
class RecordService : Service() {
  companion object {
    private const val ID = 4920

    fun start(ctx: Context) {
      try {
        val i = Intent(ctx, RecordService::class.java)
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
      } catch (e: Exception) {
        // Dienst nicht erlaubt → Aufnahme läuft trotzdem (wie bisher nur mit angelassenem Bildschirm)
      }
    }

    fun stop(ctx: Context) {
      try {
        ctx.stopService(Intent(ctx, RecordService::class.java))
      } catch (e: Exception) {
      }
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Tr.createChannels(this)
    val open = PendingIntent.getActivity(
      this, 0,
      Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "recording") else @Suppress("DEPRECATION") Notification.Builder(this)
    val n = b.setSmallIcon(com.cipher.R.drawable.ic_stat_orbicrypt)
      .setContentTitle("thalixcrypt")
      .setContentText(Tr.t(this, "Sprachnachricht wird aufgenommen", "Recording voice message"))
      .setContentIntent(open)
      .setOngoing(true)
      .setColor(0xFFBDFC4D.toInt())
      .build()
    try {
      if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      else startForeground(ID, n)
    } catch (e: Exception) {
      stopSelf()
    }
    return START_NOT_STICKY
  }

  // App wird weggewischt → kein Dienst ohne Aufnahme zurücklassen
  override fun onTaskRemoved(rootIntent: Intent?) {
    stopSelf()
  }
}
