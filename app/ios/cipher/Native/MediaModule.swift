// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import AVFoundation
import AVKit
import PhotosUI
import UniformTypeIdentifiers

// Sprachnachrichten, Dateien, Videos und große Dateien (iPhone, 19.10.) – Gegenstück zu android/…/media/MediaModule.kt,
// gleiche Namen und Rückgaben (src/lib/media.ts). Kleine Anhänge (bis 4,4 MB) gehen als Base64 durch JavaScript,
// große (bis 100 MB) werden schon beim Auswählen in Stücken verschlüsselt (SealedFile) und liegen nur verschlüsselt
// im privaten Ordner (PhotoModule.mediaDir). Abspielen direkt aus dem Speicher bzw. Stück für Stück aus der Datei.

// Sprache der iPhone-Teile (Media.setLang, wie Tr.kt): "de" | "en" | "uk" | "auto" (= Handy-Sprache)
enum Tr {
  static func lang() -> String {
    switch UserDefaults.standard.string(forKey: "cipher.lang") ?? "auto" {
    case "en": return "en"
    case "de": return "de"
    case "uk": return "uk"
    default:
      let l = (Locale.preferredLanguages.first ?? "de").lowercased()
      return l.hasPrefix("de") ? "de" : l.hasPrefix("uk") ? "uk" : "en"
    }
  }
  static func en() -> Bool { lang() != "de" }
  // Ukrainisch (0.101): über den deutschen Text nachschlagen, fehlt er → Englisch
  static let uk: [String: String] = [
    "Abbrechen": "Скасувати",
    "In der Mediathek gespeichert.": "Збережено в медіатеці.",
    "QR-Code in den Rahmen halten": "Тримай QR-код у рамці",
    "Speichern hat nicht geklappt.": "Не вдалося зберегти.",
    "Speichern": "Зберегти",
  ]
  static func t(_ de: String, _ en: String) -> String {
    switch lang() {
    case "de": return de
    case "uk": return uk[de] ?? en
    default: return en
    }
  }
}

// Quelle für den Video-Player: Bytes im Arbeitsspeicher oder verschlüsselte Datei (Stück für Stück)
protocol VideoSource: AnyObject {
  var size: Int { get }
  func read(at: Int, length: Int) throws -> Data
}
final class MemVideo: VideoSource {
  let d: Data
  init(_ d: Data) { self.d = d }
  var size: Int { d.count }
  func read(at: Int, length: Int) throws -> Data { d.subdata(in: at..<min(d.count, at + length)) }
}
extension SealedFile.Reader: VideoSource {}

// Liefert dem Player die Bytes über eine eigene Adresse (cipher-video://…) – nichts Unverschlüsseltes auf der Platte
final class VideoLoader: NSObject, AVAssetResourceLoaderDelegate {
  let src: VideoSource
  let uti: String
  init(_ src: VideoSource, mime: String) {
    self.src = src
    uti = UTType(mimeType: mime)?.identifier ?? UTType.mpeg4Movie.identifier
  }

  func resourceLoader(_ loader: AVAssetResourceLoader, shouldWaitForLoadingOfRequestedResource req: AVAssetResourceLoadingRequest) -> Bool {
    DispatchQueue.global(qos: .userInitiated).async {
      if let info = req.contentInformationRequest {
        info.contentType = self.uti
        info.contentLength = Int64(self.src.size)
        info.isByteRangeAccessSupported = true
      }
      if let dr = req.dataRequest {
        var pos = Int(dr.currentOffset != 0 ? dr.currentOffset : dr.requestedOffset)
        let end = dr.requestsAllDataToEndOfResource ? self.src.size : min(self.src.size, Int(dr.requestedOffset) + dr.requestedLength)
        while pos < end && !req.isCancelled {
          guard let piece = try? self.src.read(at: pos, length: min(1 << 20, end - pos)), !piece.isEmpty else {
            req.finishLoading(with: NSError(domain: "cipher", code: 1))
            return
          }
          dr.respond(with: piece)
          pos += piece.count
        }
      }
      req.finishLoading()
    }
    return true
  }
}

@objc(Media)
class MediaModule: NSObject, UIDocumentPickerDelegate, PHPickerViewControllerDelegate, AVAudioPlayerDelegate {
  static let maxBytes = 4_400_000
  static let bigMax = 1024 * 1024 * 1024 // 0.124: 500 MB (vorher 100); 20.12.: 1 GB
  static let maxRecordSeconds: TimeInterval = 5 * 60
  private let io = DispatchQueue(label: "cipher.media")
  private var recorder: AVAudioRecorder?
  private var recFile: URL?
  private var player: AVAudioPlayer?
  private var playingId: String?
  private var pending: RCTPromiseResolveBlock?
  private var pendingBig: String?
  private var pickVideoMode = false
  private var saveTemp: URL?
  private var progress = [String: Double]()
  private let progressLock = NSLock()
  private var loader: VideoLoader? // muss leben, solange der Player läuft

