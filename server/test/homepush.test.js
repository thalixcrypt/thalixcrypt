// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Weckrufe vom eigenen Zuhause (0.38.8):  node test/homepush.test.js
// Alarm genau 1× laut, Wetter-/Katastrophenwarnung 1× leise. Google/Apple durch Attrappe ersetzt (test/_fakepush.js).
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
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, FAKE_PUSH_LOG: LOG},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    const peter = (await api('POST', '/api/register', {username: 'Peter_H', password: 'probe-pw-1234', recoveryPhrase: PHRASE})).body.token;
    const p = (await api('POST', '/api/pair', {})).body;
    const name = (await api('POST', '/api/pair/claim', {code: p.code, lang: 'de'}, peter)).body.name;
    const home = (await api('POST', '/api/register', {username: name, password: 'x'.repeat(20), recoveryPhrase: PHRASE, pair: {code: p.code, secret: p.secret}})).body.token;
    const rq = (await api('GET', '/api/requests', null, peter)).body.incoming;
    if (rq && rq.length) {
      await api('POST', `/api/requests/${rq[0].id}/accept`, {}, peter);
    }
    assert.equal((await api('PUT', '/api/push', {token: 'device-token-peter-aaaaaaaaaaa', build: 140, os: 'android'}, peter)).status, 200);
    assert.equal((await api('PUT', '/api/watch', {users: ['peter_h']}, home)).status, 200);
    let n = 0;
    const msg = push => api('POST', '/api/messages', {to: 'peter_h', id: 'home-msg' + String(++n).padStart(4, '0'), payload: 'X', push}, home);

    await step('Alarm vom eigenen Zuhause: genau ein lauter Weckruf', async () => {
      fs.rmSync(LOG, {force: true});
      assert.equal((await msg('alarm')).status, 201);
      await sleep(500);
      assert.deepEqual(pushes().map(x => x.kind), ['alarm']);
    });
    for (const k of ['wx', 'kat']) {
      await step(`Warnung ${k}: genau ein Weckruf ${k}`, async () => {
        fs.rmSync(LOG, {force: true});
        assert.equal((await msg(k)).status, 201);
        await sleep(500);
        assert.deepEqual(pushes().map(x => x.kind), [k]);
      });
    }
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
