// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import Foundation
import UIKit

// Teilen an thalixcrypt (0.81, User 23.10.): die Share-Erweiterung (ios/ShareExt) legt Geteiltes in den gemeinsamen
// App-Group-Ordner „share/“ (Dateien + manifest.json). Die App holt es nach der Chat-Auswahl ab und löscht den Ordner.
// Gleiche Aufrufe wie Android (MediaModule.kt): getShare, clearShare, shareImage, shareFile.
enum ShareInbox {
  static let group = "group.de.thalixcrypt.app"

  static func dir() -> URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("share", isDirectory: true)
  }

  struct Item: Codable {
    let file: String
    let mime: String
    let name: String
    let size: Int
  }
  struct Manifest: Codable {
    let id: String
    let text: String?
    let items: [Item]
  }

  static func manifest() -> Manifest? {
    guard let d = dir(), let data = try? Data(contentsOf: d.appendingPathComponent("manifest.json")) else {
      return nil
    }
    return try? JSONDecoder().decode(Manifest.self, from: data)
  }

  static func file(_ index: Int) -> (URL, Item)? {
    guard let d = dir(), let m = manifest(), index >= 0, index < m.items.count else {
      return nil
    }
    return (d.appendingPathComponent(m.items[index].file), m.items[index])
  }

  static func clear() {
    if let d = dir() {
      try? FileManager.default.removeItem(at: d)
    }
  }
}

private let shareQueue = DispatchQueue(label: "cipher.share")

extension MediaModule {
  @objc(getShare:rejecter:)
  func getShare(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    guard let m = ShareInbox.manifest(), !m.items.isEmpty || !(m.text ?? "").isEmpty else {
      resolve(nil)
      return
    }
    resolve([
      "id": m.id,
      "text": m.text as Any,
      "items": m.items.enumerated().map { ["index": $0.offset, "mime": $0.element.mime, "name": $0.element.name, "size": $0.element.size] },
    ])
  }

  @objc func clearShare() {
    ShareInbox.clear()
  }

  // Geteiltes Bild: verkleinert und neu gezeichnet → ohne Metadaten (wie jedes Foto)
  @objc(shareImage:side:resolver:rejecter:)
  func shareImage(_ index: NSNumber, side: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    shareQueue.async {
      guard let (url, _) = ShareInbox.file(index.intValue), let img = UIImage(contentsOfFile: url.path) else {
        resolve(["status": "cancel"])
        return
      }
      let s = min(max(side.intValue, 128), PhotoModule.maxSide)
      let out = PhotoModule.redraw(img, maxSide: s)
      guard let jpeg = out.jpegData(compressionQuality: PhotoModule.quality) else {
        resolve(["status": "cancel"])
        return
      }
      resolve(["status": "ok", "data": jpeg.base64EncodedString(), "width": Int(out.size.width), "height": Int(out.size.height)])
    }
  }

  // Geteilte Datei/Video: wie über das „+“-Menü ausgewählt
  @objc(shareFile:name:video:resolver:rejecter:)
  func shareFile(_ index: NSNumber, name: String, video: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    shareQueue.async {
      guard let (url, item) = ShareInbox.file(index.intValue) else {
        resolve(["status": "cancel"])
        return
      }
      resolve(self.readFile(url, name: item.name, mime: item.mime, video: video, big: PhotoModule.validName(name) ? name : nil))
    }
  }
}
