// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Verschlüsselte Ablage für Schlüssel der Ende-zu-Ende-Verschlüsselung (28.10.) – wie die Chat-Ablage (chatStore.ts):
// Einträge liegen AES-256-GCM-verschlüsselt in MMKV, nur ein kleiner Datenschlüssel (32 Byte) im Tresor des Handys.
//
// Warum (User 28.10., Nutzerin, Huawei/Xiaomi): Der MLS-Vorrat war EIN großer Tresor-Eintrag. Auf manchen Handys ließ
// er sich nicht speichern – der Fehler wurde verschluckt, die App lud trotzdem Schlüssel-Pakete hoch, deren geheimen
// Teil sie nicht mehr hatte. Folge: niemand konnte ihr schreiben (nur 1 Haken), und bei jedem Start entstand ein
// neuer Ausweis (Dreieck blieb). Darum hier: jedes Speichern wird zurückgelesen und geprüft, sonst Fehler.
//
// - get: null = Eintrag gibt es sicher nicht · wirft = gerade nicht lesbar (NIE als „leer“ behandeln)
// - set: wirft, wenn der Wert danach nicht genau so wieder lesbar ist
// Test (ohne Handy): node --import ./test/ts-resolve.mjs test/sealedKv.test.mjs

import {hmac} from '@noble/hashes/hmac.js';
import {sha256} from '@noble/hashes/sha2.js';
import {fromB64, toB64, toHex} from '../crypto/b64';
import {open, seal, type Db, type KeyVault} from './chatStore';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));

export function makeSealedKv(db: Db, vault: KeyVault) {
  let keyPromise: Promise<Uint8Array> | null = null;
  function dataKey(): Promise<Uint8Array> {
    if (!keyPromise) {
      keyPromise = (async () => {
        const s = await vault.load(); // wirft, wenn der Tresor gerade nicht lesbar ist
        if (s) {
          return fromB64(s);
        }
        if (db.getAllKeys().length) {
          db.clearAll(); // Schlüssel sicher weg → Reste sind nie wieder lesbar
          db.trim();
        }
        const k = toB64(rnd(32));
        await vault.save(k);
        if ((await vault.load()) !== k) {
          throw new Error('Datenschlüssel nicht speicherbar');
        }
        return fromB64(k);
      })();
      keyPromise.catch(() => {
        keyPromise = null;
      });
    }
    return keyPromise;
  }
  // Eintragsnamen verschleiert (enthalten Kontaktnamen)
  const nameOf = (key: Uint8Array, name: string) => 'k:' + toHex(hmac(sha256, key, new TextEncoder().encode(name))).slice(0, 32);

  async function get<T>(name: string): Promise<T | null> {
    if (!db.getAllKeys().length) {
      return null; // noch nie etwas gespeichert – Tresor gar nicht erst anfassen
    }
    const key = await dataKey();
    const n = nameOf(key, name);
    if (!db.contains(n)) {
      return null;
    }
    const v = open<T>(key, n, db.getString(n));
    if (v === null) {
      throw new Error('Eintrag nicht lesbar');
    }
    return v;
  }

  async function set(name: string, value: unknown) {
    const key = await dataKey();
    const n = nameOf(key, name);
    const sealed = seal(key, n, value);
    db.set(n, sealed);
    if (db.getString(n) !== sealed || JSON.stringify(open(key, n, db.getString(n))) !== JSON.stringify(value)) {
      throw new Error('Speichern nicht bestätigt');
    }
  }

  async function remove(name: string) {
    if (!db.getAllKeys().length) {
      return;
    }
    const key = await dataKey();
    db.remove(nameOf(key, name));
  }

  async function clear() {
    db.clearAll();
    db.trim();
    keyPromise = null;
    await vault.remove();
  }

  return {get, set, remove, clear};
}
