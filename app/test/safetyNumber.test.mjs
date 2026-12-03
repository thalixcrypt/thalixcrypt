// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/safetyNumber.test.mjs
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {safetyNumber, safetyQrText} from '../src/crypto/safetyNumber.ts';
const a = {name: 'Anna', key: randomBytes(32)};
const b = {name: 'ben', key: randomBytes(32)};
const fromA = safetyNumber(a, b);
const fromB = safetyNumber(b, a);
assert.deepEqual(fromA, fromB, 'beide Seiten gleich');
assert.equal(fromA.length, 12);
assert.ok(fromA.every(x => /^\d{5}$/.test(x)));
assert.equal(safetyQrText(a, b), safetyQrText(b, a));
const evil = {name: 'ben', key: randomBytes(32)};
assert.notDeepEqual(safetyNumber(a, evil), fromA, 'anderer Schlüssel → andere Nummer');
console.log('Alles gut: Sicherheitsnummer auf beiden Seiten gleich, Schlüsseltausch fällt auf ✓', fromA.slice(0, 3).join(' '), '…');
