// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import Foundation
import UIKit
import AVFoundation
import CallKit
import PushKit

// Anrufe über Apples Anruf-System (User 16.11.: im Tesla ließ sich ein thalixcrypt-Anruf weder annehmen noch ablehnen).
// Mit CallKit sieht das iPhone unsere Anrufe als „echte“ Anrufe → Auto-Display (Bluetooth/CarPlay), AirPods, Uhr und
// Sperrbildschirm können annehmen, ablehnen und auflegen. Anrufe landen NICHT in der Anrufliste des Telefons
// (includesCallsInRecents = false); bei Anrufen aus dem Geheimen Bereich steht nur „thalixcrypt“ da (bestimmt die JS-Seite).
//
// Rückmeldungen (annehmen/auflegen/stumm vom Auto usw.) sammelt der Baustein in einer Liste, die JS während eines
// Anrufs abholt (`take`). So geht auch nichts verloren, wenn der Anruf vor dem Start von JS gemeldet wurde.
@objc(CallKit)
class CallKitModule: NSObject {
  // läuft gerade ein über CallKit gemeldeter Anruf? Dann steuert CallKit die Ton-Sitzung (CallAudio fasst sie nicht an)
  static var busy = false
  @objc static func requiresMainQueueSetup() -> Bool { false }
  private var me: CallKitCore { CallKitCore.shared }

  // ---------------------------------------------------------------- von JS

  // eingehender Anruf → iPhone klingelt mit eigener Oberfläche (auch im Auto)
  @objc func reportIncoming(_ id: String, name: String, video: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    me.reportIncomingNative(id, name: name, video: video) { err in
      if let err = err { reject("callkit", err.localizedDescription, err) } else { resolve(true) }
    }
  }

  // ausgehender Anruf: dem iPhone melden (Auto zeigt „Ruft an …“ mit Auflegen-Knopf)
  @objc func startOutgoing(_ id: String, name: String, video: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let uuid = UUID(uuidString: id) else { reject("callkit", "uuid", nil); return }
    let a = CXStartCallAction(call: uuid, handle: CXHandle(type: .generic, value: name))
    a.isVideo = video
    me.controller.request(CXTransaction(action: a)) { err in
      if let err = err { reject("callkit", err.localizedDescription, err); return }
      self.me.calls.insert(uuid)
      CallKitModule.busy = true
      self.me.provider.reportCall(with: uuid, updated: self.me.update(name, video))
      resolve(true)
    }
  }

  // Name nachträglich ändern (z. B. erst „thalixcrypt“, nach dem Entschlüsseln der Spitzname)
  @objc func rename(_ id: String, name: String, video: Bool) {
    guard let uuid = UUID(uuidString: id), me.calls.contains(uuid) else { return }
    me.provider.reportCall(with: uuid, updated: me.update(name, video))
  }

  // ausgehender Anruf: Gegenüber hat angenommen
  @objc func connected(_ id: String) {
    guard let uuid = UUID(uuidString: id), me.calls.contains(uuid) else { return }
    me.provider.reportOutgoingCall(with: uuid, connectedAt: Date())
  }

  // eigenes Annehmen in der App → über CallKit, damit Auto/Sperrbildschirm Bescheid wissen
  @objc func answer(_ id: String) {
    guard let uuid = UUID(uuidString: id), me.calls.contains(uuid) else { return }
    me.controller.request(CXTransaction(action: CXAnswerCallAction(call: uuid))) { err in
      if err != nil { self.me.push(["e": "answer", "id": id]) } // CallKit lehnt ab → trotzdem annehmen
    }
  }

  @objc func setMuted(_ id: String, muted: Bool) {
    guard let uuid = UUID(uuidString: id), me.calls.contains(uuid) else { return }
    me.controller.request(CXTransaction(action: CXSetMutedCallAction(call: uuid, muted: muted))) { _ in }
  }

