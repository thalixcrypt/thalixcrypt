// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Zahl am App-Symbol (0.27.0):  node test/badge.test.js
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
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht'},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const stored = async () => {
    await new Promise(r => setTimeout(r, 1500));
    return JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8')).badge;
  };
  try {
    const anna = await newUser('Anna_B');
    const ben = await newUser('Ben_B');
    const rq = await api('POST', '/api/requests', {to: 'ben_b'}, anna);
    const id = (await api('GET', '/api/requests', null, ben)).body.incoming[0].id;
    assert.equal((await api('POST', `/api/requests/${id}/accept`, {}, ben)).status, 200, JSON.stringify(rq.body));
    let n = 0;
    const msg = (push, from = anna) => api('POST', '/api/messages', {to: 'ben_b', id: 'msg-b' + String(++n).padStart(6, '0'), payload: 'X', push}, from);

    await step('Ohne Anmeldung / falsche Zahl abgelehnt', async () => {
      assert.equal((await api('PUT', '/api/badge', {n: 1})).status, 401);
      assert.equal((await api('PUT', '/api/badge', {n: -1}, ben)).status, 400);
      assert.equal((await api('PUT', '/api/badge', {n: 'drei'}, ben)).status, 400);
    });
    await step('Nachrichten mit Weckruf zählen hoch, Lesebestätigungen nicht', async () => {
      await msg(true);
      await msg(true);
      await msg(undefined);
      assert.deepEqual(await stored(), {ben_b: 2});
    });
    await step('App meldet ihre Zahl → Server übernimmt, zählt danach weiter', async () => {
      assert.equal((await api('PUT', '/api/badge', {n: 5}, ben)).status, 200);
      await msg(true);
      assert.deepEqual(await stored(), {ben_b: 6});
    });
    await step('Stummgeschaltet zählt nicht', async () => {
      await api('PUT', '/api/mutes', {mutes: {anna_b: Date.now() + 3600e3}}, ben);
      await msg(true);
      assert.deepEqual(await stored(), {ben_b: 6});
    });
    await step('0 = alles gelesen, Konto löschen räumt auf', async () => {
      await api('PUT', '/api/badge', {n: 0}, ben);
      assert.deepEqual(await stored(), {});
      await api('PUT', '/api/badge', {n: 3}, ben);
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, ben)).status, 200);
      assert.deepEqual(await stored(), {});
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
