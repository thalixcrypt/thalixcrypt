// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import Foundation
import CommonCrypto

// PBKDF2-SHA256 (iPhone, 19.10.) – Gegenstück zu android/…/files/KdfModule.kt, bitgleich zu noble (src/crypto/kdf.ts).
// In JavaScript dauerten 310.000 Runden Minuten, hier Sekundenbruchteile.
@objc(Kdf)
class KdfModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc(pbkdf2:saltB64:iter:resolver:rejecter:)
  func pbkdf2(_ password: String, saltB64: String, iter: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let salt = Data(base64Encoded: saltB64) else {
        reject("kdf", "Berechnung fehlgeschlagen", nil)
        return
      }
      let pw = Array(password.utf8)
      var out = [UInt8](repeating: 0, count: 32)
      let status = salt.withUnsafeBytes { s in
        CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2), password, pw.count,
                             s.bindMemory(to: UInt8.self).baseAddress, salt.count,
                             CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iter.intValue), &out, out.count)
      }
      if status == kCCSuccess {
        resolve(Data(out).base64EncodedString())
      } else {
        reject("kdf", "Berechnung fehlgeschlagen", nil)
      }
    }
  }
}
