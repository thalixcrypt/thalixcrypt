// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import PhotosUI
import AVFoundation
import UserNotifications

// Fotos (iPhone, 19.10.) – Gegenstück zu android/…/photo/PhotoModule.kt, gleiche Namen und Rückgaben:
//  pick(side) / capture(side) → {status: "ok", data (JPEG Base64, verkleinert, OHNE Metadaten), width, height} · "cancel" · "denied" · "unavailable"
//  crop(data, x, y, size, out) → JPEG Base64 (Profilbild)
//  saveToGallery(data) → in die Fotos-Mediathek (nur auf Knopfdruck, nicht im Geheimen Bereich – das entscheidet die App)
//  writeMedia/readMedia/deleteMedia/listMedia/wipeMedia → privater Ordner für die VERSCHLÜSSELTEN Fotos/Anhänge
// Das JPEG wird aus den reinen Bildpunkten neu gezeichnet → kein Aufnahmeort, kein Gerät, keine Zeit.
@objc(Photo)
class PhotoModule: NSObject, PHPickerViewControllerDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
  static let maxSide = 1600
  static let quality: CGFloat = 0.82
  private var pending: RCTPromiseResolveBlock?
  private weak var shown: UIViewController? // offenes Auswahl-/Kamerafenster (14.11.)
  private var pendingAt = Date.distantPast
  private var side = PhotoModule.maxSide
  private var many = false // pickMany (0.82): mehrere Fotos auf einmal
  private let io = DispatchQueue(label: "cipher.photo")

  @objc static func requiresMainQueueSetup() -> Bool { true }

  // Optik gewechselt (0.78): App-Oberfläche neu laden, damit jede Seite die neuen Farben hat
  @objc func reloadApp() {
    DispatchQueue.main.async { RCTTriggerReloadCommandListeners("Optik") }
  }

  // Zahl am App-Symbol (0.94): ungelesene Nachrichten, setzt die App selbst
  @objc func setBadge(_ n: NSNumber) {
    DispatchQueue.main.async {
      if #available(iOS 16.0, *) {
        UNUserNotificationCenter.current().setBadgeCount(n.intValue)
      } else {
        UIApplication.shared.applicationIconBadgeNumber = n.intValue
      }
    }
  }

  // Deckblatt für die App-Übersicht (0.132): Geheimer Bereich (setSecure, kommt von screenGuard.ts) bzw. Schalter
  // „Vorschau beim App-Wechsel verdecken“ (setCoverAll). Das Deckblatt selbst legt SceneDelegate beim Verlassen auf.
  @objc func setSecure(_ on: Bool) {
    DispatchQueue.main.async { PrivacyCover.secret = on }
  }
  @objc func setCoverAll(_ on: Bool) {
    DispatchQueue.main.async { PrivacyCover.all = on }
  }

  // iPhone-Simulator? (22.10.) → die App spricht dort mit einem Test-Server auf dem Mac statt mit thalixcrypt.de,
  // damit man mit eigenen Test-Konten testen kann. Auf echten iPhones immer false.
  @objc func constantsToExport() -> [AnyHashable: Any]! {
    #if targetEnvironment(simulator)
    return ["isSimulator": true]
    #else
    return ["isSimulator": false]
    #endif
  }

  // ---------------------------------------------------------------- privater Ordner
  static func mediaDir() -> URL {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    var dir = base.appendingPathComponent("media", isDirectory: true)
    if !FileManager.default.fileExists(atPath: dir.path) {
      try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
      var rv = URLResourceValues()
      rv.isExcludedFromBackup = true // nicht in iCloud-/iTunes-Sicherungen
      try? dir.setResourceValues(rv)
    }
    return dir
  }

  static func validName(_ n: String) -> Bool {
    n.range(of: "^[A-Za-z0-9_-]{6,64}$", options: .regularExpression) != nil
  }

  @objc(writeMedia:data:resolver:rejecter:)
  func writeMedia(_ name: String, data: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard PhotoModule.validName(name) else {
      reject("name", "ungültiger Name", nil)
      return
    }
    io.async {
      do {
        let f = PhotoModule.mediaDir().appendingPathComponent(name)
        try Data(data.utf8).write(to: f, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        resolve(true)
      } catch {
        reject("write", "Speichern fehlgeschlagen", nil)
      }
    }
  }

  @objc(readMedia:resolver:rejecter:)
  func readMedia(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard PhotoModule.validName(name) else {
      resolve(nil)
      return
    }
    io.async {
      let f = PhotoModule.mediaDir().appendingPathComponent(name)
      resolve((try? String(contentsOf: f, encoding: .utf8)) ?? nil)
    }
  }

  @objc(deleteMedia:resolver:rejecter:)
  func deleteMedia(_ name: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    if PhotoModule.validName(name) {
      try? FileManager.default.removeItem(at: PhotoModule.mediaDir().appendingPathComponent(name))
    }
    resolve(true)
  }

  @objc(listMedia:rejecter:)
  func listMedia(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      let names = (try? FileManager.default.contentsOfDirectory(atPath: PhotoModule.mediaDir().path)) ?? []
      resolve(names.filter { PhotoModule.validName($0) })
    }
  }

  @objc(wipeMedia:rejecter:)
  func wipeMedia(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      let dir = PhotoModule.mediaDir()
      for n in (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? [] {
        try? FileManager.default.removeItem(at: dir.appendingPathComponent(n))
      }
      resolve(true)
    }
  }

  // ---------------------------------------------------------------- Bild auswählen / aufnehmen
  static func top() -> UIViewController? {
    var vc = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.rootViewController
    while let p = vc?.presentedViewController, !p.isBeingDismissed { vc = p }
    return vc
  }

  // Fenster sicher öffnen (21.10.): Tippt man in einem Auswahl-Fenster der App (React-Native-Modal) auf „Aus der Galerie“,
  // schließt sich dieses gerade erst. Ein sofort geöffnetes Fenster würde darauf landen und mit ihm verschwinden bzw.
  // gar nicht erscheinen – danach blieb die Bildauswahl blockiert. Darum kurz warten (max. ~1,5 s), bis kein
  // React-Native-Modal mehr oben liegt und nichts mehr auf- oder zugeht.
  // 14.11.: Seit der neuen Architektur heißt das Modal RCTFabricModalHostViewController – die alte Prüfung auf
  // „RCTModalHost“ griff nie. Die Kamera landete dann auf dem schließenden Auswahl-Fenster, dessen Schließen nahm die
  // Kamera mit weg und das unsichtbare Fenster blieb liegen → App reagierte nicht mehr (iPhone, zweites Foto).
  // Bleibt ein Modal länger als ~1,5 s offen, ist es gewollt (Fenster öffnet aus einem offenen Modal) → darauf öffnen.
  static func show(_ vc: UIViewController, tries: Int = 15, completion: (() -> Void)? = nil, failed: (() -> Void)? = nil) {
    DispatchQueue.main.async {
      guard let t = top() else {
        failed?()
        return
      }
      let rnModal = String(describing: type(of: t)).contains("ModalHost")
      if tries > 0 && (rnModal || t.isBeingPresented || t.isBeingDismissed || t.transitionCoordinator != nil) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { show(vc, tries: tries - 1, completion: completion, failed: failed) }
        return
      }
      t.present(vc, animated: true, completion: completion)
    }
  }

  // 14.11.: Wurde das Fenster ohne Antwort weggenommen (z. B. von einem schließenden Modal), blieb pending für immer
  // gesetzt → jede weitere Auswahl hieß „busy“. Nach 3 s ohne sichtbares Fenster gilt die alte Anfrage als abgebrochen.
  private func unstick() {
    if pending != nil, Date().timeIntervalSince(pendingAt) > 3, shown?.presentingViewController == nil {
      answer("cancel")
    }
  }

  private func presentPicker(_ vc: UIViewController) {
    pendingAt = Date()
    shown = vc
    PhotoModule.show(vc, failed: { self.answer("cancel") })
  }

  private func answer(_ status: String) {
    pending?(["status": status])
    pending = nil
  }

  @objc(pick:resolver:rejecter:)
  func pick(_ side: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.unstick()
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.side = min(max(side.intValue, 128), PhotoModule.maxSide)
      self.many = false
      var cfg = PHPickerConfiguration() // ohne Zugriff auf die ganze Mediathek – nur das gewählte Bild
      cfg.filter = .images
      cfg.selectionLimit = 1
      let picker = PHPickerViewController(configuration: cfg)
      picker.delegate = self
      self.presentPicker(picker)
    }
  }

  // Mehrere Fotos auf einmal (0.82, User 23.10.): bis max Stück, jedes neu gezeichnet → ohne Metadaten
  @objc(pickMany:max:resolver:rejecter:)
  func pickMany(_ side: NSNumber, max: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.unstick()
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.pending = resolve
      self.many = true
      self.side = min(Swift.max(side.intValue, 128), PhotoModule.maxSide)
      var cfg = PHPickerConfiguration()
      cfg.filter = .images
      cfg.selectionLimit = min(Swift.max(max.intValue, 2), 10)
      cfg.selection = .ordered
      let picker = PHPickerViewController(configuration: cfg)
      picker.delegate = self
      self.presentPicker(picker)
    }
  }

  private func deliverMany(_ results: [PHPickerResult]) {
    let providers = results.map { $0.itemProvider }.filter { $0.canLoadObject(ofClass: UIImage.self) }
    guard !providers.isEmpty else {
      answer("cancel")
      return
    }
    var out = [[String: Any]?](repeating: nil, count: providers.count)
    let wait = DispatchGroup()
    let s = side
    for (i, p) in providers.enumerated() {
      wait.enter()
      p.loadObject(ofClass: UIImage.self) { obj, _ in
        if let img = obj as? UIImage {
          let o = PhotoModule.redraw(img, maxSide: s)
          if let jpeg = o.jpegData(compressionQuality: PhotoModule.quality) {
            out[i] = ["data": jpeg.base64EncodedString(), "width": Int(o.size.width), "height": Int(o.size.height)]
          }
        }
        wait.leave()
      }
    }
    wait.notify(queue: .main) {
      let items = out.compactMap { $0 }
      self.pending?(["status": items.isEmpty ? "cancel" : "ok", "items": items])
      self.pending = nil
    }
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    if many {
      many = false
      deliverMany(results)
      return
    }
    guard let item = results.first?.itemProvider, item.canLoadObject(ofClass: UIImage.self) else {
      answer("cancel")
      return
    }
    item.loadObject(ofClass: UIImage.self) { obj, _ in
      DispatchQueue.main.async {
        guard let img = obj as? UIImage else {
          self.answer("cancel")
          return
        }
        self.deliver(img)
      }
    }
  }

  @objc(capture:resolver:rejecter:)
  func capture(_ side: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      self.unstick()
      guard self.pending == nil, PhotoModule.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
        resolve(["status": "unavailable"])
        return
      }
      let go = {
        self.pending = resolve
        self.side = min(max(side.intValue, 128), PhotoModule.maxSide)
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = self
        self.presentPicker(picker)
      }
      switch AVCaptureDevice.authorizationStatus(for: .video) {
      case .authorized: go()
      case .notDetermined:
        AVCaptureDevice.requestAccess(for: .video) { ok in
          DispatchQueue.main.async { ok ? go() : resolve(["status": "denied"]) }
        }
      default: resolve(["status": "denied"])
      }
    }
  }

  func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
    picker.dismiss(animated: true)
    answer("cancel")
  }

  func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
    picker.dismiss(animated: true)
    guard let img = info[.originalImage] as? UIImage else {
      answer("cancel")
      return
    }
    deliver(img)
  }

  // verkleinern (längste Seite ≤ side), richtig gedreht, neu gezeichnet → ohne Metadaten
  static func redraw(_ img: UIImage, maxSide: Int) -> UIImage {
    let w = img.size.width, h = img.size.height
    let s = min(1, CGFloat(maxSide) / max(w, h))
    let size = CGSize(width: max(1, (w * s).rounded()), height: max(1, (h * s).rounded()))
    let fmt = UIGraphicsImageRendererFormat()
    fmt.scale = 1
    fmt.opaque = true
    return UIGraphicsImageRenderer(size: size, format: fmt).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
  }

  private func deliver(_ img: UIImage) {
    let resolve = pending
    pending = nil
    let side = self.side
    io.async {
      let out = PhotoModule.redraw(img, maxSide: side)
      guard let jpeg = out.jpegData(compressionQuality: PhotoModule.quality) else {
        resolve?(["status": "cancel"])
        return
      }
      resolve?(["status": "ok", "data": jpeg.base64EncodedString(), "width": Int(out.size.width), "height": Int(out.size.height)])
    }
  }

  // ---------------------------------------------------------------- Bild ins Textfeld einfügen (27.10., User)
  // Das Eingabefeld von React Native kann nur Text einfügen. Solange der Chat ein Bild erwartet (waitPaste), bietet
  // jedes mehrzeilige Textfeld bei einem kopierten Bild „Einsetzen“ an; das Bild geht dann an die App statt ins Feld.
  // Gelesen wird es genau beim Einsetzen (vom Nutzer ausgelöst) und wie jedes Foto ohne Metadaten neu gezeichnet.
  static var pasteWaiter: RCTPromiseResolveBlock?
  static var pasteSide = PhotoModule.maxSide
  private static var pasteHooked = false

  @objc(waitPaste:side:resolver:rejecter:)
  func waitPaste(_ tag: NSNumber, side: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      PhotoModule.hookPaste()
      PhotoModule.pasteWaiter?(["status": "cancel"])
      PhotoModule.pasteSide = min(max(side.intValue, 128), PhotoModule.maxSide)
      PhotoModule.pasteWaiter = resolve
    }
  }

  @objc func stopPaste() {
    DispatchQueue.main.async {
      PhotoModule.pasteWaiter?(["status": "cancel"])
      PhotoModule.pasteWaiter = nil
    }
  }

  private static func hookPaste() {
    guard !pasteHooked, let cls = NSClassFromString("RCTUITextView") else { return }
    pasteHooked = true
    let pasteSel = #selector(UIResponderStandardEditActions.paste(_:))
    let canSel = #selector(UIResponder.canPerformAction(_:withSender:))
    if let m = class_getInstanceMethod(cls, canSel) {
      typealias Fn = @convention(c) (AnyObject, Selector, Selector, Any?) -> Bool
      let orig = unsafeBitCast(method_getImplementation(m), to: Fn.self)
      let block: @convention(block) (AnyObject, Selector, Any?) -> Bool = { obj, action, sender in
        if action == pasteSel && PhotoModule.pasteWaiter != nil && UIPasteboard.general.hasImages {
          return true
        }
        return orig(obj, canSel, action, sender)
      }
      let imp = imp_implementationWithBlock(block)
      if !class_addMethod(cls, canSel, imp, method_getTypeEncoding(m)) {
        method_setImplementation(m, imp)
      }
    }
    if let m = class_getInstanceMethod(cls, pasteSel) {
      typealias Fn = @convention(c) (AnyObject, Selector, Any?) -> Void
      let orig = unsafeBitCast(method_getImplementation(m), to: Fn.self)
      let block: @convention(block) (AnyObject, Any?) -> Void = { obj, sender in
        guard let r = PhotoModule.pasteWaiter, UIPasteboard.general.hasImages, let img = UIPasteboard.general.image else {
          orig(obj, pasteSel, sender)
          return
        }
        PhotoModule.pasteWaiter = nil
        let side = PhotoModule.pasteSide
        DispatchQueue.global(qos: .userInitiated).async {
          let out = PhotoModule.redraw(img, maxSide: side) // neu gezeichnet → keine Metadaten
          guard let jpeg = out.jpegData(compressionQuality: PhotoModule.quality) else {
            r(["status": "cancel"])
            return
          }
          r(["status": "ok", "data": jpeg.base64EncodedString(), "width": Int(out.size.width), "height": Int(out.size.height)])
        }
      }
      let imp = imp_implementationWithBlock(block)
      if !class_addMethod(cls, pasteSel, imp, method_getTypeEncoding(m)) {
        method_setImplementation(m, imp)
      }
    }
  }

  // ---------------------------------------------------------------- Bild aus der Zwischenablage (0.74, Tester 21.10.)
  // hasImages fragt nur die Art des Inhalts ab (ohne „eingesetzt aus …“-Hinweis); gelesen wird erst auf Knopfdruck.
  @objc(clipboardHasImage:rejecter:)
  func clipboardHasImage(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(UIPasteboard.general.hasImages) }
  }

  // Kennung des aktuellen Zwischenablage-Inhalts (0.82): ändert sich bei jedem neuen Kopieren – damit die Leiste
  // „Kopiertes Bild senden“ nach ✕/Senden nicht für dasselbe Bild immer wieder erscheint
  @objc(clipboardStamp:rejecter:)
  func clipboardStamp(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async { resolve(String(UIPasteboard.general.changeCount)) }
  }

  @objc(clipboardImage:resolver:rejecter:)
  func clipboardImage(_ side: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard let img = UIPasteboard.general.image else {
        resolve(["status": "cancel"])
        return
      }
      let s = min(max(side.intValue, 128), PhotoModule.maxSide)
      self.io.async {
        let out = PhotoModule.redraw(img, maxSide: s) // neu gezeichnet → keine Metadaten
        guard let jpeg = out.jpegData(compressionQuality: PhotoModule.quality) else {
          resolve(["status": "cancel"])
          return
        }
        resolve(["status": "ok", "data": jpeg.base64EncodedString(), "width": Int(out.size.width), "height": Int(out.size.height)])
      }
    }
  }

  // Bild kopieren (0.81): entschlüsseltes JPEG (ohne Metadaten) in die Zwischenablage – als JPEG und als Bild,
  // damit Fotos, Nachrichten, WhatsApp usw. es einsetzen können. Nur auf diesem Gerät (nicht über iCloud an den Mac).
  @objc(copyImage:resolver:rejecter:)
  func copyImage(_ data: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let jpeg = Data(base64Encoded: data), let img = UIImage(data: jpeg) else {
      resolve(false)
      return
    }
    DispatchQueue.main.async {
      UIPasteboard.general.setItems([["public.jpeg": jpeg, "public.png": img.pngData() ?? jpeg]], options: [.localOnly: true])
      resolve(true)
    }
  }

  // ---------------------------------------------------------------- Profilbild zuschneiden
  @objc(crop:x:y:size:out:resolver:rejecter:)
  func crop(_ data: String, x: NSNumber, y: NSNumber, size: NSNumber, out: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    io.async {
      guard let d = Data(base64Encoded: data), let img = UIImage(data: d), let cg = PhotoModule.redraw(img, maxSide: 100_000).cgImage else {
        reject("crop", "Zuschneiden fehlgeschlagen", nil)
        return
      }
      let side = min(max(1, size.intValue), min(cg.width, cg.height))
      let left = min(max(0, x.intValue), cg.width - side)
      let top = min(max(0, y.intValue), cg.height - side)
      guard let part = cg.cropping(to: CGRect(x: left, y: top, width: side, height: side)) else {
        reject("crop", "Zuschneiden fehlgeschlagen", nil)
        return
      }
      let target = min(max(64, out.intValue), 1024)
      let small = PhotoModule.redraw(UIImage(cgImage: part), maxSide: target)
      guard let jpeg = small.jpegData(compressionQuality: 0.85) else {
        reject("crop", "Zuschneiden fehlgeschlagen", nil)
        return
      }
      resolve(jpeg.base64EncodedString())
    }
  }

  // ---------------------------------------------------------------- in die Mediathek speichern
  @objc(saveToGallery:resolver:rejecter:)
  func saveToGallery(_ data: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let d = Data(base64Encoded: data) else {
      reject("save", "Speichern fehlgeschlagen", nil)
      return
    }
    PhotoModule.saveToLibrary(reject: reject, resolve: resolve) { PHAssetCreationRequest.forAsset().addResource(with: .photo, data: d, options: nil) }
  }

  static func saveToLibrary(reject: @escaping RCTPromiseRejectBlock, resolve: @escaping RCTPromiseResolveBlock, change: @escaping () -> Void) {
    PHPhotoLibrary.requestAuthorization(for: .addOnly) { st in
      guard st == .authorized || st == .limited else {
        reject("denied", "Keine Erlaubnis für die Mediathek", nil)
        return
      }
      PHPhotoLibrary.shared().performChanges(change) { ok, _ in
        ok ? resolve(true) : reject("save", "Speichern fehlgeschlagen", nil)
      }
    }
  }
}

// Deckblatt beim App-Wechsel (0.132, Sicherheitsprüfung): iOS fotografiert die App für die App-Übersicht, sobald man sie
// verlässt. Liegt dann ein geheimer Chat vorne (oder ist der Schalter an), kommt vorher der Startbildschirm darüber.
enum PrivacyCover {
  static var secret = false
  static var all = false
  private static weak var view: UIView?

  static func show(in window: UIWindow?) {
    guard (secret || all), view == nil, let window else { return }
    let cover = UIStoryboard(name: "LaunchScreen", bundle: nil).instantiateInitialViewController()?.view ?? UIView()
    cover.frame = window.bounds
    cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    window.addSubview(cover)
    view = cover
  }

  static func hide() {
    view?.removeFromSuperview()
    view = nil
  }
}
