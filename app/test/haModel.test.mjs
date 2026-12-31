// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/haModel.test.mjs
import assert from 'node:assert/strict';
import {applyOut, buildHaState, haServiceCall, outCandidates, thermoDevices, validHaState} from '../src/home/haModel.ts';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};
const st = (entity_id, state, attributes) => ({entity_id, state, attributes});

ok('Fenster-Erkennung eines Thermostats ist kein Fensterkontakt (Nutzer-Mail 23.12.)', () => {
  const states = [
    st('climate.bad', 'heat', {friendly_name: 'Bad'}),
    st('binary_sensor.bad_window', 'on', {device_class: 'window', friendly_name: 'Bad Fenster offen'}),
    st('binary_sensor.kuche_fenster', 'off', {device_class: 'window', friendly_name: 'Küchenfenster'}),
    st('binary_sensor.haustur', 'off', {device_class: 'door', friendly_name: 'Haustür'}),
  ];
  const reg = [
    {entity_id: 'climate.bad', device_id: 'trv'},
    {entity_id: 'binary_sensor.bad_window', device_id: 'trv'},
    {entity_id: 'binary_sensor.kuche_fenster', device_id: 'k1'},
    {entity_id: 'binary_sensor.haustur', device_id: 'h1'},
  ];
  assert.deepEqual([...thermoDevices(reg)], ['trv']);
  const op = buildHaState(states, reg, []).items.filter(i => i.g === 'opening');
  assert.deepEqual(op.filter(i => !i.nx).map(i => i.id).sort(), ['binary_sensor.haustur', 'binary_sensor.kuche_fenster']);
  assert.equal(op.find(i => i.id === 'binary_sensor.bad_window').nx, 'thermo'); // steht unter „Nicht überwacht“
});

ok('Alarmo im Stand: Modi, Code, Zuhause-Modus; Unsinn fällt raus', () => {
  const v = validHaState({at: 1, items: [{id: 'thx.alarm', n: 'Alarmanlage', g: 'alarm', k: 'thx', st: 'on', via: 'alarmo', ams: 'away,home,night', am: 'home', code: 2, nx: 'off'}]});
  assert.deepEqual([v.items[0].via, v.items[0].ams, v.items[0].am, v.items[0].code], ['alarmo', 'away,home,night', 'home', 2]);
  const bad = validHaState({at: 1, items: [{id: 'x', n: 'x', g: 'alarm', k: 'thx', st: 'on', via: 'evil', ams: 'away;rm', am: 'party', nx: 'ja'}]});
  assert.deepEqual([bad.items[0].via, bad.items[0].ams, bad.items[0].am, bad.items[0].nx], [undefined, undefined, undefined, undefined]);
});

