// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/haMon.test.mjs
import assert from 'node:assert/strict';
import {monStep, validMonSet, validMonView, MON_FAILS, MON_DEFAULT, isMesh} from '../src/home/haMon.ts';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};

ok('erst nach 3 Fehlversuchen weg, dann einmal Meldung', () => {
  let tr;
  const changes = [];
  for (let i = 0; i < 5; i++) {
    const r = monStep(tr, null, 1000 + i);
    tr = r.t;
    changes.push(r.change ?? '-');
  }
  assert.equal(MON_FAILS, 3);
  assert.deepEqual(changes, ['-', '-', 'down', '-', '-']);
  assert.equal(tr.st, 'down');
  assert.equal(tr.since, 1002);
});
ok('kurzer Aussetzer (2 Fehlversuche) meldet nichts', () => {
  let tr = monStep(undefined, 3, 0).t;
  tr = monStep(tr, null, 1).t;
  tr = monStep(tr, null, 2).t;
  const r = monStep(tr, 4, 3);
  assert.equal(r.change, undefined);
  assert.equal(r.t.f, 0);
  assert.equal(r.t.st, 'ok');
});
ok('wieder da: Entwarnung mit Beginn des Ausfalls', () => {
  let tr;
  for (let i = 0; i < 3; i++) {
    tr = monStep(tr, null, 100 + i).t;
  }
  const r = monStep(tr, 2, 500);
  assert.equal(r.change, 'up');
  assert.equal(r.was, 102);
  assert.equal(r.t.since, 500);
});
ok('langsam ab 500 ms', () => {
  assert.equal(monStep(undefined, 600, 0).t.st, 'slow');
  assert.equal(monStep(undefined, 90, 0).t.st, 'ok');
  assert.equal(monStep(undefined, 5, 0).t.st, 'ok');
});
ok('Einstellung prüfen: kaputte Kennungen fallen weg', () => {
  assert.deepEqual(validMonSet({v: 2, w: ['device_tracker.minirechner', 'x;rm', 5], loud: false}), {v: 2, loud: false, w: ['device_tracker.minirechner']});
  assert.equal(validMonSet({w: []}), null);
});
ok('Stand prüfen', () => {
  const v = validMonView({v: 1, at: 5, inet: true, wlan: false, loud: true, net: {st: 'down', hb: '01x2', outs: [[1, 2], ['a']]}, devs: [{id: 'device_tracker.a', n: 'A', ip: '192.168.1.43', w: true, st: 'down', f: 3}, {id: 'bad id', n: 'B'}]});
  assert.equal(v.devs.length, 1);
  assert.equal(v.devs[0].st, 'down');
  assert.equal(v.net.hb, '012');
  assert.deepEqual(v.net.outs, [[1, 2]]);
  assert.equal(v.wlan, false);
});
ok('Standard-Auswahl + Mesh erkennen', () => {
  assert.ok(MON_DEFAULT.test('NOVA-e865d410cc98'));
  assert.ok(MON_DEFAULT.test('raspberrypi3-pihole'));
  assert.ok(!MON_DEFAULT.test('Galaxy-S24-Ultra'));
  assert.ok(isMesh('NOVA-500ff512cb48'));
  assert.ok(!isMesh('minirechner'));
  assert.ok(!MON_DEFAULT.test('Meshtastic') && !isMesh('Meshtastic') && !MON_DEFAULT.test('UgreenNAS'));
});
console.log(`${n} Tests ok`);
