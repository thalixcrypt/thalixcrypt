// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node test/textDecoder.test.mjs — eigener UTF-8-Decoder muss genau wie der echte TextDecoder arbeiten
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {decodeUtf8} from '../src/crypto/textDecoder.ts';
const real = new TextDecoder();
const enc = new TextEncoder();
const samples = ['', 'Hallo', 'Grüße äöüß €', 'Emoji 🔒👍🏽👨‍👩‍👧', '中文テキスト', 'x'.repeat(20000) + '😀'];
for (const s of samples) assert.equal(decodeUtf8(enc.encode(s)), s);
for (let k = 0; k < 20000; k++) {
  const b = randomBytes(1 + (k % 40)); // Zufallsbytes: auch kaputte Folgen müssen gleich behandelt werden
  assert.equal(decodeUtf8(b), real.decode(b), 'Abweichung bei ' + b.toString('hex'));
}
assert.equal(decodeUtf8(Uint8Array.from([0xef, 0xbb, 0xbf, 0x41])), real.decode(Uint8Array.from([0xef, 0xbb, 0xbf, 0x41])));
console.log('Alles gut: TextDecoder identisch (Textbeispiele + 20.000 Zufallsfolgen) ✓');
