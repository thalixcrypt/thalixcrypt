// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest für Stufe 4 (Gruppen):  node test/groups.test.js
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
  const connect = async (a, an, b, bn) => {
    await api('POST', '/api/requests', {to: bn}, a);
    await api('POST', '/api/requests', {to: an}, b);
  };
  const inbox = async t => (await api('GET', '/api/messages?wait=0', null, t)).body.messages;
  const groups = async t => (await api('GET', '/api/requests', null, t)).body.groups;
  try {
    const anna = await newUser('Anna_G');
    const ben = await newUser('Ben_G');
    const carl = await newUser('Carl_G');
    const dora = await newUser('Dora_G');
    await connect(anna, 'anna_g', ben, 'ben_g');
    await connect(anna, 'anna_g', carl, 'carl_g');
    let gid;

    await step('Gruppe nur mit eigenen Kontakten', async () => {
      assert.equal((await api('POST', '/api/groups', {members: ['dora_g']}, anna)).status, 403);
      assert.equal((await api('POST', '/api/groups', {members: []}, anna)).status, 400);
    });
    await step('Gruppe erstellen: Ersteller ist Admin, alle sehen sie', async () => {
      const r = await api('POST', '/api/groups', {members: ['Ben_G']}, anna);
      assert.equal(r.status, 201);
      gid = r.body.id;
      assert.deepEqual(r.body.admins, ['Anna_G']);
      assert.deepEqual((await groups(ben)).map(g => g.id), [gid]);
      assert.deepEqual(await groups(carl), []);
    });
    await step('Nur Admins fügen hinzu, nur eigene Kontakte', async () => {
      assert.equal((await api('POST', `/api/groups/${gid}/members`, {name: 'carl_g'}, ben)).status, 403);
      assert.equal((await api('POST', `/api/groups/${gid}/members`, {name: 'dora_g'}, anna)).status, 403);
      assert.equal((await api('POST', `/api/groups/${gid}/members`, {name: 'carl_g'}, anna)).status, 200);
      assert.equal((await groups(carl))[0].members.length, 3);
    });
    await step('Nachricht wird an alle anderen verteilt (mit Gruppennummer)', async () => {
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-00001', payload: 'G1', push: true}, ben)).status, 201);
      const a = await inbox(anna);
      const c = await inbox(carl);
      assert.equal(a.length, 1);
      assert.equal(a[0].group, gid);
      assert.equal(a[0].from, 'Ben_G');
      assert.equal(c[0].payload, 'G1');
      assert.equal((await inbox(ben)).length, 0);
    });
    await step('Ben und Carl sind keine Kontakte, schreiben sich aber in der Gruppe', async () => {
      assert.equal((await api('POST', '/api/messages', {to: 'carl_g', id: 'dm-000001', payload: 'X'}, ben)).status, 403);
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-00002', payload: 'G2', to: ['ben_g']}, carl)).status, 201);
      assert.equal((await inbox(anna)).filter(x => x.id === 'grp-00002').length, 0, 'nur an Ben');
      assert.equal((await inbox(ben)).filter(x => x.id === 'grp-00002').length, 1);
    });
    await step('Fremde dürfen nicht in die Gruppe schreiben', async () => {
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-00003', payload: 'X'}, dora)).status, 404);
    });
    await step('Admin ernennt weiteren Admin', async () => {
      assert.equal((await api('POST', `/api/groups/${gid}/admins`, {name: 'ben_g'}, carl)).status, 403);
      assert.equal((await api('POST', `/api/groups/${gid}/admins`, {name: 'ben_g'}, anna)).status, 200);
      assert.deepEqual((await groups(carl))[0].admins.sort(), ['Anna_G', 'Ben_G']);
    });
    await step('Nur Admins löschen die Gruppe', async () => {
      assert.equal((await api('DELETE', `/api/groups/${gid}`, null, carl)).status, 403);
    });
    await step('Austreten: Gruppe weg für ihn, wartende Gruppen-Post auch', async () => {
      await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-00004', payload: 'G4'}, anna);
      assert.equal((await api('DELETE', `/api/groups/${gid}/members/carl_g`, null, carl)).status, 200);
      assert.deepEqual(await groups(carl), []);
      assert.equal((await inbox(carl)).filter(x => x.group === gid && x.id === 'grp-00004').length, 0);
    });
    await step('0.7.0: pro Mitglied ein eigener Umschlag ("payloads"), Fremde/ich selbst ausgelassen', async () => {
      await api('POST', `/api/groups/${gid}/members`, {name: 'carl_g'}, anna).catch(() => {});
      const r = await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-pay01', payloads: {Ben_G: 'nur-ben', carl_g: 'nur-carl', anna_g: 'selbst', fremd: 'x'}}, anna);
      assert.equal(r.status, 201);
      const b = (await inbox(ben)).find(x => x.id === 'grp-pay01');
      const c = (await inbox(carl)).find(x => x.id === 'grp-pay01');
      assert.equal(b.payload, 'nur-ben');
      assert.equal(c.payload, 'nur-carl');
      assert.equal(b.group, gid);
      assert.equal((await inbox(anna)).filter(x => x.id === 'grp-pay01').length, 0);
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-pay02', payloads: {}}, anna)).status, 400);
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-pay03', payloads: {ben_g: 7}}, anna)).status, 400);
      assert.equal((await api('POST', `/api/groups/${gid}/messages`, {id: 'grp-pay04', payloads: ['a']}, anna)).status, 400);
    });
    await step('Letzter Admin tritt aus → ältestes Mitglied wird Admin', async () => {
      await api('POST', `/api/groups/${gid}/members`, {name: 'carl_g'}, anna);
      await api('DELETE', `/api/groups/${gid}/members/ben_g`, null, anna); // Admin entfernt Ben
      await api('DELETE', `/api/groups/${gid}/members/anna_g`, null, anna); // Anna tritt aus
      const g = (await groups(carl))[0];
      assert.deepEqual(g.members, ['Carl_G']);
      assert.deepEqual(g.admins, ['Carl_G']);
    });
    await step('Admin löscht Gruppe → für alle weg', async () => {
      const r = await api('POST', '/api/groups', {members: ['ben_g', 'carl_g']}, anna);
      await api('POST', `/api/groups/${r.body.id}/messages`, {id: 'grp-00005', payload: 'G5'}, anna);
      assert.equal((await api('DELETE', `/api/groups/${r.body.id}`, null, anna)).status, 200);
      assert.ok(!(await groups(ben)).some(g => g.id === r.body.id));
      assert.equal((await inbox(ben)).filter(x => x.group === r.body.id).length, 0);
    });
    await step('Konto löschen → raus aus allen Gruppen', async () => {
      const r = await api('POST', '/api/groups', {members: ['ben_g']}, anna);
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, ben)).status, 200);
      assert.deepEqual((await groups(anna)).find(g => g.id === r.body.id).members, ['Anna_G']);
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
