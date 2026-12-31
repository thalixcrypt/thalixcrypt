// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// 0.40.7 (User 27.12.2026): bei jedem neuen Konto eine Nachricht an den Betreiber (nur an ihn), über das Melde-Konto.
// Land: einmalig aus der Internet-Adresse über die Länderliste von DB-IP (CC BY 4.0), die auf dem eigenen Server liegt.
// Die Adresse wird dabei weder gespeichert noch weitergegeben – in der Nachricht steht nur der Ländername.
// Aus, solange CIPHER_SIGNUP_NOTIFY nicht gesetzt ist (Tests, eigener Server).
const fs = require('fs');
const http = require('http');
const zlib = require('zlib');

const TO = (process.env.CIPHER_SIGNUP_NOTIFY || '').trim().toLowerCase();
const API = process.env.CIPHER_NOTIFY_API || 'http://127.0.0.1:8795';
const TOKEN_FILE = process.env.CIPHER_NOTIFY_TOKEN_FILE || '/srv/thalixcrypt/notify-token';
const GEO_FILE = process.env.CIPHER_GEO_FILE || '/srv/thalixcrypt/dbip-country.csv.gz';

let geo = null, geoTimer = null;
const ip4num = ip => ip.split('.').reduce((a, x) => a * 256 + Number(x), 0);
const ip6top = ip => {
  const [a, b = ''] = ip.split('::');
  const l = a ? a.split(':') : [], r = b ? b.split(':') : [];
  const g = ip.includes('::') ? [...l, ...Array(Math.max(0, 8 - l.length - r.length)).fill('0'), ...r] : l;
  return g.slice(0, 4).reduce((x, h) => (x << 16n) + BigInt(parseInt(h || '0', 16) || 0), 0n);
};
function loadGeo() {
  // erst bei Bedarf laden, nach 10 Min. wieder freigeben (spart Speicher)
  clearTimeout(geoTimer);
  geoTimer = setTimeout(() => (geo = null), 600e3);
  geoTimer.unref();
  if (geo) return geo;
  let txt;
  try {
    txt = zlib.gunzipSync(fs.readFileSync(GEO_FILE)).toString('latin1');
  } catch {
    return (geo = {v4: null});
  }
  const s4 = [], e4 = [], c4 = [], s6 = [], e6 = [], c6 = [];
  for (const l of txt.split('\n')) {
    const [a, b, c] = l.split(',');
    if (!c) continue;
    if (a.includes(':')) s6.push(ip6top(a)), e6.push(ip6top(b)), c6.push(c.trim());
    else s4.push(ip4num(a)), e4.push(ip4num(b)), c4.push(c.trim());
  }
  return (geo = {v4: [Float64Array.from(s4), Float64Array.from(e4), c4], v6: [BigUint64Array.from(s6), BigUint64Array.from(e6), c6]});
}
function country(ip) {
  const g = loadGeo();
  if (!g.v4 || !ip) return '';
  const [s, e, c] = ip.includes(':') ? g.v6 : g.v4;
  const x = ip.includes(':') ? ip6top(ip) : ip4num(ip);
  let lo = 0, hi = s.length - 1, f = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (s[m] <= x) (f = m), (lo = m + 1);
    else hi = m - 1;
  }
  return f >= 0 && x <= e[f] && c[f] !== 'ZZ' ? c[f] : '';
}
let names = null;
try {
  names = new Intl.DisplayNames(['de'], {type: 'region'});
} catch {}
const landName = cc => (cc ? (names && names.of(cc)) || cc : 'unbekannt');
const LANGS = {de: 'Deutsch', en: 'Englisch', uk: 'Ukrainisch', ru: 'Russisch', fr: 'Französisch', es: 'Spanisch', it: 'Italienisch', nl: 'Niederländisch', pl: 'Polnisch', tr: 'Türkisch', sr: 'Serbisch', hr: 'Kroatisch'};
function langOf(v) {
  const m = /^\s*([A-Za-z]{2,3})/.exec(String(v || ''));
  return m ? LANGS[m[1].toLowerCase()] || m[1].toLowerCase() : '';
}
function osOf(ua) {
  ua = String(ua || '');
  return /okhttp|Android/i.test(ua) ? 'Android' : /CFNetwork|Darwin|iPhone|iOS/i.test(ua) ? 'iPhone' : '';
}

// höchstens 30 Nachrichten pro Stunde; was darüber hinausgeht, steht als Zahl in der nächsten
let win = {at: 0, n: 0, skipped: 0};
function post(text) {
  let token;
  try {
    token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  } catch {
    return;
  }
  const body = JSON.stringify({to: TO, text});
  const r = http.request(API + '/send', {method: 'POST', timeout: 15000, headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body)}}, res => res.resume());
  r.on('error', () => {});
  r.on('timeout', () => r.destroy());
  r.end(body);
}

// kind: 'Mensch' | 'Zuhause (Home Assistant)' | 'Test' | 'Bot'; counts wie /api/stats/users
function notifySignup({kind, ip, headers, counts}) {
  if (!TO) return;
  const now = Date.now();
  if (now - win.at > 3600e3) win = {at: now, n: 0, skipped: win.skipped};
  if (win.n >= 30) {
    win.skipped += 1;
    return;
  }
  win.n += 1;
  let cc = '';
  try {
    cc = country(String(ip || '').replace(/::\/64$/, '::'));
  } catch {}
  const parts = ['Neues Konto: ' + kind, 'Land: ' + landName(cc)];
  const lang = langOf(headers && headers['accept-language']);
  if (lang) parts.push('Sprache: ' + lang);
  const os = osOf(headers && headers['user-agent']);
  if (os) parts.push(os);
  let text = parts.join(' · ') + `\nJetzt: ${counts.humans} Menschen · ${counts.home} Zuhause · ${counts.bot} Bots · ${counts.test} Test (gesamt ${counts.all})`;
  if (win.skipped) {
    text += `\n(${win.skipped} weitere neue Konten ohne eigene Nachricht)`;
    win.skipped = 0;
  }
  post(text);
}

module.exports = {notifySignup, country};
