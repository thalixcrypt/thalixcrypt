// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Selbsttest Warn-Weckruf (0.40.6):  node test/trap.test.js
// Nur das eingetragene Melde-Konto (CIPHER_TRAP_FROM) weckt laut mit „trap“, andere nur normal. Google/Apple durch Attrappe ersetzt (test/_fakepush.js).
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const LOG = path.join(DIR, 'push.log');
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
const pushes = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : []);

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}

(async () => {
  const srv = spawn(process.execPath, ['-r', './test/_fakepush.js', 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, FAKE_PUSH_LOG: LOG, CIPHER_TRAP_FROM: 'melder_t', CIPHER_WELCOME: ''},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const reg = async n => (await api('POST', '/api/register', {username: n, password: 'probe-pw-1234', recoveryPhrase: PHRASE})).body.token;
    const peter = await reg('Peter_T'), w = await reg('Melder_T'), fremd = await reg('Fremd_T');
    for (const [t, n] of [[w, 'peter_t'], [fremd, 'peter_t']]) {
      await api('POST', '/api/requests', {to: n}, t);
    }
    await api('POST', '/api/requests', {to: 'melder_t'}, peter);
    await api('POST', '/api/requests', {to: 'fremd_t'}, peter);
    assert.equal((await api('PUT', '/api/push', {token: 'device-token-peter-aaaaaaaaaaa', build: 160, os: 'android'}, peter)).status, 200);
    await api('PUT', '/api/mutes', {mutes: {melder_t: Date.now() + 864e5, fremd_t: Date.now() + 864e5}}, peter);
    let n = 0;
    const msg = (t, push) => api('POST', '/api/messages', {to: 'peter_t', id: 'trap-msg' + String(++n).padStart(4, '0'), payload: 'X', push}, t);

    await step('Wächter: lauter Warn-Weckruf, auch wenn stummgeschaltet', async () => {
      fs.rmSync(LOG, {force: true});
      assert.equal((await msg(w, 'trap')).status, 201);
      await sleep(500);
      assert.deepEqual(pushes().map(x => x.kind), ['trap']);
    });
    await step('Anderes Konto: kein lauter Weckruf (stumm = gar keiner)', async () => {
      fs.rmSync(LOG, {force: true});
      assert.equal((await msg(fremd, 'trap')).status, 201);
      await sleep(500);
      assert.deepEqual(pushes().map(x => x.kind), []);
    });
    console.log(`\n${ok} Prüfungen bestanden.`);
  } catch (e) {
    console.error('FEHLER:', e);
    process.exitCode = 1;
  } finally {
    srv.kill();
    await new Promise(r => srv.once('exit', r));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})();
