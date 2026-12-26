// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
/*
 * Amtliche Warnungen (NINA) für alle – auch ohne Home Assistant (0.40.0, User 20.12., Entwurf docs/entwuerfe/nina-fuer-alle-2.png).
 *
 * Der Server kennt den Ort der Nutzer NICHT: Das Handy rechnet die Postleitzahl selbst in den Landkreis um und meldet sich
 * bei Google (Firebase) für Themen „nina_<kreis>_<art>_<sprache>“ an. Wir fragen alle 400 Kreise bei warnung.bund.de ab und
 * schicken jede neue Warnung an das Thema des Kreises – wer darin steckt, weiß nur Google.
 * Arten: g = Gefahr und Notfall (MoWaS, KATWARN, BIWAPP, Polizei), h = Hochwasser (LHP), w = Unwetter (DWD, erst ab „Moderate“).
 * Die Liste aller gültigen Warnungen (für alle gleich) liefert GET /api/nina – die App filtert selbst nach ihren Kreisen.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const API = 'https://warnung.bund.de/api31';
const PROVIDERS = ['mowas', 'katwarn', 'biwapp', 'dwd', 'lhp', 'police'];
const LANGS = ['de', 'en', 'uk'];
const POLL_MS = 3 * 60 * 1000; // Übersicht alle 3 Minuten
const FULL_MS = 20 * 60 * 1000; // alle Kreise spätestens alle 20 Minuten, sonst nur wenn sich die Übersicht ändert
const KEEP_MS = 2 * 86400e3; // verschwundene Warnungen so lange merken (kommt sie zurück, klingelt es nicht noch einmal)
const PARALLEL = 6;
const UA = {'User-Agent': 'thalixcrypt-server (https://thalixcrypt.de)'};

const catOf = provider => (provider === 'DWD' ? 'w' : provider === 'LHP' ? 'h' : 'g');
const strip = s =>
  String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 1500);

const TITLE = {
  de: {warn: 'Amtliche Warnung', ok: 'Entwarnung'},
  en: {warn: 'Official warning', ok: 'All clear'},
  uk: {warn: 'Офіційне попередження', ok: 'Відбій тривоги'},
};

async function getJson(url) {
  const res = await fetch(url, {headers: UA, signal: AbortSignal.timeout(20000)});
  if (!res.ok) {
    throw new Error(`${res.status} ${url}`);
  }
  return res.json();
}

async function inPool(items, fn) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({length: Math.min(PARALLEL, items.length)}, async () => {
      while (i < items.length) {
        const n = i++;
        out[n] = await fn(items[n]).catch(() => undefined);
      }
    }),
  );
  return out;
}

// kreise: {"11000": "Musterkreis", …}; sendTopic(topic, {title, body, tag, data}) → Promise
function createNina({dataDir, kreise, sendTopic, log = () => {}}) {
  const file = path.join(dataDir, 'nina.json');
  let seen = null; // id → {v, h, mt, sev, k: [benachrichtigte Kreise], gone?}
  try {
    seen = JSON.parse(fs.readFileSync(file, 'utf8')).seen || {};
  } catch {
    seen = null; // erster Start: alles Vorhandene still als bekannt merken
  }
  const details = new Map(); // id@version → {d, i}
  let list = []; // gültige Warnungen (für GET /api/nina)
  let body = {json: '{"at":0,"w":[]}', gz: zlib.gzipSync('{"at":0,"w":[]}')};
  let lastSig = '';
  let lastFull = 0;
  let busy = false;
  const codes = Object.keys(kreise);

  const save = () => {
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify({seen}));
      fs.renameSync(file + '.tmp', file);
    } catch (e) {
      log('NINA: Speichern fehlgeschlagen: ' + e.message);
    }
  };

  async function overviewSig() {
    const parts = await inPool(PROVIDERS, p => getJson(`${API}/${p}/mapData.json`));
    if (parts.some(x => !Array.isArray(x))) {
      return null; // Übersicht unvollständig → lieber alle Kreise fragen
    }
    return parts
      .flat()
      .map(w => `${w.id}@${w.version}`)
      .sort()
      .join(',');
  }

  async function refresh(force = false) {
    if (busy) {
      return;
    }
    busy = true;
    try {
      const sig = await overviewSig().catch(() => null);
      if (!force && sig && sig === lastSig && Date.now() - lastFull < FULL_MS) {
        return;
      }
      const boards = await inPool(codes, c => getJson(`${API}/dashboard/${c}0000000.json`));
      const failed = boards.filter(b => !Array.isArray(b)).length;
      if (failed > codes.length / 4) {
        log(`NINA: ${failed} Kreise nicht erreichbar – nächster Versuch später`);
        return;
      }
      lastSig = sig || '';
      lastFull = Date.now();
      const byId = new Map();
      boards.forEach((b, n) => {
        for (const e of Array.isArray(b) ? b : []) {
          const d = e?.payload?.data;
          if (!e?.id || !d) {
            continue;
          }
          const w = byId.get(e.id) || {
            id: e.id,
            v: e.payload.version || 0,
            h: String(d.headline || e.i18nTitle?.de || '').slice(0, 300),
            p: d.provider || '',
            c: catOf(d.provider),
            sev: d.severity || '',
            mt: d.msgType || '',
            sent: Date.parse(e.sent) || 0,
            exp: Date.parse(e.expires) || 0,
            k: [],
          };
          w.k.push(codes[n]);
          byId.set(e.id, w);
        }
      });
      const now = Date.now();
      const cur = [...byId.values()].filter(w => !w.exp || w.exp > now);
      // Einzelheiten (Text + was zu tun ist) nur für neue Fassungen holen
      const need = cur.filter(w => !details.has(`${w.id}@${w.v}`));
      await inPool(need, async w => {
        const x = await getJson(`${API}/warnings/${encodeURIComponent(w.id)}.json`);
        const info = x?.info?.[0] || {};
        details.set(`${w.id}@${w.v}`, {d: strip(info.description), i: strip(info.instruction)});
      });
      for (const key of details.keys()) {
        if (!cur.some(w => `${w.id}@${w.v}` === key)) {
          details.delete(key);
        }
      }
      list = cur.map(w => ({...w, ...(details.get(`${w.id}@${w.v}`) || {})})).sort((a, b) => b.sent - a.sent);
      const json = JSON.stringify({at: now, w: list});
      body = {json, gz: zlib.gzipSync(json)};
      await notify(cur, now);
    } finally {
      busy = false;
    }
  }

  async function notify(cur, now) {
    const first = seen === null;
    seen = seen || {};
    const jobs = [];
    for (const w of cur) {
      const old = seen[w.id];
      const cancel = w.mt === 'Cancel';
      const loud = w.c !== 'w' || ['Moderate', 'Severe', 'Extreme'].includes(w.sev);
      let targets = [];
      let ok = false;
      if (!old) {
        targets = cancel ? [] : w.k;
      } else if (cancel && old.mt !== 'Cancel') {
        targets = old.k.filter(k => w.k.includes(k));
        ok = true;
      } else if (!cancel) {
        // gleiche Warnung, neue Kreise dazugekommen → nur die neuen; geänderte Überschrift (nicht DWD) → alle
        targets = w.c !== 'w' && old.h !== w.h ? w.k : w.k.filter(k => !old.k.includes(k));
      }
      seen[w.id] = {v: w.v, h: w.h, mt: w.mt, sev: w.sev, k: [...new Set([...(old?.k || []), ...w.k])]};
      if (!first && loud && targets.length) {
        jobs.push({w, targets, ok});
      }
    }
    for (const [id, s] of Object.entries(seen)) {
      if (!cur.some(w => w.id === id)) {
        s.gone = s.gone || now;
        if (now - s.gone > KEEP_MS) {
          delete seen[id];
        }
      } else {
        delete s.gone;
      }
    }
    save();
    if (first) {
      log(`NINA: erster Lauf, ${cur.length} gültige Warnungen still gemerkt`);
      return;
    }
    for (const {w, targets, ok} of jobs) {
      log(`NINA: ${ok ? 'Entwarnung' : 'Warnung'} „${w.h.slice(0, 80)}“ → ${targets.length} Kreis(e)`);
      for (const k of targets) {
        for (const lang of LANGS) {
          await sendTopic(`nina_${k}_${w.c}_${lang}`, {
            title: `${TITLE[lang][ok ? 'ok' : 'warn']} · ${kreise[k] || k}`,
            body: w.h,
            tag: 'nina-' + w.id,
            data: {kind: 'nina', id: w.id},
          }).catch(e => log('NINA: Senden fehlgeschlagen: ' + e.message));
        }
      }
    }
  }

  return {
    start() {
      const tick = () => refresh().catch(e => log('NINA: ' + e.message));
      tick();
      setInterval(tick, POLL_MS).unref();
    },
    refresh,
    // GET /api/nina – für alle gleich, verrät nichts über den Fragenden
    handle(req, res) {
      const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
        'X-Content-Type-Options': 'nosniff',
        ...(gz ? {'Content-Encoding': 'gzip'} : {}),
      });
      res.end(gz ? body.gz : body.json);
    },
    _list: () => list,
    _seen: () => seen,
  };
}

module.exports = {createNina, catOf};