ok('Thermostat, Rollladen, Licht, Schloss im Stand + nur erlaubte Befehle (24.12.)', () => {
  const states = [
    st('climate.bad', 'heat', {friendly_name: 'Bad', current_temperature: 20.5, temperature: 21, min_temp: 5, max_temp: 30, target_temp_step: 0.5, hvac_modes: ['heat', 'off', 'auto', 'dry'], hvac_action: 'heating'}),
    st('binary_sensor.bad_window', 'on', {device_class: 'window'}),
    st('sensor.bad_temp', '20.5', {device_class: 'temperature'}),
    st('cover.wz', 'open', {friendly_name: 'Wohnzimmer', current_position: 60, supported_features: 15}),
    st('light.flur', 'on', {friendly_name: 'Flur', supported_color_modes: ['color_temp', 'hs'], brightness: 128, color_temp_kelvin: 3000, min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500}),
    st('light.keller', 'off', {friendly_name: 'Keller', supported_color_modes: ['onoff']}),
    st('lock.haustur', 'locked', {friendly_name: 'Haustür'}),
  ];
  const reg = [{entity_id: 'climate.bad', device_id: 'trv'}, {entity_id: 'binary_sensor.bad_window', device_id: 'trv'}, {entity_id: 'sensor.bad_temp', device_id: 'trv'}];
  const S = validHaState(JSON.parse(JSON.stringify(buildHaState(states, reg, [{id: 'trv', name: 'Heizung Bad'}]))));
  const g = id => S.items.find(i => i.id === id);
  assert.deepEqual([g('climate.bad').k, g('climate.bad').n, g('climate.bad').t, g('climate.bad').tt, g('climate.bad').hm, g('climate.bad').act, g('climate.bad').wo], ['thermo', 'Heizung Bad', 20.5, 21, 'heat,off,auto', 'heating', 1]);
  assert.equal(g('sensor.bad_temp'), undefined); // Thermometer des Thermostats nicht doppelt
  assert.deepEqual([g('cover.wz').g, g('cover.wz').pos, g('cover.wz').cf], ['cover', 60, 'ps']);
  assert.deepEqual([g('light.flur').lf, g('light.flur').br, g('light.flur').ct, g('light.flur').ct0], ['btc', 50, 3000, 2000]);
  assert.equal(g('light.keller').lf, undefined);
  assert.equal(g('lock.haustur').g, 'lock');
  const call = c => haServiceCall(c, S);
  assert.deepEqual(call({d: 'climate', sv: 'set_temperature', e: 'climate.bad', x: 22.5}).data, {entity_id: 'climate.bad', temperature: 22.5});
  assert.equal(call({d: 'climate', sv: 'set_temperature', e: 'climate.bad', x: 40}), null);
  assert.equal(call({d: 'climate', sv: 'set_hvac_mode', e: 'climate.bad', x: 'dry'}), null);
  assert.deepEqual(call({d: 'cover', sv: 'set_cover_position', e: 'cover.wz', x: 30}).data.position, 30);
  assert.deepEqual(call({d: 'light', sv: 'turn_on', e: 'light.flur', x: 'h120'}).data.hs_color, [120, 100]);
  assert.equal(call({d: 'light', sv: 'turn_on', e: 'light.flur', x: 'k9000'}), null);
  assert.equal(call({d: 'light', sv: 'turn_on', e: 'light.keller', x: 'b50'}), null);
  assert.ok(call({d: 'light', sv: 'turn_on', e: 'light.keller'}));
  assert.ok(call({d: 'lock', sv: 'unlock', e: 'lock.haustur'}));
  assert.equal(call({d: 'lock', sv: 'open', e: 'lock.haustur'}), null);
});

ok('Außenfühler: am Namen erkannt, ersetzt das Thermometer, schweigt nach 2 Std.', () => {
  const now = Date.parse('2026-12-24T20:00:00Z');
  const recent = new Date(now - 5 * 60e3).toISOString();
  const states = [
    {...st('sensor.aussen_t', '7.9', {device_class: 'temperature', friendly_name: 'Außenfühler Temperatur'}), last_reported: recent, last_changed: recent},
    st('sensor.aussen_h', '82', {device_class: 'humidity'}),
    st('sensor.aussen_bat', '100', {device_class: 'battery'}),
    st('sensor.wz_t', '20.3', {device_class: 'temperature', friendly_name: 'Wohnzimmer'}),
  ];
  const reg = [{entity_id: 'sensor.aussen_t', device_id: 'a'}, {entity_id: 'sensor.aussen_h', device_id: 'a'}, {entity_id: 'sensor.aussen_bat', device_id: 'a'}, {entity_id: 'sensor.wz_t', device_id: 'w'}];
  const devs = [{id: 'a', name: 'SNZB-02P', name_by_user: 'Außenfühler'}, {id: 'w', name: 'Wohnzimmer'}];
  assert.deepEqual(outCandidates(states, reg, devs).map(c => c.n), ['Außenfühler', 'Wohnzimmer']);
  const base = buildHaState(states, reg, devs).items;
  const items = applyOut(base, states, reg, devs, 'auto', now);
  const o = items.find(i => i.k === 'out');
  assert.equal(o.st, 'on');
  assert.equal(o.t, 7.9);
  assert.equal(o.h, 82);
  assert.equal(o.bat, 100);
  assert.equal(items.filter(i => i.g === 'climate').length, 1); // Außenfühler nicht mehr als Thermometer
  assert.equal(applyOut(base, states, reg, devs, 'none', now).some(i => i.k === 'out'), false);
  assert.equal(applyOut(base, states, reg, devs, 'sensor.wz_t', now).find(i => i.k === 'out').n, 'Wohnzimmer');
  const stale = applyOut(base, states, reg, devs, 'auto', now + 3 * 3600e3).find(i => i.k === 'out');
  assert.equal(stale.st, 'off');
  assert.equal(stale.t, undefined);
  const gone = [{...states[0], state: 'unavailable'}, ...states.slice(1)];
  const g = applyOut(buildHaState(gone, reg, devs).items, gone, reg, devs, 'auto', now).find(i => i.k === 'out');
  assert.equal(g.st, 'off');
});

console.log(`${n} Tests ok`);