  // Anruf zu Ende. reason: 0 = selbst aufgelegt/abgelehnt, 1 = Fehler, 2 = Gegenüber hat aufgelegt, 3 = nicht angenommen
  @objc func end(_ id: String, reason: NSNumber) {
    guard let uuid = UUID(uuidString: id), me.calls.contains(uuid) else { return }
    if reason.intValue == 0 {
      me.controller.request(CXTransaction(action: CXEndCallAction(call: uuid))) { err in
        if err != nil { self.me.reported(uuid, .remoteEnded) }
      }
    } else {
      me.reported(uuid, reason.intValue == 1 ? .failed : reason.intValue == 3 ? .unanswered : .remoteEnded)
    }
  }

  // VoIP-Weckruf: Adresse fürs Anmelden beim Server ("" = noch keine)
  @objc func voipToken(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    resolve(me.voipToken)
  }

  // Wurde wegen eines Weckrufs schon ein Anruf gemeldet („thalixcrypt“ klingelt)? JS übernimmt ihn, sobald das
  // verschlüsselte Angebot da ist: {id, answered, ended} oder null
  @objc func claimPush(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.me.claimPush()) }
  }

  @objc func hasPushCall(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(self.me.pushCall != nil) }
  }

  // Rückmeldungen abholen (JS fragt während eines Anrufs alle 250 ms)
  @objc func take(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let m = me
    m.lock.lock()
    let e = m.events
    m.events = []
    m.lock.unlock()
    resolve(e)
  }

}

// Kern: genau EIN Provider für die ganze App (auch für den VoIP-Weckruf aus dem AppDelegate)
class CallKitCore: NSObject, CXProviderDelegate, PKPushRegistryDelegate {
  static let shared = CallKitCore()

  // VoIP-Weckruf (PushKit): weckt die App auch geschlossen/gesperrt. Apple verlangt, dass JEDER solche Weckruf sofort
  // als Anruf gemeldet wird – sonst sperrt iOS die App. Der Server schickt ihn nur für Anrufe, ohne Absender/Inhalt.
  private var registry: PKPushRegistry?
  var voipToken = ""
  var pushCall: UUID? // per Weckruf gemeldet, von JS noch nicht übernommen
  private var pushAnswered = false
  private var pushEnded = false

  func startPushKit() {
    if registry != nil { return }
    let r = PKPushRegistry(queue: .main)
    r.delegate = self
    r.desiredPushTypes = [.voIP]
    registry = r
  }

