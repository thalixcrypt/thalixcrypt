// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import UniformTypeIdentifiers

// Share-Erweiterung (0.81, User 23.10.): erscheint im Teilen-Menü des iPhones als „thalixcrypt“.
// Sie verschlüsselt und sendet NICHTS selbst – sie legt das Geteilte nur in den gemeinsamen App-Group-Ordner
// „share/“ (Dateien + manifest.json) und öffnet thalixcrypt. Dort wählt man den Chat (ShareInbox.swift + ShareScreen).
// Klappt das Öffnen nicht, holt die App es beim nächsten Öffnen ab.
final class ShareViewController: UIViewController {
  private let group = "group.de.thalixcrypt.app"
  private let maxItems = 10
  private let maxBytes = 100 * 1024 * 1024
  private let label = UILabel()
  private let button = UIButton(type: .system)

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor(red: 0.055, green: 0.055, blue: 0.047, alpha: 1)
    let card = UIView()
    card.backgroundColor = UIColor(red: 0.09, green: 0.094, blue: 0.08, alpha: 1)
    card.layer.cornerRadius = 22
    card.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)
    label.text = NSLocalizedString("Wird vorbereitet …", comment: "")
    label.textColor = UIColor(red: 0.95, green: 0.95, blue: 0.93, alpha: 1)
    label.font = .systemFont(ofSize: 17, weight: .semibold)
    label.numberOfLines = 0
    label.textAlignment = .center
    label.translatesAutoresizingMaskIntoConstraints = false
    button.setTitle("OK", for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 17, weight: .heavy)
    button.setTitleColor(UIColor(red: 0.04, green: 0.05, blue: 0.04, alpha: 1), for: .normal)
    button.backgroundColor = UIColor(red: 0.74, green: 0.99, blue: 0.30, alpha: 1)
    button.layer.cornerRadius = 16
    button.isHidden = true
    button.translatesAutoresizingMaskIntoConstraints = false
    button.addTarget(self, action: #selector(done), for: .touchUpInside)
    card.addSubview(label)
    card.addSubview(button)
    NSLayoutConstraint.activate([
      card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      card.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
      card.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
      label.topAnchor.constraint(equalTo: card.topAnchor, constant: 26),
      label.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
      label.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
      button.topAnchor.constraint(equalTo: label.bottomAnchor, constant: 20),
      button.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 20),
      button.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -20),
      button.heightAnchor.constraint(equalToConstant: 50),
      button.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -20),
    ])
    collect()
  }

  private struct Item: Codable {
    let file: String
    let mime: String
    let name: String
    let size: Int
  }
  private struct Manifest: Codable {
    let id: String
    let text: String?
    let items: [Item]
  }

  private func collect() {
    guard let base = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
      finish(ok: false)
      return
    }
    let dir = base.appendingPathComponent("share", isDirectory: true)
    try? FileManager.default.removeItem(at: dir) // immer nur EIN geteilter Vorgang
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)

    let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
    var items: [Item] = []
    var texts: [String] = []
    let lock = NSLock()
    let wait = DispatchGroup()

    for (n, p) in providers.prefix(maxItems).enumerated() {
      // Reihenfolge: Bild, Video, Datei – sonst Link oder Text (Links/Text sind auch „data“, darum zuletzt)
      let has = { (t: UTType) in p.hasItemConformingToTypeIdentifier(t.identifier) }
      let isFile = has(.fileURL) || (has(.data) && !has(.url) && !has(.plainText))
      let fileType: UTType? = has(.image) ? .image : has(.movie) ? .movie : isFile ? .data : nil
      if let t = fileType {
        wait.enter()
        p.loadFileRepresentation(forTypeIdentifier: t.identifier) { url, _ in
          defer { wait.leave() }
          guard let url = url else {
            return
          }
          let size = (try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)??.intValue ?? 0
          guard size > 0, size <= self.maxBytes else {
            return
          }
          let ext = url.pathExtension.isEmpty ? (t.preferredFilenameExtension ?? "bin") : url.pathExtension
          let name = "\(n).\(ext)"
          do {
            try FileManager.default.copyItem(at: url, to: dir.appendingPathComponent(name))
          } catch {
            return
          }
          let mime = UTType(filenameExtension: ext)?.preferredMIMEType ?? t.preferredMIMEType ?? "application/octet-stream"
          lock.lock()
          items.append(Item(file: name, mime: mime, name: url.lastPathComponent, size: size))
          lock.unlock()
        }
      } else if p.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
        wait.enter()
        p.loadItem(forTypeIdentifier: UTType.url.identifier) { v, _ in
          if let u = v as? URL {
            lock.lock()
            texts.append(u.absoluteString)
            lock.unlock()
          }
          wait.leave()
        }
      } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
        wait.enter()
        p.loadItem(forTypeIdentifier: UTType.plainText.identifier) { v, _ in
          if let s = v as? String {
            lock.lock()
            texts.append(s)
            lock.unlock()
          }
          wait.leave()
        }
      }
    }
    // Text, den die Teilen-Ansicht selbst mitliefert (z. B. Safari: Seitentitel)
    wait.notify(queue: .main) {
      let text = texts.joined(separator: "\n").prefix(20000)
      guard !items.isEmpty || !text.isEmpty else {
        self.finish(ok: false)
        return
      }
      let m = Manifest(id: String(Int(Date().timeIntervalSince1970 * 1000)), text: text.isEmpty ? nil : String(text), items: items.sorted { $0.file < $1.file })
      do {
        try JSONEncoder().encode(m).write(to: dir.appendingPathComponent("manifest.json"), options: .atomic)
      } catch {
        self.finish(ok: false)
        return
      }
      self.finish(ok: true)
    }
  }

  private func finish(ok: Bool) {
    if ok && openApp() {
      extensionContext?.completeRequest(returningItems: nil)
      return
    }
    label.text = ok
      ? NSLocalizedString("Bereit! Öffne thalixcrypt und wähle den Chat.", comment: "")
      : NSLocalizedString("Das lässt sich leider nicht mit thalixcrypt teilen.", comment: "")
    button.isHidden = false
  }

  // Erweiterungen dürfen Apps eigentlich nicht öffnen – über die Responder-Kette geht es bei Share-Erweiterungen trotzdem
  private func openApp() -> Bool {
    guard let url = URL(string: "thalixcrypt://teilen") else {
      return false
    }
    var r: UIResponder? = self
    while let cur = r {
      if let app = cur as? UIApplication {
        app.open(url, options: [:], completionHandler: nil)
        return true
      }
      r = cur.next
    }
    return false
  }

  @objc private func done() {
    extensionContext?.completeRequest(returningItems: nil)
  }
}
