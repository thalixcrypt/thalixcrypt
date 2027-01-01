// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Verbinden mit geprüftem Schlüssel: node --import ./test/ts-resolve.mjs test/haPair.test.mjs
import assert from 'node:assert/strict';
import {webcrypto, randomBytes} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true});
const p = await import('../src/home/haPair.ts');
const key = () => new Uint8Array(randomBytes(32));
const hk = key(), ok = key(), evil = key(), evil2 = key();
const ctx = {home: 'anna_zuhause', owner: 'Anna', hk, ok};
const wire = m => p.validPairMsg(JSON.parse(JSON.stringify(m)));

for (const [k, s] of [['l', p.randomLinkSecret()], ['f', p.randomLinkSecret()], ['c', p.randomCode(4)], ['r', p.randomCode(6)]]) {
  const app = p.appProver(k, s, ctx);
  const home = p.homeProver(q => (q === k ? s : null));
  const y2 = home.y1(wire(app.first), {...ctx, owner: 'anna', home: 'Anna_Zuhause'});
  assert.equal(y2.a, 'y2');
  assert.deepEqual(home.y1(wire(app.first), ctx), y2, 'Wiederholung bekommt dieselbe Antwort und zählt nicht');
  assert.equal(home.tries(k), 1);
  const fin = app.check(wire(y2));
  assert.equal(fin.a, 'fin');
  assert.deepEqual(home.fin(wire(fin)), {a: 'ok', k});
  assert.deepEqual(home.fin(wire(fin)), {a: 'ok', k}, 'Wiederholung');
}
{ // falsches Geheimnis: beide Seiten merken es
  const app = p.appProver('c', 'AAAA', ctx), home = p.homeProver(() => 'AAAB');
  assert.equal(app.check(home.y1(app.first, ctx)), null);
}
{ // Angreifer dazwischen (andere Schlüssel) kennt das Geheimnis nicht und reicht nur weiter
  const app = p.appProver('l', 'ab'.repeat(16), {...ctx, hk: evil});
  const home = p.homeProver(() => 'ab'.repeat(16));
  const y2 = home.y1(app.first, {...ctx, ok: evil2});
  assert.equal(y2.a, 'y2');
  assert.equal(app.check(y2), null, 'App erkennt fremde Schlüssel');
  // eigener Beweis des Angreifers mit geratenem Geheimnis
  const m = p.appProver('l', 'cd'.repeat(16), {...ctx, ok: evil2});
  const a = home.y1(m.first, {...ctx, ok: evil2});
  assert.equal(m.check(a), null);
  assert.deepEqual(home.fin({a: 'fin', k: 'l', m: '00'.repeat(32)}), {a: 'no', k: 'l', why: 'bad'});
}
{ // höchstens MAX_TRIES Versuche, nach reset wieder frei
  const home = p.homeProver(() => 'WXYZ');
  let last;
  for (let i = 0; i < p.MAX_TRIES + 1; i++) {
    last = home.y1(p.appProver('c', p.randomCode(4) + '2', ctx).first, ctx);
  }
  assert.deepEqual(last, {a: 'no', k: 'c', why: 'many'});
  home.reset('c');
  assert.equal(home.y1(p.appProver('c', 'WXYZ', ctx).first, ctx).a, 'y2');
}
{ // neutraler / kaputter Punkt
  const home = p.homeProver(() => 'WXYZ');
  assert.equal(home.y1({a: 'y1', k: 'c', y: '00'.repeat(32)}, ctx).a, 'no');
  assert.equal(home.y1({a: 'y1', k: 'c', y: 'ff'.repeat(32)}, ctx).a, 'no');
  const app = p.appProver('c', 'WXYZ', ctx);
  assert.equal(app.check({a: 'y2', k: 'c', y: '00'.repeat(32), m: '00'.repeat(32)}), null);
}
for (const bad of [null, {}, {a: 'y1', k: 'x', y: 'ab'.repeat(32)}, {a: 'y1', k: 'l', y: ['ab'.repeat(32)]}, {a: 'fin', k: 'l', m: 'zz'}, {a: 'no', why: 'x'}, {a: 'y2', k: 'l', y: 'ab'.repeat(32)}]) {
  assert.equal(p.validPairMsg(bad), null);
}
assert.equal(p.cleanCode('k7m-4qx-r2pw'), 'K7M4QXR2PW');
assert.match(p.randomCode(6), /^[A-HJ-NP-Z2-9]{6}$/);
console.log('ok  haPair');