  func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
    voipToken = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    voipToken = ""
  }

  func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
    let uuid = UUID()
    let video = (payload.dictionaryPayload["v"] as? Bool) ?? false
    if !calls.isEmpty || pushCall != nil {
      // läuft schon (Angebot kam schneller übers Netz) – Apple verlangt trotzdem eine Meldung → sofort wieder beenden
      provider.reportNewIncomingCall(with: uuid, update: update("thalixcrypt", video)) { _ in
        self.provider.reportCall(with: uuid, endedAt: Date(), reason: .answeredElsewhere)
        completion()
      }
      return
    }
    CallKitCore.configureAudio()
    pushCall = uuid
    pushAnswered = false
    pushEnded = false
    provider.reportNewIncomingCall(with: uuid, update: update("thalixcrypt", video)) { err in
      if err == nil {
        self.calls.insert(uuid)
        CallKitModule.busy = true
        // kommt in 25 s kein Angebot an (Anruf schon vorbei, kein Netz), nicht ewig klingeln lassen
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) {
          if self.pushCall == uuid {
            self.pushCall = nil
            if self.calls.contains(uuid) { self.reported(uuid, .unanswered) }
          }
        }
      } else {
        self.pushCall = nil
      }
      completion()
    }
  }

  func claimPush() -> [String: Any]? {
    guard let u = pushCall else { return nil }
    pushCall = nil
    // was davor passiert ist, sagt die Antwort – die Liste der Rückmeldungen für diesen Anruf nicht doppelt abarbeiten
    lock.lock()
    events.removeAll { ($0["id"] as? String) == u.uuidString }
    lock.unlock()
    return ["id": u.uuidString, "answered": pushAnswered, "ended": pushEnded]
  }

  let provider: CXProvider
  let controller = CXCallController()
  var events: [[String: Any]] = []
  var calls = Set<UUID>()
  let lock = NSLock()

  override init() {
    let c: CXProviderConfiguration
    if #available(iOS 14.0, *) {
      c = CXProviderConfiguration()
    } else {
      c = CXProviderConfiguration(localizedName: "thalixcrypt")
    }
    c.supportsVideo = true
    c.maximumCallGroups = 1
    c.maximumCallsPerCallGroup = 1
    c.supportedHandleTypes = [.generic]
    c.includesCallsInRecents = false
    if let img = UIImage(named: "CallKitIcon"), let png = img.pngData() {
      c.iconTemplateImageData = png
    }
    provider = CXProvider(configuration: c)
    super.init()
    provider.setDelegate(self, queue: nil)
  }

  func push(_ e: [String: Any]) {
    lock.lock()
    events.append(e)
    lock.unlock()
  }

  func update(_ name: String, _ video: Bool) -> CXCallUpdate {
    let u = CXCallUpdate()
    u.remoteHandle = CXHandle(type: .generic, value: name)
    u.localizedCallerName = name
    u.hasVideo = video
    u.supportsHolding = false
    u.supportsGrouping = false
    u.supportsUngrouping = false
    u.supportsDTMF = false
    return u
  }

  static func configureAudio() {
    let s = AVAudioSession.sharedInstance()
    try? s.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .allowBluetoothA2DP])
  }

  func reportIncomingNative(_ id: String, name: String, video: Bool, done: ((Error?) -> Void)? = nil) {
    guard let uuid = UUID(uuidString: id) else { done?(NSError(domain: "callkit", code: 1)); return }
    if calls.contains(uuid) { done?(nil); return }
    CallKitCore.configureAudio()
    provider.reportNewIncomingCall(with: uuid, update: update(name, video)) { err in
      if err == nil {
        self.calls.insert(uuid)
        CallKitModule.busy = true
      }
      done?(err)
    }
  }

  func reported(_ uuid: UUID, _ r: CXCallEndedReason) {
    provider.reportCall(with: uuid, endedAt: Date(), reason: r)
    gone(uuid)
  }

  func gone(_ uuid: UUID) {
    calls.remove(uuid)
    if calls.isEmpty { CallKitModule.busy = false }
  }

  // ---------------------------------------------------------------- vom iPhone (Auto, Sperrbildschirm, AirPods …)

  func providerDidReset(_ provider: CXProvider) {
    for u in calls { push(["e": "end", "id": u.uuidString]) }
    calls.removeAll()
    CallKitModule.busy = false
  }

  func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
    CallKitCore.configureAudio()
    provider.reportOutgoingCall(with: action.callUUID, startedConnectingAt: Date())
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
    CallKitCore.configureAudio()
    if action.callUUID == pushCall { pushAnswered = true }
    push(["e": "answer", "id": action.callUUID.uuidString])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    if action.callUUID == pushCall { pushEnded = true }
    push(["e": "end", "id": action.callUUID.uuidString])
    gone(action.callUUID)
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    push(["e": "mute", "id": action.callUUID.uuidString, "muted": action.isMuted])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
    // Halten gibt es bei uns nicht (z. B. normaler Anruf kommt dazu) → auflegen wäre zu hart, einfach ablehnen
    action.fail()
  }

  // Ton-Sitzung von CallKit freigegeben → WebRTC Bescheid geben (sonst bleibt das Gespräch stumm)
  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    CallKitCore.webrtc("audioSessionDidActivate:", audioSession)
    push(["e": "audio", "on": true])
  }

  func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
    CallKitCore.webrtc("audioSessionDidDeactivate:", audioSession)
  }

  // RTCAudioSession aus der WebRTC-Bibliothek ohne festen Import ansprechen
  private static func webrtc(_ sel: String, _ s: AVAudioSession) {
    guard let cls = NSClassFromString("RTCAudioSession") as? NSObject.Type,
          let shared = cls.perform(NSSelectorFromString("sharedInstance"))?.takeUnretainedValue() as? NSObject,
          shared.responds(to: NSSelectorFromString(sel)) else { return }
    shared.perform(NSSelectorFromString(sel), with: s)
  }
}
