// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
package com.cipher

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // QR-Scanner ohne Google-Dienste (0.21, eigene Handy-Technik: com.cipher.qr)
          add(com.cipher.qr.QrScannerPackage())
          // Sicherungsdatei speichern / öffnen (0.24)
          add(com.cipher.files.FilesPackage())
          add(com.cipher.photo.PhotoPackage()) // Fotos (0.30)
          add(com.cipher.media.MediaPackage()) // Sprachnachrichten, Dateien, Videos (0.51)
          add(com.cipher.glass.GlassPackage()) // Glas-Leiste (27.10.)
          add(com.cipher.call.CallPackage()) // Anrufe (0.33): Ton, Lautsprecher, Klingeln
          add(com.cipher.net.NetPackage()) // eigener Server: Zertifikat per Fingerabdruck (30.11.)
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    // Neustart-Prozess (RestartActivity) braucht nichts von der App
    if (processName().endsWith(RestartActivity.PROCESS_SUFFIX)) return
    // eigener Server (30.11.): gemerktes Zertifikat gilt für alle Abrufe der App (fetch läuft über OkHttp)
    com.cipher.net.ServerTrust.load(this)
    com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory {
      com.facebook.react.modules.network.OkHttpClientProvider.createClientBuilder(this)
        .sslSocketFactory(com.cipher.net.ServerTrust.socketFactory, com.cipher.net.ServerTrust.trustManager)
        .hostnameVerifier(com.cipher.net.ServerTrust.hostnameVerifier)
        .build()
    }
    loadReactNative(this)
    Tr.createChannels(this) // Benachrichtigungs-Kanäle (0.12/0.33, Namen in App-Sprache seit 0.55)
  }

  private fun processName(): String =
    if (android.os.Build.VERSION.SDK_INT >= 28) Application.getProcessName()
    else runCatching { java.io.File("/proc/self/cmdline").readText().trimEnd('\u0000') }.getOrDefault("")
}
