// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Amtliche Warnungen (0.40.0): erster Lauf still, neue Warnung → Thema je Kreis und Sprache, Entwarnung, DWD erst ab Moderate,
// neue Kreise einer bekannten Warnung nur für diese Kreise. Ohne Netz: fetch wird nachgebaut.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createNina} = require('../nina');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nina-'));
const kreise = {'11000': 'Musterkreis', '06412': 'Frankfurt am Main', '09162': 'München'};
let boards = {};
const entry = (id, v, headline, provider, msgType = 'Alert', severity = 'Minor') => ({
  id,
  payload: {version: v, id, data: {headline, provider, severity, msgType}},
  sent: new Date().toISOString(),
  expires: new Date(Date.now() + 3600e3).toISOString(),
});
global.fetch = async url => {
  const u = String(url);
  let body = [];
  const m = u.match(/dashboard\/(\d{5})0000000/);
  if (m) {
    body = boards[m[1]] || [];
  } else if (u.includes('/warnings/')) {
    body = {info: [{description: 'Text<br/>zweite &quot;Zeile&quot;', instruction: 'Wasser abkochen'}]};
  } else if (u.includes('mapData')) {
    body = [{id: JSON.stringify(boards).length, version: 1}]; // Übersicht ändert sich mit den Kreisen
  }
  return {ok: true, json: async () => body};
};
const sent = [];
const n = createNina({dataDir: dir, kreise, sendTopic: async (t, msg) => sent.push({t, ...msg})});

(async () => {
  boards = {'11000': [entry('a', 1, 'Alt', 'MOWAS')]};
  await n.refresh(true);
  assert.strictEqual(sent.length, 0, 'erster Lauf still');

  boards = {'11000': [entry('a', 1, 'Alt', 'MOWAS'), entry('b', 1, 'Ausfall Trinkwasser', 'MOWAS')], '06412': [entry('b', 1, 'Ausfall Trinkwasser', 'MOWAS')]};
  await n.refresh(true);
  assert.deepStrictEqual(sent.map(x => x.t).sort(), ['nina_06412_g_de', 'nina_06412_g_en', 'nina_06412_g_uk', 'nina_11000_g_de', 'nina_11000_g_en', 'nina_11000_g_uk']);
  assert.strictEqual(sent.find(x => x.t === 'nina_11000_g_de').title, 'Amtliche Warnung · Musterkreis');
  const w = n._list().find(x => x.id === 'b');
  assert.strictEqual(w.d, 'Text\nzweite "Zeile"');
  assert.strictEqual(w.i, 'Wasser abkochen');

  sent.length = 0;
  await n.refresh(true);
  assert.strictEqual(sent.length, 0, 'nichts doppelt');

  boards['09162'] = [entry('b', 1, 'Ausfall Trinkwasser', 'MOWAS')];
  await n.refresh(true);
  assert.deepStrictEqual([...new Set(sent.map(x => x.t.slice(5, 10)))], ['09162'], 'nur der neue Kreis');

  sent.length = 0;
  boards = {'11000': [entry('b', 2, 'Entwarnung: Ausfall Trinkwasser', 'MOWAS', 'Cancel')]};
  await n.refresh(true);
  assert.deepStrictEqual(sent.map(x => x.t), ['nina_11000_g_de', 'nina_11000_g_en', 'nina_11000_g_uk']);
  assert.strictEqual(sent[0].title, 'Entwarnung · Musterkreis');

  sent.length = 0;
  boards = {'11000': [entry('f', 1, 'Frost', 'DWD', 'Alert', 'Minor')]};
  await n.refresh(true);
  assert.strictEqual(sent.length, 0, 'DWD Minor leise');
  boards = {'11000': [entry('s', 1, 'Sturm', 'DWD', 'Alert', 'Severe')]};
  await n.refresh(true);
  assert.strictEqual(sent[0].t, 'nina_11000_w_de');

  // Neustart: gemerkte Warnungen klingeln nicht noch einmal
  sent.length = 0;
  const n2 = createNina({dataDir: dir, kreise, sendTopic: async (t, msg) => sent.push({t, ...msg})});
  await n2.refresh(true);
  assert.strictEqual(sent.length, 0, 'nach Neustart still');
  console.log('nina.test.js: alles ok');
})().catch(e => {
  console.error(e);
  process.exit(1);
});
