// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Erinnerung an Ungelesenes (0.36.0):  node test/remind.test.js
// Lädt server.js ohne zu starten, Weckrufe gehen an eine Attrappe statt an Google.
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.CIPHER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const sent = [];
require.cache[require.resolve('../push.js')] = {
  id: 'push', loaded: true,
  exports: {enabled: () => true, sendOne: async (...a) => (sent.push(a), 'ok'), sendCallRing: async () => 'ok'},
};
const {_db, _checkRemind} = require('../server.js');
const db = _db();

const H = 3600000;
// Uhrzeit in Berlin → Zeitstempel (Winterzeit = UTC+1)
const at = (h, m = 0) => Date.UTC(2026, 10, 21, h - 1, m);
const reset = () => {
  sent.length = 0;
  db.users.anna = {};
  db.sessions = {a: {u: 'anna', push: 'tok', exp: at(23) + 99 * H, build: 133, lang: 'de'}, old: {u: 'anna', push: 'tok2', exp: at(23) + 99 * H, build: 132}};
};

reset();
db.badge.anna = 2;
db.remind.anna = {at: at(10), n: 0};
_checkRemind(at(10, 30));
assert.equal(sent.length, 0, 'nicht vor 1 Std.');
_checkRemind(at(11, 1));
assert.equal(sent.length, 1, 'nach 1 Std. genau einmal, nur an neue App');
assert.deepEqual(sent[0], ['tok', 'msg', 'Du hast 2 ungelesene Nachrichten', 'de', 2, true]);
_checkRemind(at(12));
assert.equal(sent.length, 1, 'keine zweite vor 4 Std.');
_checkRemind(at(14, 1));
assert.equal(sent.length, 2, 'nach 4 Std. die zweite');
_checkRemind(at(20));
assert.equal(sent.length, 2, 'danach Schluss');
assert.equal(db.remind.anna, undefined);
console.log('  ✓ 1 Std. + 4 Std., dann Schluss');

reset();
db.badge.anna = 1;
db.remind.anna = {at: at(21, 30), n: 0};
_checkRemind(at(22, 40));
assert.equal(sent.length, 0, 'nachts nichts');
const morning = Date.UTC(2026, 10, 22, 6, 5); // 7:05 Berlin
_checkRemind(morning);
assert.equal(sent.length, 1, 'morgens EINE Erinnerung');
assert.equal(sent[0][2], 'Du hast 1 ungelesene Nachricht');
_checkRemind(morning + 10 * 60000);
assert.equal(sent.length, 1, 'nicht gleich die zweite hinterher');
console.log('  ✓ nachts Pause, morgens nur eine');

reset();
db.remind.anna = {at: at(10), n: 0};
delete db.badge.anna;
_checkRemind(at(12));
assert.equal(sent.length, 0, 'alles gelesen → keine');
assert.equal(db.remind.anna, undefined);
console.log('  ✓ gelesen → keine Erinnerung');
console.log('Erinnerung: alles ok');
process.exit(0);
