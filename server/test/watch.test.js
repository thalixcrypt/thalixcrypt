// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Zuhause-Wächter (0.29.0):  node test/watch.test.js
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
    await new Promise(r => setTimeout(r, 2600));
    return JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8')).watch;
  };
  try {
    const anna = await newUser('Anna_W');
    const fremd = await newUser('Fremd_W');
    await step('normales Konto darf kein Wächter sein (0.40.5)', async () => {
      assert.equal((await api('PUT', '/api/watch', {users: ['anna_w']}, fremd)).status, 403);
      assert.equal((await stored()).fremd_w, undefined);
    });
    // Zuhause entsteht über die Kopplung (Anna tippt „Verbinden“) → sofort Kontakt mit Anna
    const pair = (await api('POST', '/api/pair', {})).body;
    const name = (await api('POST', '/api/pair/claim', {code: pair.code, lang: 'de'}, anna)).body.name;
    const reg = await api('POST', '/api/register', {username: name, password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: pair.code, secret: pair.secret}});
    assert.equal(reg.status, 201, JSON.stringify(reg.body));
    const bot = reg.body.token;
    const key = name.toLowerCase();
    await step('nur Kontakte werden eingetragen', async () => {
      const r = await api('PUT', '/api/watch', {users: ['Anna_W', 'fremd_w', 'gibtsnicht']}, bot);
      assert.deepEqual(r.body.users, ['anna_w']);
      assert.deepEqual((await stored())[key], {users: ['anna_w'], down: 0});
    });
    await step('Abholen geht weiter', async () => {
      assert.equal((await api('GET', '/api/messages', null, bot)).status, 200);
    });
    await step('leere Liste löscht den Eintrag', async () => {
      await api('PUT', '/api/watch', {users: []}, bot);
      assert.equal((await stored())[key], undefined);
    });
    await step('ohne Anmeldung abgelehnt', async () => {
      assert.equal((await api('PUT', '/api/watch', {users: ['anna_w']})).status, 401);
    });
    await step('Meldungen zählen je Zuhause: ein flackerndes verbraucht nicht das Kontingent des anderen (0.40.13)', async () => {
      const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
      const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
      const sent = [];
      const pushHome = new Function('pushText', cut('const sendLimits', 'function purgeUser') + cut('const homeMuted', 'function pushText') + 'return pushHome;')((u, k, t) => sent.push(t));
      for (let i = 0; i < 20; i++) {
        pushHome('fremd_zuhause', 'anna', 'aus', true);
        pushHome('fremd_zuhause', 'anna', 'an', false);
      }
      assert.equal(sent.filter(x => x === 'aus').length, 12);
      assert.equal(sent.filter(x => x === 'an').length, 12); // kein „wieder da“ ohne gemeldeten Ausfall
      pushHome('anna_zuhause', 'anna', 'ECHT', true);
      assert.equal(sent.at(-1), 'ECHT');
    });
    await step('„Passwort vergessen“: Bremse je Netz, andere Netze bleiben frei (0.40.13)', async () => {
      const rec = ip => fetch(BASE + '/api/recover', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Forwarded-For': ip}, body: JSON.stringify({username: 'gibtsnicht', recoveryPhrase: 'x', newPassword: 'probe-pw-1234'})}).then(r => r.status);
      const st = [];
      for (let i = 0; i < 32; i++) {
        st.push(await rec(`2001:db8:7:${i.toString(16)}::1`));
      }
      assert.deepEqual([st[0], st[29], st[30]], [401, 401, 429]);
      assert.equal(await rec('2001:db8:8::1'), 401);
      assert.equal(await rec('203.0.113.9'), 401);
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } finally {
    if (srv.exitCode === null) {
      await new Promise(r => {
        srv.once('exit', r);
        srv.kill();
      });
    }
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
