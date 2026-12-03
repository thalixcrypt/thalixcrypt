// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.net

import android.content.Context
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.uimanager.ViewManager
import java.net.HttpURLConnection
import java.security.KeyStore
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

// Eigener Server (30.11., User: „nur https“): Das Add-on „thalixcrypt Server“ hat ein selbst erzeugtes Zertifikat.
// Die App vertraut genau diesem einen Zertifikat (SHA-256 des Zertifikats = Fingerabdruck aus dem QR-Code), sonst gilt
// die normale Prüfung des Systems. Gespeichert in privaten Einstellungen, damit es schon vor dem ersten Abruf gilt.
object ServerTrust {
  @Volatile private var pin: String = ""

  fun load(ctx: Context) {
    pin = ctx.getSharedPreferences("thx_server", Context.MODE_PRIVATE).getString("pin", "") ?: ""
  }

  val systemTm: X509TrustManager get() = system
  fun fpOf(c: X509Certificate): String = fp(c)

  private val system: X509TrustManager by lazy {
    val f = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
    f.init(null as KeyStore?)
    f.trustManagers.first { it is X509TrustManager } as X509TrustManager
  }

  private fun fp(c: X509Certificate): String =
    MessageDigest.getInstance("SHA-256").digest(c.encoded).joinToString("") { "%02x".format(it) }

  private fun pinned(chain: Array<X509Certificate>?): Boolean {
    val p = pin
    return p.length == 64 && !chain.isNullOrEmpty() && MessageDigest.isEqual(fp(chain[0]).toByteArray(), p.toByteArray())
  }

  val trustManager: X509TrustManager = object : X509TrustManager {
    override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) = system.checkClientTrusted(chain, authType)
    override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
      if (pinned(chain)) return
      system.checkServerTrusted(chain, authType)
    }
    override fun getAcceptedIssuers(): Array<X509Certificate> = system.acceptedIssuers
  }

  val socketFactory: SSLSocketFactory by lazy {
    SSLContext.getInstance("TLS").apply { init(null, arrayOf(trustManager), null) }.socketFactory
  }

  // Name im Zertifikat passt bei einer Heimnetz-Adresse nie → beim gemerkten Zertifikat egal, sonst wie immer
  val hostnameVerifier = HostnameVerifier { host, session ->
    val chain = try { session.peerCertificates.filterIsInstance<X509Certificate>().toTypedArray() } catch (e: Exception) { null }
    pinned(chain) || HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session)
  }

  fun apply(c: HttpURLConnection) {
    if (c is HttpsURLConnection) {
      c.sslSocketFactory = socketFactory
      c.hostnameVerifier = hostnameVerifier
    }
  }

  fun set(ctx: Context, p: String) {
    pin = if (Regex("^[0-9a-f]{64}$").matches(p)) p else ""
    ctx.getSharedPreferences("thx_server", Context.MODE_PRIVATE).edit().putString("pin", pin).commit()
  }
}

class ServerTrustModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "ServerTrust"

  @ReactMethod
  fun setPin(fp: String, promise: Promise) {
    ServerTrust.set(ctx, fp.lowercase())
    promise.resolve(true)
  }

  // Server-Auswahl: GET <url> über eine FRISCHE Verbindung, die nur dem übergebenen Fingerabdruck (bzw. ohne ihn dem
  // System) vertraut – fetch würde eine schon geprüfte Verbindung weiterbenutzen und einen falschen Fingerabdruck nicht
  // bemerken. Ergebnis {status, body}; Fehler „cert“ (Zertifikat abgelehnt) oder „offline“.
  @ReactMethod
  fun probe(url: String, fp: String, promise: Promise) {
    Thread {
      val want = fp.lowercase()
      var certBad = false
      var pinOk = false
      try {
        val tm = object : X509TrustManager {
          override fun checkClientTrusted(chain: Array<X509Certificate>?, authType: String?) = ServerTrust.systemTm.checkClientTrusted(chain, authType)
          override fun checkServerTrusted(chain: Array<X509Certificate>?, authType: String?) {
            if (want.length == 64 && !chain.isNullOrEmpty() && MessageDigest.isEqual(ServerTrust.fpOf(chain[0]).toByteArray(), want.toByteArray())) { pinOk = true; return }
            try { ServerTrust.systemTm.checkServerTrusted(chain, authType) } catch (e: Exception) { certBad = true; throw e }
          }
          override fun getAcceptedIssuers(): Array<X509Certificate> = ServerTrust.systemTm.acceptedIssuers
        }
        val c = java.net.URL(url).openConnection() as HttpsURLConnection
        c.sslSocketFactory = SSLContext.getInstance("TLS").apply { init(null, arrayOf(tm), null) }.socketFactory
        c.hostnameVerifier = HostnameVerifier { host, session ->
          pinOk || HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session)
        }
        c.setRequestProperty("Connection", "close")
        c.setRequestProperty("Cache-Control", "no-store")
        c.connectTimeout = 8000
        c.readTimeout = 8000
        val status = c.responseCode
        val body = (if (status < 400) c.inputStream else c.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8).take(4000) } ?: ""
        c.disconnect()
        promise.resolve(com.facebook.react.bridge.Arguments.createMap().apply { putInt("status", status); putString("body", body) })
      } catch (e: Exception) {
        promise.reject(if (certBad || e is javax.net.ssl.SSLException) "cert" else "offline", e.message ?: "")
      }
    }.start()
  }
}

class NetPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext): List<NativeModule> = listOf(ServerTrustModule(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
