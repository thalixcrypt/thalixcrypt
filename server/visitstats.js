// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Herkunft der Webseiten-Besuche (Server 0.39.0, 12.12.2026, gleich wie auf anderen eigenen Seiten).
// Gespeichert werden nur Zählerstände pro Tag in data/visitstats.json: von welcher Website der Besuch kam (nur der
// Domainname), auf welcher Seite er gelandet ist, Browser-Sprache und Handy/Tablet/Computer. Keine IP-Adressen, keine
// vollständigen Adressen der vorherigen Seite, nichts, das einen einzelnen Besucher wiedererkennt. 400 Tage.
// Gezählt wird nur der erste Besuch am Tag (entscheidet server.js). Auswertung = page(), nur über Caddy
// (geheime Adresse + Passwort, Caddy schickt CIPHER_STATS_TOKEN mit).
// 18.12.: Programme (Suchmaschinen, KI-Sammler, ferngesteuerte Browser …) zählen NICHT als Besucher, sondern getrennt
// unter d.bot {Art: Aufrufe} – jeder Aufruf einzeln, ohne Wiedererkennung (botOf, gleiche Liste auf anderen eigenen Seiten).
const fs = require('node:fs');

const KEEP_DAYS = 400;
const MAX_KEYS = 300; // je Tag und Art, gegen aufgeblähte Datei durch Unsinn-Anfragen
const OWN = ['thalixcrypt.de', 'thalixcrypt.com'];

