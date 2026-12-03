// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Nutzer melden (0.37.0):  node test/report.test.js
// Startet einen Probe-Server mit leerer Daten-Mappe (echte Daten bleiben unberührt).
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;

async function api(method, p, body, token) {
  const r = await fetch(BASE + p, {
    method,
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return {status: r.status, body: json};
}

const PHRASE = 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf';
async function newUser(name) {
  const r = await api('POST', '/api/register', {username: name, password: 'probe-pw-1234', recoveryPhrase: PHRASE});
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token;
}

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}

(async () => {
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht'},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const reports = () => JSON.parse(fs.readFileSync(path.join(DIR, 'reports.json'), 'utf8'));
  try {
    const anna = await newUser('Anna_R');
    await newUser('Ben_R');

    await step('Ohne Anmeldung nicht erlaubt', async () => {
      assert.equal((await api('POST', '/api/report', {user: 'Ben_R', reason: 'spam'})).status, 401);
    });
    await step('Unbekannter Nutzer, sich selbst, falscher Grund → abgelehnt', async () => {
      assert.equal((await api('POST', '/api/report', {user: 'Gibtsnicht_R', reason: 'spam'}, anna)).status, 400);
      assert.equal((await api('POST', '/api/report', {user: 'anna_r', reason: 'spam'}, anna)).status, 400);
      assert.equal((await api('POST', '/api/report', {user: 'Ben_R', reason: 'boese'}, anna)).status, 400);
    });
    await step('Meldung ohne Inhalte wird gespeichert', async () => {
      const r = await api('POST', '/api/report', {user: 'ben_r', reason: 'abuse', blocked: true}, anna);
      assert.equal(r.status, 201);
      const l = reports();
      assert.equal(l.length, 1);
      assert.equal(l[0].from, 'Anna_R');
      assert.equal(l[0].user, 'Ben_R');
      assert.equal(l[0].reason, 'abuse');
      assert.equal(l[0].blocked, true);
      assert.equal(l[0].msgs, undefined);
    });
    await step('Mitgeschickte Nachrichten: höchstens 5, gekürzt', async () => {
      const msgs = Array.from({length: 8}, (_, i) => ({at: i, text: 'x'.repeat(2000)}));
      assert.equal((await api('POST', '/api/report', {user: 'Ben_R', reason: 'spam', msgs, group: true}, anna)).status, 201);
      const last = reports().pop();
      assert.equal(last.msgs.length, 5);
      assert.equal(last.msgs[0].text.length, 1000);
      assert.equal(last.group, true);
    });
    await step('Höchstens 20 Meldungen am Tag', async () => {
      let s = 0;
      for (let i = 0; i < 20; i++) {
        s = (await api('POST', '/api/report', {user: 'Ben_R', reason: 'other'}, anna)).status;
      }
      assert.equal(s, 429);
    });

    console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
  } catch (e) {
    console.error('\nFEHLER:', e.message);
    process.exitCode = 1;
  } finally {
    if (srv.exitCode === null) {
      await new Promise(r => {
        srv.once('exit', r);
        srv.kill();
      });
    }
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})();
