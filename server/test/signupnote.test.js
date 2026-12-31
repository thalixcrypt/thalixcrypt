// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Meldung „Neues Konto“ (0.40.7):  node test/signupnote.test.js
// Neues Konto von außen (über Caddy, X-Forwarded-For) → Nachricht über die Wächter-Schnittstelle an den Betreiber,
// mit Art, Land (aus kleiner Test-Länderliste), Sprache, System und Zählung. Selbsttests am eigenen Rechner melden nichts.
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const {spawn} = require('node:child_process');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const API_PORT = PORT + 1000;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PHRASE = 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf';

fs.writeFileSync(path.join(DIR, 'token'), 'test-token-123');
fs.writeFileSync(path.join(DIR, 'geo.csv.gz'), zlib.gzipSync('5.0.0.0,5.0.0.255,AT\n2a00:1000::,2a00:1fff:ffff:ffff:ffff:ffff:ffff:ffff,CH\n'));

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}

(async () => {
  const got = [];
  const api = http.createServer((req, res) => {
    let b = '';
    req.on('data', c => (b += c)).on('end', () => {
      got.push({auth: req.headers.authorization, url: req.url, body: JSON.parse(b)});
      res.end('{}');
    });
  });
  await new Promise(r => api.listen(API_PORT, '127.0.0.1', r));
  const srv = spawn(process.execPath, ['-r', './test/_fakepush.js', 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_WELCOME: '', CIPHER_SIGNUP_NOTIFY: 'Chef', CIPHER_NOTIFY_API: `http://127.0.0.1:${API_PORT}`, CIPHER_NOTIFY_TOKEN_FILE: path.join(DIR, 'token'), CIPHER_GEO_FILE: path.join(DIR, 'geo.csv.gz')},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const reg = (n, headers = {}) => fetch(BASE + '/api/register', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify({username: n, password: 'probe-pw-1234', recoveryPhrase: PHRASE})});
  try {
    await step('Konto vom eigenen Rechner (Selbsttest) meldet nichts', async () => {
      assert.equal((await reg('Lokal_T')).status, 201);
      await sleep(300);
      assert.equal(got.length, 0);
    });
    await step('Mensch aus Österreich mit Android + Deutsch', async () => {
      assert.equal((await reg('Anna_T', {'X-Forwarded-For': '5.0.0.7', 'Accept-Language': 'de-AT', 'User-Agent': 'okhttp/4.12.0'})).status, 201);
      await sleep(500);
      assert.equal(got.length, 1);
      assert.equal(got[0].url, '/send');
      assert.equal(got[0].auth, 'Bearer test-token-123');
      assert.equal(got[0].body.to, 'chef');
      const t = got[0].body.text;
      assert.match(t, /^Neues Konto: Mensch · Land: Österreich · Sprache: Deutsch · Android\n/);
      assert.match(t, /Jetzt: 2 Menschen · 0 Zuhause · 0 Bots · 0 Test \(gesamt 2\)/);
      assert.ok(!t.includes('5.0.0.7'), 'Adresse darf nicht in der Nachricht stehen');
    });
    await step('Test-Konto aus der Schweiz (IPv6), unbekanntes Land bei fremder Adresse', async () => {
      await reg('Probe_X', {'X-Forwarded-For': '2a00:1234:5678:9abc::1', 'User-Agent': 'thalixcrypt CFNetwork/1500 Darwin/24'});
      await reg('Fremd_T', {'X-Forwarded-For': '9.9.9.9'});
      await sleep(500);
      assert.equal(got.length, 3);
      assert.match(got[1].body.text, /^Neues Konto: Test · Land: Schweiz · iPhone\n/);
      assert.match(got[2].body.text, /^Neues Konto: Mensch · Land: unbekannt\n/);
      assert.match(got[2].body.text, /3 Menschen · 0 Zuhause · 0 Bots · 1 Test \(gesamt 4\)/);
    });
    const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
    await step('Keine Adresse in der Datenbank', async () => {
      assert.ok(!JSON.stringify(db).includes('5.0.0.7') && !JSON.stringify(db).includes('9.9.9.9'));
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } finally {
    srv.kill();
    api.close();
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
