// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import Foundation
import CryptoKit

// Große Videos und Dateien (iPhone, 19.10.) – bitgleich zu android/…/media/SealedFile.kt und tools/e2e-bot.mjs:
// Zufall(8) ‖ Stück 0 ‖ Stück 1 ‖ … – jedes Stück 256 KB Inhalt, AES-256-GCM,
// Nonce = Zufall(8) ‖ Stücknummer (4 Byte, groß-endian), Zusatzdaten = 1 Byte „letztes Stück?“ (1/0).
enum SealedFile {
  static let chunk = 256 * 1024
  static let tag = 16
  static let head = 8
  static let full = chunk + tag

  struct TooLarge: Error {}
  struct Broken: Error {}

  static func newKey() -> Data {
    var b = [UInt8](repeating: 0, count: 32)
    _ = SecRandomCopyBytes(kSecRandomDefault, b.count, &b)
    return Data(b)
  }

  static func nonce(_ prefix: Data, _ i: Int) -> AES.GCM.Nonce {
    var n = prefix.prefix(head)
    n.append(contentsOf: [UInt8((i >> 24) & 0xff), UInt8((i >> 16) & 0xff), UInt8((i >> 8) & 0xff), UInt8(i & 0xff)])
    return try! AES.GCM.Nonce(data: n)
  }

  // Inhalt → verschlüsselte Datei (erst .tmp, dann umbenannt). Gibt die Größe des Inhalts zurück.
  static func seal(input: InputStream, out: URL, key: Data, maxBytes: Int, progress: (Int) -> Void = { _ in }) throws -> Int {
    let tmp = URL(fileURLWithPath: out.path + ".tmp")
    var prefixBytes = [UInt8](repeating: 0, count: head)
    _ = SecRandomCopyBytes(kSecRandomDefault, head, &prefixBytes)
    let prefix = Data(prefixBytes)
    let k = SymmetricKey(data: key)
    FileManager.default.createFile(atPath: tmp.path, contents: nil, attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    guard let h = try? FileHandle(forWritingTo: tmp) else { throw Broken() }
    var total = 0
    do {
      defer { try? h.close() }
      try h.write(contentsOf: prefix)
      input.open()
      defer { input.close() }
      func readFull() -> Data {
        var d = Data(capacity: chunk)
        var buf = [UInt8](repeating: 0, count: 64 * 1024)
        while d.count < chunk {
          let n = input.read(&buf, maxLength: min(buf.count, chunk - d.count))
          if n <= 0 { break }
          d.append(buf, count: n)
        }
        return d
      }
      var cur = readFull()
      var index = 0
      while true {
        let next = cur.count == chunk ? readFull() : Data()
        let last = next.isEmpty
        total += cur.count
        if total > maxBytes { throw TooLarge() }
        let box = try AES.GCM.seal(cur, using: k, nonce: nonce(prefix, index), authenticating: Data([last ? 1 : 0]))
        try h.write(contentsOf: box.ciphertext)
        try h.write(contentsOf: box.tag)
        progress(total)
        if last { break }
        cur = next
        index += 1
      }
    } catch {
      try? FileManager.default.removeItem(at: tmp)
      throw error
    }
    try? FileManager.default.removeItem(at: out)
    try FileManager.default.moveItem(at: tmp, to: out)
    return total
  }

  static func chunks(_ sealedSize: Int) -> Int {
    let body = sealedSize - head
    if body < tag { return 0 }
    return (body + full - 1) / full
  }

  static func plainSize(_ sealedSize: Int) -> Int {
    let n = chunks(sealedSize)
    return n == 0 ? -1 : sealedSize - head - n * tag
  }

  // Lesen an beliebiger Stelle (Video-Player); merkt sich das zuletzt entschlüsselte Stück.
  final class Reader {
    private let h: FileHandle
    private let key: SymmetricKey
    private let prefix: Data
    private let length: Int
    let count: Int
    let size: Int
    private var cachedIndex = -1
    private var cached = Data()
    private let lock = NSLock()

    init(url: URL, key: Data) throws {
      h = try FileHandle(forReadingFrom: url)
      length = Int((try? FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)??.intValue ?? 0)
      count = SealedFile.chunks(length)
      size = SealedFile.plainSize(length)
      guard count > 0, size >= 0 else {
        try? h.close()
        throw Broken()
      }
      prefix = try h.read(upToCount: SealedFile.head) ?? Data()
      self.key = SymmetricKey(data: key)
    }

    deinit { try? h.close() }

    func chunk(_ i: Int) throws -> Data {
      lock.lock()
      defer { lock.unlock() }
      if i == cachedIndex { return cached }
      let start = SealedFile.head + i * SealedFile.full
      let len = min(SealedFile.full, length - start)
      guard len >= SealedFile.tag else { throw Broken() }
      try h.seek(toOffset: UInt64(start))
      guard let buf = try h.read(upToCount: len), buf.count == len else { throw Broken() }
      let box = try AES.GCM.SealedBox(nonce: SealedFile.nonce(prefix, i), ciphertext: buf.prefix(len - SealedFile.tag), tag: buf.suffix(SealedFile.tag))
      cached = try AES.GCM.open(box, using: key, authenticating: Data([i == count - 1 ? 1 : 0]))
      cachedIndex = i
      return cached
    }

    // Bytes ab position (höchstens length) – für den Video-Player
    func read(at position: Int, length want: Int) throws -> Data {
      var out = Data()
      var pos = position
      while out.count < want && pos < size {
        let i = pos / SealedFile.chunk
        let c = try chunk(i)
        let inChunk = pos - i * SealedFile.chunk
        let n = min(want - out.count, c.count - inChunk)
        if n <= 0 { break }
        out.append(c.subdata(in: inChunk..<(inChunk + n)))
        pos += n
      }
      return out
    }

    func writeAll(to out: OutputStream) throws {
      out.open()
      defer { out.close() }
      for i in 0..<count {
        let c = try chunk(i)
        _ = c.withUnsafeBytes { out.write($0.bindMemory(to: UInt8.self).baseAddress!, maxLength: c.count) }
      }
    }
  }

  static func verify(_ url: URL, key: Data) -> Bool {
    guard let r = try? Reader(url: url, key: key) else { return false }
    for i in 0..<r.count {
      if (try? r.chunk(i)) == nil { return false }
    }
    return true
  }
}
