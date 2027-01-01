// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// 0.40.15: Ein einzelnes Netz kann neue Konten/Kopplungen nicht für alle sperren; Familien-Link wird nicht zuerst verdrängt.
const assert = require('node:assert/strict');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path'), {spawn} = require('node:child_process');
const PORT = 19000 + Math.floor(Math.random() * 900), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-')), B = `http://127.0.0.1:${PORT}`;
fs.mkdirSync(path.join(DIR, 'queue'));
const old = path.join(DIR, 'queue', 'aa.json.kaputt-' + (Date.now() - 29 * 864e5)), fresh = path.join(DIR, 'queue', Buffer.from('flutkind').toString('hex') + '.json.kaputt-' + Date.now());
fs.writeFileSync(old, 'x'); fs.writeFileSync(fresh, 'x');
(async () => {
  const srv = spawn(process.execPath, ['server.js'], {cwd: path.join(__dirname, '..'), env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/x'}, stdio: ['ignore', 'pipe', 'inherit']});
  await new Promise(r => srv.stdout.once('data', r));
  const post = (p, body, ip, tok) => fetch(B + p, {method: 'POST', body: JSON.stringify(body), headers: {'Content-Type': 'application/json', ...(ip ? {'X-Forwarded-For': ip} : {}), ...(tok ? {Authorization: 'Bearer ' + tok} : {})}});
  try {
    let stopped = 0;
    for (let i = 0; i < 400; i++) {
      stopped += (await post('/api/register', {}, `2001:db8:1:${(i % 80).toString(16)}::1`)).status === 429;
    }
    assert.ok(stopped > 300, 'Netz wird gebremst: ' + stopped);
    const words = 'eins zwei drei vier fuenf sechs sieben acht neun zehn elf zwoelf';
    const ok = await post('/api/register', {username: 'flutkind', password: 'testtest1testtest1', recoveryPhrase: words}, '2001:db8:2::1');
    assert.equal(ok.status, 201, 'fremder Anschluss kann weiter ein Konto anlegen');
    for (let i = 0; i < 700; i++) {
      await post('/api/pair', {}, `2001:db8:1:${(i % 80).toString(16)}::1`);
    }
    assert.equal((await post('/api/pair', {}, '2001:db8:3::1')).status, 201, 'Kopplung woanders geht weiter');
    const {token} = await ok.json();
    for (let i = 0; i < 19; i++) {
      assert.equal((await post('/api/invites', {}, null, token)).status, 201);
    }
    const fam = await (await post('/api/invites', {home: true}, null, token)).json();
    assert.equal((await post('/api/invites', {}, null, token)).status, 201); // verdrängt den ältesten, nicht den Familien-Link
    assert.equal((await fetch(B + '/i/' + fam.token)).status, 200, 'Familien-Link gilt weiter');
    assert.equal((await post('/api/recover', null, '2001:db8:4::1')).status, 400, 'null → 400 statt 500');
    assert.ok(!fs.existsSync(old), 'alte beiseitegelegte Datei weg');
    assert.ok(fs.existsSync(fresh));
    const del = await fetch(B + '/api/me', {method: 'DELETE', headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body: JSON.stringify({password: 'testtest1testtest1'})});
    assert.equal(del.status, 200);
    assert.ok(!fs.existsSync(fresh), 'mit dem Konto gelöscht');
    console.log('  ✓ Bremsen je Netz, Familien-Link, beiseitegelegte Warteschlangen');
  } finally {
    srv.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });
