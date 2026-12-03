// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/pinHash.test.mjs — PIN nur als Prüfwert (0.21)
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)}, configurable: true});
const {makePinCheck, pinMatches} = await import('../src/crypto/pinHash.ts');
const c = makePinCheck('1397');
assert.ok(!JSON.stringify(c).includes('1397'), 'PIN steht nicht im Prüfwert');
assert.equal(pinMatches('1397', c), true);
assert.equal(pinMatches('1398', c), false);
assert.equal(pinMatches('', c), false);
const c2 = makePinCheck('1397');
assert.notEqual(c.hash, c2.hash, 'gesalzen: gleiche PIN, anderer Prüfwert');
// alte Prüfwerte ohne Rundenzahl (Vorabversion mit 20.000 Runden) werden weiter erkannt
const {pbkdf2} = await import('@noble/hashes/pbkdf2.js');
const {sha256} = await import('@noble/hashes/sha2.js');
const {toB64} = await import('../src/crypto/b64.ts');
const salt = webcrypto.getRandomValues(new Uint8Array(16));
const old20k = {salt: toB64(salt), hash: toB64(pbkdf2(sha256, '1397', salt, {c: 20000, dkLen: 32}))};
assert.equal(pinMatches('1397', old20k), true, '20.000-Runden-Prüfwert');
assert.equal(pinMatches('1398', old20k), false);
assert.equal(c.iter, 10000, 'Rundenzahl wird mitgespeichert');
const t = Date.now(); pinMatches('123456', c); const ms = Date.now() - t;
console.log(`Alles gut: PIN-Prüfwert ✓ (${ms} ms pro Prüfung am Mac)`);
