// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Support-Begrüßung (0.38.1): neue Konten sind gleich mit dem Support verbunden  node test/welcome.test.js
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
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht', CIPHER_WELCOME: 'Hilfe_W'},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const contacts = async tok => (await api('GET', '/api/requests', null, tok)).body.contacts.map(c => c.username.toLowerCase());
  try {
    const vorher = await newUser('Vorher_W');
    await step('Ohne Support-Konto: niemand wird verbunden', async () => {
      assert.deepEqual(await contacts(vorher), []);
    });
    const hilfe = await newUser('Hilfe_W');
    await step('Support-Konto selbst ist nicht mit sich verbunden, ältere Konten bleiben unverbunden', async () => {
      assert.deepEqual(await contacts(hilfe), []);
      assert.deepEqual(await contacts(vorher), []);
    });
    const neu = await newUser('Neu_W');
    await step('Neues Konto ist sofort mit dem Support verbunden (beide Seiten)', async () => {
      assert.deepEqual(await contacts(neu), ['hilfe_w']);
      assert.deepEqual(await contacts(hilfe), ['neu_w']);
    });
    await step('Kontakt löschen geht wie immer', async () => {
      const r = await api('DELETE', '/api/contacts/hilfe_w', null, neu);
      assert.ok(r.status < 300, JSON.stringify(r.body));
      assert.deepEqual(await contacts(neu), []);
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } finally {
    srv.kill();
    await new Promise(r => setTimeout(r, 300));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
