// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Familien-Link ins Zuhause (0.40.12)  node test/homeinvite.test.js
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
  const LOG = path.join(DIR, 'push.log');
  const srv = spawn(process.execPath, ['-r', './test/_fakepush.js', 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_WELCOME: '', FAKE_PUSH_LOG: LOG},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const via = async (tok, u) => (await api('GET', '/api/requests', null, tok)).body.contacts.find(c => c.username.toLowerCase() === u)?.viaInvite;
  const joined = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)).filter(x => x.kind === 'joined') : []);
  try {
    const anna = await newUser('Anna_H');
    const ben = await newUser('Ben_H');
    const mia = await newUser('Mia_H');
    await api('PUT', '/api/push', {token: 'device-token-anna-aaaaaaaaaaaa', build: 160, os: 'android', lang: 'de'}, anna);
    const a = (await api('POST', '/api/invites', {home: true}, anna)).body;
    await step('Familien-Link gilt 24 Stunden, normaler weiter 7 Tage', async () => {
      assert.ok(Math.abs(a.expires - Date.now() - 86400e3) < 60e3);
      const n = (await api('POST', '/api/invites', {}, anna)).body;
      assert.ok(n.expires - Date.now() > 6 * 86400e3);
      assert.equal((await api('POST', `/api/invites/${n.token}/accept`, {}, mia)).status, 200);
      assert.equal(joined().length, 0, 'normale Einladung weckt nicht');
    });
    await step('Annehmen: Kontakt, Kennzeichen und genau ein Weckruf ohne Namen', async () => {
      assert.equal((await api('POST', `/api/invites/${a.token}/accept`, {}, ben)).status, 200);
      assert.equal(await via(anna, 'ben_h'), a.id);
      await new Promise(r => setTimeout(r, 200));
      assert.equal(joined().length, 1);
      assert.ok(!/ben/i.test(joined()[0].text));
    });
    await step('Zweites Mal geht nicht', async () => {
      assert.equal((await api('POST', `/api/invites/${a.token}/accept`, {}, mia)).status, 404);
    });
    await step('Wer schon Kontakt ist, wird trotzdem gemeldet', async () => {
      const b = (await api('POST', '/api/invites', {home: true}, anna)).body;
      assert.equal((await api('POST', `/api/invites/${b.token}/accept`, {}, mia)).status, 200);
      assert.equal(await via(anna, 'mia_h'), b.id);
    });
    await step('Seite zum Link: Zuhause-Text auf Deutsch und Englisch, App-Link mit Kennzeichen', async () => {
      const c = (await api('POST', '/api/invites', {home: true}, anna)).body;
      const de = (await api('GET', `/i/${c.token}?z=1&lang=de`)).body;
      assert.ok(de.includes('in ein Zuhause eingeladen') && de.includes(`cipher://einladung/${c.token}?z=1`));
      assert.ok((await api('GET', `/i/${c.token}?z=1&lang=en`)).body.includes('invited to join a home'));
      assert.ok((await api('GET', `/i/${c.token}`)).body.includes('verschlüsselten Chat eingeladen'));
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
