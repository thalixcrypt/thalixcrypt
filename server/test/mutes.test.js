// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Stummschalten (0.20.0):  node test/mutes.test.js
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
    return JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8')).mutes;
  };
  try {
    const anna = await newUser('Anna_M');
    const later = Date.now() + 3600e3;

    await step('Ohne Anmeldung nicht erlaubt', async () => {
      assert.equal((await api('PUT', '/api/mutes', {mutes: {}})).status, 401);
    });
    await step('Falsches Format wird abgelehnt', async () => {
      assert.equal((await api('PUT', '/api/mutes', {mutes: []}, anna)).status, 400);
      assert.equal((await api('PUT', '/api/mutes', {}, anna)).status, 400);
    });
    await step('Personen + Gruppen werden gespeichert, Ungültiges/Abgelaufenes fällt weg', async () => {
      const r = await api('PUT', '/api/mutes', {mutes: {Ben_M: later, 'g:AbCdEfGhIjKlMnOp': later, 'g:kurz': later, 'böse name': later, Carl_M: Date.now() - 1000}}, anna);
      assert.equal(r.status, 200);
      assert.equal(r.body.count, 2);
      assert.deepEqual(await stored(), {anna_m: {ben_m: later, 'g:AbCdEfGhIjKlMnOp': later}});
    });
    await step('Leere Liste = alles aufgehoben', async () => {
      assert.equal((await api('PUT', '/api/mutes', {mutes: {}}, anna)).status, 200);
      assert.deepEqual(await stored(), {});
    });
    await step('Konto löschen entfernt die Liste', async () => {
      await api('PUT', '/api/mutes', {mutes: {ben_m: later}}, anna);
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, anna)).status, 200);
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
