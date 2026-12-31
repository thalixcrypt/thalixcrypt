// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import assert from 'node:assert/strict';
import test from 'node:test';
import {downCandidates, findDown, orderRooms, validEditReq, validEditView, DOWN_MS} from '../src/home/haEdit.ts';

test('Anfragen werden geprüft', () => {
  assert.deepEqual(validEditReq({a: 'name', id: 'switch.steckdose_3', n: ' Stehlampe ', area: 'wohnzimmer', mute: false}), {a: 'name', id: 'switch.steckdose_3', n: 'Stehlampe', area: 'wohnzimmer', mute: false});
  assert.equal(validEditReq({a: 'name', id: 'bad id', n: 'x'}), null);
  assert.equal(validEditReq({a: 'name', id: 'switch.a', n: '  '}), null);
  assert.deepEqual(validEditReq({a: 'room', op: 'ren', id: 'flur', n: 'Diele'}), {a: 'room', op: 'ren', id: 'flur', n: 'Diele'});
  assert.equal(validEditReq({a: 'room', op: 'del'}), null);
  assert.deepEqual(validEditReq({a: 'order', ids: ['a', 'b c', 'c']}), {a: 'order', ids: ['a', 'c']});
  assert.deepEqual(validEditReq({a: 'mute', ids: ['media_player.radio'], on: true}), {a: 'mute', ids: ['media_player.radio'], on: true});
  assert.equal(validEditReq({a: 'mute', ids: []}), null);
});

test('Ansicht wird geprüft', () => {
  const v = validEditView({rooms: [{id: 'flur', n: 'Flur', c: 2}, {id: '!', n: 'x'}], down: [{id: 'media_player.radio', n: 'Radio', since: 5, src: 'Frontier', re: true, entry: 'abc'}], mute: ['x', 'switch.a'], noroom: [{id: 'switch.b', n: 'B'}], fix: {id: 'switch.a', st: 'ok', at: 1}, at: 9});
  assert.equal(v.rooms.length, 1);
  assert.equal(v.down[0].re, true);
  assert.deepEqual(v.mute, ['switch.a']);
  assert.equal(v.fix.st, 'ok');
});

test('Reihenfolge: gemerkte zuerst, Rest alphabetisch', () => {
  const r = orderRooms([{id: 'k', n: 'Küche'}, {id: 'b', n: 'Büro'}, {id: 'w', n: 'Wohnzimmer'}, {id: 'a', n: 'Arbeit'}], ['w', 'k']);
  assert.deepEqual(r.map(x => x.id), ['w', 'k', 'a', 'b']);
});

test('Antwortet nicht: erst nach 30 Min., je Gerät einmal', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  const old = new Date(now - DOWN_MS - 1000).toISOString();
  const young = new Date(now - 60e3).toISOString();
  const states = new Map([
    ['media_player.tv', {entity_id: 'media_player.tv', state: 'unavailable', last_changed: old}],
    ['switch.tv_power', {entity_id: 'switch.tv_power', state: 'unavailable', last_changed: old}],
    ['switch.neu', {entity_id: 'switch.neu', state: 'unavailable', last_changed: young}],
    ['switch.ok', {entity_id: 'switch.ok', state: 'on', last_changed: old}],
  ]);
  const ents = [{entity_id: 'media_player.tv', device_id: 'd1', config_entry_id: 'e1'}, {entity_id: 'switch.tv_power', device_id: 'd1', config_entry_id: 'e1'}];
  const d = findDown([{id: 'media_player.tv', n: 'Fernseher'}, {id: 'switch.tv_power', n: 'TV Strom'}, {id: 'switch.neu', n: 'Neu'}, {id: 'switch.ok', n: 'OK'}], states, ents, now);
  assert.deepEqual(d.map(x => x.id), ['media_player.tv']);
  assert.equal(d[0].entry, 'e1');
});

test('Kandidaten: nur Geräte, die die App zeigen würde', () => {
  const states = new Map([
    ['media_player.tv', {entity_id: 'media_player.tv', state: 'unavailable', attributes: {friendly_name: 'Fernseher'}}],
    ['binary_sensor.tuer', {entity_id: 'binary_sensor.tuer', state: 'unavailable', attributes: {device_class: 'door', friendly_name: 'Tür'}}],
    ['binary_sensor.update', {entity_id: 'binary_sensor.update', state: 'unavailable', attributes: {device_class: 'update'}}],
    ['switch.diag', {entity_id: 'switch.diag', state: 'unavailable', attributes: {}}],
    ['sensor.temp', {entity_id: 'sensor.temp', state: 'unavailable', attributes: {}}],
  ]);
  const ents = [{entity_id: 'media_player.tv'}, {entity_id: 'binary_sensor.tuer'}, {entity_id: 'binary_sensor.update'}, {entity_id: 'switch.diag', entity_category: 'config'}, {entity_id: 'sensor.temp'}];
  assert.deepEqual(downCandidates(states, ents).map(x => x.n), ['Fernseher', 'Tür']);
});
