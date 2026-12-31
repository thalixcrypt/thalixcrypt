// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Pflicht-Update (0.38.3): Mindestversion in data/min-build.json  node test/update.test.js
// Startet einen Probe-Server mit leerer Daten-Mappe (echte Daten bleiben unberührt).
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const PORT = 17000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;

async function api(method, p, body, token, build) {
  const r = await fetch(BASE + p, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
      ...(build ? {'X-App-Build': String(build)} : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {status: r.status, body: await r.json().catch(() => ({}))};
}

const PHRASE = 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf';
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
  try {
    const tok = (await api('POST', '/api/register', {username: 'Neu_U', password: 'probe-pw-1234', recoveryPhrase: PHRASE}, null, 140)).body.token;
    await step('ohne Mindestversion: alles geht, Version wird gemerkt', async () => {
      assert.equal((await api('GET', '/api/me', null, tok, 140)).status, 200);
      await new Promise(r => setTimeout(r, 1200)); // Speichern ist verzögert
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.equal(Object.values(db.sessions)[0].build, 140);
    });
    // Die Datei wird höchstens einmal pro Minute gelesen → für den Test Server neu starten wäre umständlich;
    // darum gleich beim zweiten Server prüfen.
    fs.writeFileSync(path.join(DIR, 'min-build.json'), JSON.stringify({build: 141}));
    srv.kill();
    await new Promise(r => setTimeout(r, 400));
    const srv2 = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht'},
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise(r => srv2.stdout.once('data', r));
    try {
      await step('zu alte App bekommt 426 mit Mindestversion', async () => {
        const r = await api('GET', '/api/me', null, tok, 140);
        assert.equal(r.status, 426);
        assert.deepEqual(r.body, {error: 'update_required', min: 141});
        assert.equal((await api('POST', '/api/login', {username: 'Neu_U', password: 'probe-pw-1234'}, null, 140)).status, 426);
      });
      await step('neue App, ältere Apps ohne Kopfzeile und Download gehen weiter', async () => {
        assert.equal((await api('GET', '/api/me', null, tok, 141)).status, 200);
        assert.equal((await api('GET', '/api/me', null, tok)).status, 200);
        assert.equal((await api('GET', '/api/health', null, null, 140)).status, 200);
      });
    } finally {
      srv2.kill();
    }
    console.log(`\n  Alles gut: ${ok} Prüfungen bestanden ✓`);
  } catch (e) {
    console.error('\n  FEHLER:', e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    await new Promise(r => setTimeout(r, 300));
    fs.rmSync(DIR, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
})();
