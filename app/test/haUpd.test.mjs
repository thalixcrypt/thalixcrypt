// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/haUpd.test.mjs
import assert from 'node:assert/strict';
import {issueList, nextNight, unsupList, updCat, updRunOrder, validUpdSet, validUpdView} from '../src/home/haUpd.ts';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};

ok('Kategorien: Core mit Warnung = Sicherheit, Add-ons, Geräte', () => {
  assert.equal(updCat('update.home_assistant_core_update', 'hassio', true), 'sec');
  assert.equal(updCat('update.home_assistant_core_update', 'hassio', false), 'core');
  assert.equal(updCat('update.home_assistant_operating_system_update', 'hassio', true), 'core');
  assert.equal(updCat('update.matter_server_update', 'hassio', true), 'addon');
  assert.equal(updCat('update.pi_hole_core_update', 'pi_hole', true), 'dev');
});

ok('Reihenfolge: Geräte, Add-ons, Core, Supervisor, Betriebssystem zuletzt', () => {
  const ids = [
    ['update.home_assistant_operating_system_update', 'core'],
    ['update.home_assistant_core_update', 'sec'],
    ['update.matter_server_update', 'addon'],
    ['update.orb_firmware', 'dev'],
    ['update.home_assistant_supervisor_update', 'core'],
  ];
  const sorted = [...ids].sort((a, b) => updRunOrder(a[0], a[1]) - updRunOrder(b[0], b[1])).map(x => x[0].split('.')[1]);
  assert.deepEqual(sorted, ['orb_firmware', 'matter_server_update', 'home_assistant_core_update', 'home_assistant_supervisor_update', 'home_assistant_operating_system_update']);
});

ok('Heute Nacht = nächstes 3:30', () => {
  const d = new Date(2026, 11, 21, 14, 0).getTime();
  assert.equal(new Date(nextNight(d)).getDate(), 22);
  const early = new Date(2026, 11, 21, 2, 0).getTime();
  assert.equal(new Date(nextNight(early)).getDate(), 21);
  assert.equal(new Date(nextNight(early)).getHours(), 3);
});

ok('Planung säubern: nur update.*, keine fremden Felder', () => {
  assert.equal(validUpdSet({id: 'switch.x', at: 0, bk: true}), null);
  assert.equal(validUpdSet({id: 'update.x', at: -1, bk: true}), null);
  assert.deepEqual(validUpdSet({id: 'update.x', at: 5, bk: false, del: true, evil: 1}), {id: 'update.x', at: 5, bk: false, del: true});
  assert.deepEqual(validUpdSet({id: 'update.x', at: 5}), {id: 'update.x', at: 5, bk: true});
});

ok('Stand säubern', () => {
  const v = validUpdView({at: 1, items: [{id: 'update.a', n: 'A', iv: '1', lv: '2', c: 'xx', inst: true}, {id: 'bad'}], plans: [{id: 'update.a', at: 9, by: 'anna', run: true}], last: []});
  assert.equal(v.items.length, 1);
  assert.equal(v.items[0].c, 'dev');
  assert.equal(v.plans[0].run, true);
  assert.equal(v.plans[0].bk, true);
});

ok('Batterie-Gerät: bat, pct, wake, Nochmal-Kennzeichen', () => {
  const v = validUpdView({at: 1, items: [{id: 'update.orb', n: 'Orb', iv: '1', lv: '2', c: 'dev', inst: true, bat: true, run: true, pct: 37.6}], plans: [], last: [{id: 'update.orb', n: 'Orb', to: '2', ok: false, at: 5, bat: true}], wake: {id: 'update.orb', n: 'Orb', till: 99, k: 3, evil: 1}});
  assert.equal(v.items[0].bat, true);
  assert.equal(v.items[0].pct, 38);
  assert.equal(v.last[0].bat, true);
  assert.deepEqual(v.wake, {id: 'update.orb', n: 'Orb', till: 99, k: 3});
  assert.equal(validUpdView({at: 1, items: [], wake: {id: 'switch.x'}}).wake, undefined);
  assert.equal(validUpdView({at: 1, items: [{id: 'update.a', pct: 'x', bat: 'ja'}]}).items[0].bat, undefined);
});

ok('Punkt 6: Meldungen von Home Assistant + Geräte, die die App nicht zeigt', () => {
  const tr = {'component.hue.issues.reauth.title': 'Hue {name}: neu anmelden'};
  const iss = issueList([
    {domain: 'hue', issue_id: 'x1', severity: 'warning', translation_key: 'reauth', translation_placeholders: {name: 'Bridge'}},
    {domain: 'homeassistant_alerts', issue_id: 'orjson', severity: 'critical'},
    {domain: 'zha', issue_id: 'old', severity: 'error', ignored: true},
    {domain: 'rpi', issue_id: 'fw', severity: 'error'},
  ], k => tr[k], true);
  assert.deepEqual(iss.map(i => [i.d, i.n, i.s]), [['rpi', 'rpi: fw', 'err'], ['hue', 'Hue Bridge: neu anmelden', 'warn']]);
  const uns = unsupList(
    [{entity_id: 'camera.eingang', attributes: {friendly_name: 'Kamera Eingang'}}, {entity_id: 'camera.eingang_2'}, {entity_id: 'vacuum.robi'}, {entity_id: 'light.flur'}, {entity_id: 'fan.diag'}],
    [{entity_id: 'camera.eingang', device_id: 'd1'}, {entity_id: 'camera.eingang_2', device_id: 'd1'}, {entity_id: 'vacuum.robi'}, {entity_id: 'light.flur'}, {entity_id: 'fan.diag', entity_category: 'diagnostic'}],
  );
  assert.deepEqual(uns.map(u => u.id), ['camera.eingang', 'vacuum.robi']);
  const v = validUpdView({items: [], plans: [], last: [], at: 1, iss: [...iss, {id: 'x', d: 'BÖSE', n: 'x'}], uns: [...uns, {id: 'light.flur', n: 'x', k: 'light'}]});
  assert.equal(v.iss.length, 2);
  assert.equal(v.uns.length, 2);
  assert.equal(validUpdView({items: [], plans: [], last: [], at: 1}).iss, undefined);
});
console.log(`${n} Tests ok`);
