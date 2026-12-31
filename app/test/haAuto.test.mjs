// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import assert from 'node:assert/strict';
import test from 'node:test';
import {validAutoReq, validAutoView, schedAutomation, btnAutomation, guessTrig, btnLabel} from '../src/home/haAuto.ts';

test('Zeitplan: Prüfung + Automation (24.12.)', () => {
  assert.equal(validAutoReq({a: 'sch', s: {id: 'abc123', ent: 'lock.x', n: 'x', d: [0], on: {k: 't', t: '07:00'}}}), null);
  assert.equal(validAutoReq({a: 'sch', s: {id: 'abc123', ent: 'light.x', n: 'x', d: [], on: {k: 't', t: '07:00'}}}), null);
  assert.equal(validAutoReq({a: 'sch', s: {id: 'abc123', ent: 'light.x', n: 'x', d: [1], on: {k: 't', t: '25:00'}}}), null);
  const r = validAutoReq({a: 'sch', s: {id: 'abc123', ent: 'switch.wohnzimmer_licht', n: 'Wohnzimmer', d: [6, 5, 5], on: {k: 'set', o: -30}, off: {k: 't', t: '00:00'}, away: true, en: true}});
  assert.deepEqual(r.s.d, [5, 6]);
  const a = schedAutomation(r.s);
  assert.equal(a.id, 'thalixcrypt_abc123');
  assert.deepEqual(a.triggers[0], {trigger: 'sun', event: 'sunset', offset: '-00:30:00', id: 'on'});
  assert.deepEqual(a.triggers[1], {trigger: 'time', at: '00:00:00', id: 'off'});
  assert.deepEqual(a.conditions, [{condition: 'time', weekday: ['sat', 'sun']}]);
  assert.equal(a.actions[0].choose[0].sequence[0].entity_id, 'zone.home');
  assert.equal(a.actions[0].choose[1].sequence[0].action, 'switch.turn_off');
  const all = schedAutomation({...r.s, d: [0, 1, 2, 3, 4, 5, 6], away: undefined, on: {k: 'rise', o: 90}, off: undefined});
  assert.deepEqual(all.conditions, []);
  assert.equal(all.triggers.length, 1);
  assert.equal(all.triggers[0].offset, '01:30:00');
});

test('Taste: Prüfung, Automation, Vermutung (24.12.)', () => {
  const b = validAutoReq({a: 'btn', b: {id: 'btn9999', dev: 'orb', dn: 'Orb', type: 'remote_button_short_press', sub: 'button_2', act: {k: 'toggle', ent: 'light.flur', n: 'Flur'}}}).b;
  const a = btnAutomation(b);
  assert.deepEqual(a.triggers[0], {trigger: 'device', domain: 'zha', device_id: 'orb', type: 'remote_button_short_press', subtype: 'button_2'});
  assert.equal(a.actions[0].action, 'homeassistant.toggle');
  assert.equal(btnAutomation({...b, act: {k: 'arm'}}).actions[0].event, 'thalixcrypt_arm');
  assert.deepEqual(btnAutomation({...b, act: {k: 'alloff'}}, ['light.a', 'switch.b']).actions[0].target.entity_id, ['light.a', 'switch.b']);
  assert.equal(validAutoReq({a: 'btn', b: {...b, act: {k: 'unlock'}}}), null);
  assert.equal(btnLabel({type: 'remote_button_long_press', sub: 'button_4'}), 'Taste 4 · lang');
  const trig = [1, 2].flatMap(n => ['short', 'double', 'long'].map(k => ({type: `remote_button_${k}_press`, sub: 'button_' + n})));
  assert.deepEqual(guessTrig({command: 'single', endpoint_id: 2}, trig), {type: 'remote_button_short_press', sub: 'button_2'});
  assert.equal(guessTrig({command: 'on'}, trig), undefined);
  const v = validAutoView({sch: [b], btn: [b, {x: 1}], learn: {left: 30, got: {dev: 'orb', dn: 'Orb', trig, guess: trig[0]}}, at: 5});
  assert.equal(v.sch.length, 0);
  assert.equal(v.btn.length, 1);
  assert.equal(v.learn.got.trig.length, 6);
});

test('Punkt 6: Regeln aus Home Assistant – nur fremde, nur an/aus', async () => {
  const {haAutos, validAutoReq, validAutoView} = await import('../src/home/haAuto.ts');
  const list = haAutos([
    {entity_id: 'automation.pumpe', state: 'on', attributes: {id: 'pumpe', friendly_name: 'Pumpe', last_triggered: '2026-12-24T05:00:00Z'}},
    {entity_id: 'automation.thalixcrypt_ab', state: 'on', attributes: {id: 'thalixcrypt_ab'}},
    {entity_id: 'automation.alt', state: 'off', attributes: {friendly_name: 'Alt'}},
    {entity_id: 'switch.x', state: 'on'},
  ]);
  assert.deepEqual(list.map(a => [a.id, a.on]), [['automation.alt', false], ['automation.pumpe', true]]);
  assert.ok(list[1].last > 0);
  assert.deepEqual(validAutoReq({a: 'haon', id: 'automation.pumpe', on: true}), {a: 'haon', id: 'automation.pumpe', on: true});
  assert.equal(validAutoReq({a: 'haon', id: 'switch.x', on: true}), null);
  assert.equal(validAutoView({sch: [], btn: [], ha: list, at: 1}).ha.length, 2);
});

// 31.12. (Prüfung 0.158): Listen statt Text werden abgelehnt, Vorlagen von Home Assistant kommen nicht durch
{
  const {validSched: vs, validBtn: vb, btnAutomation: ba} = await import('../src/home/haAuto.ts');
  const as = (await import('node:assert/strict')).default;
  const s = {id: 'abcdef', ent: 'switch.a', n: 'A', d: [0], on: {k: 't', t: '08:00'}, en: true, u: 1};
  as.ok(vs(s));
  as.equal(vs({...s, id: ['abcdef']}), null);
  as.equal(vs({...s, ent: ['switch.a']}), null);
  const b = {id: 'abcdef', dev: 'x1', dn: '{{ 9**9**9 }}', type: 'remote_button_short_press', sub: 'button_1', act: {k: 'arm'}, en: true, u: 1};
  as.equal(vb({...b, dev: ['x1']}), null);
  as.equal(vb({...b, act: {k: 'toggle', ent: ['switch.a']}}), null);
  as.ok(!/[{}%]/.test(ba(vb(b)).actions[0].event_data.by));
  as.equal(ba(vb({...b, dn: 'Orb'})).actions[0].event_data.by, 'Orb');
  console.log('ok  Härtung 31.12.');
}
