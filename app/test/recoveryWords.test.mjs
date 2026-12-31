// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Rettungsschlüssel-Wortliste: node --import ./test/ts-resolve.mjs test/recoveryWords.test.mjs
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true});
const {WORDS, WORDS_EN, makeRecoveryWords} = await import('../src/lib/recoveryWords.ts');
assert.equal(WORDS.length, 1024, 'genau 1024 Wörter');
assert.equal(new Set(WORDS.map(w => w.toLowerCase())).size, 1024, 'keine doppelten Wörter');
assert.ok(WORDS.every(w => /^[A-Za-z]{3,12}$/.test(w)), 'nur Buchstaben ohne Umlaute');
assert.equal(WORDS_EN.length, 1024, 'genau 1024 englische Wörter');
assert.equal(new Set(WORDS_EN).size, 1024, 'keine doppelten englischen Wörter');
assert.ok(WORDS_EN.every(w => /^[a-z]{3,12}$/.test(w)), 'englisch nur Kleinbuchstaben');
for (const [l, list] of [['de', WORDS], ['en', WORDS_EN], ['uk', WORDS_EN]]) {
  assert.ok(makeRecoveryWords(l).every(w => list.includes(w)), 'Sprache ' + l);
}
const seen = new Set();
for (let i = 0; i < 200; i++) {
  const p = makeRecoveryWords();
  assert.equal(p.length, 12);
  assert.equal(new Set(p).size, 12, 'keine Wiederholung im Schlüssel');
  seen.add(p.join(' '));
}
assert.equal(seen.size, 200, 'jeder Schlüssel anders');
console.log('Wortliste ok: 1024 Wörter, 12 verschiedene ≈ 119 Bit ✓');