  @objc static func requiresMainQueueSetup() -> Bool { true }

  // Prüfung 25.12.: beim Start unverschlüsselte Reste eines abgebrochenen Laufs (Absturz, Akku leer) wegräumen –
  // Sprachaufnahmen, ausgewählte/umgewandelte Videos, entschlüsselte Videos zum Speichern
  override init() {
    super.init()
    io.async {
      let fm = FileManager.default
      let dir = fm.temporaryDirectory
      let old = Date().addingTimeInterval(-120)
      let names = (try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.contentModificationDateKey])) ?? []
      for u in names where ["rec_", "recm_", "pick_", "vid_", "thalixcrypt_"].contains(where: { u.lastPathComponent.hasPrefix($0) }) {
        let at = (try? u.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate ?? .distantPast
        if at < old {
          try? fm.removeItem(at: u)
        }
      }
    }
  }

  private func setProgress(_ name: String, _ v: Double?) {
    progressLock.lock()
    progress[name] = v
    progressLock.unlock()
  }

  @objc(setLang:)
  func setLang(_ pref: String) {
    UserDefaults.standard.set(pref, forKey: "cipher.lang")
  }

  // ---------------------------------------------------------------- Aufnahme
  // Anhalten (12.11., wie WhatsApp): jede Aufnahme-Strecke ist eine eigene fertige Datei (segments),
  // beim Anhören/Senden werden sie ohne Neu-Kodieren zu einer zusammengesetzt (merged).
  private var segments = [URL]()
  private var segMs: Double = 0 // Länge der fertigen Strecken

  @objc(recordStart:rejecter:)
  func recordStart(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    AVAudioSession.sharedInstance().requestRecordPermission { ok in
      DispatchQueue.main.async {
        guard ok else {
          resolve(false)
          return
        }
        self.stopRecorder()
        resolve(self.startSegment())
      }
    }
  }

  private func startSegment() -> Bool {
    do {
      let s = AVAudioSession.sharedInstance()
      try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
      try s.setActive(true)
      let f = FileManager.default.temporaryDirectory.appendingPathComponent("rec_\(Int(Date().timeIntervalSince1970 * 1000)).m4a")
      let r = try AVAudioRecorder(url: f, settings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 22050, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32000,
      ])
      r.isMeteringEnabled = true
      let left = MediaModule.maxRecordSeconds - segMs / 1000
      guard left > 0.5, r.record(forDuration: left) else { throw NSError(domain: "rec", code: 1) }
      recorder = r
      recFile = f
      UIApplication.shared.isIdleTimerDisabled = true // Bildschirm an lassen, solange aufgenommen wird (30.11.)
      return true
    } catch {
      recorder = nil
      recFile = nil
      return false
    }
  }

  // laufende Strecke abschließen und merken
  private func endSegment() {
    guard let r = recorder, let f = recFile else { return }
    segMs += min(r.currentTime, MediaModule.maxRecordSeconds) * 1000
    r.stop()
    recorder = nil
    recFile = nil
    UIApplication.shared.isIdleTimerDisabled = false
    segments.append(f)
  }

  @objc(recordLevel:rejecter:)
  func recordLevel(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let r = self.recorder else {
        resolve(0)
        return
      }
      r.updateMeters()
      let db = r.averagePower(forChannel: 0) // −160 … 0
      resolve(max(0, min(1, pow(10, Double(db) / 20) * 2)))
    }
  }

  @objc(recordPause:rejecter:)
  func recordPause(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.endSegment()
      resolve(self.segMs)
    }
  }

  @objc(recordResume:rejecter:)
  func recordResume(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopPlayer() // Anhören beenden
      resolve(self.recorder != nil || self.startSegment())
    }
  }

  // bisher Aufgenommenes zum Anhören (Aufnahme muss angehalten sein)
  @objc(recordPreview:rejecter:)
  func recordPreview(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let ms = self.segMs
      self.merged(self.segments) { bytes in
        resolve(bytes.map { ["data": $0.base64EncodedString(), "ms": ms] as [String: Any] } as Any)
      }
    }
  }

  @objc(recordStop:rejecter:)
  func recordStop(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.endSegment()
      let files = self.segments, ms = self.segMs
      self.segments = []
      self.segMs = 0
      guard !files.isEmpty else {
        resolve(nil)
        return
      }
      self.merged(files) { bytes in
        files.forEach { try? FileManager.default.removeItem(at: $0) }
        if let b = bytes, b.count >= 200, ms >= 600 {
          resolve(["data": b.base64EncodedString(), "ms": ms])
        } else {
          resolve(nil)
        }
      }
    }
  }

  // Strecken aneinanderhängen (AAC wird nur umgepackt, nicht neu kodiert)
  private func merged(_ files: [URL], done: @escaping (Data?) -> Void) {
    if files.count <= 1 {
      io.async { done(files.first.flatMap { try? Data(contentsOf: $0) }) }
      return
    }
    let comp = AVMutableComposition()
    guard let track = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
      done(nil)
      return
    }
    var at = CMTime.zero
    for f in files {
      let a = AVURLAsset(url: f)
      guard let t = a.tracks(withMediaType: .audio).first else { continue }
      try? track.insertTimeRange(CMTimeRange(start: .zero, duration: a.duration), of: t, at: at)
      at = CMTimeAdd(at, a.duration)
    }
    let out = FileManager.default.temporaryDirectory.appendingPathComponent("recm_\(Int(Date().timeIntervalSince1970 * 1000)).m4a")
    func export(_ preset: String, retry: Bool) {
      guard let ex = AVAssetExportSession(asset: comp, presetName: preset) else {
        done(nil)
        return
      }
      ex.outputURL = out
      ex.outputFileType = .m4a
      ex.exportAsynchronously {
        if ex.status == .completed, let d = try? Data(contentsOf: out) {
          try? FileManager.default.removeItem(at: out)
          done(d)
        } else {
          try? FileManager.default.removeItem(at: out)
          if retry { export(AVAssetExportPresetAppleM4A, retry: false) } else { done(nil) }
        }
      }
    }
    export(AVAssetExportPresetPassthrough, retry: true)
  }

  @objc(recordCancel:rejecter:)
  func recordCancel(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopRecorder()
      resolve(true)
    }
  }

  private func stopRecorder() {
    recorder?.stop()
    recorder?.deleteRecording()
    recorder = nil
    UIApplication.shared.isIdleTimerDisabled = false
    if let f = recFile { try? FileManager.default.removeItem(at: f) }
    recFile = nil
    segments.forEach { try? FileManager.default.removeItem(at: $0) }
    segments = []
    segMs = 0
  }

  // ---------------------------------------------------------------- Abspielen (Sprachnachrichten, aus dem Arbeitsspeicher)
  @objc(play:id:resolver:rejecter:)
  func play(_ data: String, id: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopPlayer()
      guard let d = Data(base64Encoded: data), let p = try? AVAudioPlayer(data: d) else {
        resolve(-1)
        return
      }
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
      try? AVAudioSession.sharedInstance().setActive(true)
      p.delegate = self
      p.play()
      self.player = p
      self.playingId = id
      self.earStart()
      resolve(p.duration * 1000)
    }
  }

  // Am Ohr (User 03.11.: „Sprachnachrichten sind beim Abhören immer laut“): Annäherungssensor wie beim Telefonieren –
  //  nah = leise über die Hörmuschel (iOS schaltet den Bildschirm selbst aus), weg = wieder Lautsprecher.
  //  Kopfhörer haben bei beiden Einstellungen Vorrang.
  private var earObs: NSObjectProtocol?
  private var nearEar = false

  private func earStart() {
    guard earObs == nil else { return }
    UIDevice.current.isProximityMonitoringEnabled = true
    guard UIDevice.current.isProximityMonitoringEnabled else { return } // Gerät ohne Sensor
    earObs = NotificationCenter.default.addObserver(forName: UIDevice.proximityStateDidChangeNotification, object: nil, queue: .main) { [weak self] _ in
      self?.setEar(UIDevice.current.proximityState)
    }
  }

  private func earStop() {
    if let o = earObs { NotificationCenter.default.removeObserver(o) }
    earObs = nil
    UIDevice.current.isProximityMonitoringEnabled = false
    if nearEar { setEar(false) }
  }

  private func setEar(_ near: Bool) {
    guard near != nearEar else { return }
    nearEar = near
    let s = AVAudioSession.sharedInstance()
    if near {
      try? s.setCategory(.playAndRecord, mode: .default, options: [.allowBluetoothA2DP])
      try? s.overrideOutputAudioPort(.none)
      if let p = player { p.currentTime = max(0, p.currentTime - 0.7) }
    } else {
      try? s.setCategory(.playback, mode: .spokenAudio)
    }
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    stopPlayer()
  }

  @objc(pause:rejecter:)
  func pause(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      if let p = self.player {
        if p.isPlaying { p.pause() } else { p.play() }
      }
      resolve(true)
    }
  }

  // Vorspulen (12.11.): an Stelle ms springen, Abspielen/Pause bleibt wie es ist
  @objc(seek:resolver:rejecter:)
  func seek(_ ms: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      if let p = self.player {
        p.currentTime = max(0, min(p.duration - 0.05, ms.doubleValue / 1000))
      }
      resolve(true)
    }
  }

  @objc(stopPlay:rejecter:)
  func stopPlay(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.stopPlayer()
      resolve(true)
    }
  }

  @objc(playStatus:rejecter:)
  func playStatus(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let p = self.player
      resolve(["id": self.playingId as Any, "pos": (p?.currentTime ?? 0) * 1000, "dur": (p?.duration ?? 0) * 1000, "playing": p?.isPlaying ?? false])
    }
  }

  private func stopPlayer() {
    player?.stop()
    player = nil
    playingId = nil
    earStop()
  }

  // ---------------------------------------------------------------- Dateien + Videos auswählen
  @objc(pickFile:resolver:rejecter:)
  func pickFile(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.pendingBig = PhotoModule.validName(name) ? name : nil
      self.pickVideoMode = false
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
      picker.delegate = self
      PhotoModule.show(picker, failed: { self.answer(["status": "cancel"]) })
    }
  }

  @objc(pickVideo:resolver:rejecter:)
  func pickVideo(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.pendingBig = PhotoModule.validName(name) ? name : nil
      var cfg = PHPickerConfiguration()
      cfg.filter = .videos
      cfg.selectionLimit = 1
      cfg.preferredAssetRepresentationMode = .compatible // H.264 – läuft auch auf Android
      let picker = PHPickerViewController(configuration: cfg)
      picker.delegate = self
      PhotoModule.show(picker, failed: { self.answer(["status": "cancel"]) })
    }
  }

  private func answer(_ v: Any?) {
    pending?(v)
    pending = nil
  }

  // ---------------------------------------------------------------- mehrere Videos (0.124, User 07.11.)
  // Auswahl kommt sofort zurück ({status, jobs}), vorbereitet wird danach nacheinander im Hintergrund:
  // aus iCloud holen (load) → als MP4 neu verpacken + verschlüsseln (prep) → done mit demselben Ergebnis wie pickVideo.
  // Die App fragt den Stand per videoJob ab und räumt mit videoJobEnd auf (auch = abbrechen).
  private final class VideoJob {
    let name: String
    let provider: NSItemProvider
    var stage = "wait"
    var pct = 0.0
    var thumb: String?
    var result: [String: Any]?
    var cancelled = false
    var loading: Progress?
    var export: AVAssetExportSession?
    init(name: String, provider: NSItemProvider) {
      self.name = name
      self.provider = provider
    }
  }
  private var jobs = [String: VideoJob]()
  private var jobOrder = [String]()
  private var jobRunning = false
  private let jq = DispatchQueue(label: "cipher.videojobs")
  private var multiNames: [String]?

  @objc(pickVideos:resolver:rejecter:)
  func pickVideos(_ names: [String], resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let ok = names.filter { PhotoModule.validName($0) }
      guard self.pending == nil, !ok.isEmpty, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.multiNames = Array(ok.prefix(10))
      var cfg = PHPickerConfiguration()
      cfg.filter = .videos
      cfg.selectionLimit = self.multiNames!.count
      cfg.selection = .ordered
      cfg.preferredAssetRepresentationMode = .compatible // H.264 – läuft auch auf Android
      let picker = PHPickerViewController(configuration: cfg)
      picker.delegate = self
      PhotoModule.show(picker, failed: {
        self.multiNames = nil
        self.answer(["status": "cancel"])
      })
    }
  }

  private func pickedMany(_ results: [PHPickerResult], names: [String]) {
    let items = results.map { $0.itemProvider }.filter { $0.hasItemConformingToTypeIdentifier(UTType.movie.identifier) }
    guard !items.isEmpty else {
      answer(["status": "cancel"])
      return
    }
    var used = [String]()
    jq.sync {
      for (i, it) in items.prefix(names.count).enumerated() {
        let j = VideoJob(name: names[i], provider: it)
        jobs[j.name] = j
        jobOrder.append(j.name)
        used.append(j.name)
      }
    }
    answer(["status": "ok", "jobs": used])
    nextJob()
  }

  private func nextJob() {
    jq.async {
      guard !self.jobRunning else { return }
      guard let n = self.jobOrder.first(where: { self.jobs[$0]?.stage == "wait" }), let j = self.jobs[n] else { return }
      self.jobOrder.removeAll { $0 == n }
      self.jobRunning = true
      j.stage = "load"
      self.runJob(j)
    }
  }

  private func finishJob(_ j: VideoJob, stage: String, result: [String: Any]? = nil) {
    jq.async {
      j.stage = j.cancelled ? "gone" : stage
      j.result = j.cancelled ? nil : result
      j.pct = 1
      j.loading = nil
      j.export = nil
      if j.cancelled { self.jobs[j.name] = nil }
      self.jobRunning = false
      self.nextJob()
    }
  }

  private func runJob(_ j: VideoJob) {
    let p = j.provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { url, _ in
      guard let url = url, !j.cancelled else {
        self.finishJob(j, stage: "fail")
        return
      }
      // Kopie, die nur hier lebt (die Vorlage verschwindet nach dem Rückruf)
      let src = FileManager.default.temporaryDirectory.appendingPathComponent("pick_\(UUID().uuidString).\(url.pathExtension)")
      guard (try? FileManager.default.copyItem(at: url, to: src)) != nil else {
        self.finishJob(j, stage: "fail")
        return
      }
      let thumb = self.thumbOf(src)
      self.jq.async {
        j.stage = "prep"
        j.pct = 0
        j.thumb = thumb
      }
      self.exportVideo(src, job: j) { mp4 in
        try? FileManager.default.removeItem(at: src)
        guard let mp4 = mp4, !j.cancelled else {
          self.finishJob(j, stage: "fail")
          return
        }
        self.io.async {
          let r = self.readFile(mp4, name: "video.mp4", mime: "video/mp4", video: true, big: j.name) { done in
            self.jq.async { j.pct = 0.85 + 0.15 * done }
          }
          try? FileManager.default.removeItem(at: mp4)
          let st = r["status"] as? String ?? "fail"
          if st != "ok" { try? FileManager.default.removeItem(at: PhotoModule.mediaDir().appendingPathComponent(j.name)) }
          self.finishJob(j, stage: st == "ok" ? "done" : st == "toolarge" ? "toolarge" : "fail", result: st == "ok" ? r : nil)
        }
      }
    }
    jq.async { j.loading = p }
    // Fortschritt beim Holen aus iCloud
    pollJob(j)
  }

  private func pollJob(_ j: VideoJob) {
    jq.asyncAfter(deadline: .now() + 0.3) {
      switch j.stage {
      case "load":
        if let p = j.loading { j.pct = p.fractionCompleted }
      case "prep":
        if let ex = j.export { j.pct = Double(ex.progress) * 0.85 }
      default:
        return
      }
      self.pollJob(j)
    }
  }

  private func thumbOf(_ url: URL) -> String? {
    let gen = AVAssetImageGenerator(asset: AVURLAsset(url: url))
    gen.appliesPreferredTrackTransform = true
    gen.maximumSize = CGSize(width: 240, height: 240)
    guard let cg = try? gen.copyCGImage(at: .zero, actualTime: nil) else { return nil }
    return UIImage(cgImage: cg).jpegData(compressionQuality: 0.6)?.base64EncodedString()
  }

  @objc(videoJob:resolver:rejecter:)
  func videoJob(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    jq.async {
      guard let j = self.jobs[name] else {
        resolve(["stage": "gone", "pct": 0])
        return
      }
      var m: [String: Any] = ["stage": j.stage, "pct": j.pct]
      if let t = j.thumb { m["thumb"] = t }
      if let r = j.result { m["result"] = r }
      resolve(m)
    }
  }

  // fertig abgeholt oder abgebrochen
  @objc(videoJobEnd:)
  func videoJobEnd(_ name: String) {
    jq.async {
      guard let j = self.jobs[name] else { return }
      if j.stage == "done" || j.stage == "fail" || j.stage == "toolarge" || j.stage == "wait" {
        if j.stage == "wait" { self.jobOrder.removeAll { $0 == name } }
        if j.stage != "done" { try? FileManager.default.removeItem(at: PhotoModule.mediaDir().appendingPathComponent(name)) }
        self.jobs[name] = nil
        return
      }
      j.cancelled = true // läuft gerade: abbrechen, finishJob räumt auf
      j.loading?.cancel()
      j.export?.cancelExport()
    }
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    if let names = multiNames {
      multiNames = nil
      pickedMany(results, names: names)
      return
    }
    guard let item = results.first?.itemProvider, item.hasItemConformingToTypeIdentifier(UTType.movie.identifier) else {
      answer(["status": "cancel"])
      return
    }
    item.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { url, _ in
      guard let url = url else {
        self.answer(["status": "cancel"])
        return
      }
      // Kopie, die nur hier lebt (die Vorlage verschwindet nach dem Rückruf) → als MP4 ohne Ort/Gerät neu verpacken
      let src = FileManager.default.temporaryDirectory.appendingPathComponent("pick_\(UUID().uuidString).\(url.pathExtension)")
      try? FileManager.default.copyItem(at: url, to: src)
      self.exportVideo(src) { mp4 in
        try? FileManager.default.removeItem(at: src)
        guard let mp4 = mp4 else {
          self.answer(["status": "cancel"])
          return
        }
        self.io.async {
          self.deliverFile(mp4, name: "video.mp4", mime: "video/mp4", video: true)
          try? FileManager.default.removeItem(at: mp4)
        }
      }
    }
  }

  // MP4 (H.264, höchstens 1280 px) ohne Metadaten – kleiner und überall abspielbar
  private func exportVideo(_ src: URL, job: VideoJob? = nil, done: @escaping (URL?) -> Void) {
    let asset = AVURLAsset(url: src)
    guard let ex = AVAssetExportSession(asset: asset, presetName: AVAssetExportPreset1280x720) else {
      done(nil)
      return
    }
    let out = FileManager.default.temporaryDirectory.appendingPathComponent("vid_\(UUID().uuidString).mp4")
    ex.outputURL = out
    ex.outputFileType = .mp4
    ex.metadata = []
    ex.metadataItemFilter = .forSharing()
    ex.shouldOptimizeForNetworkUse = true
    if let j = job { jq.async { j.export = ex } }
    ex.exportAsynchronously {
      done(ex.status == .completed ? out : nil)
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    if let t = saveTemp {
      try? FileManager.default.removeItem(at: t)
      saveTemp = nil
      answer(false)
      return
    }
    answer(["status": "cancel"])
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    if let t = saveTemp { // „Speichern unter“ fertig
      try? FileManager.default.removeItem(at: t)
      saveTemp = nil
      answer(true)
      return
    }
    guard let url = urls.first else {
      answer(["status": "cancel"])
      return
    }
    let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
    io.async { self.deliverFile(url, name: url.lastPathComponent, mime: mime, video: false) }
  }

  // klein → Base64, groß → gleich verschlüsselt ablegen (wie Android)
  private func deliverFile(_ url: URL, name: String, mime: String, video: Bool) {
    answer(readFile(url, name: name, mime: mime, video: video, big: pendingBig))
  }

  // 0.81 herausgelöst – auch fürs Teilen an thalixcrypt (ShareInbox.swift)
  func readFile(_ url: URL, name: String, mime: String, video: Bool, big: String?, progress: ((Double) -> Void)? = nil) -> [String: Any] {
    let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)??.intValue ?? 0
    var map: [String: Any] = ["status": "ok", "name": name, "mime": mime]
    if size > MediaModule.bigMax || (size > MediaModule.maxBytes && big == nil) {
      return ["status": "toolarge"]
    }
    if size > MediaModule.maxBytes, let big = big {
      let key = SealedFile.newKey()
      guard let input = InputStream(url: url),
            let plain = try? SealedFile.seal(input: input, out: PhotoModule.mediaDir().appendingPathComponent(big), key: key, maxBytes: MediaModule.bigMax, progress: { n in progress?(size > 0 ? min(1, Double(n) / Double(size)) : 0) }) else {
        return ["status": "toolarge"]
      }
      map["big"] = true
      map["key"] = key.base64EncodedString()
      map["size"] = plain
    } else {
      guard let d = try? Data(contentsOf: url) else {
        return ["status": "unavailable"]
      }
      map["data"] = d.base64EncodedString()
      map["size"] = d.count
    }
    if video { videoInfo(url, into: &map) }
    return map
  }

  private func videoInfo(_ url: URL, into map: inout [String: Any]) {
    let asset = AVURLAsset(url: url)
    map["ms"] = CMTimeGetSeconds(asset.duration) * 1000
    if let track = asset.tracks(withMediaType: .video).first {
      let s = track.naturalSize.applying(track.preferredTransform)
      map["width"] = Int(abs(s.width))
      map["height"] = Int(abs(s.height))
    }
    let gen = AVAssetImageGenerator(asset: asset)
    gen.appliesPreferredTrackTransform = true
    gen.maximumSize = CGSize(width: 240, height: 240)
    if let cg = try? gen.copyCGImage(at: .zero, actualTime: nil), let jpeg = UIImage(cgImage: cg).jpegData(compressionQuality: 0.6) {
      map["thumb"] = jpeg.base64EncodedString()
    }
  }

  // ---------------------------------------------------------------- Speichern unter (Datei aus einem Chat)
  private func exportTemp(_ name: String, write: (URL) throws -> Void, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    let clean = name.replacingOccurrences(of: "/", with: "_")
    let url = FileManager.default.temporaryDirectory.appendingPathComponent(clean.isEmpty ? "Datei" : String(clean.prefix(120)))
    do {
      try? FileManager.default.removeItem(at: url)
      try write(url)
    } catch {
      reject("io", "Speichern fehlgeschlagen", nil)
      return
    }
    DispatchQueue.main.async {
      guard self.pending == nil, PhotoModule.top() != nil else {
        try? FileManager.default.removeItem(at: url)
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.saveTemp = url
      let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
      picker.delegate = self
      PhotoModule.show(picker, failed: {
        try? FileManager.default.removeItem(at: url)
        self.saveTemp = nil
        self.answer(false)
      })
    }
  }

  @objc(saveFile:name:mime:resolver:rejecter:)
  func saveFile(_ data: String, name: String, mime: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      self.exportTemp(name, write: { url in
        guard let d = Data(base64Encoded: data) else { throw SealedFile.Broken() }
        try d.write(to: url, options: .completeFileProtection)
      }, resolve: resolve, reject: reject)
    }
  }

  @objc(saveBigFile:key:title:mime:resolver:rejecter:)
  func saveBigFile(_ name: String, key: String, title: String, mime: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard PhotoModule.validName(name), let k = Data(base64Encoded: key) else {
      resolve(false)
      return
    }
    io.async {
      self.exportTemp(title, write: { url in
        let r = try SealedFile.Reader(url: PhotoModule.mediaDir().appendingPathComponent(name), key: k)
        guard let out = OutputStream(url: url, append: false) else { throw SealedFile.Broken() }
        try r.writeAll(to: out)
      }, resolve: resolve, reject: reject)
    }
  }

  // ---------------------------------------------------------------- Video abspielen
  private func present(_ src: VideoSource, canSave: Bool, mime: String, resolve: @escaping RCTPromiseResolveBlock) {
    DispatchQueue.main.async {
      guard PhotoModule.top() != nil else {
        resolve(false)
        return
      }
      let loader = VideoLoader(src, mime: mime)
      self.loader = loader
      let asset = AVURLAsset(url: URL(string: "cipher-video://video/\(UUID().uuidString).mp4")!)
      asset.resourceLoader.setDelegate(loader, queue: DispatchQueue(label: "cipher.video"))
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
      let p = AVPlayer(playerItem: AVPlayerItem(asset: asset))
      let pvc = AVPlayerViewController()
      pvc.player = p
      pvc.modalPresentationStyle = .fullScreen
      if canSave { // nicht im Geheimen Bereich (entscheidet die App)
        let b = UIButton(type: .system)
        b.setTitle(Tr.t("Speichern", "Save"), for: .normal)
        b.setTitleColor(UIColor(red: 0x0E / 255, green: 0x0E / 255, blue: 0x0C / 255, alpha: 1), for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: 15, weight: .semibold)
        b.backgroundColor = UIColor(red: 0xBD / 255, green: 0xFC / 255, blue: 0x4D / 255, alpha: 1)
        b.layer.cornerRadius = 15
        b.contentEdgeInsets = UIEdgeInsets(top: 7, left: 14, bottom: 7, right: 14)
        b.translatesAutoresizingMaskIntoConstraints = false
        b.addAction(UIAction { _ in self.saveVideo(src, from: pvc) }, for: .touchUpInside)
        pvc.view.addSubview(b)
        NSLayoutConstraint.activate([
          b.trailingAnchor.constraint(equalTo: pvc.view.safeAreaLayoutGuide.trailingAnchor, constant: -14),
          b.bottomAnchor.constraint(equalTo: pvc.view.safeAreaLayoutGuide.bottomAnchor, constant: -84),
        ])
      }
      PhotoModule.show(pvc, completion: { p.play() })
      resolve(true)
    }
  }

  // In die Fotos-Mediathek: kurz entschlüsselt als Datei (iOS verlangt eine Datei), sofort danach gelöscht
  private func saveVideo(_ src: VideoSource, from vc: UIViewController) {
    io.async {
      let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("thalixcrypt_\(Int(Date().timeIntervalSince1970 * 1000)).mp4")
      var ok = false
      if let out = OutputStream(url: tmp, append: false) {
        out.open()
        var pos = 0
        while pos < src.size, let piece = try? src.read(at: pos, length: 1 << 20), !piece.isEmpty {
          _ = piece.withUnsafeBytes { out.write($0.bindMemory(to: UInt8.self).baseAddress!, maxLength: piece.count) }
          pos += piece.count
        }
        out.close()
        ok = pos == src.size
      }
      let done: (Bool) -> Void = { saved in
        try? FileManager.default.removeItem(at: tmp)
        DispatchQueue.main.async {
          let a = UIAlertController(title: nil, message: saved ? Tr.t("In der Mediathek gespeichert.", "Saved to your photo library.") : Tr.t("Speichern hat nicht geklappt.", "Saving failed."), preferredStyle: .alert)
          a.addAction(UIAlertAction(title: "OK", style: .default))
          vc.present(a, animated: true)
        }
      }
      guard ok else {
        done(false)
        return
      }
      PhotoModule.saveToLibrary(reject: { _, _, _ in done(false) }, resolve: { _ in done(true) }) {
        PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: tmp, options: nil)
      }
    }
  }

  @objc(playVideo:canSave:mime:resolver:rejecter:)
  func playVideo(_ data: String, canSave: Bool, mime: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      guard let d = Data(base64Encoded: data) else {
        resolve(false)
        return
      }
      self.present(MemVideo(d), canSave: canSave, mime: mime, resolve: resolve)
    }
  }

  @objc(playVideoFile:key:canSave:mime:resolver:rejecter:)
  func playVideoFile(_ name: String, key: String, canSave: Bool, mime: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard PhotoModule.validName(name), let k = Data(base64Encoded: key),
          let r = try? SealedFile.Reader(url: PhotoModule.mediaDir().appendingPathComponent(name), key: k) else {
      resolve(false)
      return
    }
    present(r, canSave: canSave, mime: mime, resolve: resolve)
  }

  // ---------------------------------------------------------------- große Dateien hoch-/herunterladen
  @objc(uploadBig:url:token:resolver:rejecter:)
  func uploadBig(_ name: String, url: String, token: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    let f = PhotoModule.mediaDir().appendingPathComponent(name)
    guard PhotoModule.validName(name), FileManager.default.fileExists(atPath: f.path), let u = URL(string: url) else {
      resolve(["status": -2])
      return
    }
    var req = URLRequest(url: u)
    req.httpMethod = "POST"
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
    req.timeoutInterval = 120
    setProgress(name, 0)
    let task = THXURLSession().uploadTask(with: req, fromFile: f) { body, res, err in
      self.setProgress(name, nil)
      if err != nil {
        resolve(["status": 0])
        return
      }
      resolve(["status": (res as? HTTPURLResponse)?.statusCode ?? 0, "body": String(data: body ?? Data(), encoding: .utf8) ?? ""])
    }
    watch(task, name: name, upload: true)
    task.resume()
  }

  // → 200 = da und geprüft, sonst HTTP-Code, 0 = kein Netz, -1 = falscher Schlüssel/verändert
  @objc(downloadBig:url:token:key:resolver:rejecter:)
  func downloadBig(_ name: String, url: String, token: String, key: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard PhotoModule.validName(name), let u = URL(string: url), let k = Data(base64Encoded: key) else {
      resolve(-1)
      return
    }
    var req = URLRequest(url: u)
    req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    req.timeoutInterval = 120
    setProgress(name, 0)
    let task = THXURLSession().downloadTask(with: req) { tmp, res, err in
      self.setProgress(name, nil)
      guard err == nil, let tmp = tmp, let code = (res as? HTTPURLResponse)?.statusCode else {
        resolve(0)
        return
      }
      guard code == 200 else {
        resolve(code)
        return
      }
      let dest = PhotoModule.mediaDir().appendingPathComponent(name)
      let part = URL(fileURLWithPath: dest.path + ".part")
      try? FileManager.default.removeItem(at: part)
      guard (try? FileManager.default.moveItem(at: tmp, to: part)) != nil, SealedFile.verify(part, key: k) else {
        try? FileManager.default.removeItem(at: part)
        resolve(-1)
        return
      }
      try? FileManager.default.removeItem(at: dest)
      resolve((try? FileManager.default.moveItem(at: part, to: dest)) != nil ? 200 : 0)
    }
    watch(task, name: name, upload: false)
    task.resume()
  }

  private var observers = [String: NSKeyValueObservation]()
  private var sizeGuards = [String: NSKeyValueObservation]()
  private func watch(_ task: URLSessionTask, name: String, upload: Bool) {
    observers[name] = task.progress.observe(\.fractionCompleted) { p, _ in
      self.setProgress(name, p.fractionCompleted)
      if p.isFinished { DispatchQueue.main.async { self.observers[name] = nil; self.sizeGuards[name] = nil } }
    }
    if !upload {
      // 0.140 (Sicherheitsprüfung 03.12.): auch ohne Längenangabe des Servers nie mehr als erlaubt herunterladen
      sizeGuards[name] = task.observe(\.countOfBytesReceived) { t, _ in
        if t.countOfBytesReceived > Int64(MediaModule.bigMax + 2 * 1024 * 1024) {
          t.cancel()
        }
      }
    }
  }

  @objc(transferProgress:resolver:rejecter:)
  func transferProgress(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    progressLock.lock()
    let v = progress[name]
    progressLock.unlock()
    resolve(v ?? -1)
  }

  @objc(copyMedia:to:resolver:rejecter:)
  func copyMedia(_ from: String, to: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      guard PhotoModule.validName(from), PhotoModule.validName(to) else {
        resolve(false)
        return
      }
      let dir = PhotoModule.mediaDir()
      let tmp = dir.appendingPathComponent("\(to).tmp")
      try? FileManager.default.removeItem(at: tmp)
      let ok = (try? FileManager.default.copyItem(at: dir.appendingPathComponent(from), to: tmp)) != nil
        && (try? FileManager.default.moveItem(at: tmp, to: dir.appendingPathComponent(to))) != nil
      resolve(ok)
    }
  }
}
