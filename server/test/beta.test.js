// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest 0.16.0 (Anmelde-Bremse, Blockieren, Problem melden, Tester-Seite):  node test/beta.test.js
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
  const SLUG = 'earlytester-' + 'x9Kq2mZp7Lw4';
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht', CIPHER_TESTER_PATH: SLUG},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    await step('Anmelde-Bremse: 5 neue Konten pro Anschluss und Stunde', async () => {
      const reg = (n, ip) =>
        fetch(BASE + '/api/register', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Forwarded-For': ip}, body: JSON.stringify({username: n, password: 'probe-pw-1234', recoveryPhrase: PHRASE})});
      for (let i = 0; i < 5; i++) assert.equal((await reg('Bremse_' + i, '203.0.113.7')).status, 201);
      assert.equal((await reg('Bremse_5', '203.0.113.7')).status, 429);
      assert.equal((await reg('Bremse_6', '203.0.113.8')).status, 201); // anderer Anschluss
      await new Promise(r => setTimeout(r, 2500)); // Speichern läuft gebündelt
      assert.ok(!fs.readFileSync(path.join(DIR, 'db.json'), 'utf8').includes('203.0.113')); // IP nirgends gespeichert
    });
    const anna = await newUser('Anna_T');
    const ben = await newUser('Ben_T');
    await api('POST', '/api/requests', {to: 'ben_t'}, anna);
    await api('POST', '/api/requests', {to: 'anna_t'}, ben);
    await step('Bestehenden Kontakt blockieren', async () => {
      assert.equal((await api('GET', '/api/requests', null, anna)).body.contacts.length, 1);
      assert.equal((await api('POST', '/api/blocks', {name: 'Ben_T'}, anna)).status, 200);
      assert.equal((await api('GET', '/api/requests', null, anna)).body.contacts.length, 0);
      assert.equal((await api('GET', '/api/requests', null, ben)).body.contacts.length, 0);
      assert.deepEqual((await api('GET', '/api/blocks', null, anna)).body.blocked, ['Ben_T']);
      await api('POST', '/api/requests', {to: 'anna_t'}, ben); // kommt nie an
      assert.equal((await api('GET', '/api/requests', null, anna)).body.incoming.length, 0);
      assert.equal((await api('POST', '/api/blocks', {name: 'gibtsnicht'}, anna)).status, 404);
    });
    await step('Problem melden: nur angemeldet, nur erlaubte Angaben', async () => {
      assert.equal((await api('POST', '/api/feedback', {text: 'x'})).status, 401);
      assert.equal((await api('POST', '/api/feedback', {text: '  '}, anna)).status, 400);
      const r = await api('POST', '/api/feedback', {text: 'Video ruckelt', info: {app: '0.57', os: '14', model: 'SM-S928B', lang: 'de', geheim: 'nein'}}, anna);
      assert.equal(r.status, 201);
      const list = JSON.parse(fs.readFileSync(path.join(DIR, 'feedback.json'), 'utf8'));
      assert.equal(list.length, 1);
      assert.equal(list[0].from, 'Anna_T');
      assert.deepEqual(list[0].info, {app: '0.57', os: '14', model: 'SM-S928B', lang: 'de'});
    });
    await step('Alte Tester-Adresse leitet auf die Download-Seite', async () => {
      fs.writeFileSync(path.join(DIR, 'cipher.apk'), Buffer.alloc(1000));
      const r = await fetch(BASE + '/download/' + SLUG, {redirect: 'manual', headers: {'Accept-Language': 'de-DE'}});
      assert.equal(r.status, 301);
      assert.equal(r.headers.get('location'), '/testen');
      assert.equal((await fetch(BASE + '/download/' + SLUG + '?lang=en', {redirect: 'manual'})).headers.get('location'), '/test');
      assert.equal((await fetch(BASE + '/download/earlytester-falsch1234')).status, 404);
    });
    await step('Updates: alle sehen nur die angekündigte Version, „latest“ die neueste', async () => {
      fs.writeFileSync(path.join(DIR, 'public.json'), JSON.stringify({build: 57, version: '0.57', notes: 'groß'}));
      fs.writeFileSync(path.join(DIR, 'latest.json'), JSON.stringify({build: 59, version: '0.59', notes: 'klein'}));
      const r = (await api('GET', '/api/app/latest')).body;
      assert.equal(r.build, 57);
      assert.equal(r.latest.build, 59);
      assert.equal(r.size, 1000);
      fs.rmSync(path.join(DIR, 'public.json'));
      assert.equal((await api('GET', '/api/app/latest')).body.build, 59); // ohne public.json: neueste
    });
    await step('Passwort ändern: nur angemeldet + mit altem Passwort/12 Wörtern, andere Anmeldungen enden', async () => {
      const r1 = await api('POST', '/api/login', {username: 'Ben_T', password: 'probe-pw-1234'});
      const other = r1.body.token;
      assert.equal((await api('PUT', '/api/password', {newPassword: 'neuesPasswort9'})).status, 401);
      assert.equal((await api('PUT', '/api/password', {newPassword: 'kurz', oldPassword: 'probe-pw-1234'}, ben)).status, 400);
      assert.equal((await api('PUT', '/api/password', {newPassword: 'neuesPasswort9'}, ben)).status, 400); // ohne altes Passwort nicht mehr (0.34.0)
      assert.equal((await api('PUT', '/api/password', {newPassword: 'neuesPasswort9', oldPassword: 'falsch123'}, ben)).status, 401);
      assert.equal((await api('PUT', '/api/password', {newPassword: 'neuesPasswort9', recoveryPhrase: 'eins zwei drei'}, ben)).status, 401);
      assert.equal((await api('PUT', '/api/password', {newPassword: 'zwischenPasswort8', recoveryPhrase: PHRASE.toUpperCase()}, ben)).status, 200); // 12 Wörter gehen auch
      assert.equal((await api('PUT', '/api/password', {newPassword: 'neuesPasswort9', oldPassword: 'zwischenPasswort8'}, ben)).status, 200);
      assert.equal((await api('GET', '/api/me', null, other)).status, 401); // andere Anmeldung beendet
      assert.equal((await api('GET', '/api/me', null, ben)).status, 200); // diese bleibt
      assert.equal((await api('POST', '/api/login', {username: 'Ben_T', password: 'probe-pw-1234'})).status, 401);
      assert.equal((await api('POST', '/api/login', {username: 'Ben_T', password: 'neuesPasswort9'})).status, 200);
    });

    await step('Anstößige Namen sind gesperrt (24.10.)', async () => {
      for (const n of ['Hitler', 'H1tler', 'a.d.o.l.f.h.i.t.l.e.r', 'Sieg_Heil', 'nazi88']) {
        const r = await api('GET', '/api/username/' + n);
        assert.equal(r.body.available, false, n);
      }
      assert.equal((await api('GET', '/api/username/Niger_Reise')).body.available, true);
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
