// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/haSay.test.mjs
import assert from 'node:assert/strict';
import {validSayReq, validSayView, sayVolume, SAY_MAX_MS} from '../src/home/haSay.ts';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};
const key = Buffer.alloc(32, 7).toString('base64');
const req = {id: 'say1234abcd', b: 'xQ4UYjwEcTZ6XnnGyQYcdgK4', k: key, ms: 11000};

ok('gültige Durchsage', () => assert.deepEqual(validSayReq(req), req));
ok('Radios werden übernommen, leere Liste fällt weg', () => {
  assert.deepEqual(validSayReq({...req, r: ['192.168.1.87']}).r, ['192.168.1.87']);
  assert.equal('r' in validSayReq({...req, r: []}), false);
});
ok('zu lang / zu kurz / kaputte Felder abgelehnt', () => {
  assert.equal(validSayReq({...req, ms: SAY_MAX_MS + 5000}), null);
  assert.equal(validSayReq({...req, ms: 100}), null);
  assert.equal(validSayReq({...req, k: 'kurz'}), null);
  assert.equal(validSayReq({...req, b: '../etc/passwd'}), null);
  assert.equal(validSayReq({...req, id: 'x'}), null);
  assert.equal(validSayReq(null), null);
});
ok('Stand: nur bekannte Zustände, Namen nur gültige Usernamen', () => {
  const v = validSayView({radios: [{id: '1.2.3.4', n: 'Küche'}], s: {id: 'say1234abcd', st: 'heard', round: 2, of: 3, at: 5, radios: ['1.2.3.4'], how: 'radio', by: 'Küche', who: ['lena', 'BÖSE<>']}});
  assert.deepEqual(v.s.who, ['lena']);
  assert.equal(v.s.how, 'radio');
  assert.equal(validSayView({radios: [], s: {id: 'say1234abcd', st: 'kaputt'}}).s, undefined);
  assert.equal(validSayView({}), null);
});
ok('nachts leiser', () => {
  assert.ok(sayVolume(23) < sayVolume(12));
  assert.ok(sayVolume(6) < sayVolume(7));
});
console.log(`${n} Tests ok`);
