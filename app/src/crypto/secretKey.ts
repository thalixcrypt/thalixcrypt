// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Eigener Schlüssel für den Geheimen Bereich (17.11., Sicherheitsprüfung).
//
// Bis 0.131 lagen geheime Chats mit DEMSELBEN Schlüssel wie die offenen (cipher.dbkey) – die PIN war nur eine
// Abfrage der Oberfläche. Jetzt:
// - Hauptgeheimnis M (32 Byte Zufall). Daraus abgeleitet: Ablage-Schlüssel (AES-256-GCM) + Schlüsselpaar (X25519).
// - M liegt nur verpackt: Packschlüssel = HKDF( PBKDF2(PIN/Passwort, 310.000 Runden) ‖ Geräte-Geheimnis ).
//   Das Geräte-Geheimnis steht im Tresor des Handys (nicht in Sicherungen) → kopierte App-Daten allein reichen nicht.
// - Solange der Bereich zu ist, kann die App neue geheime Daten nur „einwerfen“: mit dem öffentlichen Schlüssel
//   versiegelt (sealTo). Öffnen kann sie erst, wer M hat (= richtige PIN oder Face ID).
// - PIN ändern = M neu verpacken (Daten bleiben, wie sie sind).
// Test: node --import ./test/ts-resolve.mjs test/secretKey.test.mjs
import {gcm} from '@noble/ciphers/aes.js';
import {x25519} from '@noble/curves/ed25519.js';
import {hkdf} from '@noble/hashes/hkdf.js';
import {sha256} from '@noble/hashes/sha2.js';
import {fromB64, toB64} from './b64';
import {pbkdf2Sha256} from './kdf';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

export type LockKind = 'pin4' | 'pin6' | 'pw';
// Gespeicherter Stand (im Tresor des Handys). pub = öffentlicher Schlüssel zum Einwerfen bei geschlossenem Bereich.
export type SecretRec = {v: 1; kind: LockKind; salt: string; iter: number; dev: string; wrap: string; pub: string};

export const SECRET_ITER = 310000; // NIE senken (alte Einträge tragen ihre Rundenzahl selbst)
const WRAP_AAD = 'thx-secret-v1';

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string) => new TextEncoder().encode(s);
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

export const validSecret = (kind: LockKind, s: string) =>
  kind === 'pin4' ? /^\d{4}$/.test(s) : kind === 'pin6' ? /^\d{6}$/.test(s) : s.length >= 8;

async function wrapKey(secret: string, salt: Uint8Array, iter: number, dev: Uint8Array) {
  const slow = await pbkdf2Sha256(secret, salt, iter);
  return hkdf(sha256, cat(slow, dev), undefined, utf8('thx-secret-wrap'), 32);
}

export const storeKey = (master: Uint8Array) => hkdf(sha256, master, undefined, utf8('thx-secret-store'), 32);
const boxPriv = (master: Uint8Array) => hkdf(sha256, master, undefined, utf8('thx-secret-box'), 32);
export const boxPub = (master: Uint8Array) => x25519.getPublicKey(boxPriv(master));

async function wrapWith(master: Uint8Array, secret: string, kind: LockKind, dev: Uint8Array): Promise<SecretRec> {
  const salt = rnd(16);
  const k = await wrapKey(secret, salt, SECRET_ITER, dev);
  const nonce = rnd(12);
  const ct = gcm(k, nonce, utf8(WRAP_AAD)).encrypt(master);
  return {v: 1, kind, salt: toB64(salt), iter: SECRET_ITER, dev: toB64(dev), wrap: toB64(cat(nonce, ct)), pub: toB64(boxPub(master))};
}

// Neu anlegen (erste PIN bzw. Umzug von der alten PIN-Prüfung)
export async function createSecret(secret: string, kind: LockKind): Promise<{rec: SecretRec; master: Uint8Array}> {
  const master = rnd(32);
  return {rec: await wrapWith(master, secret, kind, rnd(32)), master};
}

// richtige PIN → M, sonst null
export async function openSecret(rec: SecretRec, secret: string): Promise<Uint8Array | null> {
  try {
    const k = await wrapKey(secret, fromB64(rec.salt), rec.iter, fromB64(rec.dev));
    const raw = fromB64(rec.wrap);
    const m = gcm(k, raw.slice(0, 12), utf8(WRAP_AAD)).decrypt(raw.slice(12));
    return m.length === 32 ? m : null;
  } catch {
    return null;
  }
}

// PIN/Art ändern: dasselbe M neu verpacken (neues Salz, Geräte-Geheimnis bleibt)
export const rewrapSecret = (rec: SecretRec, master: Uint8Array, secret: string, kind: LockKind) =>
  wrapWith(master, secret, kind, fromB64(rec.dev));

// passt M zu diesem Eintrag? (z. B. aus Face ID)
export const masterFits = (rec: SecretRec, master: Uint8Array) => master.length === 32 && toB64(boxPub(master)) === rec.pub;

// Einwerfen bei geschlossenem Bereich: X25519 mit Wegwerf-Schlüssel + AES-256-GCM
export function sealTo(pubB64: string, value: unknown): string {
  const pub = fromB64(pubB64);
  const eph = x25519.utils.randomSecretKey();
  const ephPub = x25519.getPublicKey(eph);
  const k = hkdf(sha256, x25519.getSharedSecret(eph, pub), cat(ephPub, pub), utf8('thx-secret-drop'), 32);
  const nonce = rnd(12);
  const ct = gcm(k, nonce).encrypt(utf8(JSON.stringify(value)));
  return 'd1:' + toB64(cat(ephPub, nonce, ct));
}

export function openDrop<T>(master: Uint8Array, s: string | undefined): T | null {
  if (!s || !s.startsWith('d1:')) {
    return null;
  }
  try {
    const raw = fromB64(s.slice(3));
    const ephPub = raw.slice(0, 32);
    const priv = boxPriv(master);
    const k = hkdf(sha256, x25519.getSharedSecret(priv, ephPub), cat(ephPub, x25519.getPublicKey(priv)), utf8('thx-secret-drop'), 32);
    const plain = gcm(k, raw.slice(32, 44)).decrypt(raw.slice(44));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null;
  }
}
