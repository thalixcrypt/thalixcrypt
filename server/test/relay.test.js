// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest eigener Server + Weckruf-Weiterleitung (0.38.0):  node test/relay.test.js
// Startet zwei Probe-Server mit eigenem Zertifikat: „thalixcrypt.de“ (mit Google-Attrappe) und einen „eigenen Server“,
// der Weckrufe über den ersten schickt. Echte Daten bleiben unberührt.
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn, execFileSync} = require('node:child_process');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-relay-'));
const P1 = 18000 + Math.floor(Math.random() * 800);
const P2 = P1 + 1;
const MAIN = `https://127.0.0.1:${P1}`;
const SELF = `https://127.0.0.1:${P2}`;
const LOG = path.join(DIR, 'push.log');
const CERT = path.join(DIR, 'cert.pem');
const KEY = path.join(DIR, 'key.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-pkeyopt', 'ec_param_enc:named_curve', '-nodes', '-days', '30', '-subj', '/CN=thalixcrypt-test',
  '-addext', 'subjectAltName=IP:127.0.0.1', '-addext', 'basicConstraints=critical,CA:TRUE', '-keyout', KEY, '-out', CERT], {stdio: 'ignore'});
process.env.NODE_EXTRA_CA_CERTS = CERT; // gilt für die Kind-Prozesse; diesem Prozess hilft ein eigener Agent:
const {Agent} = require('node:https');
const agent = new Agent({ca: fs.readFileSync(CERT)});
const https = require('node:https');

