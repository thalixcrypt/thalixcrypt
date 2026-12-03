// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
package com.cipher.files

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

// Standort für den SOS-Notruf (26.10.): EINMAL lesen, ohne Google-Dienste (Android LocationManager).
// Kein dauerhaftes Verfolgen, nichts im Hintergrund. Berechtigung fragt JavaScript vorher (src/lib/location.ts).
class LocationModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "Location"

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun current(timeoutMs: Int, promise: Promise) {
    val lm = ctx.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    if (lm == null) {
      promise.reject("location", "unavailable")
      return
    }
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter {
      try { lm.isProviderEnabled(it) } catch (e: Exception) { false }
    }
    if (providers.isEmpty()) {
      promise.reject("location", "off")
      return
    }
    val main = Handler(Looper.getMainLooper())
    var done = false
    var best: Location? = null
    val listeners = mutableListOf<LocationListener>()
    fun finish() {
      if (done) return
      done = true
      listeners.forEach { try { lm.removeUpdates(it) } catch (e: Exception) {} }
      // Notlösung: zuletzt bekannter Standort, falls in der Zeit nichts Neues kam
      val loc = best ?: providers.mapNotNull { try { lm.getLastKnownLocation(it) } catch (e: Exception) { null } }
        .maxByOrNull { it.time }
      if (loc == null) {
        promise.reject("location", "timeout")
        return
      }
      val m = Arguments.createMap()
      m.putDouble("lat", loc.latitude)
      m.putDouble("lon", loc.longitude)
      m.putDouble("acc", if (loc.hasAccuracy()) loc.accuracy.toDouble() else -1.0)
      m.putDouble("ts", loc.time.toDouble())
      promise.resolve(m)
    }
    main.post {
      for (p in providers) {
        val l = object : LocationListener {
          override fun onLocationChanged(loc: Location) {
            if (best == null || (loc.hasAccuracy() && loc.accuracy < (best?.accuracy ?: Float.MAX_VALUE))) best = loc
            if (loc.hasAccuracy() && loc.accuracy <= 30f) finish() // genau genug
          }
          @Deprecated("Deprecated in Java") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
          override fun onProviderEnabled(provider: String) {}
          override fun onProviderDisabled(provider: String) {}
        }
        listeners.add(l)
        try { lm.requestLocationUpdates(p, 0L, 0f, l, Looper.getMainLooper()) } catch (e: Exception) {}
      }
      main.postDelayed({ finish() }, timeoutMs.toLong().coerceIn(2000L, 30000L))
    }
  }
}
