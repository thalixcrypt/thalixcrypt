// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest für Stufe 5 (Schlüssel-Pakete):  node test/keypackages.test.js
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
  const P = n => 'A'.repeat(120) + n; // Platzhalter-Pakete (Base64-Zeichen)
  try {
    const anna = await newUser('Anna_K');
    const ben = await newUser('Ben_K');
    let carl = await newUser('Carl_K');
    await api('POST', '/api/requests', {to: 'ben_k'}, anna);
    await api('POST', '/api/requests', {to: 'anna_k'}, ben);

    await step('Nutzer-Zähler liefert nur die Anzahl', async () => {
      assert.deepEqual((await api('GET', '/api/stats/users')).body, {users: 3, humans: 3, all: 3, test: 0, home: 0, bot: 0});
    });
    await step('Ohne 12 Wörter kein Konto, E-Mail wird nicht gespeichert', async () => {
      const r = await api('POST', '/api/register', {username: 'Dora_K', password: 'probe-pw-1234', email: 'd@beispiel.de'});
      assert.equal(r.status, 400);
      await api('POST', '/api/register', {username: 'Dora_K', password: 'probe-pw-1234', email: 'd@beispiel.de', recoveryPhrase: PHRASE});
      await new Promise(res => setTimeout(res, 200));
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.ok(!('email' in db.users.dora_k));
    });
    await step('Rettungsschlüssel nachträglich festlegen (nur mit Passwort)', async () => {
      assert.equal((await api('GET', '/api/me', null, carl)).body.hasRecovery, true);
      const neu = 'zwölf elf zehn neun acht sieben sechs fünf vier drei zwei eins';
      assert.equal((await api('PUT', '/api/recovery', {password: 'falsch123', recoveryPhrase: neu}, carl)).status, 401);
      assert.equal((await api('PUT', '/api/recovery', {password: 'probe-pw-1234', recoveryPhrase: 'zu kurz'}, carl)).status, 400);
      assert.equal((await api('PUT', '/api/recovery', {password: 'probe-pw-1234', recoveryPhrase: neu}, carl)).status, 200);
      const r = await api('POST', '/api/recover', {username: 'carl_k', recoveryPhrase: neu, newPassword: 'probe-pw-1234'});
      assert.equal(r.status, 200);
      carl = r.body.token;
    });
    await step('Datenschutz + Impressum als Webseite, gleicher Text wie in der App', async () => {
      const d = await api('GET', '/datenschutz');
      assert.equal(d.status, 200);
      assert.ok(d.body.includes('Firebase Cloud Messaging'));
      assert.ok((await api('GET', '/impressum')).body.includes('Sankt Augustin'));
      const app = path.join(__dirname, '..', '..', 'cipher', 'src', 'legal', 'rechtliches.json');
      if (fs.existsSync(app)) {
        assert.equal(fs.readFileSync(app, 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'legal', 'rechtliches.json'), 'utf8'));
      }
    });
    await step('Ungültige Pakete werden abgelehnt', async () => {
      assert.equal((await api('PUT', '/api/keypackages', {packages: ['kurz'], lastResort: P('R')}, ben)).status, 400);
      assert.equal((await api('PUT', '/api/keypackages', {packages: [P(1)]}, ben)).status, 400);
    });
    await step('Vorrat hochladen und zählen', async () => {
      const r = await api('PUT', '/api/keypackages', {packages: [P(1), P(2)], lastResort: P('R')}, ben);
      assert.equal(r.body.count, 2);
      assert.deepEqual((await api('GET', '/api/keypackages', null, ben)).body, {count: 2, lastResort: true});
    });
    await step('Nur Kontakte bekommen ein Paket', async () => {
      assert.equal((await api('GET', '/api/keypackages/ben_k', null, carl)).status, 403);
    });
    await step('Jedes Paket nur einmal, danach das Reserve-Paket', async () => {
      const a = (await api('GET', '/api/keypackages/ben_k', null, anna)).body;
      const b = (await api('GET', '/api/keypackages/ben_k', null, anna)).body;
      const c = (await api('GET', '/api/keypackages/ben_k', null, anna)).body;
      assert.deepEqual([a.package, b.package, c.package], [P(1), P(2), P('R')]);
      assert.equal(c.lastResort, true);
      assert.equal((await api('GET', '/api/keypackages', null, ben)).body.count, 0);
    });
    await step('Ein Kontakt kann den Vorrat nicht leerräumen (0.34.1): nach 6 am Tag nur noch Reserve-Paket', async () => {
      await api('PUT', '/api/keypackages', {packages: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(P), lastResort: P('R')}, ben);
      const got = [];
      for (let i = 0; i < 6; i++) {
        got.push((await api('GET', '/api/keypackages/ben_k', null, anna)).body.package);
      }
      // Anna hat im Schritt davor schon 3 geholt → noch 3 Einmal-Pakete, dann nur das Reserve-Paket
      assert.deepEqual(got, [P(1), P(2), P(3), P('R'), P('R'), P('R')]);
      assert.equal((await api('GET', '/api/keypackages', null, ben)).body.count, 6, 'Vorrat bleibt für andere');
    });
    await step('Gruppen-Mitglieder (ohne Kontakt) dürfen auch', async () => {
      await api('POST', '/api/requests', {to: 'carl_k'}, anna);
      await api('POST', '/api/requests', {to: 'anna_k'}, carl);
      await api('POST', '/api/groups', {members: ['ben_k', 'carl_k']}, anna);
      assert.equal((await api('GET', '/api/keypackages/ben_k', null, carl)).status, 200);
    });
    await step('Konto löschen entfernt die Pakete', async () => {
      await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, ben);
      await new Promise(r => setTimeout(r, 200));
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.ok(!db.kp.ben_k);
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
