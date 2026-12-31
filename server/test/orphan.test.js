// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest verwaiste Zuhause-Konten (0.38.8):  node test/orphan.test.js
// Startet einen Probe-Server mit leerer Daten-Mappe (echte Daten bleiben unberührt). Wartezeit hier ~2 s statt 30 Tage.
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
async function newHome(owner) {
  const p = (await api('POST', '/api/pair', {})).body;
  const name = (await api('POST', '/api/pair/claim', {code: p.code, lang: 'de'}, owner)).body.name;
  const r = await api('POST', '/api/register', {username: name, password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: p.code, secret: p.secret}});
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return name;
}

let srv;
async function start() {
  srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht', CIPHER_ORPHAN_DAYS: String(2 / 86400)},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
}
async function stop() {
  srv.kill();
  await new Promise(r => srv.once('exit', r));
}
const dbNow = () => JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}

(async () => {
  await start();
  try {
    const peter = await newUser('Peter_O');
    const ben = await newUser('Ben_O');
    const peterHome = await newHome(peter);
    const benHome = await newHome(ben);
    await step('Besitzer löscht sein Konto → sein Zuhause hat keinen Kontakt mehr', async () => {
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, peter)).status, 200);
      await sleep(300);
      assert.ok(dbNow().users[peterHome]);
    });
    await step('Beim nächsten Prüfen nur vorgemerkt, nicht gelöscht', async () => {
      await stop();
      await start();
      await sleep(300);
      const db = dbNow();
      assert.ok(db.users[peterHome], 'noch da');
      assert.ok(db.lonely[peterHome], 'vorgemerkt');
      assert.ok(!db.lonely[benHome], 'Zuhause mit Besitzer nicht vorgemerkt');
    });
    await step('Nach Ablauf der Wartezeit gelöscht – ohne Namenssperre', async () => {
      await sleep(2500);
      await stop();
      await start();
      await sleep(300);
      const db = dbNow();
      assert.ok(!db.users[peterHome], 'weg');
      assert.ok(!db.lonely[peterHome]);
      assert.ok(!Object.values(db.sessions).some(s => s.u === peterHome), 'Sitzungen weg');
      assert.equal(Object.keys(db.gone).length, 1, 'nur der Besitzer ist gesperrt, nicht das Zuhause');
      assert.ok(db.users[benHome], 'Zuhause mit Besitzer bleibt');
      assert.equal((await api('POST', '/api/login', {username: peterHome, password: 'x'.repeat(20)})).status, 401);
    });
    await step('Normale Konten ohne Kontakt bleiben', async () => {
      await newUser('Allein_O');
      await stop();
      await start();
      await sleep(2500);
      await stop();
      await start();
      await sleep(300);
      assert.ok(dbNow().users.allein_o);
      assert.ok(await api('GET', '/api/me', null, ben));
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } catch (e) {
    console.error('FEHLER:', e);
    process.exitCode = 1;
  } finally {
    await stop();
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})();
