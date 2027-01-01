// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node test/emergency.test.mjs – Vorschlag nach Land + Prüfung der Eingabe (aus emergency.ts, ohne React Native)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const src = stripTypeScriptTypes(fs.readFileSync(new URL('../src/lib/emergency.ts', import.meta.url), 'utf8'));
const part = src.slice(src.indexOf('const EM_LAND'), src.indexOf('const ui =')).replace(/export /g, '');
const {emDefaults, emRegion, emClean, emValid} = new Function(part + '; return {emDefaults, emRegion, emClean, emValid};')();
const d = r => [emDefaults(r).police, emDefaults(r).call].join('/');
assert.equal(d('DE'), '110/112');
assert.equal(d('AT'), '133/112');
assert.equal(d('CH'), '117/112');
assert.equal(d('US'), '911/911');
assert.equal(d(''), '112/112');
assert.equal(d('FR'), '112/112');
assert.equal(d(emRegion('US', 'Europe/Berlin')), '112/112'); // „English (US)“ in Europa
assert.equal(d(emRegion('US', 'America/New_York')), '911/911');
assert.equal(emRegion('AT', 'Europe/Vienna'), 'AT');
assert.equal(emClean('0800 / 12-34'), '08001234');
assert.equal(emClean('+43 1 31+310'), '+43131310');
assert.equal(emClean('*#06#'), '06');
assert.ok(emValid('17') && emValid('112') && emValid('+4313'));
assert.ok(!emValid('') && !emValid('1') && !emValid('+') && !emValid('#31#'));
console.log('Notrufnummern ok ✓');
