// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Links, die direkt die App öffnen (0.40.14):  node test/links.test.js
const assert = require('node:assert/strict');
const os = require('node:os'), fs = require('node:fs'), path = require('node:path'), {spawn} = require('node:child_process');
const PORT = 18000 + Math.floor(Math.random() * 1000), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cipher-test-')), B = `http://127.0.0.1:${PORT}`;
(async () => {
  const srv = spawn(process.execPath, ['server.js'], {cwd: path.join(__dirname, '..'), env: {...process.env, CIPHER_PORT: String(PORT), CIPHER_DATA_DIR: DIR, CIPHER_UPDATES_DIR: DIR, CIPHER_FIREBASE_KEY: '/x'}, stdio: ['ignore', 'pipe', 'inherit']});
  await new Promise(r => srv.stdout.once('data', r));
  try {
    for (const p of ['/.well-known/apple-app-site-association', '/apple-app-site-association']) {
      const r = await fetch(B + p);
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /application\/json/);
      const j = await r.json();
      assert.deepEqual(j.applinks.details[0].appIDs, ['QGZDW6BT8L.de.thalixcrypt.app']);
    }
    // Geheimnis hinter „#“: nur das Skript der Seite reicht es an den Knopf weiter
    const run = (html, hash) => {
      const href = /id="b" href="([^"]+)"/.exec(html)[1], js = /<script>(.*?)<\/script>/.exec(html)[1], el = {href};
      new Function('location', 'document', js)({hash}, {getElementById: () => el});
      return el.href;
    };
    const z = await (await fetch(B + '/z/K7F29Q?lang=en')).text(), s = 'ab'.repeat(16);
    assert.equal(run(z, '#' + s), 'thalixcrypt://zuhause/K7F29Q#' + s);
    assert.equal(run(z, '#"><x'), 'thalixcrypt://zuhause/K7F29Q');
    const c = 'a'.repeat(48), p = await (await fetch(`${B}/p/anna/${c}`)).text();
    assert.equal(run(p, '#' + 'b'.repeat(16)), `thalixcrypt://pruefen/anna/${c}/${'b'.repeat(16)}`);
    // Familien-Link: Geheimnis hinter „#“ kommt an den Knopf, normale Einladungen bleiben ohne Skript
    const post = (path_, body, tok) => fetch(B + path_, {method: 'POST', headers: {'Content-Type': 'application/json', ...(tok ? {Authorization: 'Bearer ' + tok} : {})}, body: JSON.stringify(body)});
    const {token} = await (await post('/api/register', {username: 'linktest', password: 'testtest1testtest1', recoveryPhrase: 'a b c d e f g h i j k l'})).json();
    const inv = await (await post('/api/invites', {home: true}, token)).json();
    for (const l of ['de', 'en']) {
      const page = await (await fetch(`${B}/i/${inv.token}?z=1&lang=${l}`)).text();
      assert.equal(run(page, '#' + s), `cipher://einladung/${inv.token}?z=1#${s}`);
      assert.equal(run(page, '#javascript:x'), `cipher://einladung/${inv.token}?z=1`);
    }
    assert.ok(!(await (await fetch(`${B}/i/${inv.token}`)).text()).includes('<script>'));
    console.log('  ✓ Links');
  } finally {
    srv.kill();
    await new Promise(r => srv.once('exit', r));
    fs.rmSync(DIR, {recursive: true, force: true});
  }
})().catch(e => { console.error(e); process.exit(1); });
