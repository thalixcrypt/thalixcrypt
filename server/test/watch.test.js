// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Zuhause-Wächter (0.29.0):  node test/watch.test.js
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
  const stored = async () => {
    await new Promise(r => setTimeout(r, 1500));
    return JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8')).watch;
  };
  try {
    const bot = await newUser('Haus_W');
    const anna = await newUser('Anna_W');
    const fremd = await newUser('Fremd_W');
    await step('ohne Kontakt: niemand wird eingetragen', async () => {
      const r = await api('PUT', '/api/watch', {users: ['anna_w']}, bot);
      assert.equal(r.status, 200);
      assert.deepEqual(r.body.users, []);
      assert.equal((await stored()).haus_w, undefined);
    });
    const rq = await api('POST', '/api/requests', {to: 'anna_w'}, bot);
    const id = (await api('GET', '/api/requests', null, anna)).body.incoming[0].id;
    assert.equal((await api('POST', `/api/requests/${id}/accept`, {}, anna)).status, 200, JSON.stringify(rq.body));
    await step('nur Kontakte werden eingetragen', async () => {
      const r = await api('PUT', '/api/watch', {users: ['Anna_W', 'fremd_w', 'gibtsnicht']}, bot);
      assert.deepEqual(r.body.users, ['anna_w']);
      assert.deepEqual((await stored()).haus_w, {users: ['anna_w'], down: 0});
    });
    await step('Abholen geht weiter', async () => {
      assert.equal((await api('GET', '/api/messages', null, bot)).status, 200);
    });
    await step('leere Liste löscht den Eintrag', async () => {
      await api('PUT', '/api/watch', {users: []}, bot);
      assert.equal((await stored()).haus_w, undefined);
    });
    await step('ohne Anmeldung abgelehnt', async () => {
      assert.equal((await api('PUT', '/api/watch', {users: ['anna_w']})).status, 401);
    });
    void fremd;
    console.log(`\n${ok} Prüfungen bestanden.`);
  } finally {
    if (srv.exitCode === null) {
      await new Promise(r => {
        srv.once('exit', r);
        srv.kill();
      });
    }
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
