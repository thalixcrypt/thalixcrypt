// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import UniformTypeIdentifiers

// Sicherungsdatei speichern / öffnen (iPhone, 19.10.) – Gegenstück zu BackupFileModule.kt, über das
// „Dateien“-Fenster von iOS. save → true / null (abgebrochen), open → Text / null.
@objc(BackupFile)
class BackupFileModule: NSObject, UIDocumentPickerDelegate {
  private var resolve: RCTPromiseResolveBlock?
  private var reject: RCTPromiseRejectBlock?
  private var opening = false
  private var tempFile: URL?
  private let maxBytes = 20 * 1024 * 1024

  @objc static func requiresMainQueueSetup() -> Bool { true }

  private func top() -> UIViewController? {
    var vc = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first?.rootViewController
    while let p = vc?.presentedViewController { vc = p }
    return vc
  }

  @objc(save:text:resolver:rejecter:)
  func save(_ fileName: String, text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.resolve == nil, self.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      let name = fileName.replacingOccurrences(of: "/", with: "_")
      let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
      do {
        try text.data(using: .utf8)?.write(to: url, options: .completeFileProtection)
      } catch {
        reject("io", "Datei nicht beschreibbar", nil)
        return
      }
      self.tempFile = url
      self.opening = false
      self.resolve = resolve
      self.reject = reject
      let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
      picker.delegate = self
      PhotoModule.show(picker, failed: { self.finish(nil) })
    }
  }

  @objc(open:rejecter:)
  func open(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      guard self.resolve == nil, self.top() != nil else {
        reject("busy", "gerade nicht möglich", nil)
        return
      }
      self.opening = true
      self.resolve = resolve
      self.reject = reject
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
      picker.delegate = self
      PhotoModule.show(picker, failed: { self.finish(nil) })
    }
  }

  private func finish(_ value: Any?, error: String? = nil) {
    if let f = tempFile { try? FileManager.default.removeItem(at: f) }
    tempFile = nil
    if let e = error { reject?("io", e, nil) } else { resolve?(value) }
    resolve = nil
    reject = nil
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish(nil)
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    guard opening else {
      finish(true)
      return
    }
    guard let url = urls.first else {
      finish(nil)
      return
    }
    let access = url.startAccessingSecurityScopedResource()
    defer { if access { url.stopAccessingSecurityScopedResource() } }
    guard let data = try? Data(contentsOf: url) else {
      finish(nil, error: "Datei nicht lesbar")
      return
    }
    if data.count > maxBytes {
      finish(nil, error: "Datei zu groß")
      return
    }
    finish(String(data: data, encoding: .utf8))
  }
}
