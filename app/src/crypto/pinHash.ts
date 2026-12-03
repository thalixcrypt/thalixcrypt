// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// PIN des Geheimen Bereichs nur als Prüfwert speichern (0.21) – die PIN selbst steht nirgends mehr.
// Prüfwert = PBKDF2-SHA256 (gesalzen, viele Runden). Zusätzlich liegt er im Tresor des Handys.
// Hinweis: Bei 4–6 Ziffern schützt vor allem die Sperre nach 3 Fehlversuchen; der Prüfwert sorgt dafür,
// dass die PIN nicht einfach im Klartext ausgelesen werden kann.
import {pbkdf2} from '@noble/hashes/pbkdf2.js';
import {sha256} from '@noble/hashes/sha2.js';
import {fromB64, toB64} from './b64';

const ITER = 10000;
// iter = Anzahl Runden, mit der der Prüfwert berechnet wurde (ab 12.10. mitgespeichert, damit eine spätere
// Änderung der Runden alte Prüfwerte nicht ungültig macht). Fehlt sie: 10.000 (0.21/0.22) oder 20.000 (Vorabversion).
export type PinCheck = {hash: string; salt: string; iter?: number};

const rnd = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));

const derive = (pin: string, salt: Uint8Array, c: number) => toB64(pbkdf2(sha256, pin, salt, {c, dkLen: 32}));

export function makePinCheck(pin: string): PinCheck {
  const salt = rnd(16);
  return {salt: toB64(salt), hash: derive(pin, salt, ITER), iter: ITER};
}

function same(a: string, b: string) {
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return d === 0;
}

export function pinMatches(pin: string, chk: PinCheck): boolean {
  const salt = fromB64(chk.salt);
  const tries = chk.iter ? [chk.iter] : [ITER, 20000];
  return tries.some(c => same(derive(pin, salt, c), chk.hash));
}
