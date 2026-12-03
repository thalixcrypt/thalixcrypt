// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node test/b64.test.mjs — eigenes Base64 muss genau wie Node arbeiten
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {toB64, fromB64} from '../src/crypto/b64.ts';
for (let n = 0; n < 300; n++) {
  const b = randomBytes(n);
  assert.equal(toB64(b), b.toString('base64'));
  assert.deepEqual(Buffer.from(fromB64(b.toString('base64'))), b);
}
assert.throws(() => fromB64('ab$c'));
// Umlaute + Mittelpunkt (mehrbyteige Zeichen) als fester Prüfwert
assert.equal(toB64(new TextEncoder().encode('Grünkreis·7A1C·Schlüssel')), 'R3LDvG5rcmVpc8K3N0ExQ8K3U2NobMO8c3NlbA==');
console.log('Alles gut: Base64 identisch ✓');
