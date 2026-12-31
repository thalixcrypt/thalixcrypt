// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/haSetup.test.mjs
import assert from 'node:assert/strict';
import {flowData, flowFields, flowText, validFlowReq, validFlowView, validZbReq, validZbView, zbKindOf} from '../src/home/haSetup.ts';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};

ok('Art erkennen: Kontakt, Bewegung, Wasser, Knopf, Steckdose', () => {
  assert.deepEqual(zbKindOf([{entity_id: 'binary_sensor.x_opening', original_device_class: 'opening'}, {entity_id: 'sensor.x_battery', original_device_class: 'battery'}]), {kind: 'opening', ent: 'binary_sensor.x_opening'});
  assert.equal(zbKindOf([{entity_id: 'binary_sensor.t', original_device_class: 'opening', device_class: 'door'}]).kind, 'door');
  assert.equal(zbKindOf([{entity_id: 'binary_sensor.m', original_device_class: 'occupancy'}]).kind, 'motion');
  assert.equal(zbKindOf([{entity_id: 'binary_sensor.w', original_device_class: 'moisture'}]).kind, 'water');
  assert.equal(zbKindOf([{entity_id: 'sensor.orb_battery', original_device_class: 'battery'}, {entity_id: 'update.orb_firmware'}, {entity_id: 'button.orb_identify'}]).kind, 'button');
  assert.equal(zbKindOf([{entity_id: 'switch.plug'}, {entity_id: 'sensor.plug_power', original_device_class: 'power'}]).kind, 'plug');
  assert.equal(zbKindOf([]).kind, 'other');
});

ok('ZbReq/ZbView prüfen', () => {
  assert.deepEqual(validZbReq({a: 'start'}), {a: 'start'});
  assert.equal(validZbReq({a: 'set', id: 'x', n: ' '}), null);
  assert.deepEqual(validZbReq({a: 'set', id: 'abc123', n: ' Haustür ', area: 'flur', k: 'door', evil: 1}), {a: 'set', id: 'abc123', n: 'Haustür', area: 'flur', k: 'door'});
  assert.equal(validZbReq({a: 'set', id: 'abc', n: 'X', k: 'plug'}).k, undefined); // Art nur bei Kontakten wählbar
  const v = validZbView({on: true, till: 5, devs: [{id: 'd1', n: 'Kontakt', model: 'SNZB-04PR2', kind: 'opening', bat: 140, ent: 'binary_sensor.a'}, {id: 'b a d'}], areas: [{id: 'flur', n: 'Flur'}], err: 'x'});
  assert.equal(v.devs.length, 1);
  assert.equal(v.devs[0].bat, 100);
  assert.equal(v.err, undefined);
});

ok('Formular aus Home Assistant → Felder (Passwort verdeckt, Abschnitt, Auswahl)', () => {
  const tr = k => ({'data.host': 'Adresse', 'data.password': 'Passwort', 'sections.adv.data.port': 'Port', 'options.a': 'Erste'})[k];
  const f = flowFields([
    {name: 'host', type: 'string', required: true, default: '192.168.1.1'},
    {name: 'username', type: 'string'},
    {name: 'password', type: 'string', required: true, default: 'geheim'},
    {name: 'mode', type: 'select', options: [['a', 'A'], ['b', 'B']]},
    {name: 'adv', type: 'expandable', schema: [{name: 'port', selector: {number: {}}}]},
  ], tr);
  assert.equal(f[0].l, 'Adresse');
  assert.equal(f[0].def, '192.168.1.1');
  assert.equal(f[2].t, 'pw');
  assert.equal(f[2].def, undefined); // Passwort nie vorausfüllen
  assert.equal(f[3].opts[0].l, 'Erste');
  assert.deepEqual(f[4], {n: 'port', l: 'Port', t: 'num', sec: 'adv'});
  assert.equal(flowFields([{name: 'file', selector: {file: {}}}], () => undefined), null);
  assert.deepEqual(flowData(f, {host: 'fritz.box', password: 'x', 'adv.port': '49443', username: ''}), {host: 'fritz.box', password: 'x', adv: {port: 49443}});
});

ok('FlowReq/FlowView prüfen, Text säubern', () => {
  assert.equal(validFlowReq({a: 'start', key: '../x y'}), null);
  assert.deepEqual(validFlowReq({a: 'step', key: 'fritz', data: {host: 'a', 'adv.port': 1, bad: {}}, l: 'de'}), {a: 'step', key: 'fritz', data: {host: 'a', 'adv.port': 1}, l: 'de'});
  const v = validFlowView({key: 'fritz', title: 'FRITZ!Box', fields: [{n: 'password', t: 'pw', def: 'x'}], ext: 'https://evil.example/x', img: 'https://x/y.png', at: 1});
  assert.equal(v.fields[0].def, undefined);
  assert.equal(v.ext, undefined);
  assert.equal(v.img, undefined);
  assert.equal(validFlowView({key: 'tuya', title: 'T', fields: [], ext: 'https://my.home-assistant.io/redirect/config_flow_start/?domain=tuya', at: 1}).ext.includes('tuya'), true);
  assert.equal(flowText('Melde dich bei **{name}** an. [Hilfe](https://x)', {name: 'FRITZ!Box'}), 'Melde dich bei FRITZ!Box an. Hilfe (https://x)');
});

console.log(`${n} Tests ok`);