function createVisitStats(file) {
  let stats = {days: {}};
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (s && typeof s.days === 'object') stats = s;
  } catch {}
  let dirty = false;
  setInterval(() => {
    if (dirty) {
      dirty = false;
      fs.writeFile(file + '.tmp', JSON.stringify(stats), e => !e && fs.rename(file + '.tmp', file, () => {}));
    }
  }, 5000).unref();

  function record(body, headers) {
    const day = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'}); // deutsche Zeit (13.12.)
    const d = (stats.days[day] = stats.days[day] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    d.page = d.page || {};
    d.n++;
    bump(d.ref, refOf(body && body.r));
    bump(d.page, pageOf(body && body.p));
    bump(d.lang, langOf(headers['accept-language']));
    bump(d.dev, devOf(headers['user-agent']));
    // 12.12.: zusätzlich getrennt nach Adresse (de/com) für die Gesamt-Übersicht statistik.js
    const site = /thalixcrypt\.com$/i.test(String(headers.host || '').split(':')[0]) ? 'com' : 'de';
    d.by = d.by || {};
    const b = (d.by[site] = d.by[site] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    b.n++;
    bump(b.ref, refOf(body && body.r));
    bump(b.page, pageOf(body && body.p));
    bump(b.lang, langOf(headers['accept-language']));
    bump(b.dev, devOf(headers['user-agent']));
    const keys = Object.keys(stats.days).sort();
    while (keys.length > KEEP_DAYS) delete stats.days[keys.shift()];
    dirty = true;
  }
  function recordBot(name, headers) {
    const day = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'});
    const d = (stats.days[day] = stats.days[day] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    bump((d.bot = d.bot || {}), name);
    bumpUa(d, headers['user-agent']);
    const site = /thalixcrypt\.com$/i.test(String(headers.host || '').split(':')[0]) ? 'com' : 'de';
    d.by = d.by || {};
    const b = (d.by[site] = d.by[site] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    bump((b.bot = b.bot || {}), name);
    bumpUa(b, headers['user-agent']);
    dirty = true;
  }
  // 18.12.: Falle – unsichtbarer Link, den die robots.txt verbietet. Wer kommt, ignoriert die Hausregeln.
  function recordTrap(headers) {
    const day = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'});
    const d = (stats.days[day] = stats.days[day] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    bumpUa((d.trap = d.trap || {}), headers['user-agent']);
    const site = /thalixcrypt\.com$/i.test(String(headers.host || '').split(':')[0]) ? 'com' : 'de';
    d.by = d.by || {};
    const b = (d.by[site] = d.by[site] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    bumpUa((b.trap = b.trap || {}), headers['user-agent']);
    dirty = true;
  }
  // 19.12.: wer robots.txt bzw. llms.txt liest (nur Kennung, keine IP) – zeigt, welche Sammler den Steckbrief wirklich holen
  function recordRead(kind, headers) {
    const day = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'});
    const d = (stats.days[day] = stats.days[day] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    d.read = d.read || {};
    bumpUa((d.read[kind] = d.read[kind] || {}), headers['user-agent']);
    const site = /thalixcrypt\.com$/i.test(String(headers.host || '').split(':')[0]) ? 'com' : 'de';
    d.by = d.by || {};
    const b = (d.by[site] = d.by[site] || {n: 0, ref: {}, page: {}, lang: {}, dev: {}});
    b.read = b.read || {};
    bumpUa((b.read[kind] = b.read[kind] || {}), headers['user-agent']);
    dirty = true;
  }
  return {record, recordBot, recordTrap, recordRead, page: total => page(stats, total)};
}

// 18.12.: bei Programmen zusätzlich die Kennung, mit der sie sich melden (gekürzt, max. 60 verschiedene am Tag; 19.12. 250 statt 140 Zeichen – der Name steht oft am Ende)
function bumpUa(d, ua) {
  d.ua = d.ua || {};
  let k = String(ua || '').replace(/\s+/g, ' ').trim().slice(0, 250) || '(leer)';
  if (!(k in d.ua) && Object.keys(d.ua).length >= 60) k = '… weitere';
  d.ua[k] = (d.ua[k] || 0) + 1;
}

// Programm statt Mensch? Erkennt bekannte Sammler an der Browserkennung, ferngesteuerte Browser zusätzlich am Merker
// navigator.webdriver (Feld b, schickt die Seite mit). Fehlt Browserkennung oder Sprache, ist es fast immer ein Programm
// (echte Browser schicken beides immer mit). Rückgabe = Art oder null (Mensch).
const BOTS = [
  [/Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google|Mediapartners-Google|Google-Read-Aloud|APIs-Google|Google-PageRenderer|Google-Site-Verification/i, 'Google'],
  [/bingbot|BingPreview|msnbot|adidxbot/i, 'Bing'],
  [/YandexBot|YandexRender|YandexMetrika/i, 'Yandex'],
  [/Baiduspider/i, 'Baidu'],
  [/DuckDuckBot|DuckAssistBot/i, 'DuckDuckGo'],
  [/Applebot/i, 'Apple'],
  [/meta-webindexer|meta-externalfetcher|meta-externalads|FacebookBot/i, 'Meta (Facebook)'],
  [/GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai|PerplexityBot|Perplexity-User|CCBot|Bytespider|Amazonbot|meta-externalagent|cohere-ai|Diffbot|YouBot|MistralAI/i, 'KI-Sammler'],
  [/AhrefsBot|SemrushBot|MJ12bot|DotBot|rogerbot|BLEXBot|SEOkicks|serpstatbot|DataForSeoBot|Barkrowler|SeznamBot|PetalBot|Screaming Frog/i, 'SEO-Werkzeuge'],
  [/facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|WhatsApp|TelegramBot|Slackbot|Discordbot|Pinterestbot|redditbot|SkypeUriPreview|Iframely|Embedly/i, 'Link-Vorschau'],
  [/HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|Chrome-Lighthouse|Lighthouse|jsdom/i, 'Ferngesteuerter Browser'],
  [/bot\b|bot\/|crawl|spider|slurp|scrapy|python-|curl\/|wget|Go-http-client|axios|node-fetch|HttpClient|Java\//i, 'Sonstige Programme'],
];
function botOf(ua, lang, flag) {
  ua = String(ua || '');
  for (const [re, name] of BOTS) if (re.test(ua)) return name;
  if (flag === 1 || flag === true) return 'Ferngesteuerter Browser';
  if (!ua) return 'Ohne Browserkennung';
  if (!String(lang || '').trim()) return 'Ohne Sprache (Programm)';
  return null;
}

// Herkunft: nur der Domainname der vorherigen Seite (ohne www./m./l.), eigene Seite = „intern“, leer = „direkt“.
function refOf(r) {
  if (typeof r !== 'string' || !r) return 'direkt';
  try {
    const u = new URL(r.slice(0, 500));
    if (u.protocol === 'android-app:') return 'app:' + u.hostname.slice(0, 60);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'sonstige';
    const h = u.hostname.toLowerCase().replace(/^(www|m|l|lm|mobile)\./, '');
    if (!/^[a-z0-9.-]{1,80}$/.test(h)) return 'sonstige';
    if (OWN.some(o => h === o || h.endsWith('.' + o))) return 'intern';
    return h;
  } catch {
    return 'sonstige';
  }
}
function pageOf(p) {
  if (typeof p !== 'string') return '?';
  p = p.toLowerCase().replace(/\/+$/, '') || '/';
  return /^\/[a-z0-9/-]{0,60}$/.test(p) ? p : 'sonstige';
}
function langOf(a) {
  const t = String(a || '').split(',')[0].split(';')[0].trim();
  const m = /^([a-zA-Z]{2,3})(?:-([a-zA-Z]{2}))?$/.exec(t);
  if (!m) return '?';
  return m[1].toLowerCase() + (m[2] ? '-' + m[2].toUpperCase() : '');
}
function devOf(ua) {
  ua = String(ua || '');
  if (/iPad|Tablet/i.test(ua)) return 'Tablet';
  if (/Mobi|Android|iPhone/i.test(ua)) return 'Handy';
  return ua ? 'Computer' : '?';
}
function bump(obj, key) {
  if (Object.prototype.hasOwnProperty.call(obj, key) || Object.keys(obj).length < MAX_KEYS) obj[key] = (obj[key] || 0) + 1;
}

// ---------- Auswertung ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const REF_NAMES = [
  [/^google\./, 'Google-Suche'],
  [/^bing\.com$/, 'Bing'],
  [/^duckduckgo\.com$/, 'DuckDuckGo'],
  [/^(search\.)?yahoo\./, 'Yahoo'],
  [/^ecosia\.org$/, 'Ecosia'],
  [/^(facebook\.com|fb\.com)$/, 'Facebook'],
  [/^instagram\.com$/, 'Instagram'],
  [/^(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/^(t\.co|x\.com|twitter\.com)$/, 'X (Twitter)'],
  [/^reddit\.com$/, 'Reddit'],
  [/^linkedin\.com|^lnkd\.in$/, 'LinkedIn'],
  [/^web\.whatsapp\.com$/, 'WhatsApp'],
  [/^community\.home-assistant\.io$/, 'Home-Assistant-Forum'],
  [/^alternativeto\.net$/, 'AlternativeTo'],
  [/^play\.google\.com$/, 'Google Play'],
  [/^apps\.apple\.com$/, 'Apple App Store'],
  [/^app:com\.google\.android\.gm$/, 'Gmail-App'],
  [/^app:com\.google\.android\.googlequicksearchbox$/, 'Google-App'],
];
function refName(h) {
  if (h === 'direkt') return 'Direkt / unbekannt';
  if (h === 'intern') return 'Von dieser Seite';
  for (const [re, name] of REF_NAMES) if (re.test(h)) return name + ' (' + h + ')';
  return h;
}
let langNames, regionNames;
try {
  langNames = new Intl.DisplayNames(['de'], {type: 'language'});
  regionNames = new Intl.DisplayNames(['de'], {type: 'region'});
} catch {}
function langName(t) {
  if (t === '?') return 'unbekannt';
  const [l, r] = t.split('-');
  let s = l;
  try {
    s = langNames ? langNames.of(l) : l;
    if (r) s += ' – ' + (regionNames ? regionNames.of(r) : r);
  } catch {}
  return s + ' (' + t + ')';
}
function sum(days, kind) {
  const out = {};
  for (const d of days) for (const [k, v] of Object.entries(d[kind] || {})) out[k] = (out[k] || 0) + v;
  return out;
}
function table(title, obj, name, total) {
  const rows = Object.entries(obj).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return `<h3>${title}</h3><p class="leer">Noch keine Daten.</p>`;
  return `<h3>${title}</h3><table>${rows
    .map(([k, v]) => {
      const p = total ? Math.round((v / total) * 100) : 0;
      return `<tr><td>${esc(name(k))}</td><td class="z">${v}</td><td class="bar"><i style="width:${p}%"></i><span>${p} %</span></td></tr>`;
    })
    .join('')}</table>`;
}
// Programme getrennt: Aufrufe (nicht Besucher), zählen nirgends mit.
function botTable(days) {
  const b = sum(days, 'bot');
  const t = Object.values(b).reduce((a, v) => a + v, 0);
  if (!t) return '';
  return table(`Programme – nicht mitgezählt (${t} Aufrufe)`, b, x => x, t);
}
function page(stats, n) {
  const keys = Object.keys(stats.days).sort();
  const span = (label, k) => {
    const days = keys.slice(-k).map(x => stats.days[x]);
    const total = days.reduce((a, d) => a + d.n, 0);
    return `<section><h2>${label} <small>${total} Besuche</small></h2>${table('Woher', sum(days, 'ref'), refName, total)}${table(
      'Gelandet auf',
      sum(days, 'page'),
      x => (x === '?' ? 'unbekannt' : x),
      total,
    )}${table('Browser-Sprache (Land grob)', sum(days, 'lang'), langName, total)}${table('Gerät', sum(days, 'dev'), x => (x === '?' ? 'unbekannt' : x), total)}${botTable(days)}</section>`;
  };
  const last = keys.slice(-30);
  const max = Math.max(1, ...last.map(k => stats.days[k].n));
  const bars = last
    .map(k => {
      const v = stats.days[k].n;
      return `<div class="tag" title="${k}: ${v}"><i style="height:${Math.round((v / max) * 100)}%"></i><b>${v}</b><span>${k.slice(8, 10)}.${k.slice(5, 7)}.</span></div>`;
    })
    .join('');
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Statistik – thalixcrypt.de</title><style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#101113;color:#dcdde0;font:15px/1.5 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:24px 16px 50px}
main{max-width:820px;margin:0 auto}
h1{font-size:24px;color:#fff}
.sub{color:#8a8f96;margin:4px 0 20px;font-size:14px}
h2{font-size:18px;color:#fff;margin:28px 0 6px;border-top:1px solid #2a2c31;padding-top:18px}
h2 small{color:#BDFC4D;font-weight:600;margin-left:8px}
h3{font-size:14px;color:#8a8f96;text-transform:uppercase;letter-spacing:.06em;margin:14px 0 6px}
table{width:100%;border-collapse:collapse}
td{padding:5px 6px;border-bottom:1px solid #1e2024;vertical-align:middle;word-break:break-word}
td.z{text-align:right;width:56px;color:#fff;font-variant-numeric:tabular-nums}
td.bar{width:34%;position:relative}
td.bar i{display:block;height:10px;background:#8fbf3a;border-radius:3px;min-width:2px}
td.bar span{font-size:12px;color:#8a8f96}
.leer{color:#8a8f96}
.tage{display:flex;align-items:flex-end;gap:3px;height:150px;margin-top:10px;overflow-x:auto}
.tag{flex:1;min-width:20px;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;font-size:10px;color:#8a8f96}
.tag i{display:block;width:100%;background:#8fbf3a;border-radius:3px 3px 0 0;min-height:2px}
.tag b{color:#dcdde0;font-weight:500;order:-1}
.hinweis{color:#8a8f96;font-size:13px;margin-top:30px}
</style></head><body><main>
<h1>Statistik thalixcrypt.de / .com</h1>
<p class="sub">Besucher gesamt seit Start: <b style="color:#fff">${n}</b> · Herkunft gezählt seit ${keys[0] ? esc(keys[0].split('-').reverse().join('.')) : 'heute'} · jeder Besucher zählt einmal pro Tag (bei der ersten Seite, die er öffnet)</p>
<h2>Letzte 30 Tage – Besuche pro Tag</h2><div class="tage">${bars || '<p class="leer">Noch keine Daten.</p>'}</div>
${span('Heute', 1)}${span('Letzte 7 Tage', 7)}${span('Letzte 30 Tage', 30)}${span('Alles', KEEP_DAYS)}
<p class="hinweis">„Direkt / unbekannt“ = Adresse eingetippt, Lesezeichen, QR-Code, Link aus einer App (WhatsApp, Facebook-App, Mail-App schicken meist nichts mit) oder die vorherige Seite verrät sich nicht.
Programme (Google, KI-Sammler, ferngesteuerte Browser …) zählen seit 18.12. nicht als Besucher, sie stehen getrennt unter „Programme“.
Das Land ist nur grob aus der Spracheinstellung des Browsers abgeleitet – es gibt keine Standort- oder IP-Auswertung.</p>
</main></body></html>`;
}

module.exports = {createVisitStats, refOf, pageOf, botOf};
