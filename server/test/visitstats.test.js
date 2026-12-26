// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
// Selbsttest Herkunft der Webseiten-Besuche (0.39.0)  node test/visitstats.test.js
// Startet einen Probe-Server mit leerer Daten-Mappe (echte Daten bleiben unberührt).
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {refOf, pageOf, botOf} = require('../visitstats');

const PORT = 18000 + Math.floor(Math.random() * 1000);
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-'));
const BASE = `http://127.0.0.1:${PORT}`;
const TOKEN = 'probe-statistik-token-123';

let ok = 0;
async function step(name, fn) {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
}
const visit = (body, ip, extra = {}) =>
  fetch(BASE + '/api/visit', {method: 'POST', headers: {'X-Forwarded-For': ip, 'Accept-Language': 'de-DE,de;q=0.9', 'User-Agent': 'Mozilla/5.0 (iPhone) Mobile', ...extra}, body: JSON.stringify(body)}).then(r => r.json());

(async () => {
  await step('Herkunft nur Domain, eigene Seite = intern, Einstiegsseite bereinigt', async () => {
    assert.equal(refOf('https://l.facebook.com/l.php?u=geheim'), 'facebook.com');
    assert.equal(refOf('https://www.google.de/'), 'google.de');
    assert.equal(refOf('https://thalixcrypt.com/funktionen'), 'intern');
    assert.equal(refOf(''), 'direkt');
    assert.equal(refOf('javascript:alert(1)'), 'sonstige');
    assert.equal(pageOf('/Home/'), '/home');
    assert.equal(pageOf('/x?y=<script>'), 'sonstige');
    assert.equal(pageOf('/'), '/');
  });
  await step('Programme erkannt, Menschen nicht', async () => {
    const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    assert.equal(botOf(chrome, 'de-DE'), null);
    assert.equal(botOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Mobile/15E148 Safari/604.1', 'de-DE'), null);
    assert.equal(botOf('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0 Safari/537.36', ''), 'Google');
    assert.equal(botOf('Mozilla/5.0 (compatible; ClaudeBot/1.0)', 'en'), 'KI-Sammler');
    assert.equal(botOf(chrome.replace('Chrome/', 'HeadlessChrome/'), 'en-US'), 'Ferngesteuerter Browser');
    assert.equal(botOf(chrome, 'en-US', 1), 'Ferngesteuerter Browser');
    assert.equal(botOf(chrome, ''), 'Ohne Sprache (Programm)');
    assert.equal(botOf('', 'de'), 'Ohne Browserkennung');
  });
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/gibt/es/nicht', CIPHER_WELCOME: '', CIPHER_STATS_TOKEN: TOKEN},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise(r => srv.stdout.once('data', r));
  try {
    await step('jeder zählt 1× am Tag, Herkunft der ersten Seite', async () => {
      assert.equal((await visit({r: 'https://m.facebook.com/', p: '/home'}, '127.0.0.1')).count, 1);
      assert.equal((await visit({r: 'https://www.google.de/', p: '/funktionen'}, '127.0.0.1')).count, 1);
      assert.equal((await visit({}, '127.0.0.1')).count, 1); // gleicher Absender (Loopback zählt X-Forwarded-For)
    });
    await step('Programm zählt nicht als Besucher, steht getrennt', async () => {
      assert.equal((await visit({p: '/features/sos'}, '10.0.0.7', {'User-Agent': 'Mozilla/5.0 (compatible; GPTBot/1.2)'})).count, 1);
      assert.equal((await visit({p: '/funktionen', b: 1}, '10.0.0.8', {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0'})).count, 1);
    });
    await step('Auswertung ohne/mit falschem Token = 404', async () => {
      assert.equal((await fetch(BASE + '/api/visit-stats')).status, 404);
      assert.equal((await fetch(BASE + '/api/visit-stats', {headers: {'X-Stats-Token': 'falsch'}})).status, 404);
    });
    await step('Auswertung mit Token zeigt Herkunft, Seite, Sprache, Gerät', async () => {
      const r = await fetch(BASE + '/api/visit-stats', {headers: {'X-Stats-Token': TOKEN}});
      assert.equal(r.status, 200);
      const html = await r.text();
      assert.match(html, /Facebook \(facebook\.com\)/);
      assert.match(html, /\/home/);
      assert.match(html, /Deutsch – Deutschland/);
      assert.match(html, /Handy/);
      assert.doesNotMatch(html, /google\.de/);
      assert.match(html, /Programme – nicht mitgezählt \(2 Aufrufe\)/);
      assert.match(html, /KI-Sammler/);
      assert.doesNotMatch(html, /\/features\/sos/);
    });
    await step('Datei enthält nur Zähler, keine IP', async () => {
      await new Promise(r => setTimeout(r, 5600));
      const raw = fs.readFileSync(path.join(DIR, 'visitstats.json'), 'utf8');
      assert.doesNotMatch(raw, /127\.0\.0\.1/);
      const d = Object.values(JSON.parse(raw).days)[0];
      assert.equal(d.n, 1);
      assert.deepEqual(d.ref, {'facebook.com': 1});
      assert.deepEqual(d.bot, {'KI-Sammler': 1, 'Ferngesteuerter Browser': 1});
    });
    console.log(`\nAlle ${ok} Prüfungen bestanden.`);
  } finally {
    srv.kill();
    await new Promise(r => srv.once('exit', r));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => {
  console.error(e);
  process.exit(1);
});
