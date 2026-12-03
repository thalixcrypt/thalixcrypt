// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.files

import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.Executors
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

// PBKDF2-SHA256 in Android selbst (0.43): gleiche Rechnung wie @noble/hashes (src/notes/vaultKey.ts), aber
// viel schneller als in JavaScript. Ergebnis ist bitgleich – darum funktionieren Tresor + Sicherungsdatei mit beiden.
class KdfModule(ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private val worker = Executors.newSingleThreadExecutor()

  override fun getName() = "Kdf"

  @ReactMethod
  fun pbkdf2(password: String, saltB64: String, iter: Int, promise: Promise) {
    worker.execute {
      try {
        val spec = PBEKeySpec(password.toCharArray(), Base64.decode(saltB64, Base64.DEFAULT), iter, 256)
        val key = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        spec.clearPassword()
        promise.resolve(Base64.encodeToString(key, Base64.NO_WRAP))
      } catch (e: Exception) {
        promise.reject("kdf", "Berechnung fehlgeschlagen")
      }
    }
  }
}
