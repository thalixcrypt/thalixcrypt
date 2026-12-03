// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import Foundation
import CoreLocation

// Standort für den SOS-Notruf (iPhone, 26.10.) – Gegenstück zu android/…/files/LocationModule.kt.
// Fragt bei Bedarf „Beim Verwenden der App“, liest den Standort EINMAL, nichts im Hintergrund.
@objc(Location)
class LocationModule: NSObject, CLLocationManagerDelegate {
  @objc static func requiresMainQueueSetup() -> Bool { true }

  private var manager: CLLocationManager?
  private var resolve: RCTPromiseResolveBlock?
  private var reject: RCTPromiseRejectBlock?
  private var best: CLLocation?
  private var timer: Timer?

  @objc(current:resolver:rejecter:)
  func current(_ timeoutMs: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.finish(nil) // eine vorige Abfrage beenden
      self.resolve = resolve
      self.reject = reject
      self.best = nil
      let m = CLLocationManager()
      m.delegate = self
      m.desiredAccuracy = kCLLocationAccuracyBest
      self.manager = m
      let secs = max(2.0, min(30.0, timeoutMs.doubleValue / 1000))
      self.timer = Timer.scheduledTimer(withTimeInterval: secs, repeats: false) { _ in self.finish(self.best ?? m.location) }
      switch m.authorizationStatus {
      case .notDetermined: m.requestWhenInUseAuthorization()
      case .denied, .restricted: self.fail("denied")
      default: m.startUpdatingLocation()
      }
    }
  }

  func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
    switch m.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways: m.startUpdatingLocation()
    case .denied, .restricted: fail("denied")
    default: break
    }
  }

  func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    for l in locations where l.horizontalAccuracy >= 0 {
      if best == nil || l.horizontalAccuracy < best!.horizontalAccuracy { best = l }
    }
    if let b = best, b.horizontalAccuracy <= 30 { finish(b) } // genau genug
  }

  func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
    if (error as? CLError)?.code == .denied { fail("denied") }
  }

  private func fail(_ why: String) {
    let r = reject
    cleanup()
    r?("location", why, nil)
  }

  private func finish(_ loc: CLLocation?) {
    guard resolve != nil || reject != nil else { cleanup(); return }
    guard let l = loc else { fail("timeout"); return }
    let r = resolve
    cleanup()
    r?(["lat": l.coordinate.latitude, "lon": l.coordinate.longitude, "acc": l.horizontalAccuracy, "ts": l.timestamp.timeIntervalSince1970 * 1000])
  }

  private func cleanup() {
    timer?.invalidate()
    timer = nil
    manager?.stopUpdatingLocation()
    manager?.delegate = nil
    manager = nil
    resolve = nil
    reject = nil
  }
}
