// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest für Stufe 7 (Fotos):  node test/blobs.test.js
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
    const anna = await newUser('Anna_B');
    const ben = await newUser('Ben_B');
    const carl = await newUser('Carl_B');
    await api('POST', '/api/requests', {to: 'ben_b'}, anna);
    await api('POST', '/api/requests', {to: 'anna_b'}, ben);
    // Der Server löscht die Datei nebenher – bis zu 2 s warten
const gone = async f => {
  for (let i = 0; i < 40 && fs.existsSync(f); i++) {
    await new Promise(r => setTimeout(r, 50));
  }
  assert.ok(!fs.existsSync(f));
};
const DATA = 'QUJD'.repeat(1000);
    let id;

    await step('Foto nur an Kontakte', async () => {
      assert.equal((await api('POST', '/api/blobs', {data: DATA, to: ['carl_b']}, anna)).status, 403);
      assert.equal((await api('POST', '/api/blobs', {data: 'kein base64!', to: ['ben_b']}, anna)).status, 400);
      const r = await api('POST', '/api/blobs', {data: DATA, to: ['ben_b']}, anna);
      assert.equal(r.status, 201);
      id = r.body.id;
      assert.match(id, /^[A-Za-z0-9_-]{24}$/);
    });
    await step('Nur Empfänger können abholen', async () => {
      assert.equal((await api('GET', '/api/blobs/' + id, null, carl)).status, 404);
      assert.equal((await api('GET', '/api/blobs/' + id, null, anna)).status, 404);
      assert.equal((await api('GET', '/api/blobs/' + id, null, ben)).body.data, DATA);
    });
    await step('Nach Abholung sofort gelöscht (auch die Datei)', async () => {
      await api('POST', `/api/blobs/${id}/done`, {}, ben);
      assert.equal((await api('GET', '/api/blobs/' + id, null, ben)).status, 404);
      await gone(path.join(DIR, 'blobs', id));
    });
    await step('Absender kann sein Foto sofort löschen', async () => {
      const r = await api('POST', '/api/blobs', {data: DATA, to: ['ben_b']}, anna);
      await api('DELETE', '/api/blobs/' + r.body.id, null, ben); // nicht der Absender → bleibt
      assert.equal((await api('GET', '/api/blobs/' + r.body.id, null, ben)).status, 200);
      await api('DELETE', '/api/blobs/' + r.body.id, null, anna);
      assert.equal((await api('GET', '/api/blobs/' + r.body.id, null, ben)).status, 404);
    });
    await step('Zu groß wird abgelehnt', async () => {
      const r = await api('POST', '/api/blobs', {data: 'A'.repeat(6 * 1024 * 1024 + 4), to: ['ben_b']}, anna);
      assert.ok(r.status === 400 || r.status === 413, String(r.status));
    });
    await step('Große Datei roh hochladen/abholen (0.15.0)', async () => {
      const raw = (p, body, token, method = 'POST') =>
        fetch(BASE + p, {method, headers: {'Content-Type': 'application/octet-stream', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body});
      const big = Buffer.alloc(7 * 1024 * 1024 + 123);
      for (let i = 0; i < big.length; i += 4096) big[i] = i & 255;
      assert.equal((await raw('/api/blobs/raw?to=carl_b', big, anna)).status, 403);
      assert.equal((await raw('/api/blobs/raw?to=ben_b', big)).status, 401);
      const r = await raw('/api/blobs/raw?to=ben_b&ttl=3600000', big, anna);
      assert.equal(r.status, 201);
      const rid = (await r.json()).id;
      assert.match(rid, /^[A-Za-z0-9_-]{32}$/);
      assert.equal((await fetch(`${BASE}/api/blobs/${rid}/raw`, {headers: {Authorization: 'Bearer ' + carl}})).status, 404);
      assert.equal((await api('GET', '/api/blobs/' + rid, null, ben)).status, 404); // nicht über den alten Weg
      const g = await fetch(`${BASE}/api/blobs/${rid}/raw`, {headers: {Authorization: 'Bearer ' + ben}});
      assert.equal(g.status, 200);
      assert.ok(Buffer.from(await g.arrayBuffer()).equals(big));
      await api('POST', `/api/blobs/${rid}/done`, {}, ben);
      for (let i = 0; i < 20 && fs.existsSync(path.join(DIR, 'blobs', rid)); i++) await new Promise(r => setTimeout(r, 50)); // Löschen läuft im Hintergrund
      await gone(path.join(DIR, 'blobs', rid));
      const r2 = await raw('/api/blobs/raw?to=ben_b', Buffer.alloc(100), anna);
      const id2 = (await r2.json()).id;
      await api('DELETE', '/api/blobs/' + id2, null, anna);
      for (let i = 0; i < 20 && fs.existsSync(path.join(DIR, 'blobs', id2)); i++) await new Promise(r => setTimeout(r, 50));
      await gone(path.join(DIR, 'blobs', id2));
    });
    await step('Große Datei: über 102 MB abgelehnt', async () => {
      const r = await fetch(BASE + '/api/blobs/raw?to=ben_b', {
        method: 'POST',
        headers: {'Content-Type': 'application/octet-stream', 'Content-Length': String(103 * 1024 * 1024), Authorization: 'Bearer ' + anna},
        body: Buffer.alloc(10),
        duplex: 'half',
      }).catch(() => ({status: 413}));
      assert.equal(r.status, 413);
    });
    await step('Anruf-Zugangsdaten nur angemeldet (hier ohne Vermittlungs-Server: leer)', async () => {
      assert.equal((await api('GET', '/api/turn')).status, 401);
      assert.deepEqual((await api('GET', '/api/turn', null, ben)).body, {iceServers: []});
    });
    await step('Konto löschen entfernt eigene Fotos', async () => {
      const r = await api('POST', '/api/blobs', {data: DATA, to: ['ben_b']}, anna);
      await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, anna);
      assert.equal((await api('GET', '/api/blobs/' + r.body.id, null, ben)).status, 404);
      await gone(path.join(DIR, 'blobs', r.body.id));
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
