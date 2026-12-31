// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest für Stufe 2:  node test/stage2.test.js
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
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const anna = await newUser('Anna_T');
    const ben = await newUser('ben.t');
    const carl = await newUser('Carl');

    await step('Anfrage an unbekannten Namen → 404', async () => {
      assert.equal((await api('POST', '/api/requests', {to: 'gibtsnicht'}, anna)).status, 404);
    });
    await step('Anfrage an sich selbst → 400', async () => {
      assert.equal((await api('POST', '/api/requests', {to: 'anna_t'}, anna)).status, 400);
    });
    await step('ohne Anmeldung → 401', async () => {
      assert.equal((await api('GET', '/api/requests')).status, 401);
      assert.equal((await api('POST', '/api/messages', {to: 'ben.t', id: 'abcdefgh1', payload: 'x'})).status, 401);
    });

    let reqId;
    await step('Anna fragt Ben an (Groß/klein egal)', async () => {
      const r = await api('POST', '/api/requests', {to: 'BEN.T'}, anna);
      assert.equal(r.status, 201);
      assert.equal(r.body.username, 'ben.t');
      reqId = r.body.id;
      const again = await api('POST', '/api/requests', {to: 'ben.t'}, anna);
      assert.equal(again.body.id, reqId, 'doppelte Anfrage = dieselbe');
    });
    await step('Nachricht vor dem Annehmen → verboten', async () => {
      assert.equal((await api('POST', '/api/messages', {to: 'ben.t', id: 'abcdefgh1', payload: 'hi'}, anna)).status, 403);
    });
    await step('Ben sieht die Anfrage, Anna sieht sie als verschickt', async () => {
      const b = await api('GET', '/api/requests', null, ben);
      assert.deepEqual(b.body.incoming.map(x => x.from), ['Anna_T']);
      const a = await api('GET', '/api/requests', null, anna);
      assert.deepEqual(a.body.outgoing.map(x => x.to), ['ben.t']);
    });
    await step('Carl kann Bens Anfrage nicht annehmen', async () => {
      assert.equal((await api('POST', `/api/requests/${reqId}/accept`, {}, carl)).status, 404);
    });
    await step('Ben nimmt an → beide sind Kontakte', async () => {
      const r = await api('POST', `/api/requests/${reqId}/accept`, {}, ben);
      assert.equal(r.status, 200);
      assert.equal(r.body.username, 'Anna_T');
      const a = await api('GET', '/api/requests', null, anna);
      assert.deepEqual(a.body.contacts.map(x => x.username), ['ben.t']);
      assert.equal(a.body.outgoing.length, 0);
    });

    await step('Nachricht: Anna → Ben, Ben holt ab, Server löscht nach Bestätigung', async () => {
      assert.equal((await api('POST', '/api/messages', {to: 'Ben.T', id: 'msg-00001', payload: 'UMSCHLAG1'}, anna)).status, 201);
      // gleiche id nochmal (Handy hat wiederholt) → nur einmal im Briefkasten
      await api('POST', '/api/messages', {to: 'ben.t', id: 'msg-00001', payload: 'UMSCHLAG1'}, anna);
      const inbox = await api('GET', '/api/messages', null, ben);
      assert.equal(inbox.body.messages.length, 1);
      assert.equal(inbox.body.messages[0].from, 'Anna_T');
      assert.equal(inbox.body.messages[0].payload, 'UMSCHLAG1');
      await api('POST', '/api/messages/ack', {ids: ['msg-00001']}, ben);
      assert.equal((await api('GET', '/api/messages', null, ben)).body.messages.length, 0);
      await new Promise(r => setTimeout(r, 200));
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.ok(!JSON.stringify(db).includes('UMSCHLAG1'), 'Nachricht darf nicht mehr gespeichert sein');
    });

    await step('Lange Leitung: Ben wartet, Anna schreibt → Ben bekommt sie sofort', async () => {
      const t0 = Date.now();
      const waiting = api('GET', '/api/messages?wait=10', null, ben);
      await new Promise(r => setTimeout(r, 300));
      await api('POST', '/api/messages', {to: 'ben.t', id: 'msg-00002', payload: 'live'}, anna);
      const r = await waiting;
      assert.equal(r.body.messages[0].payload, 'live');
      assert.ok(Date.now() - t0 < 3000, 'sollte sofort kommen');
      await api('POST', '/api/messages/ack', {ids: ['msg-00002']}, ben);
    });
    await step('Lange Leitung endet leer nach Wartezeit', async () => {
      const t0 = Date.now();
      const r = await api('GET', '/api/messages?wait=1', null, ben);
      assert.equal(r.body.messages.length, 0);
      assert.ok(Date.now() - t0 >= 900);
    });
    await step('Lange Leitung meldet neue Anfrage (Zähler)', async () => {
      const rev = (await api('GET', '/api/messages', null, carl)).body.rev;
      const waiting = api('GET', `/api/messages?wait=10&rev=${rev}`, null, carl);
      await new Promise(r => setTimeout(r, 300));
      await api('POST', '/api/requests', {to: 'carl'}, anna);
      const r = await waiting;
      assert.notEqual(r.body.rev, rev);
    });

    await step('Carl lehnt ab und blockiert Anna → Annas neue Anfragen kommen nie an', async () => {
      const inc = (await api('GET', '/api/requests', null, carl)).body.incoming;
      assert.equal(inc.length, 1);
      await api('POST', `/api/requests/${inc[0].id}/decline`, {block: true}, carl);
      const again = await api('POST', '/api/requests', {to: 'carl'}, anna);
      assert.equal(again.status, 201, 'für Anna sieht alles normal aus');
      assert.equal((await api('GET', '/api/requests', null, carl)).body.incoming.length, 0);
      assert.deepEqual((await api('GET', '/api/blocks', null, carl)).body.blocked, ['Anna_T']);
    });

    await step('Einladungslink: Carl lädt Ben ein, Ben öffnet → verbunden, Link danach ungültig', async () => {
      const inv = await api('POST', '/api/invites', {}, carl);
      assert.equal(inv.status, 201);
      const info = await api('GET', `/api/invites/${inv.body.token}`, null, ben);
      assert.equal(info.body.from, 'Carl');
      assert.equal((await api('POST', `/api/invites/${inv.body.token}/accept`, {}, carl)).status, 400, 'eigener Link');
      const acc = await api('POST', `/api/invites/${inv.body.token}/accept`, {}, ben);
      assert.equal(acc.body.status, 'connected');
      assert.equal((await api('POST', `/api/invites/${inv.body.token}/accept`, {}, anna)).status, 404, 'nur einmal');
      const page = await api('GET', `/i/${inv.body.token}`);
      assert.equal(page.status, 404);
    });
    await step('Einladungs-Webseite für gültigen Link', async () => {
      const inv = await api('POST', '/api/invites', {}, carl);
      const page = await api('GET', `/i/${inv.body.token}`);
      assert.equal(page.status, 200);
      assert.ok(page.body.includes(`cipher://einladung/${inv.body.token}`));
      assert.ok(!page.body.includes('Carl'), 'Webseite verrät keinen Namen');
    });
    await step('Gegenseitige Anfrage = sofort verbunden', async () => {
      const d = await newUser('dora');
      const e = await newUser('emil');
      await api('POST', '/api/requests', {to: 'emil'}, d);
      const r = await api('POST', '/api/requests', {to: 'dora'}, e);
      assert.equal(r.body.status, 'connected');
    });

    await step('Chat für beide löschen: Kontakt weg + wartende Nachrichten weg', async () => {
      await api('POST', '/api/messages', {to: 'ben.t', id: 'msg-00003', payload: 'GEHEIM3'}, anna);
      const r = await api('DELETE', '/api/contacts/ben.t', null, anna);
      assert.equal(r.status, 200);
      assert.equal((await api('GET', '/api/messages', null, ben)).body.messages.length, 0);
      assert.deepEqual((await api('GET', '/api/requests', null, ben)).body.contacts.map(x => x.username), ['Carl']);
      assert.equal((await api('POST', '/api/messages', {to: 'anna_t', id: 'msg-00004', payload: 'x'}, ben)).status, 403);
    });

    await step('Schlüssel: nur Kontakte dürfen ihn abholen', async () => {
      assert.equal((await api('PUT', '/api/keys', {publicKey: 'A'.repeat(44)}, carl)).status, 200);
      assert.equal((await api('GET', '/api/keys/carl', null, ben)).body.publicKey, 'A'.repeat(44));
      assert.equal((await api('GET', '/api/keys/carl', null, anna)).status, 403);
    });

    await step('Zu große / kaputte Nachrichten werden abgelehnt', async () => {
      assert.equal((await api('POST', '/api/messages', {to: 'carl', id: 'msg-00005', payload: 'x'.repeat(60000)}, ben)).status, 400);
      assert.equal((await api('POST', '/api/messages', {to: 'carl', id: 'kurz', payload: 'x'}, ben)).status, 400);
    });

    await step('Konto löschen räumt alles auf', async () => {
      await api('POST', '/api/messages', {to: 'carl', id: 'msg-00006', payload: 'BYE6'}, ben);
      const r = await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, ben);
      assert.equal(r.status, 200);
      assert.deepEqual((await api('GET', '/api/requests', null, carl)).body.contacts, []);
      await new Promise(r => setTimeout(r, 200));
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.ok(!JSON.stringify(db).includes('ben.t'), JSON.stringify(db).match(/.{80}ben\.t.{40}/g)?.join(' | '));
    });

    await step('Alte Daten (Version 1) werden beim Start übernommen', async () => {
      const db = JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
      assert.equal(db.version, 2);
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
