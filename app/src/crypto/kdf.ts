// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {pbkdf2Async} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';
import {fromB64, toB64} from './b64';

// PBKDF2-SHA256 (0.43): auf dem Handy in Android selbst (schnell, KdfModule.kt), sonst (Tests auf dem Mac) in JavaScript.
// Beide liefern bitgleiche Ergebnisse. Passwörter werden vorher einheitlich normalisiert (NFC).
type Native = {pbkdf2(password: string, saltB64: string, iter: number): Promise<string>};

// react-native erst beim Aufruf laden – so laufen die Selbsttests auf dem Mac (Node) ohne die App-Umgebung
declare const require: (m: string) => {NativeModules: {Kdf?: Native}};
function nativeKdf(): Native | undefined {
  try {
    return require('react-native').NativeModules.Kdf;
  } catch {
    return undefined;
  }
}

export async function pbkdf2Sha256(password: string, salt: Uint8Array, iter: number): Promise<Uint8Array> {
  const pw = password.normalize('NFC');
  const native = nativeKdf();
  if (native) {
    try {
      return fromB64(await native.pbkdf2(pw, toB64(salt), iter));
    } catch {
      // weiter mit JavaScript
    }
  }
  return pbkdf2Async(sha256, pw, salt, {c: iter, dkLen: 32, asyncTick: 20});
}
