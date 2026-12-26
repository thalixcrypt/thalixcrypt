// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Sicherungsdatei für Notizen + Passwörter (0.24, User: "eine gemeinsame Datei").
// Inhalt mit AES-256-GCM verschlüsselt; der Schlüssel entsteht aus dem Sicherungs-Passwort (PBKDF2-SHA256,
// 200.000 Runden, gesalzen). Ohne das Passwort ist die Datei nutzlos – auch für uns.
// Das Format steht in der Datei (v, iter), damit spätere Versionen alte Sicherungen lesen können.
import {gcm} from '@noble/ciphers/aes.js';
import {pbkdf2Sha256} from '../crypto/kdf';
import {fromB64, toB64} from '../crypto/b64';
import {cleanNote, cleanPw} from './model';
import type {Note, PwEntry} from './model';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

// 0.140 (Sicherheitsprüfung 03.12.): die Datei liegt außerhalb des Handys (Downloads, Cloud) → offline angreifbar. Darum mehr Runden
// und längeres Passwort für NEUE Sicherungen; alte Dateien tragen ihre Rundenzahl selbst und bleiben lesbar.
const ITER = 600000;
const AAD = 'thalixcrypt-backup-v1';
export const MIN_PASSWORD = 12;

export type BackupData = {notes: Note[]; passwords: PwEntry[]; created: number};

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const utf8 = (s: string) => new TextEncoder().encode(s);
const derive = (password: string, salt: Uint8Array, iter: number) => pbkdf2Sha256(password, salt, iter); // schnell in Android (0.43)

export async function makeBackup(password: string, data: BackupData): Promise<string> {
  if (password.length < MIN_PASSWORD) {
    throw new Error('Passwort zu kurz');
  }
  const salt = rnd(16);
  const nonce = rnd(12);
  const key = await derive(password, salt, ITER);
  const ct = gcm(key, nonce, utf8(AAD)).encrypt(utf8(JSON.stringify(data)));
  return JSON.stringify({app: 'thalixcrypt', type: 'backup', v: 1, kdf: {alg: 'pbkdf2-sha256', iter: ITER, salt: toB64(salt)}, nonce: toB64(nonce), ct: toB64(ct)});
}

export type ReadResult = {ok: true; data: BackupData} | {ok: false; reason: 'invalid' | 'password'};

export async function readBackup(password: string, file: string): Promise<ReadResult> {
  let f: {app?: string; type?: string; v?: number; kdf?: {alg?: string; iter?: number; salt?: string}; nonce?: string; ct?: string};
  try {
    f = JSON.parse(file);
  } catch {
    return {ok: false, reason: 'invalid'};
  }
  const iter = f?.kdf?.iter;
  if (
    !f || f.app !== 'thalixcrypt' || f.type !== 'backup' || f.v !== 1 || f.kdf?.alg !== 'pbkdf2-sha256' ||
    typeof iter !== 'number' || iter < 10000 || iter > 5000000 || !f.kdf.salt || !f.nonce || !f.ct
  ) {
    return {ok: false, reason: 'invalid'};
  }
  let plain: Uint8Array;
  try {
    const key = await derive(password, fromB64(f.kdf.salt), iter);
    plain = gcm(key, fromB64(f.nonce), utf8(AAD)).decrypt(fromB64(f.ct));
  } catch {
    return {ok: false, reason: 'password'}; // falsches Passwort (oder Datei verändert)
  }
  try {
    const raw = JSON.parse(new TextDecoder().decode(plain)) as {notes?: unknown[]; passwords?: unknown[]; created?: number};
    return {
      ok: true,
      data: {
        notes: (raw.notes ?? []).map(cleanNote).filter((n): n is Note => !!n),
        passwords: (raw.passwords ?? []).map(cleanPw).filter((p): p is PwEntry => !!p),
        created: Number(raw.created) || 0,
      },
    };
  } catch {
    return {ok: false, reason: 'invalid'};
  }
}

export const backupFileName = (d = new Date()) =>
  `thalixcrypt-sicherung-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`;
