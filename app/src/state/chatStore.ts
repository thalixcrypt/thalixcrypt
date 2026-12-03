// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Verschlüsselte Ablage der Chats (0.21) – ersetzt das Speichern aller Chats als EIN großer Tresor-Eintrag.
//
// - Ablage: MMKV (schnelle Mini-Datenbank im App-Speicher, nur diese App kommt heran), siehe chatDb.ts.
// - Jeder Chat ist ein eigener Eintrag → es wird nur geschrieben, was sich geändert hat (spart Akku/Rechenzeit).
// - Jeder Eintrag ist mit AES-256-GCM verschlüsselt. Der Schlüssel (32 Byte Zufall) liegt im Tresor des
//   Handys (Android-Keystore). Ohne ihn sind die Daten nur Zeichensalat – auch bei einer Sicherung des Speichers.
// - Eintragsnamen sind verschleiert (die Chat-Kennung enthält den Kontaktnamen) und in die Verschlüsselung
//   eingebunden ("additional data"): Einträge können nicht unbemerkt vertauscht werden.
// - Sicherheitsnetz: Kann ein Eintrag nicht gelesen werden, bleibt er trotzdem in der Liste ("missing") und wird
//   NIE durch Speichern verworfen – nur ausdrückliches Löschen entfernt Chats.
// - Abmelden löscht Einträge UND Schlüssel.
// Test (ohne Handy): node --import ./test/ts-resolve.mjs test/chatStore.test.mjs

import {gcm} from '@noble/ciphers/aes.js';
import {hmac} from '@noble/hashes/hmac.js';
import {sha256} from '@noble/hashes/sha2.js';
import {fromB64, toB64, toHex} from '../crypto/b64';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

export type Db = {
  getString(k: string): string | undefined;
  set(k: string, v: string): void;
  remove(k: string): boolean | void;
  contains(k: string): boolean;
  getAllKeys(): string[];
  clearAll(): void;
  trim(): void;
};
export type KeyVault = {
  load(): Promise<string | null>; // null = Schlüssel gibt es sicher nicht · wirft = gerade nicht lesbar
  save(k: string): Promise<void>;
  remove(): Promise<void>;
};
export type Head<M> = {owner: string; ids: string[]; meta: M};

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string) => new TextEncoder().encode(s);

export function seal(key: Uint8Array, name: string, value: unknown): string {
  const nonce = rnd(12);
  const ct = gcm(key, nonce, utf8(name)).encrypt(utf8(JSON.stringify(value)));
  const out = new Uint8Array(12 + ct.length);
  out.set(nonce, 0);
  out.set(ct, 12);
  return 'v1:' + toB64(out);
}

export function open<T>(key: Uint8Array, name: string, stored: string | undefined): T | null {
  if (!stored || !stored.startsWith('v1:')) {
    return null;
  }
  try {
    const raw = fromB64(stored.slice(3));
    const plain = gcm(key, raw.slice(0, 12), utf8(name)).decrypt(raw.slice(12));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null; // beschädigt oder falscher Schlüssel
  }
}

// ns = Bereich ("server" oder "fake" für die Simulator-Bots)
const headName = (ns: string) => `${ns}:head`;
const chatName = (key: Uint8Array, ns: string, id: string) => `${ns}:c:` + toHex(hmac(sha256, key, utf8(id))).slice(0, 32);
const legacyName = (ns: string, id: string) => `${ns}:c:${id}`; // Vorabversion (nur Simulator): offene Namen

