// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher

import android.content.Intent
import android.net.Uri
import android.os.Build

// Teilen an thalixcrypt (0.81, User 23.10.): was andere Apps über „Teilen“ schicken (Fotos, Videos, Dateien, Text),
// bis die App es nach der Chat-Auswahl abholt. Nur im Arbeitsspeicher, nichts wird vorher gespeichert.
object ShareInbox {
  class Share(val id: String, val uris: List<Uri>, val text: String?, val mime: String?)

  @Volatile var current: Share? = null

  fun take(i: Intent?): Boolean {
    if (i == null || (i.action != Intent.ACTION_SEND && i.action != Intent.ACTION_SEND_MULTIPLE)) {
      return false
    }
    val uris = mutableListOf<Uri>()
    if (i.action == Intent.ACTION_SEND_MULTIPLE) {
      val list = if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else @Suppress("DEPRECATION") i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)
      list?.let { uris.addAll(it) }
    } else {
      val u = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      else @Suppress("DEPRECATION") i.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
      u?.let { uris.add(it) }
    }
    // 0.140 (Sicherheitsprüfung 03.12.): nur echte Freigaben anderer Apps (content://), nie file:// – sonst könnte eine fremde App
    // thalixcrypt dazu bringen, eigene interne Dateien (Einstellungen, Ablagen) zu verschicken. Eigene Freigaben auch nicht.
    uris.retainAll { it.scheme == "content" && it.authority?.startsWith("com.cipher") != true && it.authority?.startsWith("de.thalixcrypt") != true }
    val text = i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.take(20000)
    if (uris.isEmpty() && text.isNullOrBlank()) {
      return false
    }
    current = Share(System.currentTimeMillis().toString(), uris.take(10), text, i.type)
    // nicht bei jedem Neuaufbau der Ansicht erneut verarbeiten
    i.action = Intent.ACTION_MAIN
    return true
  }
}
