// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/firstSteps.test.mjs – Logik der Karte „Deine ersten Schritte“ (aus homeStore.ts, ohne React Native)
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/home/homeStore.ts', import.meta.url), 'utf8');
const body = /export function firstStepsView\([\s\S]*?\n}\n/.exec(src)[0]
  .replace(/^export function firstStepsView\([\s\S]*?\| null \{\n/, 'return function (h, owner, notif) {\n').replace(/h\.fam!/g, 'h.fam');
const view = new Function(body)();
const fam = (...u) => ({owner: 'anna', list: [{u: 'anna', st: 'ok'}, ...u.map(([n, st]) => ({u: n, st}))]});
const h = x => ({bot: 'anna_home', fam: fam(), steps: null, stepAlarm: false, ...x});
assert.deepEqual(view(h(), true, 'ask'), {notif: false, alarm: false, family: false, done: 1, total: 4});
assert.equal(view(h(), false, 'ask'), null, 'nicht der Besitzer');
assert.equal(view(h({fam: null}), true, 'ask'), null, 'Familie noch nicht bekannt');
assert.equal(view(h({steps: 'off'}), true, 'ask'), null, 'ausgeblendet');
assert.equal(view(h({fam: fam(['ben', 'ok'])}), true, 'ok'), null, 'bestehendes Zuhause mit Familie: nie');
assert.equal(view(h({steps: 'on', fam: fam(['ben', 'inv']), stepAlarm: true}), true, 'ok').done, 4, 'alles erledigt');
assert.equal(view(h({fam: fam(['ben', 'no'])}), true, 'ok').family, false, 'abgelehnt zählt nicht');
assert.equal(view(h(), true, 'none').total, 3, 'ohne Weckruf kein Benachrichtigungs-Schritt');
console.log('Erste Schritte ok ✓');
