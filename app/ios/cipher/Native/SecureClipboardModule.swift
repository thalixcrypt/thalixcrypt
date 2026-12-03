// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import UIKit
import UniformTypeIdentifiers

// Passwort kopieren (iPhone, 19.10.) – Gegenstück zu SecureClipboardModule.kt: nur auf diesem Gerät
// (nicht über die geteilte Zwischenablage an Mac/iPad) und läuft nach 30 Sekunden von selbst ab.
@objc(SecureClipboard)
class SecureClipboardModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { true }

  @objc(copySecret:resolver:rejecter:)
  func copySecret(_ text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: text]],
                                    options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(30)])
      resolve(true)
    }
  }

  @objc(clearIf:resolver:rejecter:)
  func clearIf(_ text: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      if UIPasteboard.general.string == text {
        UIPasteboard.general.items = []
        resolve(true)
      } else {
        resolve(false)
      }
    }
  }
}
