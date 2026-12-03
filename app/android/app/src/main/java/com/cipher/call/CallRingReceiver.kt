// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher.call

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.cipher.MainActivity

// Anruf bei gesperrtem Handy (0.51): Der Server schickt bei einem Anruf einen stillen Google-Weckruf
// (nur „kind=callring“, ohne Namen). Dieser Empfänger zeigt daraufhin eine Anruf-Benachrichtigung mit
// Vollbild (wie bei einem normalen Telefonanruf): Bildschirm geht an, thalixcrypt öffnet sich über dem
// Sperrbildschirm, holt das verschlüsselte Anruf-Angebot ab und zeigt Annehmen/Ablehnen.
// Läuft neben dem Empfänger der Firebase-Bibliothek (beide bekommen die Nachricht).
class CallRingReceiver : BroadcastReceiver() {
  companion object {
    const val NOTIF_ID = 4711
    const val EXTRA_CALL = "thalixcrypt.callRing"

    fun cancel(ctx: Context) {
      ctx.getSystemService(NotificationManager::class.java)?.cancel(NOTIF_ID)
    }

    // Einmal-Schlüssel (Sicherheitsprüfung 16.11.): MainActivity ist von außen aufrufbar – ohne diesen Schlüssel
    // könnte jede andere App thalixcrypt über den Sperrbildschirm holen. Liegt in den privaten Einstellungen, 60 s gültig.
    private const val PREFS = "callring"
    fun newToken(ctx: Context): String {
      val b = ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }
      val tok = b.joinToString("") { "%02x".format(it) }
      ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("t", tok).putLong("at", System.currentTimeMillis()).apply()
      return tok
    }
    fun takeToken(ctx: Context, tok: String?): Boolean {
      val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val fresh = System.currentTimeMillis() - p.getLong("at", 0) < 60_000
      val ok = tok != null && tok == p.getString("t", null) && fresh
      // 0.140: nur bei Treffer oder abgelaufen verbrauchen – sonst könnte eine fremde App mit falschem Schlüssel das echte Anruf-Vollbild verhindern
      if (ok || !fresh) {
        p.edit().remove("t").apply()
      }
      return ok
    }
  }

  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.getStringExtra("kind") != "callring") {
      return
    }
    // App ist gerade offen → das Anruf-Fenster erscheint dort von selbst
    val st = ActivityManager.RunningAppProcessInfo()
    ActivityManager.getMyMemoryState(st)
    if (st.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) {
      return
    }
    val open = Intent(ctx, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(EXTRA_CALL, newToken(ctx))
    }
    val pi = PendingIntent.getActivity(ctx, 4711, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val n = NotificationCompat.Builder(ctx, "calls")
      .setSmallIcon(ctx.resources.getIdentifier("ic_stat_orbicrypt", "drawable", ctx.packageName).takeIf { it != 0 } ?: android.R.drawable.sym_call_incoming)
      .setColor(0xFFBDFC4D.toInt())
      .setContentTitle("thalixcrypt")
      .setContentText(com.cipher.Tr.t(ctx, "Eingehender Anruf", "Incoming call"))
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC) // zeigt nur „Eingehender Anruf“, keinen Namen
      .setFullScreenIntent(pi, true)
      .setContentIntent(pi)
      .setAutoCancel(true)
      .setOngoing(true)
      .setTimeoutAfter(45_000)
      .build()
    n.flags = n.flags or Notification.FLAG_INSISTENT // klingelt weiter, bis jemand reagiert
    ctx.getSystemService(NotificationManager::class.java)?.notify(NOTIF_ID, n)
  }
}
