// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Sicherheitsprüfung 16.11. (0.33.0):  node test/security.test.js
// Startet einen Probe-Server mit leerer Daten-Mappe (echte Daten bleiben unberührt).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const PORT = 19000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;

async function api(method, p, body, token, ip) {
  const r = await fetch(BASE + p, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
      ...(ip ? {'X-Forwarded-For': ip} : {}),
    },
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
let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}

// altes Hash-Format (bis 0.32) nachbauen
function oldHash(secret) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(secret, salt, 64, {N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024});
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

(async () => {
  // Konto mit altem Hash vorbereiten
  fs.writeFileSync(path.join(DIR, 'db.json'), JSON.stringify({users: {alt_konto: {display: 'Alt_Konto', created: '2026-10-01', pw: oldHash('altaltalt1')}}}));
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_SAVE_GAP: '0', CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht'},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  const stored = async () => {
    await new Promise(r => setTimeout(r, 1500));
    return JSON.parse(fs.readFileSync(path.join(DIR, 'db.json'), 'utf8'));
  };
  try {
    await step('altes Passwort-Format geht noch und wird beim Anmelden auf die stärkere Stufe umgestellt', async () => {
      assert.equal((await api('POST', '/api/login', {username: 'Alt_Konto', password: 'altaltalt1'})).status, 200);
      assert.match((await stored()).users.alt_konto.pw, /^scrypt2\$/);
      assert.equal((await api('POST', '/api/login', {username: 'Alt_Konto', password: 'altaltalt1'})).status, 200);
    });

    await step('neue Konten bekommen gleich die stärkere Stufe', async () => {
      const r = await api('POST', '/api/register', {username: 'Neu_Konto', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      assert.equal(r.status, 201);
      const u = (await stored()).users.neu_konto;
      assert.match(u.pw, /^scrypt2\$/);
      assert.match(u.recovery, /^scrypt2\$/);
    });

    await step('Fehlversuche von einem fremden Anschluss sperren den Besitzer nicht aus', async () => {
      for (let i = 0; i < 6; i++) {
        await api('POST', '/api/login', {username: 'Neu_Konto', password: 'falsch-falsch'}, null, '203.0.113.7');
      }
      assert.equal((await api('POST', '/api/login', {username: 'Neu_Konto', password: 'probe-pw-1234'}, null, '203.0.113.7')).status, 429);
      assert.equal((await api('POST', '/api/login', {username: 'Neu_Konto', password: 'probe-pw-1234'}, null, '198.51.100.9')).status, 200);
    });

    await step('ein Anschluss darf nicht beliebig viele Namen durchprobieren', async () => {
      let blocked = false;
      for (let i = 0; i < 32 && !blocked; i++) {
        blocked = (await api('POST', '/api/login', {username: 'name_' + i, password: 'x'}, null, '192.0.2.44')).status === 429;
      }
      assert.ok(blocked);
    });

    await step('IPv6: eine ganze /64 zählt als ein Anschluss (0.38.2)', async () => {
      await api('POST', '/api/register', {username: 'Sechs_Konto', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      for (let i = 1; i <= 5; i++) {
        await api('POST', '/api/login', {username: 'Sechs_Konto', password: 'falsch-falsch'}, null, `2001:db8:1:2::${i}`);
      }
      const r = await api('POST', '/api/login', {username: 'Sechs_Konto', password: 'probe-pw-1234'}, null, '2001:db8:1:2:aaaa:bbbb:cccc:dddd');
      assert.equal(r.status, 429);
      assert.equal((await api('POST', '/api/login', {username: 'Sechs_Konto', password: 'probe-pw-1234'}, null, '2001:db8:1:3::1')).status, 200);
    });

    await step('Raten von vielen Adressen wird gebremst, der Besitzer kommt trotzdem rein (0.38.2)', async () => {
      await api('POST', '/api/register', {username: 'Rate_Konto', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      assert.equal((await api('POST', '/api/login', {username: 'Rate_Konto', password: 'probe-pw-1234'}, null, '198.51.100.77')).status, 200);
      const codes = [];
      for (let i = 0; i < 26; i++) {
        codes.push((await api('POST', '/api/login', {username: 'Rate_Konto', password: 'falsch-' + i}, null, `10.9.${i}.1`)).status);
      }
      assert.equal(codes.filter(c => c === 401).length, 21); // 20 frei, dann einer alle 2 Minuten
      assert.ok(codes.slice(21).every(c => c === 429));
      // fremde Adresse: auch mit richtigem Passwort erst später
      assert.equal((await api('POST', '/api/login', {username: 'Rate_Konto', password: 'probe-pw-1234'}, null, '10.99.0.1')).status, 429);
      // bekannte Adresse des Besitzers: geht sofort
      assert.equal((await api('POST', '/api/login', {username: 'Rate_Konto', password: 'probe-pw-1234'}, null, '198.51.100.77')).status, 200);
    });

    await step('__proto__ ist kein Konto und kein Kontakt', async () => {
      const tok = (await api('POST', '/api/login', {username: 'Neu_Konto', password: 'probe-pw-1234'}, null, '198.51.100.10')).body.token;
      const g = await api('POST', '/api/groups', {members: ['__proto__']}, tok);
      assert.notEqual(g.status, 201);
      const m = await api('POST', '/api/messages', {to: '__proto__', id: 'abcdefgh12', payload: 'p0:x'}, tok);
      assert.equal(m.status, 403);
    });

    await step('Konto löschen: Passwort lässt sich nicht beliebig oft durchprobieren (0.34.1)', async () => {
      const r = await api('POST', '/api/register', {username: 'Weg_Konto', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      const tok = r.body.token;
      for (let i = 0; i < 5; i++) {
        assert.equal((await api('DELETE', '/api/me', {password: 'falsch-' + i}, tok)).status, 401);
      }
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, tok)).status, 429); // auch das richtige erst später
    });

    await step('gelöschter Username ist danach gesperrt (0.34.1)', async () => {
      const r = await api('POST', '/api/register', {username: 'Frei_Konto', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      assert.equal((await api('DELETE', '/api/me', {password: 'probe-pw-1234'}, r.body.token)).status, 200);
      const again = await api('POST', '/api/register', {username: 'frei_konto', password: 'testtest2', recoveryPhrase: PHRASE});
      assert.notEqual(again.status, 201);
      const db = await stored();
      assert.equal(Object.keys(db.gone).length, 1);
      assert.ok(!JSON.stringify(db).includes('frei_konto'));
    });

    await step('Prüf-Link mit Zufallszahl wird an die App weitergereicht', async () => {
      const code = 'a'.repeat(48);
      const r = await fetch(`${BASE}/p/Neu_Konto/${code}/0123456789abcdef`);
      assert.equal(r.status, 200);
      assert.ok((await r.text()).includes(`thalixcrypt://pruefen/Neu_Konto/${code}/0123456789abcdef`));
      assert.equal((await fetch(`${BASE}/p/Neu_Konto/${code}`)).status, 200); // alte Links gehen weiter
    });

    await step('App-Links kennen den neuen Schlüssel der Webseiten-Fassung', async () => {
      const j = await (await fetch(`${BASE}/.well-known/assetlinks.json`)).json();
      assert.ok(j[0].target.sha256_cert_fingerprints.some(f => f.startsWith('57:19:B9')));
    });

    await step('erfundene Namen beim Kontakt-Trennen legen nichts an, kaputte Adresse = kein Fehler 500 (0.40.5)', async () => {
      const t = (await api('POST', '/api/login', {username: 'Neu_Konto', password: 'probe-pw-1234'})).body.token;
      const auth = {Authorization: 'Bearer ' + t};
      for (const n of ['gibtsnicht_1', 'gibtsnicht_2']) {
        assert.equal((await fetch(`${BASE}/api/contacts/${n}`, {method: 'DELETE', headers: auth})).status, 200);
      }
      const rev = (await stored()).rev || {};
      assert.ok(!('gibtsnicht_1' in rev) && !('gibtsnicht_2' in rev));
      const r = await fetch(`${BASE}/api/users/%E0`, {headers: auth});
      assert.equal(r.status, 200);
      assert.equal((await r.json()).exists, false);
    });

    await step('normales Konto kann sich nicht als Zuhause-Wächter eintragen (0.40.5)', async () => {
      const t = (await api('POST', '/api/login', {username: 'Neu_Konto', password: 'probe-pw-1234'})).body.token;
      const r = await fetch(`${BASE}/api/watch`, {method: 'PUT', headers: {Authorization: 'Bearer ' + t, 'Content-Type': 'application/json'}, body: '{"users":["alt_konto"]}'});
      assert.equal(r.status, 403);
    });

    console.log(`\n  Alles gut: ${ok} Prüfungen bestanden ✓`);
  } catch (e) {
    console.error('\n  FEHLER:', e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    fs.rmSync(DIR, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
})();