export function makeChatStore(db: Db, vault: KeyVault) {
  let keyPromise: Promise<Uint8Array> | null = null;
  // Schlüssel holen oder beim ersten Mal anlegen. Wird erst benutzt, wenn er sicher im Tresor steht.
  function dataKey(): Promise<Uint8Array> {
    if (!keyPromise) {
      keyPromise = (async () => {
        const s = await vault.load();
        if (s) {
          return fromB64(s);
        }
        if (db.getAllKeys().some(k => k.endsWith(':head'))) {
          // 22.10. (iPhone: „Chats nach jedem Neustart leer“): Daten da, Schlüssel sicher weg (Abmelden, neu
          // angemeldet, Gerät aus einer Sicherung) → die Daten sind nie wieder lesbar. Früher blieb die Ablage dann
          // für immer gesperrt und NICHTS wurde mehr gespeichert. Jetzt: unlesbare Reste weg, neu anfangen.
          // (Ist der Tresor nur gerade nicht lesbar, wirft vault.load() – dann bleibt alles unangetastet.)
          db.clearAll();
          db.trim();
        }
        const k = toB64(rnd(32));
        await vault.save(k);
        if ((await vault.load()) !== k) {
          throw new Error('Schlüssel konnte nicht gespeichert werden');
        }
        return fromB64(k);
      })();
      keyPromise.catch(() => {
        keyPromise = null; // beim nächsten Mal neu versuchen
      });
    }
    return keyPromise;
  }

  // missing = Chats laut Liste, die (gerade) nicht lesbar sind – werden beim Speichern beibehalten
  // legacy = mindestens ein Eintrag noch unter offenem Namen → beim nächsten Speichern alle neu schreiben
  async function load<C, M>(ns: string): Promise<{head: Head<M>; chats: C[]; missing: string[]; legacy: boolean} | null> {
    if (!db.contains(headName(ns))) {
      return null;
    }
    const key = await dataKey();
    if (!db.contains(headName(ns))) {
      return null; // unlesbare Reste wurden eben weggeräumt (dataKey)
    }
    const head = open<Head<M>>(key, headName(ns), db.getString(headName(ns)));
    if (!head) {
      throw new Error('Chat-Liste nicht lesbar'); // NICHT als "leer" behandeln
    }
    const chats: C[] = [];
    const missing: string[] = [];
    let legacy = false;
    for (const id of head.ids) {
      const name = chatName(key, ns, id);
      let c = open<C>(key, name, db.getString(name));
      if (!c) {
        c = open<C>(key, legacyName(ns, id), db.getString(legacyName(ns, id)));
        legacy = legacy || !!c;
      }
      if (c) {
        chats.push(c);
      } else {
        missing.push(id);
      }
    }
    return {head, chats, missing, legacy};
  }

  // Nur Geänderte schreiben. removed = ausdrücklich gelöschte Chats.
  // compact = danach Datei neu schreiben (alte, gelöschte Inhalte verschwinden auch physisch).
  async function save<M>(ns: string, head: Head<M>, changed: Array<{id: string}>, removed: string[], compact: boolean) {
    const key = await dataKey();
    let legacy = false;
    const dropLegacy = (id: string) => {
      if (db.contains(legacyName(ns, id))) {
        db.remove(legacyName(ns, id));
        legacy = true;
      }
    };
    for (const c of changed) {
      const name = chatName(key, ns, c.id);
      db.set(name, seal(key, name, c));
      dropLegacy(c.id);
    }
    for (const id of removed) {
      db.remove(chatName(key, ns, id));
      dropLegacy(id);
    }
    // verwaiste Einträge mit offenem Namen (Vorabversion), die in keiner Liste mehr stehen → weg
    const listed = new Set(head.ids);
    for (const k of db.getAllKeys()) {
      const rest = k.startsWith(`${ns}:c:`) ? k.slice(ns.length + 3) : null;
      if (rest !== null && !/^[0-9a-f]{32}$/.test(rest) && !listed.has(rest)) {
        db.remove(k);
        legacy = true;
      }
    }
    db.set(headName(ns), seal(key, headName(ns), head));
    if (compact || legacy) {
      db.trim();
    }
  }

  // Abmelden / Konto weg: alles löschen, auch den Schlüssel
  async function clear() {
    db.clearAll();
    db.trim();
    keyPromise = null;
    await vault.remove();
  }

  return {load, save, clear};
}
