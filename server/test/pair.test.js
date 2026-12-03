// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Zuhause verbinden (0.35.0):  node test/pair.test.js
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
  try {
    const peter = await newUser('Peter_P');
    const fremd = await newUser('Fremd_P');
    await step('Namen mit _zuhause/_home kann man nicht selbst anlegen', async () => {
      for (const n of ['peter_p_zuhause', 'X_home', 'abc_Zuhause2']) {
        const r = await api('POST', '/api/register', {username: n, password: 'probe-pw-1234', recoveryPhrase: PHRASE});
        assert.equal(r.status, 409, n);
      }
      assert.equal((await api('POST', '/api/register', {username: 'homer', password: 'probe-pw-1234', recoveryPhrase: PHRASE})).status, 201);
    });
    let pair;
    await step('Add-on holt Code', async () => {
      const r = await api('POST', '/api/pair', {});
      assert.equal(r.status, 201);
      assert.match(r.body.code, /^[A-Z2-9]{6}$/);
      pair = r.body;
    });
    await step('Status ohne/mit falschem Geheimnis', async () => {
      assert.equal((await api('POST', '/api/pair/status', {code: pair.code, secret: 'falsch'})).status, 404);
      assert.deepEqual((await api('POST', '/api/pair/status', {code: pair.code, secret: pair.secret})).body, {waiting: true});
    });
    await step('Registrieren ohne Kopplung geht nicht, mit falschem Geheimnis auch nicht', async () => {
      const r = await api('POST', '/api/register', {username: 'peter_p_zuhause', password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: pair.code, secret: 'falsch'}});
      assert.equal(r.status, 403);
    });
    await step('Besitzer tippt (Deutsch) → Name peter_p_zuhause', async () => {
      const r = await api('POST', '/api/pair/claim', {code: pair.code.toLowerCase().slice(0, 3) + '-' + pair.code.slice(3), lang: 'de'}, peter);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.name, 'peter_p_zuhause');
      assert.equal((await api('POST', '/api/pair/claim', {code: pair.code, lang: 'de'}, peter)).body.name, 'peter_p_zuhause', 'nochmal tippen = gleich');
    });
    await step('Fremder kann denselben Code nicht mehr nehmen', async () => {
      assert.equal((await api('POST', '/api/pair/claim', {code: pair.code}, fremd)).status, 409);
      assert.equal((await api('POST', '/api/pair/claim', {code: 'ZZZZZZ'}, fremd)).status, 404);
    });
    await step('Add-on sieht Besitzer + Namen', async () => {
      assert.deepEqual((await api('POST', '/api/pair/status', {code: pair.code, secret: pair.secret})).body, {owner: 'Peter_P', name: 'peter_p_zuhause'});
    });
    let bot;
    await step('Add-on legt Konto an → gleich Kontakt mit Besitzer', async () => {
      const r = await api('POST', '/api/register', {username: 'peter_p_zuhause', password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: pair.code, secret: pair.secret}});
      assert.equal(r.status, 201, JSON.stringify(r.body));
      bot = r.body.token;
      const c = await api('GET', '/api/requests', null, peter);
      assert.ok(JSON.stringify(c.body).includes('peter_p_zuhause'), JSON.stringify(c.body));
      assert.equal((await api('POST', '/api/pair/status', {code: pair.code, secret: pair.secret})).status, 404, 'Code ist verbraucht');
    });
    await step('Code ist nur einmal gültig', async () => {
      const r = await api('POST', '/api/register', {username: 'peter_p_zuhause2', password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: pair.code, secret: pair.secret}});
      assert.equal(r.status, 403);
    });
    await step('Zweites Zuhause (Englisch) → peter_p_home, drittes → peter_p_home2', async () => {
      for (const want of ['peter_p_home', 'peter_p_home2']) {
        const p = (await api('POST', '/api/pair', {})).body;
        assert.equal((await api('POST', '/api/pair/claim', {code: p.code, lang: 'en'}, peter)).body.name, want);
        const r = await api('POST', '/api/register', {username: want, password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: p.code, secret: p.secret}});
        assert.equal(r.status, 201);
      }
    });
    await step('Langer Name: 20 Zeichen + _zuhause geht', async () => {
      const longName = 'A'.repeat(20);
      const lt = await newUser(longName);
      const p = (await api('POST', '/api/pair', {})).body;
      const n = (await api('POST', '/api/pair/claim', {code: p.code, lang: 'de'}, lt)).body.name;
      assert.equal(n, 'a'.repeat(20) + '_zuhause');
      assert.equal((await api('POST', '/api/register', {username: n, password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: p.code, secret: p.secret}})).status, 201);
      assert.ok(bot);
    });
    await step('Seite /z/<code> zeigt Knopf + Code', async () => {
      const r = await api('GET', '/z/' + pair.code);
      assert.ok(String(r.body).includes('thalixcrypt://zuhause/' + pair.code));
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } catch (e) {
    console.error('FEHLER:', e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    await new Promise(r => srv.once('exit', r));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})();
