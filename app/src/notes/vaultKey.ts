// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Tresor-Schlüssel (0.43, User 14.10.: „starkes Passwort statt PIN“).
//
// Jeder Eintrag im Passwort-Tresor wird zusätzlich mit einem eigenen Tresor-Schlüssel (AES-256-GCM) verschlüsselt.
// Dieser Schlüssel liegt NUR verpackt auf dem Handy: verschlüsselt mit einem Schlüssel, der aus dem Tresor-Passwort
// berechnet wird (PBKDF2-SHA256, absichtlich langsam). Ohne das Passwort sind die Einträge auch mit Zugriff auf den
// Speicher des Handys nicht lesbar. Fingerabdruck: eine Kopie des Tresor-Schlüssels im Sicherheitschip, die Android
// nur nach erkanntem Finger herausgibt.
// Passwort ändern = Schlüssel nur neu verpacken (die Einträge bleiben, wie sie sind).
import {gcm} from '@noble/ciphers/aes.js';
import {pbkdf2Sha256} from '../crypto/kdf';
import {fromB64, toB64} from '../crypto/b64';
import {cleanPw} from './model';
import type {PwEntry} from './model';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

export const VAULT_ITER = 310000; // Runden – NIE senken; die Zahl steht in der Datei, alte Dateien bleiben lesbar
export const MIN_VAULT_PASSWORD = 10;
const AAD_WRAP = 'thalixcrypt-vaultkey-v1';
const AAD_ENTRY = 'thalixcrypt-vaultentry-v1';

export type WrappedKey = {v: 1; iter: number; salt: string; nonce: string; ct: string};
// So liegt ein Eintrag gespeichert: nur Kennung + Zeit sind lesbar (für Zusammenführen), der Rest ist verschlüsselt.
export type SealedPw = {id: string; updated: number; s: string};

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string) => new TextEncoder().encode(s);
const derive = (password: string, salt: Uint8Array, iter: number) => pbkdf2Sha256(password, salt, iter); // schnell in Android (0.43)

export function newVaultKey(): Uint8Array {
  return rnd(32);
}

export async function wrapKey(key: Uint8Array, password: string): Promise<WrappedKey> {
  const salt = rnd(16);
  const nonce = rnd(12);
  const kek = await derive(password, salt, VAULT_ITER);
  const ct = gcm(kek, nonce, utf8(AAD_WRAP)).encrypt(key);
  return {v: 1, iter: VAULT_ITER, salt: toB64(salt), nonce: toB64(nonce), ct: toB64(ct)};
}

// null = falsches Passwort (oder Datei beschädigt)
export async function unwrapKey(w: WrappedKey, password: string): Promise<Uint8Array | null> {
  try {
    const kek = await derive(password, fromB64(w.salt), w.iter);
    const key = gcm(kek, fromB64(w.nonce), utf8(AAD_WRAP)).decrypt(fromB64(w.ct));
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

export function sealPw(key: Uint8Array, p: PwEntry): SealedPw {
  const nonce = rnd(12);
  const ct = gcm(key, nonce, utf8(AAD_ENTRY + ':' + p.id)).encrypt(utf8(JSON.stringify(p)));
  const all = new Uint8Array(12 + ct.length);
  all.set(nonce);
  all.set(ct, 12);
  return {id: p.id, updated: p.updated, s: toB64(all)};
}

export function openPw(key: Uint8Array, x: SealedPw): PwEntry | null {
  try {
    const all = fromB64(x.s);
    const plain = gcm(key, all.subarray(0, 12), utf8(AAD_ENTRY + ':' + x.id)).decrypt(all.subarray(12));
    const p = cleanPw(JSON.parse(new TextDecoder().decode(plain)));
    return p && p.id === x.id ? p : null; // Kennung muss passen (kein Vertauschen von Einträgen)
  } catch {
    return null;
  }
}

export const isSealed = (x: unknown): x is SealedPw => !!x && typeof (x as SealedPw).s === 'string';

// grobe Stärke 0–4 für die Anzeige beim Festlegen
export function passwordStrength(pw: string): number {
  if (pw.length < MIN_VAULT_PASSWORD) {
    return pw.length ? 1 : 0;
  }
  let kinds = 0;
  [/[a-zäöüß]/, /[A-ZÄÖÜ]/, /[0-9]/, /[^A-Za-z0-9äöüÄÖÜß]/].forEach(r => r.test(pw) && kinds++);
  const score = (pw.length >= 16 ? 2 : pw.length >= 12 ? 1 : 0) + (kinds >= 3 ? 2 : kinds >= 2 ? 1 : 0);
  return Math.max(2, Math.min(4, 1 + score));
}
