// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Process

// Echter Neustart der App (19.12.): reactHost.reload() ließ auf Android danach Text-Änderungen liegen
// (Schrift unsichtbar/abgeschnitten, z. B. „Zu meinem Zuhause“ nach Server-Wechsel). Diese Seite läuft in
// einem eigenen kleinen Prozess (:restart), beendet den alten App-Prozess und startet die App frisch.
class RestartActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pid = intent.getIntExtra(EXTRA_PID, -1)
    if (pid > 0) Process.killProcess(pid)
    packageManager.getLaunchIntentForPackage(packageName)?.let {
      it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
      startActivity(it)
    }
    finish()
    Runtime.getRuntime().exit(0)
  }

  companion object {
    private const val EXTRA_PID = "pid"
    const val PROCESS_SUFFIX = ":restart"

    fun restart(ctx: Context) {
      val i = Intent(ctx, RestartActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(EXTRA_PID, Process.myPid())
      ctx.startActivity(i)
    }
  }
}
