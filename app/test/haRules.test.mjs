// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/haRules.test.mjs — Zuhause-Benachrichtigungen (03.11.)
import assert from 'node:assert/strict';
const {defaultRules, validRules, applyChange, inWindow, validRulesView, validHomeAlarm} = await import('../src/home/haRules.ts');
const people = ['anna', 'ben'];
const def = defaultRules(people, 'anna');
const get = (rs, k) => rs.find(r => r.k === k);
assert.deepEqual(get(def, 'alarm').u, people, 'Notfälle an alle');
assert.equal(get(def, 'alarm').e, true);
assert.deepEqual(get(def, 'net').u, ['anna'], 'Technik nur an den Verwalter');
assert.equal(get(def, 'door_night').from, 1320);
// Säubern: Fremde raus, fehlende Arten ergänzt, Zahlen begrenzt
const v = validRules([{k: 'alarm', u: ['ANNA', 'fremd'], e: false}, {k: 'window_open', u: [], e: false, min: 9999}, {k: 'bogus', u: people}], people, 'anna');
assert.equal(v.length, 11, 'jede Art genau einmal');
assert.deepEqual(get(v, 'alarm').u, ['anna']);
assert.equal(get(v, 'alarm').e, true, 'Stufe 1 bleibt Notfall (Meldestufen 19.11.)');
assert.equal(get(v, 'window_open').min, 15, 'unsinnige Minuten → Standard');
// Nicht-Verwalter: nur sich selbst bei normalen Meldungen
const wish = def.map(r => ({...r, u: r.k === 'net' ? ['anna', 'ben'] : r.k === 'alarm' ? [] : r.u, e: false}));
const res = applyChange(def, wish, 'ben', 'anna');
assert.deepEqual(get(res, 'net').u, ['anna', 'ben'], 'darf sich bei normaler Meldung eintragen');
assert.deepEqual(get(res, 'alarm').u, people, 'darf Notfälle nicht ändern');
assert.equal(get(res, 'alarm').e, true, 'darf Notfall nicht abschalten');
assert.deepEqual(get(applyChange(def, wish, 'anna', 'anna'), 'alarm').u, [], 'Verwalter darf alles');
// Zeitfenster über Mitternacht
assert.equal(inWindow(23 * 60, 1320, 360), true);
assert.equal(inWindow(2 * 60, 1320, 360), true);
assert.equal(inWindow(12 * 60, 1320, 360), false);
assert.equal(inWindow(6 * 60, 1320, 360), false, 'bis 06:00 = 06:00 nicht mehr');
assert.equal(inWindow(10 * 60, 9 * 60, 17 * 60), true);
// App-Seite
assert.equal(validRulesView({people: ['A'], admin: 'A', rules: []}).rules.length, 11);
assert.equal(validRulesView(null), null);
assert.deepEqual(validHomeAlarm({id: 'x', n: 'Haustür geöffnet', at: 5, r: 2, done: {by: 'Orb', how: 'me'}}), {id: 'x', n: 'Haustür geöffnet', at: 5, r: 2, done: {by: 'Orb', how: 'me'}});
// Fenster/Batterie/Pi-hole nie als Notfall (User 19.11.)
assert.equal(validRules([{k: 'window_open', u: ['anna'], e: true}, {k: 'battery', u: ['anna'], e: true}], people, 'anna').filter(r => r.e && (r.k === 'window_open' || r.k === 'battery')).length, 0);
assert.equal(validHomeAlarm({id: 'x'}), undefined);
console.log('haRules: ok');
// Meldestufen (19.11.)
{
  const {validHomeNotes, RULE_LEVEL} = await import('../src/home/haRules.ts');
  assert.equal(RULE_LEVEL.water, 2);
  assert.equal(validRules([{k: 'water', u: ['anna'], e: false}], people, 'anna').find(r => r.k === 'water').e, true, 'Stufe 2 gilt als Notfall für ältere Apps');
  const l = validHomeNotes([{id: 'a', k: 'arm', lv: 3, n: 'Alarmanlage aus', d: 'von ben', at: 5}, {id: 'b', k: 'boom', lv: 3, n: 'x', at: 1}, {id: 'c', k: 'water', lv: 2, n: 'Wasser', at: 2, done: {by: 'anna', how: 'me'}, to: ['x']}]);
  assert.deepEqual(l, [{id: 'a', k: 'arm', lv: 3, n: 'Alarmanlage aus', d: 'von ben', at: 5}, {id: 'c', k: 'water', lv: 2, n: 'Wasser', at: 2, done: {by: 'anna', how: 'me'}}]);
  assert.deepEqual(validHomeAlarm({id: 'x', n: 'Wasser', at: 5, lv: 2, to: ['ANNA']}), {id: 'x', n: 'Wasser', at: 5, lv: 2, to: ['anna']});
}
console.log('haRules ok');
// Amtliche Warnungen (06.12.)
{
  const {wxKindOf, validHomeNotes, WX_DEFAULT} = await import('../src/home/haRules.ts');
  assert.equal(wxKindOf('GLÄTTE'), 'ice');
  assert.equal(wxKindOf('GLATTEIS'), 'ice');
  assert.equal(wxKindOf('LEICHTER SCHNEEFALL'), 'snow');
  assert.equal(wxKindOf('STRENGER FROST'), 'frost');
  assert.equal(wxKindOf('STURMBÖEN'), 'wind');
  assert.equal(wxKindOf('SCHWERES GEWITTER mit ORKANBÖEN'), 'storm', 'Gewitter vor Sturm');
  assert.equal(wxKindOf('STARKE HITZE'), 'heat');
  assert.equal(wxKindOf('NEBEL'), null);
  const w = validRules([{k: 'weather', u: ['anna'], w: ['heat', 'quatsch', 'snow']}], people, 'anna').find(r => r.k === 'weather');
  assert.deepEqual(w.w, ['snow', 'heat'], 'unbekannte Arten fallen weg, Reihenfolge fest');
  assert.deepEqual(validRules([], people, 'anna').find(r => r.k === 'weather').w, WX_DEFAULT);
  assert.equal(validRules([{k: 'disaster', u: ['anna'], e: true}], people, 'anna').find(r => r.k === 'disaster').e, false, 'Warnungen nie als Notfall-Regel');
  const [n] = validHomeNotes([{id: 'w', k: 'weather', lv: 3, n: 'Wetterwarnung: Glätte', at: 5, wx: {from: 1, till: 2, c: 9, tx: 'x', src: 'DWD', bad: 1}}]);
  assert.deepEqual(n.wx, {from: 1, till: 2, tx: 'x', src: 'DWD'}, 'Stufe außerhalb 0–4 fällt weg');
  assert.deepEqual(validHomeAlarm({id: 'x', n: 'Großbrand', at: 5, lv: 2, k: 'warn'}), {id: 'x', n: 'Großbrand', at: 5, k: 'warn', lv: 2});
}
console.log('Warnungen ok');

// Alarm im Haus abschaltbar (22.12.)
{
  const {applyChange: ac} = await import('../src/home/haRules.ts');
  const r = validRules([{k: 'smoke', u: ['anna'], snd: false}, {k: 'water', u: ['anna'], snd: true}, {k: 'net', u: ['anna'], snd: false}], people, 'anna');
  assert.equal(r.find(x => x.k === 'smoke').snd, false, 'aus bleibt aus');
  assert.equal(r.find(x => x.k === 'water').snd, undefined, 'an = Feld fehlt');
  assert.equal(r.find(x => x.k === 'net').snd, undefined, 'nur Alarm/Wasser/Rauch');
  assert.equal(validRules([], people, 'anna').find(x => x.k === 'alarm').snd, undefined, 'Standard an');
  const other = people.find(p => p !== 'anna');
  const old = validRules([], people, 'anna');
  const changed = ac(old, validRules([{k: 'smoke', u: people, snd: false}], people, 'anna'), other, 'anna');
  assert.equal(changed.find(x => x.k === 'smoke').snd, undefined, 'nur der Verwalter schaltet den Ton im Haus ab');
}
console.log('Alarm im Haus ok');