function api(base, method, p, body, token, raw) {
  return new Promise((resolve, reject) => {
    const u = new URL(base + p);
    const rq = https.request({hostname: u.hostname, port: u.port, path: u.pathname, method, agent,
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: (raw ? '' : 'Bearer ') + token} : {})}}, r => {
      let d = '';
      r.on('data', c => (d += c));
      r.on('end', () => {
        let j;
        try {
          j = JSON.parse(d);
        } catch {
          j = d;
        }
        resolve({status: r.statusCode, body: j});
      });
    });
    rq.on('error', reject);
    rq.end(body ? JSON.stringify(body) : undefined);
  });
}
const PHRASE = 'eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf';
const pushes = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);
const wait = ms => new Promise(r => setTimeout(r, ms));

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}
function start(port, dir, extra, preload) {
  fs.mkdirSync(dir, {recursive: true});
  const p = spawn(process.execPath, [...(preload ? ['-r', './test/_fakepush.js'] : []), 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(port), CIPHER_DATA_DIR: dir, CIPHER_UPDATES_DIR: dir, CIPHER_FIREBASE_KEY: '/gibt/es/nicht',
      CIPHER_APNS_KEY: '/gibt/es/nicht', CIPHER_TLS_CERT: CERT, CIPHER_TLS_KEY: KEY, FAKE_PUSH_LOG: LOG, ...extra},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  return new Promise(r => p.stdout.on('data', d => /läuft auf/.test(String(d)) && r(p)));
}

(async () => {
  const main = await start(P1, path.join(DIR, 'main'), {}, true);
  const self = await start(P2, path.join(DIR, 'self'), {CIPHER_RELAY: MAIN, CIPHER_SELFHOST: '1', CIPHER_SIGNUP: '0'});
  try {
    await step('Eigener Server meldet sich als eigener Server mit Weiterleitung', async () => {
      const h = await api(SELF, 'GET', '/api/health');
      assert.equal(h.body.selfhost, true);
      assert.equal(h.body.push, 'relay');
      assert.equal((await api(MAIN, 'GET', '/api/health')).body.selfhost, undefined);
    });
    let anna;
    await step('Erstes Konto geht, weitere nicht (neue Konten aus)', async () => {
      const a = await api(SELF, 'POST', '/api/register', {username: 'anna', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      assert.equal(a.status, 201);
      anna = a.body.token;
      const b = await api(SELF, 'POST', '/api/register', {username: 'ben', password: 'probe-pw-1234', recoveryPhrase: PHRASE});
      assert.equal(b.status, 403);
      assert.equal(b.body.error, 'signup_closed');
    });
    await step('Weckruf läuft über thalixcrypt.de – ohne Inhalt, ohne Namen', async () => {
      assert.equal((await api(SELF, 'PUT', '/api/push', {token: 'device-token-aaaaaaaaaaaaaaaa', build: 140, os: 'android'}, anna)).status, 200);
      // zweites Konto = Zuhause über die Kopplung (geht auch bei geschlossener Anmeldung) → schreibt anna
      const pc = await api(SELF, 'POST', '/api/pair', {});
      assert.equal(pc.status, 201, JSON.stringify(pc.body));
      const cl = await api(SELF, 'POST', '/api/pair/claim', {code: pc.body.code, lang: 'de'}, anna);
      assert.equal(cl.status, 200, JSON.stringify(cl.body));
      const home = await api(SELF, 'POST', '/api/register', {username: cl.body.name, password: 'probe-pw-1234', recoveryPhrase: PHRASE, pair: {code: pc.body.code, secret: pc.body.secret}});
      assert.equal(home.status, 201, JSON.stringify(home.body));
      const m = await api(SELF, 'POST', '/api/messages', {to: 'anna', id: 'msg-r0000001', payload: 'X', push: true}, home.body.token);
      assert.ok(m.status < 300, JSON.stringify(m.body));
      await wait(800);
      const got = pushes();
      assert.equal(got.length, 1, JSON.stringify(got));
      assert.equal(got[0].t, 'device-token-aaaaaaaaaaaaaaaa');
      assert.equal(got[0].kind, 'msg');
      assert.equal(got[0].text, undefined);
      assert.ok(fs.existsSync(path.join(DIR, 'self', 'relay.json')), 'Anmeldung gemerkt');
    });
    const cred = JSON.parse(fs.readFileSync(path.join(DIR, 'self', 'relay.json'), 'utf8'));
    const auth = `${cred.id}.${cred.key}`;
    await step('Fremde Texte, unbekannte Arten und falsche Schlüssel abgelehnt', async () => {
      const t = 'device-token-bbbbbbbbbbbbbbbb';
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'msg', x: 'Gewinnspiel! Klick hier'}, auth)).status, 400);
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'update'}, auth)).status, 400);
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'msg'}, cred.id + '.' + 'x'.repeat(32))).status, 401);
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'msg'})).status, 401);
      const r = await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'msg', x: 'Du hast 12 ungelesene Nachrichten', l: 'de', b: 12, q: true}, auth);
      assert.equal(r.body.r, 'ok');
      const w = await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t, k: 'home', x: 'Dein Zuhause ist wieder erreichbar (war 42 Minuten weg).'}, auth);
      assert.equal(w.body.r, 'ok');
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'voip', t: 'ab'.repeat(32)}, auth)).body.r, 'ok');
      assert.equal((await api(MAIN, 'POST', '/api/relay/send', {op: 'voip', t: 'kein-hex-token-zzzzzzzzzz'}, auth)).status, 400);
    });
    await step('Ungültige Adresse kommt als „gone“ zurück', async () => {
      const r = await api(MAIN, 'POST', '/api/relay/send', {op: 'one', t: 'gone-token-xxxxxxxxxxxxxxx', k: 'msg'}, auth);
      assert.equal(r.body.r, 'gone');
    });
    await step('Ein eigener Server leitet selbst nicht weiter', async () => {
      assert.equal((await api(SELF, 'POST', '/api/relay/register', {})).status, 404);
    });
    console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
  } catch (e) {
    console.error('\nFEHLER:', e.message);
    process.exitCode = 1;
  } finally {
    for (const p of [main, self]) {
      if (p.exitCode === null) {
        await new Promise(r => {
          p.once('exit', r);
          p.kill();
        });
      }
    }
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})();
