// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Nutzer-Zähler (0.38.5): `humans` zählt nur Menschen  node test/stats.test.js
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
  fs.writeFileSync(path.join(DIR, 'bots.json'), JSON.stringify(['Bot_S']));
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht', CIPHER_WELCOME: ''},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    await newUser('Anna_S');
    await newUser('Ben_S');
    await newUser('Bot_S');
    await newUser('Probe_S');
    await step('users = alle außer Test-Konten, humans ohne Bots/Zuhause, Aufteilung zählt jedes Konto einmal', async () => {
      const r = await api('GET', '/api/stats/users');
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, {users: 3, humans: 2, all: 4, test: 1, home: 0, bot: 1});
    });
    console.log(`Nutzer-Zähler: ${ok} Prüfungen bestanden`);
  } finally {
    srv.kill();
    await new Promise(r => setTimeout(r, 300));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
