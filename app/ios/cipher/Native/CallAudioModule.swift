// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import UIKit
import AVFoundation
import AudioToolbox

// Ton bei Anrufen (iPhone, 19.10.) – Gegenstück zu android/…/call/CallAudioModule.kt:
// ring (Klingeln + Vibration), ringback (Freizeichen), stopRing, start (Gespräch, Hörer, Bildschirm aus am Ohr),
// speaker(on), stop, overLock (auf dem iPhone ohne Wirkung – Klingeln bei gesperrtem Gerät kommt später über CallKit).
@objc(CallAudio)
class CallAudioModule: NSObject {
  private var ringTimer: Timer?
  private var tone: AVAudioPlayer?

  @objc static func requiresMainQueueSetup() -> Bool { true }

  // Klingeln: Systemton + Vibration alle 2 Sekunden (iOS gibt Apps keinen Zugriff auf den eigenen Klingelton)
  @objc func ring() {
    DispatchQueue.main.async {
      self.stopRingNow()
      if CallKitModule.busy { return } // klingelt schon über CallKit (16.11.)
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [.duckOthers])
      try? AVAudioSession.sharedInstance().setActive(true)
      let fire = {
        AudioServicesPlaySystemSound(1005)
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
      }
      fire()
      self.ringTimer = Timer.scheduledTimer(withTimeInterval: 2.0, repeats: true) { _ in fire() }
    }
  }

  // Freizeichen: 425 Hz, 1 s Ton / 4 s Pause (wie im deutschen Telefonnetz), selbst erzeugt
  @objc func ringback() {
    DispatchQueue.main.async {
      self.stopRingNow()
      if !CallKitModule.busy { // mit CallKit gibt das iPhone die Ton-Sitzung frei
        try? AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
        try? AVAudioSession.sharedInstance().setActive(true)
      }
      if let p = try? AVAudioPlayer(data: CallAudioModule.ringbackWav()) {
        p.numberOfLoops = -1
        p.volume = 0.5
        p.play()
        self.tone = p
      }
    }
  }

  static func ringbackWav() -> Data {
    let rate = 8000, seconds = 5
    var pcm = [Int16](repeating: 0, count: rate * seconds)
    for i in 0..<rate { // erste Sekunde Ton, Rest Stille
      let fade = min(1.0, Double(min(i, rate - i)) / 200)
      pcm[i] = Int16(sin(2 * .pi * 425 * Double(i) / Double(rate)) * 9000 * fade)
    }
    var d = Data()
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    let bytes = UInt32(pcm.count * 2)
    d.append(contentsOf: Array("RIFF".utf8)); u32(36 + bytes); d.append(contentsOf: Array("WAVEfmt ".utf8))
    u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
    d.append(contentsOf: Array("data".utf8)); u32(bytes)
    pcm.withUnsafeBytes { d.append(contentsOf: $0) }
    return d
  }

  @objc func stopRing() {
    DispatchQueue.main.async { self.stopRingNow() }
  }

  private func stopRingNow() {
    ringTimer?.invalidate()
    ringTimer = nil
    tone?.stop()
    tone = nil
  }

  @objc func start() {
    DispatchQueue.main.async {
      let s = AVAudioSession.sharedInstance()
      try? s.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth])
      try? s.overrideOutputAudioPort(.none)
      if !CallKitModule.busy { try? s.setActive(true) }
      UIDevice.current.isProximityMonitoringEnabled = true // Bildschirm aus am Ohr
      UIApplication.shared.isIdleTimerDisabled = true // Bildschirm bleibt während des Anrufs an (15.12., Videoanruf ging nach Sperrzeit dunkel)
    }
  }

  @objc func speaker(_ on: Bool) {
    DispatchQueue.main.async {
      try? AVAudioSession.sharedInstance().overrideOutputAudioPort(on ? .speaker : .none)
      UIDevice.current.isProximityMonitoringEnabled = !on
    }
  }

  @objc func stop() {
    DispatchQueue.main.async {
      self.stopRingNow()
      UIDevice.current.isProximityMonitoringEnabled = false
      UIApplication.shared.isIdleTimerDisabled = false
      try? AVAudioSession.sharedInstance().overrideOutputAudioPort(.none)
      if !CallKitModule.busy { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    }
  }

  @objc func overLock(_ on: Bool) {}
}
