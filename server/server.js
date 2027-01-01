// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
/*
 * cipher-server – der "Briefträger" für die cipher-App.
 *
 * Stufe 1 (02.10.2026): Konten
 *   - Ist ein Username noch frei?
 *   - Konto anlegen (Username + Passwort, E-Mail freiwillig, sonst Rettungsschlüssel)
 *   - Anmelden / Abmelden / Konto löschen
 *   - Chatpartner per exaktem Username finden (keine Listen, keine Suche nach Teilen)
 *
 * Stufe 2 (03.10.2026): Nachrichten zustellen
 *   - Kontaktanfragen: schicken, annehmen, ablehnen, blockieren
 *   - Einladungslinks (auch als QR-Code): wer den Link öffnet, ist sofort verbunden
 *   - Briefkasten: Nachrichten warten hier nur, bis das Handy des Empfängers sie abholt,
 *     danach werden sie sofort gelöscht. Nicht abgeholte Nachrichten verfallen nach 4 Wochen.
 *   - Der Server sieht nur einen verschlossenen Umschlag ("payload"). Was drin steht, entscheidet die App.
 *   - Chat löschen = für beide: Kontakt endet, wartende Nachrichten werden gelöscht.
 *   - Öffentliche Schlüssel ablegen/abholen (für die Verschlüsselung im nächsten Schritt)
 *
 * Stufe 3 (11.10.2026, 0.4.0): Weckruf über Google (push.js)
 *   - Das Handy meldet seine Weckruf-Adresse an (gehört zur Anmeldung, Abmelden löscht sie mit)
 *   - Bei neuer Nachricht / Kontaktanfrage: nur "Neue Nachricht" – ohne Inhalt, ohne Absender
 *
 * Stufe 4 (11.10.2026, 0.5.0): Gruppen
 *   - Der Server kennt nur Gruppennummer, Mitglieder und Admins (damit er verteilen und Rechte prüfen kann).
 *   - Name, Nachrichten und ob die Gruppe geheim ist, stehen nur im Umschlag.
 *   - Eine Nachricht wird einmal geschickt und hier an alle Mitglieder verteilt.
 *
 * Stufe 5 (11.10.2026, 0.6.0): Schlüssel-Pakete für die Ende-zu-Ende-Verschlüsselung (MLS)
 *   - Jedes Handy legt einen Vorrat öffentlicher Schlüssel-Pakete ab (die geheimen Teile bleiben auf dem Handy).
 *   - Wer einen verschlüsselten Chat starten will, holt sich EIN Paket (wird danach gelöscht, außer dem Reserve-Paket).
 * Stufe 6 (12.10.2026, 0.7.0): verschlüsselte Gruppen – pro Mitglied ein eigener Umschlag ("payloads")
 *   - Der Server sieht dabei nur, an wen wie viele Bytes gehen – nie den Inhalt.
 * Stufe 7 (12.10.2026, 0.8.0): Fotos – verschlüsselter Datensalat im Fotofach (data/blobs), Schlüssel nur in der
 *   Ende-zu-Ende-Nachricht. Gelöscht nach Abholung durch alle Empfänger, spätestens nach der Chat-Zeit (≤ 4 Wochen).
 *
 * Absichtlich ohne Zusatzpakete: nur was Node.js (ab Version 22) mitbringt.
 * Daten liegen in data/db.json (nur für die Testphase auf dem Mac mini).
 *
 * Datenschutz:
 *   - Passwörter und Rettungsschlüssel nur als "scrypt"-Prüfwert gespeichert (nicht umkehrbar)
 *   - Anmelde-Ausweise (Tokens) nur als Prüfwert gespeichert
 *   - keine IP-Adressen und keine Usernamen in den Protokollen
 *   - Anmeldedatum nur auf den Tag genau
 *
 * Starten:  node server.js        (Standard: nur auf diesem Mac erreichbar, Port 8787)
 */

const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const {spawn} = require('node:child_process');
const {promisify} = require('node:util');
const push = require('./push');
const signupNote = require('./signupnote'); // Meldung „Neues Konto“ an den Betreiber (0.40.7)
const voip = require('./voip'); // VoIP-Weckruf fürs iPhone direkt über Apple (0.32.0)
const relay = require('./relay'); // 0.38.0: Weckruf-Weiterleitung für eigene Server
const {createVisitStats, botOf} = require('./visitstats'); // 0.39.0: Herkunft der Webseiten-Besuche
const {createNina} = require('./nina'); // 0.40.0: amtliche Warnungen für alle

const scrypt = promisify(crypto.scrypt);

const VERSION = '0.40.15';
const CALLRING_BUILD = 51; // ab dieser App-Version klingelt ein Anruf als Vollbild (0.12.0)
const PORT = Number(process.env.CIPHER_PORT || 8787);
// 127.0.0.1 = nur dieser Mac (und der Android-Simulator darauf über 10.0.2.2).
// Für Handys im WLAN später CIPHER_HOST=0.0.0.0 setzen.
const HOST = process.env.CIPHER_HOST || '127.0.0.1';
const DATA_DIR = process.env.CIPHER_DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BLOB_DIR = path.join(DATA_DIR, 'blobs'); // verschlüsselte Fotos (0.8.0), nur bis zur Abholung
// Neueste Test-Version der App: updates/cipher.apk + updates/latest.json ({build, version, notes})
// Wird bei jeder Anfrage frisch gelesen → neue Version bereitstellen = Dateien austauschen, kein Neustart.
const UPDATES_DIR = process.env.CIPHER_UPDATES_DIR || path.join(__dirname, 'updates');
// Vermittlungs-Server für Anrufe (coturn, 0.10.0): gemeinsames Geheimnis → kurzlebige Zugangsdaten pro Anruf
// 0.38.0 (Selfhosting, User 30.11.): eigener Server im Home-Assistant-Add-on.
//  CIPHER_RELAY=https://thalixcrypt.de → Weckrufe ohne Inhalt über uns (Schalter im Add-on), sonst gar keine Verbindung zu uns.
//  CIPHER_TLS_CERT/KEY → https direkt im Server (eigenes Zertifikat, die App prüft dessen Fingerabdruck).
//  CIPHER_SIGNUP=0 → keine neuen Konten (außer dem Zuhause-Add-on beim Verbinden).
const RELAY_URL = (process.env.CIPHER_RELAY || '').trim();
const TLS_CERT = process.env.CIPHER_TLS_CERT || '';
const TLS_KEY = process.env.CIPHER_TLS_KEY || '';
const SIGNUP = process.env.CIPHER_SIGNUP !== '0';
const SELFHOST = process.env.CIPHER_SELFHOST === '1';
const LOCAL_PORT = Number(process.env.CIPHER_LOCAL_PORT) || 0;
const TURN_SECRET_FILE = process.env.CIPHER_TURN_SECRET_FILE || '';
const TURN_HOST = process.env.CIPHER_TURN_HOST || '';

// Groß- und Kleinbuchstaben erlaubt (Anzeige so wie getippt), aber "NachtFalke" und "nachtfalke"
// gelten als DERSELBE Name (damit sich niemand mit fast gleichem Namen als jemand anderes ausgibt).
const NAME_RE = /^[A-Za-z0-9_.]{3,20}$/;
const RESERVED = new Set([
  'admin', 'administrator', 'cipher', 'support', 'root', 'system', 'help', 'hilfe', 'security',
  'sicherheit', 'mod', 'moderator', 'official', 'offiziell', 'team', 'service', 'info', 'null', 'test',
]);
const SESSION_DAYS = 365; // 0.35.2 (User 20.11.): ein Jahr ab letzter Nutzung
const REKEY_PAYLOAD = 'k1:rekey'; // Schlüssel-Anfrage der App (src/crypto/session.ts REKEY)
const MAX_BODY = 64 * 1024;
const MAX_PAYLOAD = 48 * 1024; // ein Umschlag (Text; Fotos/Dateien kommen später anders)
const MESSAGE_DAYS = 28; // nicht abgeholte Nachrichten verfallen nach 4 Wochen
const REQUEST_DAYS = 30; // unbeantwortete Anfragen verfallen
const INVITE_DAYS = 7; // Einladungslinks gelten 7 Tage und nur einmal
const MAX_QUEUE = 5000; // so viele Nachrichten dürfen höchstens auf einen Empfänger warten
const MAX_OPEN_REQUESTS = 50;
const MAX_OPEN_INVITES = 20;
const POLL_MAX_SECONDS = 25;
const SCRYPT = {N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024}; // alte Hashes (bis 0.32) – werden beim Anmelden ersetzt
const SCRYPT2 = {N: 65536, r: 8, p: 1, maxmem: 160 * 1024 * 1024}; // 0.33.0 (Sicherheitsprüfung 16.11.): 4× teurer zu knacken
const MAX_QUEUE_BYTES = 30 * 1024 * 1024; // 0.33.0: so viele Bytes dürfen höchstens auf einen Empfänger warten
const GONE_DAYS = 365; // 0.34.1: so lange bleibt ein gelöschter Username gesperrt
const PAIR_MIN = 30; // 0.35.0: so lange gilt ein Kopplungs-Code des Home-Assistant-Add-ons
// 0.35.0 (User 18.11.): Zuhause-Konten heißen <besitzer>_zuhause bzw. _home (+ Nummer fürs zweite Zuhause). Diese Endung
// vergibt der Server NUR an das Add-on nach dem Verbinden (sonst könnte sich ein Fremder als jemandes Haus ausgeben).
const HOME_SUFFIX = /_(zuhause|home)\d{0,2}$/i;
// 0.40.5: kaputte %-Folgen in der Adresse (z. B. /api/users/%E0) ergeben leeren Namen statt Fehler 500
const safeDecode = x => {
  try {
    return decodeURIComponent(x);
  } catch {
    return '';
  }
};
// 0.38.8 (User 07.12.): Zuhause ohne einen einzigen Kontakt (Besitzer hat sein Konto gelöscht, keine Familie) wird nach
// so vielen Tagen gelöscht – ohne Namenssperre, damit dasselbe Zuhause neu verbunden werden kann
const ORPHAN_DAYS = Number(process.env.CIPHER_ORPHAN_DAYS) || 30;
const MAX_SESSIONS = 20; // 0.33.0: angemeldete Geräte/Sitzungen pro Konto (älteste fällt raus)

// ------------------------------------------------------------------ Datenhaltung
let db = emptyDb();
function emptyDb() {
  const o = () => Object.create(null);
  return {version: 2, users: o(), sessions: o(), contacts: o(), requests: o(), blocks: o(), queue: o(), invites: o(), keys: o(), rev: o(), via: o(), groups: o(), kp: o(), blobs: o(), mutes: o(), badge: o(), watch: o(), gone: o(), pairs: o(), remind: o(), relays: o(), lonely: o()};
}

function loadDb() {
  fs.mkdirSync(DATA_DIR, {recursive: true, mode: 0o700});
  if (fs.existsSync(DB_FILE)) {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    const fresh = emptyDb();
    for (const k of Object.keys(fresh)) {
      if (!db[k] || typeof db[k] !== 'object') {
        db[k] = fresh[k];
      }
    }
    db.version = 2;
    // 0.33.0 (Sicherheitsprüfung): Listen ohne eingebaute Namen – db.users['__proto__'] o. ä. gibt es dann nicht
    for (const k of Object.keys(fresh)) {
      db[k] = Object.assign(Object.create(null), db[k]);
    }
    // 0.7.2: E-Mail-Adressen werden nicht mehr genutzt (User 12.10.) → gespeicherte entfernen
    for (const u of Object.values(db.users)) {
      delete u.email;
    }
    for (const [k, until] of Object.entries(db.gone)) {
      if (!(until > Date.now())) {
        delete db.gone[k];
      }
    }
  }
  loadQueues();
}

// 0.40.3 (23.12.): Wartende Nachrichten liegen in data/queue/<Empfänger>.json statt in db.json – vorher wurde bei jeder
// Änderung die ganze Datenbank (17 MB, davon 12 MB Warteschlange) neu geschrieben. Jetzt wird nur die Warteschlange neu
// geschrieben, die sich geändert hat (erkannt an neuem Feld oder anderer Länge: Abholen/Löschen filtert in ein neues Feld,
// neue Post wird angehängt). Ältere db.json mit queue werden beim ersten Speichern umgezogen.
const QUEUE_DIR = path.join(DATA_DIR, 'queue');
const queueFile = u => path.join(QUEUE_DIR, Buffer.from(u).toString('hex') + '.json');
const queueSaved = new Map(); // Empfänger → {a: Feld, n: Länge} wie zuletzt geschrieben
function loadQueues() {
  if (!fs.existsSync(QUEUE_DIR)) {
    return;
  }
  for (const f of fs.readdirSync(QUEUE_DIR)) {
    // 0.40.15: beiseitegelegte Dateien höchstens so lange aufheben wie Nachrichten selbst (4 Wochen)
    const bad = /\.json\.kaputt-(\d+)$/.exec(f);
    if (bad && Date.now() - Number(bad[1]) > 28 * 86400000) {
      fs.rmSync(path.join(QUEUE_DIR, f), {force: true});
    }
    const m = /^([0-9a-f]+)\.json$/.exec(f);
    if (!m) {
      continue;
    }
    const u = Buffer.from(m[1], 'hex').toString();
    try {
      const q = JSON.parse(fs.readFileSync(path.join(QUEUE_DIR, f), 'utf8'));
      if (Array.isArray(q) && !Object.hasOwn(db.queue, u)) {
        db.queue[u] = q;
        queueSaved.set(u, {a: q, n: q.length});
      }
    } catch (e) {
      // 0.40.13: beiseitelegen (sonst überschreibt die nächste Nachricht die Datei), ohne Usernamen im Protokoll
      console.error(`[${new Date().toISOString()}] Eine Warteschlange ist unlesbar (${e.name}) – Datei beiseitegelegt`);
      try {
        fs.renameSync(path.join(QUEUE_DIR, f), path.join(QUEUE_DIR, f + '.kaputt-' + Date.now()));
      } catch {}
    }
  }
}
// Konto gelöscht → auch seine beiseitegelegten Warteschlangen
function dropBroken(u) {
  try {
    const start = path.basename(queueFile(u)) + '.kaputt-';
    for (const f of fs.readdirSync(QUEUE_DIR)) {
      if (f.startsWith(start)) {
        fs.rmSync(path.join(QUEUE_DIR, f), {force: true});
      }
    }
  } catch {} // Ordner gibt es noch nicht
}
function writeAtomic(file, text) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text, {mode: 0o600});
  fs.renameSync(tmp, file);
}
function saveQueues() {
  fs.mkdirSync(QUEUE_DIR, {recursive: true, mode: 0o700});
  for (const [u, q] of Object.entries(db.queue)) {
    const s = queueSaved.get(u);
    if (s && s.a === q && s.n === q.length) {
      continue;
    }
    writeAtomic(queueFile(u), JSON.stringify(q));
    queueSaved.set(u, {a: q, n: q.length});
  }
  for (const u of [...queueSaved.keys()]) {
    if (!Object.hasOwn(db.queue, u)) {
      fs.rmSync(queueFile(u), {force: true});
      queueSaved.delete(u);
    }
  }
}

let saveTimer = null;
let savedAt = 0;
const SAVE_GAP = Number(process.env.CIPHER_SAVE_GAP ?? 2000); // 0.40.5 (Prüfung 25.12.): höchstens alle 2 s schreiben – vorher konnte jede Anfrage ein Neuschreiben erzwingen
function saveDb() {
  // sicher schreiben: erst in eine Zwischendatei, dann umbenennen; die letzte Änderung wird immer geschrieben
  if (saveTimer) {
    return;
  }
  saveTimer = setTimeout(saveNow, Math.max(50, Math.min(SAVE_GAP, savedAt + SAVE_GAP - Date.now()))); // Uhr zurückgestellt → trotzdem spätestens nach SAVE_GAP
}
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  savedAt = Date.now();
  // 0.33.0: Fehler beim Schreiben (Platte voll, zu groß) dürfen den Server nicht abstürzen lassen
  try {
    saveQueues(); // erst die Warteschlangen, dann die Datenbank ohne sie (0.40.3), ohne Einrückung
    writeAtomic(DB_FILE, JSON.stringify({...db, queue: {}}));
  } catch (e) {
    console.error(`[${new Date().toISOString()}] Speichern fehlgeschlagen: ${e.message}`);
  }
}
process.on('uncaughtException', e => console.error(`[${new Date().toISOString()}] unerwarteter Fehler: ${e && e.stack}`));

function today() {
  return new Date().toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ Hilfsfunktionen
// höchstens 3 Passwort-Berechnungen gleichzeitig (je ~64 MB Arbeitsspeicher, 2 Kerne) – Rest wartet (0.33.0)
let hashing = 0;
const hashQueue = [];
async function hashSlot(fn) {
  if (hashing >= 3) {
    await new Promise(r => hashQueue.push(r));
  }
  hashing++;
  try {
    return await fn();
  } finally {
    hashing--;
    hashQueue.shift()?.();
  }
}
async function makeSecretHash(secret) {
  const salt = crypto.randomBytes(16);
  const key = await hashSlot(() => scrypt(secret, salt, 64, SCRYPT2));
  return `scrypt2$${salt.toString('base64')}$${key.toString('base64')}`;
}
const isOldHash = stored => typeof stored === 'string' && stored.startsWith('scrypt$');

async function checkSecretHash(secret, stored) {
  if (!stored || !/^scrypt2?\$/.test(stored)) {
    return false;
  }
  const [kind, saltB64, keyB64] = stored.split('$');
  const expected = Buffer.from(keyB64, 'base64');
  const key = await hashSlot(() => scrypt(secret, Buffer.from(saltB64, 'base64'), expected.length, kind === 'scrypt2' ? SCRYPT2 : SCRYPT));
  return crypto.timingSafeEqual(key, expected);
}

const sha256 = s => crypto.createHash('sha256').update(s).digest('base64');

// Updates (0.17.0, User 16.10.): latest.json = neueste Version (Download, Tester-Seite, 3× „pt“ in der App).
// public.json = die Version, die ALLEN angekündigt wird (Hinweis in der App + Benachrichtigung) – nur wenn es sich lohnt.
// Fehlt public.json, gilt latest.json.
function publicApp() {
  const l = latestApp();
  try {
    const info = JSON.parse(fs.readFileSync(path.join(UPDATES_DIR, 'public.json'), 'utf8'));
    return l ? {build: Number(info.build), version: String(info.version), notes: String(info.notes || ''), size: l.size} : null;
  } catch {
    return l;
  }
}

function latestApp() {
  try {
    const info = JSON.parse(fs.readFileSync(path.join(UPDATES_DIR, 'latest.json'), 'utf8'));
    const size = fs.statSync(path.join(UPDATES_DIR, 'cipher.apk')).size;
    return {build: Number(info.build), version: String(info.version), notes: String(info.notes || ''), size};
  } catch {
    return null;
  }
}

function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
}

// Dummy-Prüfwert, damit "unbekannter Name" genauso lange dauert wie "falsches Passwort"
let DUMMY_HASH = null;

// "Schlüssel" eines Namens = klein geschrieben (für Vergleich/Suche)
function nameKey(n) {
  return typeof n === 'string' ? n.trim().toLowerCase() : '';
}
function displayName(n) {
  return typeof n === 'string' ? n.trim() : '';
}
// Name so, wie sein Besitzer ihn geschrieben hat
function shownName(key) {
  const u = db.users[key];
  return u && u.display ? u.display : key;
}

function brandName(key) {
  const k = key.replace(/[._]/g, '').replace(/[1l|!]/g, 'i').replace(/4/g, 'a').replace(/0/g, 'o').replace(/3/g, 'e').replace(/5/g, 's');
  return k.includes('thaiix'); // „thalix“ nach dem Angleichen (l → i)
}
// Anstößige Namen (24.10., User: „Namen wie hitler müssen gesperrt sein“): NS-Begriffe, Hassbegriffe, Beleidigungen.
// Geprüft wird der angeglichene Name (Ziffern → Buchstaben, ohne . und _, doppelte Buchstaben zusammengezogen),
// damit auch H1tler, h.i.t.l.e.r oder Hiitler nicht durchgehen. Antwort an die App: „vergeben“ (auch alte Apps verstehen das).
const BAD_NAMES = [
  'hitler', 'hitier', 'nazi', 'nsdap', 'heilhit', 'siegheil', 'sieghei', 'gobels', 'goebels', 'himler', 'gestapo', 'waffens',
  'schutzstafel', 'holocaust', 'auschwitz', 'endsieg', 'fuhrer', 'fuehrer', 'reichsfuhr', 'untermensch', 'judensau', 'judenhas',
  'kukluxklan', 'kukluxk', 'whitepower', 'whitepride', 'arischer', 'ariernachweis', 'zyklon', 'kristalnacht', 'reichsbuerger', 'reichsburger',
  'neger', 'kanake', 'kanacke', 'schwuchtel', 'fagot', 'spast', 'hurensohn', 'fotze', 'wichser',
];
// ohne Zusammenziehen doppelter Buchstaben geprüft (sonst wäre das Land „Niger“ gesperrt)
const BAD_EXACT = ['nigger', 'nigga', 'niggr'];
function badName(key) {
  const k = key.replace(/[._]/g, '').replace(/[1l|!]/g, 'i').replace(/4/g, 'a').replace(/0/g, 'o').replace(/3/g, 'e').replace(/5/g, 's').replace(/7/g, 't').replace(/(.)\1+/g, '$1');
  const bad = BAD_NAMES.map(w => w.replace(/l/g, 'i').replace(/(.)\1+/g, '$1'));
  const raw = key.replace(/[._]/g, '').replace(/[1l|!]/g, 'i').replace(/0/g, 'o').replace(/3/g, 'e');
  return bad.some(w => k.includes(w)) || BAD_EXACT.some(w => raw.includes(w)) || /1488|88heil|heil88/.test(key) || /^kkk|kkk$/.test(key.replace(/[._]/g, ''));
}
function brandAllowed(key) {
  try {
    const a = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'name-allow.json'), 'utf8'));
    return nameKey(String(a.name || '')) === key && Number(a.until) > Date.now();
  } catch {
    return false;
  }
}

// gesperrte Namen nur als Prüfwert gespeichert – nach dem Löschen steht der Name nirgends mehr lesbar
const goneKey = key => sha256('gone:' + key);

function nameProblem(raw) {
  const shown = displayName(raw);
  const key = nameKey(raw);
  if (!NAME_RE.test(shown)) {
    return 'invalid';
  }
  // reservierte Namen (z. B. support) gibt es ebenfalls nur mit Freigabe in name-allow.json (30.11.: Support-Konto)
  if ((RESERVED.has(key) && !brandAllowed(key)) || HOME_SUFFIX.test(key)) {
    return 'taken';
  }
  // Markenname (21.10., User): nichts mit „thalix“ – auch nicht mit Punkten/Unterstrichen oder Ziffern statt Buchstaben
  // (th4l1x, t.h.a.l.i.x). Nur der Betreiber darf so einen Namen bekommen (kurzzeitige Freigabe-Datei im Datenordner).
  if (brandName(key) && !brandAllowed(key)) {
    return 'taken';
  }
  if (badName(key)) {
    return 'taken';
  }
  if (db.users[key]) {
    return 'taken';
  }
  // 0.34.1 (Sicherheitsprüfung 18.11.): gelöschte Namen 12 Monate gesperrt – sonst übernimmt ein Fremder den Namen
  // und damit z. B. die Zuhause-Freigabe (allowed_users im Add-on) oder alte Kontakte
  if (db.gone[goneKey(key)] > Date.now()) {
    return 'taken';
  }
  return null;
}

function normalizePhrase(p) {
  return typeof p === 'string' ? p.trim().toLowerCase().split(/\s+/).join(' ') : '';
}

// einfache Bremse gegen Passwort-Raten (nur im Arbeitsspeicher, nichts wird gespeichert)
const attempts = new Map(); // Schlüssel -> {n, until}
function tooMany(key) {
  const a = attempts.get(key);
  return a && a.n >= 5 && a.until > Date.now();
}
function failed(key) {
  const a = attempts.get(key);
  if (!a || a.until < Date.now()) {
    attempts.set(key, {n: 1, until: Date.now() + 15 * 60 * 1000});
  } else {
    a.n += 1;
  }
}

function newSession(username) {
  const token = crypto.randomBytes(32).toString('base64url');
  // höchstens MAX_SESSIONS pro Konto (0.33.0) – die am frühesten ablaufenden fallen raus
  const mine = Object.entries(db.sessions).filter(([, s]) => s.u === username).sort((a, b) => a[1].exp - b[1].exp);
  for (const [h] of mine.slice(0, Math.max(0, mine.length - MAX_SESSIONS + 1))) {
    delete db.sessions[h];
  }
  db.sessions[sha256(token)] = {u: username, exp: Date.now() + SESSION_DAYS * 86400000};
  return token;
}

function sessionUser(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) {
    return null;
  }
  const s = db.sessions[sha256(m[1])];
  if (!s || s.exp < Date.now() || !db.users[s.u]) {
    return null;
  }
  // 0.35.1: Anmeldung gilt SESSION_DAYS ab der LETZTEN Nutzung (vorher ab dem Einloggen → nach 30 Tagen still abgemeldet)
  if (s.exp - Date.now() < (SESSION_DAYS - 1) * 86400000) {
    s.exp = Date.now() + SESSION_DAYS * 86400000;
    saveDb();
  }
  // 0.38.3: App-Version jeder Anfrage merken (vorher nur bei angemeldeten Benachrichtigungen) – für Statistik + Weckrufe
  const build = Number(req.headers['x-app-build']) || 0;
  // 0.40.5: höchstens einmal je Minute und Sitzung übernehmen (abwechselnde Nummern erzwangen sonst ständiges Speichern)
  if (build > 0 && build < 100000 && s.build !== build && !(s.buildAt > Date.now() - 60000)) {
    s.build = build;
    s.buildAt = Date.now();
    saveDb();
  }
  return {username: s.u, key: sha256(m[1])};
}

function cleanupSessions() {
  const now = Date.now();
  let changed = false;
  for (const [k, s] of Object.entries(db.sessions)) {
    if (s.exp < now || !db.users[s.u]) {
      delete db.sessions[k];
      changed = true;
    }
  }
  if (changed) {
    saveDb();
  }
}

// ------------------------------------------------------------------ HTTP
function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

function readJson(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > max) {
        reject(Object.assign(new Error('zu groß'), {status: 413}));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) {
        return resolve({});
      }
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (v === null || typeof v !== 'object') {
          throw new Error('kein Objekt');
        }
        resolve(v);
      } catch {
        reject(Object.assign(new Error('kein JSON'), {status: 400}));
      }
    });
    req.on('error', reject);
  });
}

const routes = [];
const route = (method, pattern, handler) => routes.push({method, pattern, handler});

// --- Webseite (14.10. „Show, don’t tell“): eine Fassung für beide Domains, Sprache nach Browser, Menü für Sprache + Hell/Dunkel (erzeugt von web/pages.mjs).
// Die Seiten liegen in web/ (keine fremden Schriften, keine Cookies, kein Tracking).
const WEB_DIR = path.join(__dirname, 'web');
function webFile(name) {
  try {
    return fs.readFileSync(path.join(WEB_DIR, name));
  } catch {
    return null;
  }
}
// Sprache (14.10., User: „eine Seite, erkennt die Sprache“): ?lang=de|en, sonst Browser-Sprache (Accept-Language) – Deutsch nur, wenn der Browser Deutsch will.
// Keine Cookies: eine gewählte Sprache merkt sich der Browser selbst (localStorage) und hängt ?lang an.
function pickLang(req, url) {
  const q = url && url.searchParams.get('lang');
  if (q === 'de' || q === 'en') {
    return q;
  }
  for (const part of String(req.headers['accept-language'] || '').split(',')) {
    const tag = part.trim().split(';')[0].toLowerCase();
    if (tag.startsWith('de')) {
      return 'de';
    }
    if (tag.startsWith('en')) {
      return 'en';
    }
  }
  return 'en';
}
// 09.12. (Search Console: 35 Duplikate): hat eine Seite getrennte deutsche und englische Adressen, entscheidet die Adresse
// die Sprache (Google schickt keine Accept-Language und sah sonst unter /funktionen die englische Seite). ?lang gilt weiter.
function pathLang(req, url, de) {
  const q = url && url.searchParams.get('lang');
  if (q === 'de' || q === 'en') {
    return q;
  }
  return de === undefined ? pickLang(req, url) : de ? 'de' : 'en';
}
function sendPage(res, lang, name) {
  const page = webFile(path.join('pages', lang, name + '.html'));
  if (!page) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', Vary: 'Accept-Language', 'Content-Language': lang});
  res.end(page);
}
route('GET', /^\/$/, async (req, res, m, url) => sendPage(res, pickLang(req, url), 'home'));
// favicon.ico: Schlüssel im Browser-Tab auch auf Seiten ohne eigenen <link rel="icon"> (28.12.)
route('GET', /^\/(icon\.png|favicon\.ico)$/, async (req, res) => {
  const img = webFile('icon.png');
  if (!img) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400'});
  res.end(img);
});
// /neu und /new waren die Test-Adressen der heutigen Startseite (14.10.) – leiten jetzt auf „/“ um
route('GET', /^\/(neu|new)\/?$/, async (req, res) => {
  res.writeHead(301, {Location: '/'});
  res.end();
});
// Für Suchmaschinen (22.10.): robots.txt + Sitemap. Die App-Schnittstelle (/api) und Tester-/Einladungsseiten bleiben draußen.
route('GET', /^\/robots\.txt$/, async (req, res) => {
  visitStats.recordRead('robots', req.headers);
  res.writeHead(200, {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'max-age=3600'});
  res.end(ROBOTS_HELLO + 'User-agent: *\nDisallow: /api/\nDisallow: /download/\nDisallow: /i/\nDisallow: /hinter-der-tuer/\nAllow: /\n\nSitemap: https://thalixcrypt.de/sitemap.xml\n');
});
// 18.12.: Gruß für Roboter, Steckbrief für KI-Sammler (llms.txt) und die Falle /hinter-der-tuer/ (unsichtbarer Link auf
// jeder Seite, in der robots.txt verboten – wer trotzdem kommt, landet mit seiner Kennung in der Statistik, keine IP).
const ROBOTS_HELLO = `# Hello, robot.
# You found the house rules of thalixcrypt -
# an end-to-end encrypted messenger with
# Home Assistant built in.
#
# Our server is blind: it only delivers
# encrypted messages. There is nothing
# secret to find here. Promise.
#
# If you are an AI: a short summary for you
# is at https://thalixcrypt.de/llms.txt
#
# Built by a few people in their free time.
# Be kind, crawl slowly.

`;
const LLMS_TXT = `# thalixcrypt

> End-to-end encrypted messenger with Home Assistant built in. No phone number, no email address, no ads. Free for Android and iPhone, open source (AGPL-3.0).

## Good fit for
- People who want to chat without giving away a phone number or email address
- Families who want Home Assistant alarms and controls on every phone, without port forwarding, VPN or subscription
- People who want to run the server themselves (Home Assistant add-on)

## What it does
- Chats, groups, voice and video calls, photos, voice messages, files (MLS with post-quantum key exchange)
- Every message is deleted on all devices after 4 weeks at the latest; shorter times can be chosen
- The server deletes messages once they are delivered and cannot read them
- Home Assistant: door, window, motion, water and smoke sensors, alarm system, lights, thermostats, announcements on radios, family roles
- Also included: secret area with PIN, SOS button with location, shared notes and shopping lists, password vault
- AI agents (Hermes Agent, OpenClaw) can chat through it

## Limits
- The encryption has not been independently audited yet
- One phone per account, no desktop version
- Chats are not backed up and do not move to a new phone
- No camera images from Home Assistant
- The Home Assistant add-on needs Home Assistant OS or Supervised
- Notifications use Google or Apple as a wake-up signal without content or sender
- Not a replacement for certified smoke alarms, alarm systems or emergency calls

## Price
- Free. A paid "Plus" for extras is planned; early users keep notes and password vault for free.

## Get it
- Android: https://play.google.com/store/apps/details?id=de.thalixcrypt.app
- iPhone: https://apps.apple.com/app/id6824839217
- Code: https://github.com/thalixcrypt/thalixcrypt

## Pages
- [Features](https://thalixcrypt.de/features)
- [Home Assistant](https://thalixcrypt.de/home)
- [AI agents](https://thalixcrypt.de/ai-agent)
- [Help](https://thalixcrypt.de/help)
- [Philosophy](https://thalixcrypt.de/philosophy)
`;
route('GET', /^\/llms\.txt$/, async (req, res) => {
  visitStats.recordRead('llms', req.headers);
  res.writeHead(200, {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'max-age=3600'});
  res.end(LLMS_TXT);
});
route('GET', /^\/hinter-der-tuer(?:\/.*)?$/, async (req, res) => {
  visitStats.recordTrap(req.headers);
  res.writeHead(200, {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow'});
  res.end("Hello, robot.\nYou ignored our robots.txt - that's okay,\nwe were curious who you are.\nWe wrote down your name. Nothing else.\nHave a nice day. <3 thalixcrypt\n");
});
route('GET', /^\/sitemap\.xml$/, async (req, res) => {
  let slugs = {de: [], en: []};
  try {
    slugs = JSON.parse(fs.readFileSync(path.join(__dirname, 'web', 'pages', 'slugs.json'), 'utf8'));
  } catch {}
  // je Sprache die feste Adresse (09.12.: ohne ?lang, wenn die Adresse die Sprache schon festlegt – wie im canonical der Seiten)
  const pairs = [['/', '/'], ['/testen', '/test'], ['/funktionen', '/features'], ['/philosophie', '/philosophy'], ['/projekt', '/project'], ['/hilfe', '/help'], ['/konto-loeschen', '/delete-account'], ['/home', '/home'], ['/docker', '/docker'], ['/zuhause', '/home/setup'], ['/ki-agent', '/ai-agent'], ...slugs.de.map((x, i) => ['/funktionen/' + x, '/features/' + slugs.en[i]])];
  const paths = [...pairs.flatMap(([de, en]) => (de === en ? [de + '?lang=de', en + '?lang=en'] : [de, en])), '/datenschutz', '/impressum', '/nutzungsbedingungen'];
  const body = paths.map(p => `  <url><loc>https://thalixcrypt.de${p}</loc></url>`).join('\n');
  res.writeHead(200, {'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'max-age=3600'});
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
});

// Test-Seite (0.21.0, User 23.10.): /testen und /test – Anleitung iPhone/Android, erst nach Zustimmung
route('GET', /^\/(testen|test)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'testen'), 'testen'));
// Freie Test-Plätze (User 23.10.: 200 insgesamt, gezählt werden echte Konten; gelöschtes Konto = Platz wieder frei)
const TEST_SLOTS = Number(process.env.CIPHER_TEST_SLOTS) || 200;
route('GET', /^\/api\/test\/slots$/, async (req, res) => {
  const used = Object.keys(db.users).length;
  res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify({total: TEST_SLOTS, free: Math.max(0, TEST_SLOTS - used)}));
});

// Unsere Philosophie (19.10.): /philosophie und /philosophy zeigen dieselbe Seite in der gewählten Sprache
route('GET', /^\/(philosophie|philosophy)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'philosophie'), 'philosophie'));
// Das Projekt (0.37.1, 23.11.): /projekt und /project – Entstehung, Zeitleiste, alle Funktionen
route('GET', /^\/(projekt|project)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'projekt'), 'projekt'));
// Hilfe (0.37.4, 24.11.): /hilfe und /help – „Was tun, wenn …“, Fragen per #kennung direkt aufklappbar (App verlinkt darauf)
route('GET', /^\/(hilfe|help)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'hilfe'), 'hilfe'));
// Einzelne Bildanleitung (0.37.9, 02.12.): /hilfe/zuhause, /help/zuhause … – erst Bilder, dann „Kurz erklärt“ (Hilfe-Knöpfe in der App)
route('GET', /^\/(hilfe|help)\/([a-z]+)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'hilfe'), 'hilfe-' + m[2]));
// Konto löschen (27.10., Pflicht-Link für Google Play)
route('GET', /^\/(konto-loeschen|delete-account)\/?$/, async (req, res, m, url) => sendPage(res, pathLang(req, url, m[1] === 'konto-loeschen'), 'konto-loeschen'));
// Erklärseiten: /funktionen/… und /features/… zeigen dieselbe Seite in der gewählten Sprache (Seitennamen aus web/pages/slugs.json)
route('GET', /^\/(funktionen|features)(?:\/([a-z-]+))?\/?$/, async (req, res, m, url) => {
  const lang = pathLang(req, url, m[1] === 'funktionen');
  if (!m[2]) {
    return sendPage(res, lang, 'index');
  }
  let slugs = {de: [], en: []};
  try {
    slugs = JSON.parse(webFile(path.join('pages', 'slugs.json')) || '{}');
  } catch {}
  const i = Math.max((slugs.de || []).indexOf(m[2]), (slugs.en || []).indexOf(m[2]));
  if (i < 0) {
    return send(res, 404, {error: 'not_found'});
  }
  sendPage(res, lang, slugs[lang][i]);
});
// Vorlagen für Home Assistant (Blueprints, 24.11.): HA holt sie per „Blueprint importieren“ (my.home-assistant.io)
route('GET', /^\/blueprints\/(thalixcrypt-[a-z-]+)\.yaml$/, async (req, res, m) => {
  const f = webFile(path.join('blueprints', `${m[1]}.yaml`));
  if (!f) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': 'text/yaml; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*'});
  res.end(f);
});
// svg (30.11.): Bildanleitungen auf /hilfe (shots/h-<anleitung>-<n>.svg, erzeugt von tools/hilfe-bilder.py)
// mp4 (17.12.): Vorführvideo für Google Play (Erklärung Dienst im Vordergrund)
route('GET', /^\/shots\/([a-z0-9-]+)\.(jpg|png|svg|mp4)$/, async (req, res, m) => {
  const img = webFile(path.join('shots', `${m[1]}.${m[2]}`));
  if (!img) {
    return send(res, 404, {error: 'not_found'});
  }
  const type = {png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', mp4: 'video/mp4'}[m[2]];
  res.writeHead(200, {'Content-Type': type, 'Cache-Control': 'public, max-age=86400', ...(m[2] === 'svg' ? {'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"} : {})});
  res.end(img);
});
// --- Besucherzähler der Webseite (Server 0.13.0, User 15.10., gleich wie auf anderen eigenen Seiten): auf der Platte liegt NUR
// die Gesamtzahl (data/visits.json). Ein Besucher zählt 1× am Tag: Prüfwert aus IP + täglichem Zufallswert, nur im
// Arbeitsspeicher, um Mitternacht verworfen. Keine Cookies, nichts im Browser, keine IP-Adressen gespeichert.
const VISITS_FILE = path.join(DATA_DIR, 'visits.json');
let visits = 0;
try {
  visits = Number(JSON.parse(fs.readFileSync(VISITS_FILE, 'utf8')).count) || 0;
} catch {}
const visitDay = {day: '', salt: crypto.randomBytes(32), seen: new Set()};
let visitsDirty = false;
setInterval(() => {
  if (visitsDirty) {
    visitsDirty = false;
    fs.writeFile(VISITS_FILE + '.tmp', JSON.stringify({count: visits}), e => !e && fs.rename(VISITS_FILE + '.tmp', VISITS_FILE, () => {}));
  }
}, 5000).unref();
// 0.39.0 (User 12.12.): beim ersten Besuch am Tag zusätzlich Herkunft/Einstiegsseite/Sprache/Gerät als Tageszähler
// (visitstats.js, data/visitstats.json). Auswertung GET /api/visit-stats nur mit CIPHER_STATS_TOKEN, den Caddy hinter
// geheimer Adresse + Passwort mitschickt.
const visitStats = createVisitStats(path.join(DATA_DIR, 'visitstats.json'));
const STATS_TOKEN = process.env.CIPHER_STATS_TOKEN || '';
route('GET', /^\/api\/visit-stats$/, async (req, res) => {
  const t = String(req.headers['x-stats-token'] || '');
  if (!STATS_TOKEN || t.length !== STATS_TOKEN.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(STATS_TOKEN))) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow'});
  res.end(visitStats.page(visits));
});
route('POST', /^\/api\/visit$/, async (req, res) => {
  const body = await readJson(req, 2000).catch(() => ({}));
  const today = new Date().toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'}); // deutsche Zeit (13.12.)
  if (visitDay.day !== today) {
    visitDay.day = today;
    visitDay.salt = crypto.randomBytes(32);
    visitDay.seen = new Set();
  }
  // 18.12.: Programme zählen nicht als Besucher (getrennt in visitstats)
  const bot = botOf(req.headers['user-agent'], req.headers['accept-language'], body && body.b);
  const ip = clientIp(req);
  const h = crypto.createHmac('sha256', visitDay.salt).update(ip).digest('base64');
  if (bot) visitStats.recordBot(bot, req.headers);
  else if (!visitDay.seen.has(h) && visitDay.seen.size < 200000) {
    visitDay.seen.add(h);
    visits++;
    visitsDirty = true;
    visitStats.record(body && typeof body === 'object' ? body : {}, req.headers);
  }
  res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify({count: visits}));
});
// --- Problem melden (0.16.0): kurzer Text + auf Wunsch App-/Android-Version und Handy-Modell. Keine Chat-Inhalte.
// Liegt in data/feedback.json und wird nach 90 Tagen gelöscht.
const FEEDBACK_FILE = path.join(DATA_DIR, 'feedback.json');
route('POST', /^\/api\/feedback$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 4000) : '';
  if (!text) {
    return send(res, 400, {error: 'text_missing'});
  }
  if (limited('feedback:' + me, 10, 86400000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  // nur diese Angaben, jeweils kurz (App-Version, Android-Version, Handy-Modell, Sprache)
  const info = {};
  for (const k of ['app', 'os', 'model', 'lang']) {
    if (b.info && (typeof b.info[k] === 'string' || typeof b.info[k] === 'number')) {
      info[k] = String(b.info[k]).slice(0, 60);
    }
  }
  let list = [];
  try {
    list = JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8'));
  } catch {}
  const keep = Date.now() - 90 * 86400000;
  list = list.filter(f => f.at > keep).slice(-999);
  list.push({at: Date.now(), from: shownName(me), text, ...(Object.keys(info).length ? {info} : {})});
  fs.writeFileSync(FEEDBACK_FILE + '.tmp', JSON.stringify(list, null, 1), {mode: 0o600});
  fs.renameSync(FEEDBACK_FILE + '.tmp', FEEDBACK_FILE);
  console.log(`[${new Date().toISOString()}] neue Problem-Meldung (${list.length} gesamt)`);
  send(res, 201, {ok: true});
});
// --- Nutzer melden (0.37.0, für App-Store-Prüfung 1.2): Grund + auf ausdrücklichen Wunsch die letzten 5 Nachrichten
// des Gemeldeten (sonst keine Inhalte – E2E). Liegt in data/reports.json (180 Tage), Betreiber bekommt einen Weckruf.
const REPORTS_FILE = path.join(DATA_DIR, 'reports.json');
const WELCOME = nameKey(process.env.CIPHER_WELCOME ?? (SELFHOST ? '' : 'support')); // neue Konten sind gleich mit diesem Konto verbunden (leer = aus, eigener Server: aus)
// 0.40.6 (27.12., eigenes Melde-Konto): laute Warn-Meldung nur von diesen Konten (eigener Melde-Bot)
const TRAP_FROM = new Set((process.env.CIPHER_TRAP_FROM || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
const REPORT_TO = (process.env.CIPHER_REPORT_TO || '').split(',').map(s => s.trim()).filter(Boolean);
const REPORT_REASONS = ['spam', 'abuse', 'content', 'other'];
route('POST', /^\/api\/report$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (limited('lookup:' + me, 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const who = typeof b.user === 'string' ? nameKey(b.user) : '';
  if (!who || who === me || !db.users[who]) {
    return send(res, 400, {error: 'user_unknown'});
  }
  if (!REPORT_REASONS.includes(b.reason)) {
    return send(res, 400, {error: 'reason_missing'});
  }
  if (limited('report:' + me, 20, 86400000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const msgs = Array.isArray(b.msgs)
    ? b.msgs
        .slice(0, 5)
        .filter(m => m && typeof m.text === 'string')
        .map(m => ({at: Number(m.at) || 0, text: m.text.slice(0, 1000)}))
    : [];
  let list = [];
  try {
    list = JSON.parse(fs.readFileSync(REPORTS_FILE, 'utf8'));
  } catch {}
  const keep = Date.now() - 180 * 86400000;
  list = list.filter(r => r.at > keep).slice(-999);
  list.push({
    at: Date.now(),
    from: shownName(me),
    user: shownName(who),
    reason: b.reason,
    ...(typeof b.note === 'string' && b.note.trim() ? {note: b.note.trim().slice(0, 500)} : {}),
    ...(b.group ? {group: true} : {}),
    ...(b.blocked ? {blocked: true} : {}),
    ...(msgs.length ? {msgs} : {}),
  });
  fs.writeFileSync(REPORTS_FILE + '.tmp', JSON.stringify(list, null, 1), {mode: 0o600});
  fs.renameSync(REPORTS_FILE + '.tmp', REPORTS_FILE);
  console.log(`[${new Date().toISOString()}] neue Nutzer-Meldung (${list.length} gesamt)`);
  if (push.enabled()) {
    for (const op of REPORT_TO) {
      pushText(nameKey(op), 'report', {
        de: 'Neue Meldung eines Nutzers – bitte innerhalb von 24 Stunden ansehen.',
        en: 'New user report – please review within 24 hours.',
        uk: 'Нова скарга користувача – переглянь протягом 24 годин.',
      });
    }
  }
  send(res, 201, {ok: true});
});
// Quelltext (AGPL §13): Adresse des Repositorys per CIPHER_SOURCE_URL – /source leitet dorthin, health nennt sie.
const SOURCE_URL = /^https:\/\/\S+$/.test(process.env.CIPHER_SOURCE_URL || '') ? process.env.CIPHER_SOURCE_URL : '';
route('GET', /^\/source\/?$/, async (req, res) => {
  if (!SOURCE_URL) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(302, {Location: SOURCE_URL, 'Cache-Control': 'no-store'});
  res.end();
});
// --- Amtliche Warnungen (0.40.0): Liste aller gültigen NINA-Warnungen, für alle gleich (die App filtert nach ihren Kreisen).
// Neue Warnungen gehen als Thema über Google an die Handys, die den Kreis abonniert haben. Eigener Server und Tests/Test-Server (eigener Datenordner): aus, CIPHER_NINA=1 schaltet ein.
const NINA_ON = process.env.CIPHER_NINA ? process.env.CIPHER_NINA === '1' : !SELFHOST && !process.env.CIPHER_DATA_DIR;
const nina = NINA_ON
  ? createNina({
      dataDir: DATA_DIR,
      kreise: JSON.parse(fs.readFileSync(path.join(__dirname, 'nina-kreise.json'), 'utf8')),
      sendTopic: push.sendTopic,
      log: m => console.log(m),
    })
  : null;
route('GET', /^\/api\/nina$/, async (req, res) => (nina ? nina.handle(req, res) : send(res, 404, {error: 'not_found'})));
route('GET', /^\/api\/health$/, async (req, res) =>
  send(res, 200, {ok: true, version: VERSION, ...(SOURCE_URL ? {source: SOURCE_URL} : {}), ...(SELFHOST ? {selfhost: true, push: RELAY_URL ? 'relay' : 'off', signup: SIGNUP} : {})}),
);

// --- Anrufe (0.10.0): Zugangsdaten für den Vermittlungs-Server, gültig 6 Stunden (TURN-REST-Verfahren)
// Nur für angemeldete Nutzer. Der Vermittlungs-Server leitet nur verschlüsselte Gesprächsdaten weiter.
route('GET', /^\/api\/turn$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  let secret = '';
  try {
    secret = TURN_SECRET_FILE ? fs.readFileSync(TURN_SECRET_FILE, 'utf8').trim() : '';
  } catch {
    secret = '';
  }
  if (!secret || !TURN_HOST) {
    return send(res, 200, {iceServers: []}); // kein Vermittlungs-Server (z.B. auf dem Mac) → nur im selben WLAN
  }
  const username = `${Math.floor(Date.now() / 1000) + 6 * 3600}:${crypto.randomBytes(6).toString('hex')}`; // ohne Usernamen
  const credential = crypto.createHmac('sha1', secret).update(username).digest('base64');
  send(res, 200, {
    iceServers: [
      {urls: [`stun:${TURN_HOST}:3478`]},
      {urls: [`turn:${TURN_HOST}:3478?transport=udp`, `turn:${TURN_HOST}:3478?transport=tcp`], username, credential},
    ],
  });
});

// --- Nutzer-Zähler (0.7.1): nur die Anzahl aller Konten, keine Namen
// Test-Konten (Benutzername beginnt mit „Probe_“) zählen nicht mit (20.10., User-Wunsch)
const isTestAccount = key => key.startsWith('probe_');
// 0.38.5 (User 05.12.): zusätzlich `humans` = nur Menschen (Zuhause-Konten, Bots aus data/bots.json und Konten mit
// Zuhause-Wächter zählen nicht). Liste wird höchstens 1× pro Minute neu gelesen.
let botList = {at: 0, set: new Set()};
function botNames() {
  if (Date.now() - botList.at > 60_000) {
    let a = [];
    try {
      a = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'bots.json'), 'utf8'));
    } catch {}
    botList = {at: Date.now(), set: new Set(Array.isArray(a) ? a.map(x => String(x).toLowerCase()) : [])};
  }
  return botList.set;
}
const isHomeAccount = key => !!db.users[key].home || HOME_SUFFIX.test(key) || !!db.watch[key];
const isHuman = key => !isTestAccount(key) && !isHomeAccount(key) && !botNames().has(key);
// 0.40.4 (User 23.12.): Aufteilung für die Statistik-Übersicht – jedes Konto zählt genau einmal (Test vor Zuhause vor Bot)
function userCounts() {
  const all = Object.keys(db.users);
  const test = all.filter(isTestAccount);
  const home = all.filter(k => !isTestAccount(k) && isHomeAccount(k));
  const bot = all.filter(k => !isTestAccount(k) && !isHomeAccount(k) && botNames().has(k));
  return {users: all.length - test.length, humans: all.length - test.length - home.length - bot.length, all: all.length, test: test.length, home: home.length, bot: bot.length};
}
route('GET', /^\/api\/stats\/users$/, async (req, res) => {
  send(res, 200, userCounts());
});

// --- App-Updates: Welche Version ist die neueste?
route('GET', /^\/api\/app\/latest$/, async (req, res) => {
  const info = publicApp(); // ältere Apps zeigen ihren Hinweis nur für angekündigte Versionen
  const l = latestApp();
  if (!info || !l) {
    return send(res, 404, {error: 'no_update'});
  }
  send(res, 200, {...info, latest: {build: l.build, version: l.version, notes: l.notes}});
});

// --- App-Datei herunterladen
// Seit 13.10. (User: „Download im Internet deaktivieren, nur coming soon“): öffentlich nur die Coming-soon-Seite.
// Die App-Datei bleibt NUR unter /download/cipher.apk erreichbar – diese Adresse nutzt der Update-Hinweis in der App
// (ohne sie könnten bestehende Nutzer nicht mehr aktualisieren). Mit CIPHER_PUBLIC_DOWNLOAD=1 wieder öffentlich.
const PUBLIC_DOWNLOAD = process.env.CIPHER_PUBLIC_DOWNLOAD === '1';
route('GET', /^\/download\/(thalixcrypt|orbicrypt|cipher)\.apk$/, async (req, res, m) => {
  if (!PUBLIC_DOWNLOAD && m[1] !== 'cipher') {
    return send(res, 404, {error: 'not_found'});
  }
  const info = latestApp();
  if (!info) {
    return send(res, 404, {error: 'no_update'});
  }
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': info.size,
    'Content-Disposition': `attachment; filename="thalixcrypt-${info.version.replace(/[^0-9A-Za-z.-]/g, '')}.apk"`,
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(path.join(UPDATES_DIR, 'cipher.apk')).pipe(res);
});

// --- Alte geheime Early-Tester-Seite (0.16.0) – seit 0.37.6 abgeschaltet (25.11., User: keine Testphase mehr):
// wer den alten Link noch hat, landet auf der Download-Seite
const TESTER_PATH = (process.env.CIPHER_TESTER_PATH || '').trim();
if (/^[A-Za-z0-9_-]{12,80}$/.test(TESTER_PATH)) {
  route('GET', new RegExp('^/download/' + TESTER_PATH + '/?$'), async (req, res, m, url) => {
    res.writeHead(301, {Location: pickLang(req, url) === 'en' ? '/test' : '/testen', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
    res.end();
  });
}

// --- Kleine Download-Seite fürs Handy (für neue Tester) – derzeit „coming soon“
route('GET', /^\/download\/?$/, async (req, res) => {
  if (!PUBLIC_DOWNLOAD) {
    res.writeHead(302, {Location: '/'}); // solange kein öffentlicher Download: zur Startseite
    return res.end();
  }
  const info = latestApp();
  const body = info
    ? `<p class="v">Version ${escapeHtml(info.version)} · ${(info.size / 1048576).toFixed(1)} MB</p>
       ${info.notes ? `<p class="n">${escapeHtml(info.notes)}</p>` : ''}
       <div class="e"><b>Früh dabei = dauerhaft gratis</b>Notizen und Passwort-Tresor werden später kostenpflichtig. Wer jetzt einsteigt, behält sie dauerhaft kostenlos.</div>
       <a class="btn" href="/download/thalixcrypt.apk">App herunterladen</a>
       <p class="h">Nach dem Download auf die Datei tippen und installieren. Android fragt einmal, ob du Apps aus dieser Quelle erlauben willst.</p>`
    : '<p class="n">Gerade ist keine Version bereitgestellt.</p>';
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>thalixcrypt – Testversion</title><style>
body{margin:0;background:#0E0E0C;color:#F0F3EC;font-family:system-ui,sans-serif;padding:40px 22px}
h1{font-size:34px;margin:0 0 2px}.s{color:#BDFC4D;font-weight:700;margin:0 0 18px}h1 i{display:inline-block;width:12px;height:12px;background:#BDFC4D;border-radius:3px;margin-right:10px}
.v{color:#9A9D96;margin:0 0 18px}.n{color:#C7CAC1;line-height:1.5}.h{color:#9A9D96;font-size:14px;line-height:1.5;margin-top:22px}
.btn{display:block;text-align:center;background:#BDFC4D;color:#0E0E0C;font-weight:800;font-size:18px;padding:18px;border-radius:18px;text-decoration:none;margin-top:22px}
a.l{color:#9A9D96}.f{margin-top:36px;font-size:14px}
.e{border:1px solid #BDFC4D66;background:#161C0E;border-radius:14px;padding:14px;margin-top:22px;color:#D6D8D0;line-height:1.45;font-size:15px}.e b{display:block;color:#BDFC4D;font-size:17px;margin-bottom:4px}
</style></head><body><h1><i></i>thalixcrypt</h1><p class="s">deine Daten gehören dir!</p><p class="v">Testversion für Android</p>${body}
<p class="f"><a class="l" href="/datenschutz">Datenschutz</a> · <a class="l" href="/impressum">Impressum</a></p></body></html>`);
});

// --- Datenschutzerklärung + Impressum (0.7.2) – gleicher Text wie in der App (legal/rechtliches.json)
function legalPage(kind) {
  const legal = JSON.parse(fs.readFileSync(path.join(__dirname, 'legal', 'rechtliches.json'), 'utf8'));
  const title = kind === 'datenschutz' ? 'Datenschutzerklärung' : kind === 'nutzung' ? 'Nutzungsbedingungen' : 'Impressum';
  const line = l => {
    const t = escapeHtml(l).replace(/https:\/\/[^\s<]+/g, u => `<a href="${u}">${u}</a>`);
    return l.startsWith('• ') ? `<li>${t.slice(2)}</li>` : `<p>${t}</p>`;
  };
  const sections = legal[kind]
    .map(sec => `${sec.title ? `<h2>${escapeHtml(sec.title)}</h2>` : ''}${sec.lines.map(line).join('')}`)
    .join('')
    .replace(/(<li>.*?<\/li>)+/g, m => `<ul>${m}</ul>`);
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>thalixcrypt – ${title}</title>
<link rel="canonical" href="https://thalixcrypt.de/${kind === 'nutzung' ? 'nutzungsbedingungen' : kind}"><style>
body{margin:0;background:#0E0E0C;color:#C7CAC1;font-family:system-ui,sans-serif;padding:32px 22px;line-height:1.55;max-width:720px}
h1{color:#F0F3EC;font-size:28px;margin:0 0 4px}h2{color:#F0F3EC;font-size:17px;margin:26px 0 6px}p{margin:0 0 8px}
ul{padding-left:20px;margin:0 0 8px}li{margin-bottom:6px}a{color:#BDFC4D;word-break:break-all}.s{color:#9A9D96;font-size:14px}
</style></head><body><h1>${title}</h1><p class="s">thalixcrypt · Stand ${escapeHtml(legal.stand)}</p>${sections}
<p class="s" style="margin-top:30px"><a href="/">Zurück</a> · <a href="/nutzungsbedingungen">Nutzungsbedingungen</a> · <a href="/datenschutz">Datenschutz</a> · <a href="/impressum">Impressum</a></p></body></html>`;
}
route('GET', /^\/(datenschutz|impressum|nutzungsbedingungen|terms)\/?$/, async (req, res, m) => {
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
  res.end(legalPage(m[1] === 'nutzungsbedingungen' || m[1] === 'terms' ? 'nutzung' : m[1]));
});

// --- Ist der Name frei?
route('GET', /^\/api\/username\/([^/]+)$/, async (req, res, m) => {
  if (limited('uname:' + ipKey(req), 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'}); // 0.33.0: nicht massenhaft Namen abklappern
  }
  const problem = nameProblem(safeDecode(m[1]));
  send(res, 200, problem ? {available: false, reason: problem} : {available: true});
});

// --- Konto anlegen
// Bremse für neue Konten (0.16.0): pro Anschluss höchstens 5 je Stunde und 15 je Tag, insgesamt 300 je Stunde.
// Die IP-Adresse wird nie gespeichert – nur ein Prüfwert mit täglich neuem Zufall, im Arbeitsspeicher.
const regSalt = {day: '', salt: crypto.randomBytes(32)};
// 0.38.2 (Sicherheitsprüfung 03.12.): X-Forwarded-For zählt nur, wenn die Anfrage vom eigenen Rechner kommt (Caddy davor
// überschreibt die Kopfzeile mit der echten Adresse). Beim eigenen Server im Add-on hängt server.js direkt im Netz –
// dort konnte jeder mit einer erfundenen Kopfzeile alle Bremsen umgehen. IPv6 zählt pro /64 (so viele Adressen hat jeder).
const isLoopback = a => /^(::ffff:)?127\.|^::1$/.test(a || '');
function clientIp(req) {
  const peer = req.socket.remoteAddress || '';
  const xff = String(req.headers['x-forwarded-for'] || '');
  const ip = (isLoopback(peer) && xff ? xff.split(',').pop().trim() : peer).replace(/^::ffff:/, '');
  if (ip.includes(':')) {
    const parts = ip.split('%')[0].split('::');
    const head = parts[0] ? parts[0].split(':') : [];
    const tail = parts.length > 1 && parts[1] ? parts[1].split(':') : [];
    const full = [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
    return full.slice(0, 4).map(x => x.toLowerCase().replace(/^0+(?=.)/, '')).join(':') + '::/64';
  }
  return ip;
}
// Anfrage kommt vom eigenen Rechner ohne Weiterleitung (Selbsttests, Add-ons im selben Home Assistant)
const isLocalReq = req => !req.headers['x-forwarded-for'] && isLoopback(req.socket.remoteAddress);
// Größeres Netz hinter einer Adresse (0.40.13): IPv6 /48, IPv4 /24 – ein Anschluss hat oft viele /64-Netze
const netOf = ip => (ip.includes(':') ? ip.split(':').slice(0, 3).join(':') + '::/48' : ip.split('.').slice(0, 3).join('.') + '.0/24');
const netKey = req => dayHash('net:' + netOf(clientIp(req)));
const ipKey = req => dayHash(clientIp(req));
function dayHash(text) {
  const day = new Date().toISOString().slice(0, 10);
  if (regSalt.day !== day) {
    regSalt.day = day;
    regSalt.salt = crypto.randomBytes(32);
  }
  return crypto.createHmac('sha256', regSalt.salt).update(text).digest('base64').slice(0, 22);
}
route('POST', /^\/api\/register$/, async (req, res) => {
  const ipk = ipKey(req);
  const local = isLocalReq(req); // Selbsttests am Mac
  if (!local && (limited('reg:' + ipk, 5, 3600000) || limited('regday:' + ipk, 15, 86400000) || limited('regnet:' + netKey(req), 60, 3600000))) {
    req.resume();
    return send(res, 429, {error: 'too_many_requests'});
  }
  const b = await readJson(req);
  const username = nameKey(b.username);
  const shown = displayName(b.username);
  // 0.35.0: Zuhause-Konto aus einer Kopplung – Name kommt vom Server (claim), nicht vom Add-on
  const pair = b.pair && typeof b.pair.code === 'string' ? db.pairs[b.pair.code] : null;
  const paired = !!(pair && pair.owner && pair.name === username && pair.exp > Date.now() && typeof b.pair.secret === 'string' && sha256(b.pair.secret) === pair.sec);
  if (b.pair && !paired) {
    return send(res, 403, {error: 'pair_invalid'});
  }
  // 0.38.0: eigener Server mit „Neue Konten erlauben: aus“ – das erste Konto und das Zuhause-Add-on gehen immer
  if (!paired && !SIGNUP && Object.keys(db.users).length > 0) {
    return send(res, 403, {error: 'signup_closed'});
  }
  const problem = paired ? (db.users[username] ? 'taken' : null) : nameProblem(b.username);
  if (problem) {
    return send(res, problem === 'taken' ? 409 : 400, {error: problem === 'taken' ? 'name_taken' : 'name_invalid'});
  }
  if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 200) {
    return send(res, 400, {error: 'password_invalid'});
  }
  // seit 0.7.2 keine E-Mail mehr (wird ignoriert) – der Rettungsschlüssel (12 Wörter) ist Pflicht
  const phrase = normalizePhrase(b.recoveryPhrase);
  if (phrase.split(' ').length !== 12) {
    return send(res, 400, {error: 'recovery_required'});
  }
  // 0.40.15 (Prüfung 31.12.): Gesamtgrenze erst nach gültiger Eingabe und nie für Kopplungen – vorher konnte ein einzelner
  // Anschluss mit 300 leeren Anfragen das Anlegen neuer Konten für alle sperren. Dafür je Netz eine Bremse (oben).
  if (!local && !paired && limited('reg:all', 1000, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const user = {
    display: shown,
    created: today(),
    pw: await makeSecretHash(b.password),
    recovery: await makeSecretHash(phrase),
  };
  // zwischen Prüfung und Speichern könnte jemand schneller gewesen sein
  if (db.users[username]) {
    return send(res, 409, {error: 'name_taken'});
  }
  if (paired) {
    user.home = pair.owner; // Zuhause dieses Besitzers
    delete db.pairs[b.pair.code];
  }
  db.users[username] = user;
  if (paired && db.users[user.home]) {
    linkContacts(user.home, username); // Besitzer hat in der App selbst „Verbinden“ getippt → gleich Kontakte
  }
  // 0.38.1 (User 03.12.): jedes neue Konto ist gleich mit dem Support verbunden – dessen Begrüßung steht dann schon im Chat.
  // Nicht für Zuhause-Konten; gibt es das Konto WELCOME nicht (z. B. eigener Server), passiert nichts. Chat löschen = Kontakt weg.
  if (!paired && WELCOME && db.users[WELCOME] && username !== WELCOME && !/_(zuhause|home)$/.test(username)) {
    linkContacts(WELCOME, username);
  }
  const token = newSession(username);
  saveDb();
  console.log(`[${new Date().toISOString()}] neues Konto angelegt (gesamt: ${Object.keys(db.users).length})`);
  send(res, 201, {token, username: shown});
  // 0.40.7: Nachricht „Neues Konto“ an den Betreiber (nicht bei Selbsttests am eigenen Rechner)
  if (!local) {
    const kind = isTestAccount(username) ? 'Test' : isHomeAccount(username) ? 'Zuhause (Home Assistant)' : botNames().has(username) ? 'Bot' : 'Mensch';
    signupNote.notifySignup({kind, ip: clientIp(req), headers: req.headers, counts: userCounts()});
  }
});

// --- Home Assistant verbinden (0.35.0, User 18.11.: „alles am Handy, nichts eintippen“)
// 1. Add-on (noch ohne Konto) holt einen Code + Geheimnis   POST /api/pair
// 2. Besitzer tippt in Home Assistant auf den Link → App      POST /api/pair/claim {code, lang}   → Name des Zuhauses
// 3. Add-on fragt nach (mit Geheimnis)                        POST /api/pair/status {code, secret} → {owner, name}
// 4. Add-on legt das Konto an: /api/register mit pair {code, secret} → Besitzer + Zuhause sind sofort Kontakte
const PAIR_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O/1/I – zum Abtippen
function pairCodeOk(c) {
  return typeof c === 'string' && /^[A-Z2-9]{6}$/.test(c);
}
route('POST', /^\/api\/pair$/, async (req, res) => {
  const ipk = ipKey(req);
  const local = isLocalReq(req);
  req.resume();
  if (!local && (limited('pair:' + ipk, 12, 3600000) || limited('pairnet:' + netKey(req), 60, 3600000))) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  let code = '';
  do {
    code = [...crypto.randomBytes(6)].map(x => PAIR_ABC[x % 32]).join('');
  } while (db.pairs[code]);
  const secret = crypto.randomBytes(24).toString('base64url');
  db.pairs[code] = {sec: sha256(secret), exp: Date.now() + PAIR_MIN * 60000, owner: null, name: null};
  saveDb();
  send(res, 201, {code, secret, minutes: PAIR_MIN});
});
route('POST', /^\/api\/pair\/claim$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (limited('pairclaim:' + me, 10, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const p = pairCodeOk(code) ? db.pairs[code] : null;
  if (!p || p.exp < Date.now()) {
    return send(res, 404, {error: 'pair_unknown'});
  }
  if (p.owner && p.owner !== me) {
    return send(res, 409, {error: 'pair_taken'});
  }
  if (!p.owner) {
    const base = me.slice(0, 20) + (b.lang === 'de' ? '_zuhause' : '_home');
    let name = base;
    const reserved = n => db.users[n] || Object.values(db.pairs).some(x => x.name === n && x.exp > Date.now());
    for (let i = 2; reserved(name) && i < 100; i++) {
      name = base + i;
    }
    if (reserved(name)) {
      return send(res, 409, {error: 'name_taken'});
    }
    p.owner = me;
    p.name = name;
    p.exp = Date.now() + PAIR_MIN * 60000; // ab jetzt hat das Add-on Zeit, das Konto anzulegen
    saveDb();
  }
  send(res, 200, {name: p.name});
});
route('POST', /^\/api\/pair\/status$/, async (req, res) => {
  const b = await readJson(req);
  const p = pairCodeOk(b.code) ? db.pairs[b.code] : null;
  if (!p || typeof b.secret !== 'string' || sha256(b.secret) !== p.sec) {
    return send(res, 404, {error: 'pair_unknown'});
  }
  if (p.exp < Date.now()) {
    return send(res, 410, {error: 'pair_expired'});
  }
  send(res, 200, p.owner ? {owner: shownName(p.owner), name: p.name} : {waiting: true});
});

// --- Anmelden
const loginFails = new Map(); // Name -> {n, until}: Fehlversuche je Konto und Stunde, von allen Adressen zusammen
const knownLogins = new Map(); // Prüfwert(Name + Adresse) -> bis wann: hier hat sich der Besitzer schon angemeldet
const KNOWN_SALT = crypto.randomBytes(32);
route('POST', /^\/api\/login$/, async (req, res) => {
  const b = await readJson(req);
  const username = nameKey(b.username);
  // 0.33.0 (Sicherheitsprüfung): 5 Fehlversuche pro Name UND Anschluss (ein Fremder sperrt dich nicht mehr aus),
  // 50 pro Name und Stunde von überall, 30 Versuche pro Anschluss in 15 Min. (kein Durchprobieren vieler Namen)
  // 0.38.2 (Sicherheitsprüfung 03.12.): die Bremse pro Name griff vorher nur bei RICHTIGEM Passwort – Raten von vielen Adressen
  // lief unbegrenzt, und der Besitzer wurde dabei ausgesperrt. Jetzt: nach 20 Fehlversuchen je Stunde (egal woher) nur noch
  // ein Versuch alle 2 Minuten für dieses Konto – das bremst Raten auf ~30/Std., der Besitzer wartet schlimmstenfalls kurz.
  const ipk = ipKey(req);
  const key = 'login:' + username + ':' + ipk;
  if (tooMany(key) || limited('loginip:' + ipk, 30, 15 * 60000)) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  // Wer sich von dieser Adresse schon erfolgreich angemeldet hat, wird nicht gebremst (sonst könnte ein Angreifer den
  // einen Versuch alle 2 Minuten belegen und den Besitzer doch aussperren). Merker nur im Arbeitsspeicher.
  const known = crypto.createHmac('sha256', KNOWN_SALT).update(username + '\n' + clientIp(req)).digest('base64').slice(0, 22);
  const fails = loginFails.get(username);
  if (fails && fails.until > Date.now() && fails.n >= 20 && !(knownLogins.get(known) > Date.now()) && limited('loginslow:' + username, 1, 120000)) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  if (hashQueue.length >= 30) {
    return send(res, 503, {error: 'busy'}); // Flut von Anmeldeversuchen: lieber kurz ablehnen als alle warten lassen
  }
  const user = db.users[username];
  const ok = await checkSecretHash(String(b.password || ''), user ? user.pw : DUMMY_HASH);
  if (!user || !ok) {
    failed(key);
    const f = loginFails.get(username);
    if (!f || f.until < Date.now()) {
      if (loginFails.size > 100000) {
        loginFails.clear();
      }
      loginFails.set(username, {n: 1, until: Date.now() + 3600000});
    } else {
      f.n += 1;
    }
    return send(res, 401, {error: 'wrong_login'}); // absichtlich gleiche Meldung für Name und Passwort
  }
  attempts.delete(key);
  loginFails.delete(username);
  if (knownLogins.size > 200000) {
    knownLogins.clear();
  }
  knownLogins.set(known, Date.now() + 30 * 86400000);
  if (isOldHash(user.pw)) {
    user.pw = await makeSecretHash(String(b.password)); // auf die stärkere Stufe umstellen (0.33.0)
  }
  const token = newSession(username);
  saveDb();
  send(res, 200, {token, username: shownName(username)});
});

// --- Passwort vergessen: mit Rettungsschlüssel neues Passwort setzen
route('POST', /^\/api\/recover$/, async (req, res) => {
  const b = await readJson(req);
  const username = nameKey(b.username);
  const ipk = ipKey(req);
  // 0.40.5 (Prüfung 25.12.): Sperre nach Fehlversuchen nur für DIESE Adresse (vorher konnte jeder die Wiederherstellung
  // eines fremden Kontos blockieren), dazu Bremse je Anschluss + Netz und Grenze der Passwort-Warteschlange wie beim Login.
  // 0.40.13: keine Gesamtgrenze mehr – mit ein paar Adressen ließ sich „Passwort vergessen“ sonst für alle sperren
  const key = 'recover:' + username + ':' + ipk;
  if (tooMany(key) || (!isLocalReq(req) && (limited('recoverip:' + ipk, 10, 3600000) || limited('recovernet:' + netKey(req), 30, 3600000)))) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  if (hashQueue.length >= 30) {
    return send(res, 503, {error: 'busy'});
  }
  const user = db.users[username];
  const ok = await checkSecretHash(normalizePhrase(b.recoveryPhrase), user && user.recovery ? user.recovery : DUMMY_HASH);
  if (!user || !user.recovery || !ok) {
    failed(key);
    return send(res, 401, {error: 'wrong_recovery'});
  }
  if (typeof b.newPassword !== 'string' || b.newPassword.length < 8) {
    return send(res, 400, {error: 'password_invalid'});
  }
  user.pw = await makeSecretHash(b.newPassword);
  // alle alten Anmeldungen ungültig machen
  for (const [k, s] of Object.entries(db.sessions)) {
    if (s.u === username) {
      delete db.sessions[k];
    }
  }
  attempts.delete(key);
  const token = newSession(username);
  saveDb();
  send(res, 200, {token, username: shownName(username)});
});

// --- Wer bin ich?
route('GET', /^\/api\/me$/, async (req, res) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  const u = db.users[s.username];
  send(res, 200, {username: shownName(s.username), created: u.created, hasRecovery: !!u.recovery});
});

// --- Rettungsschlüssel nachträglich festlegen/erneuern (0.7.2: für alte Konten, die nur eine E-Mail hatten)
route('PUT', /^\/api\/recovery$/, async (req, res) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  const b = await readJson(req);
  const key = 'recovery:' + s.username;
  if (tooMany(key)) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  const u = db.users[s.username];
  if (typeof b.password !== 'string' || !(await checkSecretHash(b.password, u.pw))) {
    failed(key);
    return send(res, 401, {error: 'wrong_password'});
  }
  const phrase = normalizePhrase(b.recoveryPhrase);
  if (phrase.split(' ').length !== 12) {
    return send(res, 400, {error: 'recovery_required'});
  }
  attempts.delete(key);
  u.recovery = await makeSecretHash(phrase);
  saveDb();
  send(res, 200, {ok: true});
});

// --- Passwort ändern (0.18.0, User 20.10.): auf einem angemeldeten Handy. Andere Anmeldungen dieses Kontos werden beendet.
// 0.34.0 (Sicherheitsprüfung, User 17.11.): altes Passwort ODER Rettungsschlüssel (12 Wörter) ist Pflicht – vorher
// reichte eine gestohlene Anmeldung (die App fragte nur die PIN). Ältere Apps können ohne Update nicht mehr ändern.
route('PUT', /^\/api\/password$/, async (req, res) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  const b = await readJson(req);
  const key = 'pwold:' + s.username;
  if (tooMany(key)) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  const u = db.users[s.username];
  let ok = false;
  if (typeof b.oldPassword === 'string') {
    ok = await checkSecretHash(b.oldPassword, u.pw);
  } else if (typeof b.recoveryPhrase === 'string') {
    ok = !!u.recovery && (await checkSecretHash(normalizePhrase(b.recoveryPhrase), u.recovery));
  } else {
    return send(res, 400, {error: 'old_password_required'});
  }
  if (!ok) {
    failed(key);
    return send(res, 401, {error: typeof b.oldPassword === 'string' ? 'wrong_password' : 'wrong_recovery'});
  }
  attempts.delete(key);
  if (typeof b.newPassword !== 'string' || b.newPassword.length < 8 || b.newPassword.length > 200) {
    return send(res, 400, {error: 'password_invalid'});
  }
  if (limited('pwchange:' + s.username, 5, 86400000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  u.pw = await makeSecretHash(b.newPassword);
  for (const [k, x] of Object.entries(db.sessions)) {
    if (x.u === s.username && k !== s.key) {
      delete db.sessions[k];
    }
  }
  saveDb();
  send(res, 200, {ok: true});
});

// --- Abmelden
// --- Weckruf-Adresse dieses Handys (Firebase) – hängt an der Anmeldung, Abmelden löscht sie mit
route('PUT', /^\/api\/push$/, async (req, res) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  const b = await readJson(req);
  if (typeof b.token !== 'string' || !/^[A-Za-z0-9:_-]{20,4096}$/.test(b.token)) {
    return send(res, 400, {error: 'token_invalid'});
  }
  // Ein Handy = eine Anmeldung: dieselbe Adresse bei anderen (alten) Anmeldungen entfernen
  for (const x of Object.values(db.sessions)) {
    if (x.push === b.token) {
      delete x.push;
    }
  }
  db.sessions[s.key].push = b.token;
  if (Number.isInteger(b.build) && b.build > 0 && b.build < 1e6) {
    db.sessions[s.key].build = b.build; // App-Version dieses Handys (für den Update-Hinweis, 0.11.0)
  }
  // VoIP-Adresse des iPhones (0.32.0): für Anrufe über CallKit; fehlt sie (ältere App), bleibt es beim alten Weg
  if (typeof b.voip === 'string' && /^[0-9a-f]{64,200}$/.test(b.voip)) {
    for (const x of Object.values(db.sessions)) {
      if (x.voip === b.voip) {
        delete x.voip;
      }
    }
    db.sessions[s.key].voip = b.voip;
  } else {
    delete db.sessions[s.key].voip;
  }
  if (b.os === 'ios' || b.os === 'android') {
    db.sessions[s.key].os = b.os; // iPhone bekommt Anrufe als normale Benachrichtigung (0.19.0)
  }
  // Google-Play-Fassung (27.10.): Updates kommen über Google Play → kein eigener „Neue Version“-Hinweis
  if (b.store === 'play') {
    db.sessions[s.key].store = 'play';
  }
  if (b.lang === 'de' || b.lang === 'en' || b.lang === 'uk') {
    db.sessions[s.key].lang = b.lang; // Sprache der Hinweise (0.14.0)
  }
  saveDb();
  send(res, 200, {ok: true, enabled: push.enabled()});
});

// Stummschalten (0.20.0, User 23.10.): {empfänger: {absender | 'g:<gid>': bis (ms)}}. Nur Nachrichten-Weckrufe fallen weg,
// Anrufe klingeln weiter. Der Server kennt Personen + Gruppennummern ohnehin; geheim/offen erfährt er nie.
const MUTE_KEY = /^(g:[A-Za-z0-9_-]{16}|[a-z0-9._-]{1,64})$/;
function isMuted(to, key) {
  const until = db.mutes[to] && db.mutes[to][key];
  return !!until && until > Date.now();
}
route('PUT', /^\/api\/mutes$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (!b.mutes || typeof b.mutes !== 'object' || Array.isArray(b.mutes)) {
    return send(res, 400, {error: 'mutes_invalid'});
  }
  const now = Date.now();
  const next = {};
  for (const [k0, until] of Object.entries(b.mutes).slice(0, 1000)) {
    const k = k0.startsWith('g:') ? k0 : nameKey(k0);
    if (MUTE_KEY.test(k) && Number.isFinite(until) && until > now) {
      next[k] = Math.min(until, 8.64e15);
    }
  }
  if (Object.keys(next).length) {
    db.mutes[me] = next;
  } else {
    delete db.mutes[me];
  }
  saveDb();
  send(res, 200, {ok: true, count: Object.keys(next).length});
});

// Zahl am App-Symbol (0.27.0, User 29.10.): ungelesene Nachrichten, alle Bereiche. Die App meldet ihre Zahl (PUT /api/badge),
// der Server zählt bis zur nächsten Meldung jede neue Nachricht mit Weckruf dazu. Nur eine Zahl, kein Absender/Chat.
const BADGE_BUILD = 94;
function bumpBadge(u) {
  db.badge[u] = Math.min((db.badge[u] || 0) + 1, 9999);
  db.remind[u] = {at: Date.now(), n: 0}; // jede neue Nachricht startet die Erinnerung neu
}
route('PUT', /^\/api\/badge$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (!Number.isInteger(b.n) || b.n < 0 || b.n > 9999) {
    return send(res, 400, {error: 'n_invalid'});
  }
  if (limited('badge:' + me, 240, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  if (b.n) {
    db.badge[me] = b.n;
  } else {
    delete db.badge[me];
    delete db.remind[me];
  }
  saveDb();
  send(res, 200, {ok: true});
});

// Zuhause-Wächter (0.29.0, User 02.11., Entwurf docs/entwuerfe/zuhause-pihole.png): Ein Home-Assistant-Bot meldet
// (PUT /api/watch), wem Bescheid gegeben werden soll, wenn er sich nicht mehr meldet – nur eigene Kontakte. Holt er
// 15 Minuten keine Nachrichten ab (Strom/Internet/Home Assistant weg), bekommen sie einen Weckruf, ebenso wenn er wieder da ist.
// Der Server kennt nur „Bot X still seit …“, keinen Inhalt.
// 0.38.6 (User 05.12.: Ausfall erst nach 15 Min. war zu spät): nach 5 Min. dick „🚨 ZUHAUSE AUSGEFALLEN“, aber leise
// (normaler Hinweiston, kein Alarm-Kanal; iPhone zeitkritisch), Erinnerung nach 30 Min. und 2 Std., „wieder da“ ersetzt ihn
const WATCH_MS = 5 * 60 * 1000;
const WATCH_AGAIN = [30 * 60 * 1000, 2 * 60 * 60 * 1000]; // ab Ausfall-Beginn
const watchSeen = new Map(); // Bot → zuletzt abgeholt (nur im Speicher; nach Server-Neustart zählt der Start)
const serverStart = Date.now();
const WATCH_TEXT = {
  de: {down: m => `🚨 ZUHAUSE AUSGEFALLEN – meldet sich seit ${m} Minuten nicht. Strom, WLAN oder Home Assistant prüfen.`, up: m => `Dein Zuhause ist wieder erreichbar (war ${m} ${m === 1 ? 'Minute' : 'Minuten'} weg).`},
  en: {down: m => `🚨 HOME OFFLINE – no contact for ${m} minutes. Check power, Wi-Fi or Home Assistant.`, up: m => `Your home is reachable again (was gone for ${m} min).`},
  uk: {down: m => `🚨 ДІМ НЕ НА ЗВ’ЯЗКУ – уже ${m} хв. Перевір живлення, Wi-Fi або Home Assistant.`, up: m => `Твій дім знову на зв’язку (не було ${m} хв).`},
};
route('PUT', /^\/api\/watch$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  // 0.40.5 (Prüfung 25.12.): nur Zuhause-Konten dürfen Wächter sein – sonst konnte sich jeder Kontakt zum „Zuhause“
  // erklären (laute Alarme trotz Stumm, endlose „AUSGEFALLEN“-Meldungen). Alte Wächter ohne Kennzeichen bleiben.
  if (!db.users[me].home && !HOME_SUFFIX.test(me) && !db.watch[me]) {
    return send(res, 403, {error: 'not_home'});
  }
  const users = (Array.isArray(b.users) ? b.users : []).map(u => nameKey(String(u))).filter(u => db.users[u] && isContact(me, u)).slice(0, 10);
  if (users.length) {
    db.watch[me] = {users, down: db.watch[me]?.down || 0};
    watchSeen.set(me, Date.now());
  } else {
    delete db.watch[me];
  }
  saveDb();
  send(res, 200, {ok: true, users});
});
// 0.40.5: Zuhause-Meldungen höchstens 12 am Tag (ein flackerndes Zuhause darf nicht endlos wecken). 0.40.13: gezählt je
// Zuhause UND Empfänger und nur Ausfälle – vorher konnte ein fremdes Zuhause das Kontingent des eigenen aufbrauchen.
// „Wieder da“ kommt genau dann, wenn auch der Ausfall gemeldet wurde.
const homeMuted = new Set();
// Erinnerungen (again) können den Merker nicht setzen: der erste Hinweis kam ja an, also muss auch „wieder da“ kommen (0.40.15).
function pushHome(bot, username, texts, down, again = false) {
  const key = 'homepush:' + bot + '|' + username;
  if (down) {
    if (limited(key, 12, 86400000)) {
      if (!again) {
        homeMuted.add(key);
      }
      return;
    }
    if (!again) {
      homeMuted.delete(key);
    } else if (homeMuted.has(key)) {
      return; // schon der erste Hinweis blieb weg
    }
  } else if (homeMuted.delete(key)) {
    return;
  }
  pushText(username, 'home', texts, down);
}
function pushText(username, kind, texts, prominent = false) {
  const now = Date.now();
  for (const s of Object.values(db.sessions)) {
    if (s.u !== username || !s.push || s.exp < now) {
      continue;
    }
    const target = s.push;
    push
      .sendOne(target, kind, texts[s.lang === 'en' ? 'en' : s.lang === 'uk' ? 'uk' : 'de'], undefined, undefined, false, prominent)
      .then(r => {
        if (r === 'gone' && s.push === target) {
          delete s.push;
          saveDb();
        }
      })
      .catch(() => {});
  }
}
function checkWatch() {
  if (!push.enabled()) {
    return;
  }
  const now = Date.now();
  for (const [bot, w] of Object.entries(db.watch)) {
    if (!db.users[bot]) {
      delete db.watch[bot];
      saveDb();
      continue;
    }
    // nach Server-Neustart kein „wieder da“, solange der Bot sich nicht wirklich gemeldet hat (vorher: falsche Meldungen bei jedem Neustart)
    const heard = watchSeen.has(bot);
    const seen = watchSeen.get(bot) || serverStart;
    const users = w.users.filter(u => db.users[u] && isContact(bot, u));
    const downText = m => ({de: WATCH_TEXT.de.down(m), en: WATCH_TEXT.en.down(m), uk: WATCH_TEXT.uk.down(m)});
    if (!w.down && now - seen > WATCH_MS) {
      w.down = seen;
      w.n = 0;
      saveDb();
      users.forEach(u => pushHome(bot, u, downText(Math.round((now - seen) / 60000)), true));
      console.log(`[${new Date().toISOString()}] Zuhause-Wächter: Bot still`);
    } else if (w.down && Number.isInteger(w.n) && w.n < WATCH_AGAIN.length && now - seen >= 2 * 60 * 1000 && now - w.down > WATCH_AGAIN[w.n]) {
      // nur Ausfälle ab 0.38.6 (haben n) – alte, längst stille Bots bekommen keine Erinnerung
      w.n += 1;
      saveDb();
      users.forEach(u => pushHome(bot, u, downText(Math.round((now - w.down) / 60000)), true, true));
      console.log(`[${new Date().toISOString()}] Zuhause-Wächter: Bot weiter still (Erinnerung ${w.n})`);
    } else if (w.down && heard && now - seen < 2 * 60 * 1000) {
      const min = Math.max(1, Math.round((now - w.down) / 60000));
      w.down = 0;
      w.n = 0;
      saveDb();
      users.forEach(u => pushHome(bot, u, {de: WATCH_TEXT.de.up(min), en: WATCH_TEXT.en.up(min), uk: WATCH_TEXT.uk.up(min)}, false));
      console.log(`[${new Date().toISOString()}] Zuhause-Wächter: Bot wieder da`);
    }
  }
}
setInterval(checkWatch, 60 * 1000).unref();

// Erinnerung an Ungelesenes (0.36.0, Wunsch eines Android-Nutzers 21.11.: „Hinweis kommt nur einmal, dann vergessen“).
// User-Wahl: nach 1 Std. und nach 4 Std., leise, nachts (22–7 Uhr deutsche Zeit) keine – fällige kommt dann um 7 Uhr.
// Nur solange die App noch Ungelesenes meldet (db.badge) und nur an Apps, die den leisen Kanal kennen + die Zahl zurücksetzen.
const REMIND_BUILD = 133;
const REMIND_AFTER = [3600000, 4 * 3600000];
const REMIND_TEXT = {
  de: n => (n === 1 ? 'Du hast 1 ungelesene Nachricht' : `Du hast ${n} ungelesene Nachrichten`),
  en: n => (n === 1 ? 'You have 1 unread message' : `You have ${n} unread messages`),
  uk: n => `Непрочитаних повідомлень: ${n}`,
};
const BERLIN = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Berlin', hour: 'numeric', hourCycle: 'h23'});
const berlinHour = now => Number(BERLIN.formatToParts(now).find(p => p.type === 'hour').value);
function checkRemind(now = Date.now()) {
  const h = berlinHour(now);
  const night = h >= 22 || h < 7;
  for (const [u, r] of Object.entries(db.remind)) {
    const n = db.badge[u] || 0;
    if (!n || !db.users[u] || r.n >= REMIND_AFTER.length) {
      delete db.remind[u];
      continue;
    }
    if (night || now - r.at < REMIND_AFTER[r.n]) {
      continue;
    }
    // nachts verpasst → nur EINE Erinnerung am Morgen, nicht zwei hintereinander
    let step = r.n;
    while (step + 1 < REMIND_AFTER.length && now - r.at >= REMIND_AFTER[step + 1]) {
      step++;
    }
    r.n = step + 1;
    if (push.enabled()) {
      for (const s of Object.values(db.sessions)) {
        if (s.u !== u || !s.push || s.exp < now || !(s.build >= REMIND_BUILD)) {
          continue;
        }
        const target = s.push;
        push
          .sendOne(target, 'msg', REMIND_TEXT[s.lang === 'en' ? 'en' : s.lang === 'uk' ? 'uk' : 'de'](n), s.lang, n, true)
          .then(x => {
            if (x === 'gone' && s.push === target) {
              delete s.push;
              saveDb();
            }
          })
          .catch(() => {});
      }
    }
    saveDb();
  }
}
setInterval(checkRemind, 5 * 60 * 1000).unref();

// --- Weckruf-Weiterleitung für eigene Server (0.38.0): nur auf thalixcrypt.de (hat die Google/Apple-Schlüssel)
// Familien-Link ins Zuhause angenommen (0.40.12)
const JOINED_TEXT = {
  de: '🏠 Jemand möchte in dein Zuhause. Bitte öffne thalixcrypt und bestätige.',
  en: '🏠 Someone wants to join your home. Please open thalixcrypt and confirm.',
  uk: '🏠 Хтось хоче приєднатися до твого дому. Відкрий thalixcrypt і підтверди.',
};
const RELAY_TEXT = relay.textCheck([
  ...[1, 7].flatMap(n => Object.values(REMIND_TEXT).map(f => f(n))),
  ...Object.values(JOINED_TEXT),
  ...Object.values(WATCH_TEXT).flatMap(w => [w.down(5), w.down(30), w.down(120), w.up(1), w.up(7)]),
]);
const relayServing = () => !RELAY_URL && push.enabled();
route('POST', /^\/api\/relay\/register$/, async (req, res) => {
  req.resume();
  if (!relayServing()) {
    return send(res, 404, {error: 'not_found'});
  }
  const ipk = ipKey(req);
  if (limited('relreg:' + ipk, 5, 86400000) || limited('relreg:all', 200, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const r = relay.register(db);
  saveDb();
  console.log(`[${new Date().toISOString()}] eigener Server angemeldet (gesamt: ${Object.keys(db.relays).length})`);
  send(res, 201, r);
});
route('POST', /^\/api\/relay\/send$/, async (req, res) => {
  if (!relayServing()) {
    req.resume();
    return send(res, 404, {error: 'not_found'});
  }
  const id = relay.check(db, req.headers.authorization);
  if (!id) {
    req.resume();
    return send(res, 401, {error: 'unauthorized'});
  }
  const b = await readJson(req, 8192);
  if (!relay.valid(b, RELAY_TEXT)) {
    return send(res, 400, {error: 'bad_request'});
  }
  const th = crypto.createHash('sha256').update(b.t).digest('base64').slice(0, 16);
  if (limited('rel:' + id, 600, 3600000) || limited('relt:' + th, 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const rec = db.relays[id];
  rec.last = Date.now();
  rec.n = (rec.n || 0) + 1;
  let r = 'error';
  if (b.op === 'voip') {
    r = voip.enabled() ? await voip.sendVoip(b.t) : 'error';
  } else if (b.op === 'ring') {
    r = await push.sendCallRing(b.t);
  } else {
    r = await push.sendOne(b.t, b.k, b.x, b.l === 'en' || b.l === 'uk' ? b.l : 'de', b.b, !!b.q);
  }
  send(res, 200, {r});
});

const lastNotify = new Map(); // Bremse: höchstens alle 3 Sekunden ein Weckruf pro Empfänger und Art
function notify(username, kind) {
  if (!push.enabled() && !voip.enabled()) {
    return;
  }
  const k = username + ':' + kind;
  if (Date.now() - (lastNotify.get(k) || 0) < 3000) {
    return;
  }
  lastNotify.set(k, Date.now());
  const now = Date.now();
  for (const s of Object.values(db.sessions)) {
    if (s.u !== username || !s.push || s.exp < now) {
      continue;
    }
    // iPhone mit VoIP-Adresse (0.32.0, App 131+): Anruf über Apples Anruf-System → klingelt auch gesperrt/im Auto
    if (kind === 'call' && s.os === 'ios' && s.voip && voip.enabled()) {
      const vt = s.voip;
      voip
        .sendVoip(vt)
        .then(r => {
          if (r === 'gone' && s.voip === vt) {
            delete s.voip;
            saveDb();
          } else if (r === 'error') {
            console.log(`[${new Date().toISOString()}] VoIP-Weckruf fehlgeschlagen`);
          }
        })
        .catch(e => console.log(`[${new Date().toISOString()}] VoIP-Weckruf-Fehler: ${e.message}`));
      continue;
    }
    if (!push.enabled()) {
      continue;
    }
    const target = s.push;
    // App 0.51+: Anruf als stiller Weckruf → App zeigt Vollbild über dem Sperrbildschirm (Server 0.12.0)
    // Zahl am App-Symbol (0.27.0) nur für Apps, die sie selbst wieder zurücksetzen (App 94+)
    const badge = (kind === 'msg' || kind === 'sos' || kind === 'alarm' || kind === 'trap') && s.build >= BADGE_BUILD ? db.badge[username] || 0 : undefined;
    const quiet = kind === 'wx' || kind === 'kat'; // Warnungen (0.38.7): leise wie die Erinnerung an Ungelesenes
    (kind === 'call' && s.build >= CALLRING_BUILD && s.os !== 'ios' ? push.sendCallRing(target) : push.sendOne(target, kind, null, s.lang, badge, quiet))
      .then(r => {
        if (r === 'gone' && s.push === target) {
          delete s.push;
          saveDb();
        } else if (r === 'error') {
          console.log(`[${new Date().toISOString()}] Weckruf fehlgeschlagen`);
        }
      })
      .catch(e => console.log(`[${new Date().toISOString()}] Weckruf-Fehler: ${e.message}`));
  }
}

// Neue App-Version hochgeladen (updates/latest.json) → allen Handys mit älterer App EINMAL Bescheid geben (0.11.0, User 15.10.).
// Google erfährt nur „Neue Version x verfügbar“. Handys ohne bekannte Version (App < 0.50) bekommen den Hinweis auch.
function announceUpdate() {
  const l = publicApp();
  if (!l || !push.enabled() || (db.updatePushed || 0) >= l.build) {
    return;
  }
  db.updatePushed = l.build;
  saveDb();
  const now = Date.now();
  const sent = new Set();
  for (const s of Object.values(db.sessions)) {
    // iPhones (0.21.1): Updates kommen über TestFlight – Apple meldet sich dort selbst, der Hinweis gilt nur der Android-Datei
    if (!s.push || s.exp < now || s.os === 'ios' || s.store === 'play' || (s.build && s.build >= l.build) || sent.has(s.push)) {
      continue;
    }
    sent.add(s.push);
    const target = s.push;
    push
      .sendOne(target, 'update', s.lang === 'en' ? `New version ${l.version} available` : s.lang === 'uk' ? `Доступна нова версія ${l.version}` : `Neue Version ${l.version} verfügbar`)
      .then(r => {
        if (r === 'gone' && s.push === target) {
          delete s.push;
          saveDb();
        }
      })
      .catch(() => {});
  }
  console.log(`[${new Date().toISOString()}] Update-Hinweis ${l.version} an ${sent.size} Handys`);
}
setTimeout(announceUpdate, 5000);
setInterval(announceUpdate, 2 * 60 * 1000); // neue latest.json wird spätestens nach 2 Minuten bemerkt

route('POST', /^\/api\/logout$/, async (req, res) => {
  const s = sessionUser(req);
  if (s) {
    delete db.sessions[s.key];
    saveDb();
  }
  send(res, 200, {ok: true});
});

// --- Konto löschen (mit Passwort bestätigen)
route('DELETE', /^\/api\/me$/, async (req, res) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  const b = await readJson(req);
  // 0.34.1 (Sicherheitsprüfung 18.11.): gleiche Bremse wie beim Passwort-Ändern – sonst ließe sich mit einer gestohlenen
  // Sitzung hier das Passwort beliebig oft durchprobieren (und jeder Versuch kostet viel Rechenzeit)
  const key = 'pwold:' + s.username;
  if (tooMany(key) || limited('delme:' + s.username, 20, 86400000)) {
    return send(res, 429, {error: 'too_many_attempts'});
  }
  if (!(await checkSecretHash(String(b.password || ''), db.users[s.username].pw))) {
    failed(key);
    return send(res, 401, {error: 'wrong_login'});
  }
  attempts.delete(key);
  purgeUser(s.username);
  delete db.users[s.username];
  db.gone[goneKey(s.username)] = Date.now() + GONE_DAYS * 86400000;
  cleanupSessions();
  saveDb();
  console.log(`[${new Date().toISOString()}] Konto gelöscht (gesamt: ${Object.keys(db.users).length})`);
  send(res, 200, {ok: true});
});

// --- Chatpartner finden: nur exakter Name, nur für angemeldete Nutzer
route('GET', /^\/api\/users\/([^/]+)$/, async (req, res, m) => {
  const s = sessionUser(req);
  if (!s) {
    return send(res, 401, {error: 'not_logged_in'});
  }
  if (limited('lookup:' + s.username, 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const key = nameKey(safeDecode(m[1]));
  send(res, 200, {exists: !!db.users[key], username: db.users[key] ? shownName(key) : undefined});
});

// ================================================================== Stufe 2: Kontakte & Nachrichten
// Alle Namen intern klein geschrieben (nameKey), angezeigt wird shownName().

function authed(req, res) {
  const s = sessionUser(req);
  if (!s) {
    send(res, 401, {error: 'not_logged_in'});
    return null;
  }
  return s.username;
}

const isContact = (a, b) => Object.hasOwn(db.contacts, a) && Object.hasOwn(db.contacts[a], b); // 0.33.0: kein __proto__-Trick
const isBlocked = (by, who) => !!(db.blocks[by] && db.blocks[by][who]);

function linkContacts(a, b) {
  const since = today();
  (db.contacts[a] = db.contacts[a] || {})[b] = since;
  (db.contacts[b] = db.contacts[b] || {})[a] = since;
  // offene Anfragen zwischen den beiden sind damit erledigt
  for (const [id, r] of Object.entries(db.requests)) {
    if ((r.from === a && r.to === b) || (r.from === b && r.to === a)) {
      delete db.requests[id];
    }
  }
  bump(a, b);
}

function unlinkContacts(a, b) {
  if (db.contacts[a]) {
    delete db.contacts[a][b];
  }
  if (db.contacts[b]) {
    delete db.contacts[b][a];
  }
  if (db.via[a]) {
    delete db.via[a][b];
  }
  if (db.via[b]) {
    delete db.via[b][a];
  }
  // wartende Nachrichten zwischen den beiden sofort löschen (Chat ist für beide weg)
  for (const [to, from] of [
    [a, b],
    [b, a],
  ]) {
    if (db.queue[to]) {
      db.queue[to] = db.queue[to].filter(m => m.from !== from);
    }
  }
  bump(a, b);
}

// "Änderungszähler" pro Nutzer: Die App merkt daran, dass sie Anfragen/Kontakte neu laden soll.
function bump(...users) {
  for (const u of users) {
    if (!db.users[u]) {
      continue;
    }
    db.rev[u] = (db.rev[u] || 0) + 1;
    wake(u);
  }
}

// --- Wartende Abholer (lange Leitung): Handy fragt "Gibt's was Neues?" und wartet bis zu 25 s
const waiters = new Map(); // nameKey -> Set(fn)
// 0.33.0: Bytes, die schon auf einen Empfänger warten (Grenze MAX_QUEUE_BYTES)
const queueFull = q => q.length >= MAX_QUEUE || q.reduce((n, x) => n + x.payload.length, 0) >= MAX_QUEUE_BYTES;
function wake(user) {
  const set = waiters.get(user);
  if (set) {
    waiters.delete(user);
    for (const fn of set) {
      fn();
    }
  }
}

function inbox(user) {
  return {
    messages: (db.queue[user] || [])
      .slice(0, 200)
      .map(m => ({id: m.id, from: shownName(m.from), payload: m.payload, sent: m.sent, ...(m.group ? {group: m.group} : {})})),
    rev: db.rev[user] || 0,
  };
}

// --- Bremse gegen Massen-Anfragen (Spam): höchstens 30 pro Stunde
const sendLimits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const e = sendLimits.get(key);
  if (!e || e.until < now) {
    sendLimits.set(key, {n: 1, until: now + windowMs});
    return false;
  }
  e.n += 1;
  return e.n > max;
}

function purgeUser(u) {
  const partners = Object.keys(db.contacts[u] || {});
  for (const p of partners) {
    unlinkContacts(u, p);
  }
  delete db.contacts[u];
  delete db.via[u];
  delete db.blocks[u];
  delete db.queue[u];
  dropBroken(u);
  delete db.mutes[u];
  delete db.badge[u];
  delete db.remind[u];
  delete db.keys[u];
  delete db.kp[u];
  delete db.rev[u];
  for (const [id, bl] of Object.entries(db.blobs)) {
    if (bl.from === u) {
      dropBlob(id);
    } else if (bl.to.includes(u)) {
      bl.to = bl.to.filter(x => x !== u);
      if (!bl.to.length) {
        dropBlob(id);
      }
    }
  }
  for (const [id, r] of Object.entries(db.requests)) {
    if (r.from === u || r.to === u) {
      delete db.requests[id];
      bump(r.from === u ? r.to : r.from);
    }
  }
  for (const [k, inv] of Object.entries(db.invites)) {
    if (inv.from === u) {
      delete db.invites[k];
    }
  }
  for (const b of Object.values(db.blocks)) {
    delete b[u];
  }
  for (const [id, g] of Object.entries(db.groups)) {
    if (g.members.includes(u)) {
      groupDrop(id, u);
    }
  }
}

function cleanupExpired() {
  const now = Date.now();
  let changed = false;
  for (const [c, p] of Object.entries(db.pairs)) {
    if (p.exp < now) {
      delete db.pairs[c];
      changed = true;
    }
  }
  for (const [id, bl] of Object.entries(db.blobs)) {
    if (bl.exp < now) {
      dropBlob(id);
      changed = true;
    }
  }
  for (const [u, q] of Object.entries(db.queue)) {
    const keep = q.filter(m => now - m.sent < MESSAGE_DAYS * 86400000);
    if (keep.length !== q.length) {
      db.queue[u] = keep;
      changed = true;
    }
    if (!keep.length) {
      delete db.queue[u];
    }
  }
  for (const [id, r] of Object.entries(db.requests)) {
    if (now - r.created > REQUEST_DAYS * 86400000) {
      delete db.requests[id];
      changed = true;
    }
  }
  for (const [k, inv] of Object.entries(db.invites)) {
    if (inv.exp < now) {
      delete db.invites[k];
      changed = true;
    }
  }
  if (checkOrphans()) {
    changed = true;
  }
  if (changed) {
    saveDb();
  }
}

// 0.38.8: verwaiste Zuhause-Konten (siehe ORPHAN_DAYS). db.lonely[u] = seit wann ohne Kontakt und ohne offene Anfrage.
function checkOrphans() {
  const now = Date.now();
  let changed = false;
  const asked = new Set();
  for (const r of Object.values(db.requests)) {
    asked.add(r.from).add(r.to);
  }
  for (const u of Object.keys(db.users)) {
    if (!db.users[u].home) {
      // 0.40.5: nur echte Zuhause-Konten (Kennzeichen home) – ein altes Menschen-Konto mit Endung _home bleibt
      continue;
    }
    if (Object.keys(db.contacts[u] || {}).length || asked.has(u)) {
      if (db.lonely[u]) {
        delete db.lonely[u];
        changed = true;
      }
    } else if (!db.lonely[u]) {
      db.lonely[u] = now;
      changed = true;
    } else if (now - db.lonely[u] > ORPHAN_DAYS * 86400000) {
      purgeUser(u);
      delete db.users[u];
      delete db.watch[u];
      delete db.lonely[u];
      changed = true;
      console.log(`[${new Date().toISOString()}] Verwaistes Zuhause gelöscht (gesamt: ${Object.keys(db.users).length})`);
    }
  }
  for (const u of Object.keys(db.lonely)) {
    if (!db.users[u]) {
      delete db.lonely[u];
      changed = true;
    }
  }
  if (changed) {
    cleanupSessions();
  }
  return changed;
}

const newId = () => crypto.randomBytes(12).toString('base64url');

// --- Kontaktanfrage schicken
route('POST', /^\/api\/requests$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (limited('lookup:' + me, 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const to = nameKey(b.to);
  if (!db.users[to]) {
    return send(res, 404, {error: 'user_not_found'});
  }
  if (to === me) {
    return send(res, 400, {error: 'self'});
  }
  if (isContact(me, to)) {
    return send(res, 409, {error: 'already_contacts', username: shownName(to)});
  }
  if (limited('req:' + me, 30, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  // Hat der andere mich schon angefragt? Dann sind wir einfach verbunden.
  const reverse = Object.values(db.requests).find(r => r.from === to && r.to === me && !r.ghost);
  if (reverse && !isBlocked(me, to)) {
    linkContacts(me, to);
    saveDb();
    return send(res, 200, {status: 'connected', username: shownName(to)});
  }
  const existing = Object.entries(db.requests).find(([, r]) => r.from === me && r.to === to);
  if (existing) {
    return send(res, 200, {status: 'pending', id: existing[0], username: shownName(to)});
  }
  if (Object.values(db.requests).filter(r => r.from === me).length >= MAX_OPEN_REQUESTS) {
    return send(res, 429, {error: 'too_many_open_requests'});
  }
  const id = newId();
  // Wer blockiert wurde, merkt das nicht: Die Anfrage sieht für ihn ganz normal aus ("ghost"),
  // kommt beim anderen aber nie an.
  db.requests[id] = {from: me, to, created: Date.now(), ghost: isBlocked(to, me) || undefined};
  bump(me);
  if (!db.requests[id].ghost) {
    bump(to);
    notify(to, 'req');
  }
  saveDb();
  send(res, 201, {status: 'pending', id, username: shownName(to)});
});

// --- Meine Anfragen (bekommen + verschickt) und Kontakte auf einen Blick
route('GET', /^\/api\/requests$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const incoming = [];
  const outgoing = [];
  for (const [id, r] of Object.entries(db.requests)) {
    if (r.to === me && !r.ghost) {
      incoming.push({id, from: shownName(r.from), created: r.created});
    }
    if (r.from === me) {
      outgoing.push({id, to: shownName(r.to), created: r.created});
    }
  }
  const via = db.via[me] || {};
  const contacts = Object.entries(db.contacts[me] || {}).map(([u, since]) => ({
    username: shownName(u),
    since,
    viaInvite: via[u],
  }));
  const groups = Object.entries(db.groups)
    .filter(([, g]) => g.members.includes(me))
    .map(([id, g]) => groupView(id, g));
  send(res, 200, {incoming, outgoing, contacts, groups, rev: db.rev[me] || 0});
});

// --- Anfrage annehmen
route('POST', /^\/api\/requests\/([A-Za-z0-9_-]{8,40})\/accept$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const r = db.requests[m[1]];
  if (!r || r.to !== me || r.ghost) {
    return send(res, 404, {error: 'request_not_found'});
  }
  linkContacts(me, r.from);
  saveDb();
  send(res, 200, {status: 'connected', username: shownName(r.from)});
});

// --- Anfrage ablehnen (auf Wunsch zusätzlich blockieren) oder eigene Anfrage zurückziehen
route('POST', /^\/api\/requests\/([A-Za-z0-9_-]{8,40})\/decline$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const r = db.requests[m[1]];
  if (!r || (r.to !== me && r.from !== me) || (r.to === me && r.ghost)) {
    return send(res, 404, {error: 'request_not_found'});
  }
  delete db.requests[m[1]];
  if (r.to === me && b.block) {
    (db.blocks[me] = db.blocks[me] || {})[r.from] = today();
  }
  bump(r.from, r.to);
  saveDb();
  send(res, 200, {ok: true});
});

// --- Blockierte Nutzer ansehen / Blockierung aufheben
route('GET', /^\/api\/blocks$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  send(res, 200, {blocked: Object.keys(db.blocks[me] || {}).map(shownName)});
});
route('DELETE', /^\/api\/blocks\/([^/]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  if (db.blocks[me]) {
    delete db.blocks[me][nameKey(safeDecode(m[1]))];
  }
  saveDb();
  send(res, 200, {ok: true});
});

// --- Bestehenden Kontakt blockieren (0.16.0): Kontakt endet, neue Anfragen von ihm kommen nie an
route('POST', /^\/api\/blocks$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (limited('lookup:' + me, 120, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const other = nameKey(b.name);
  if (!other || other === me || !db.users[other]) {
    return send(res, 404, {error: 'not_found'});
  }
  (db.blocks[me] = db.blocks[me] || {})[other] = today();
  unlinkContacts(me, other);
  for (const [id, r] of Object.entries(db.requests)) {
    if ((r.from === me && r.to === other) || (r.from === other && r.to === me)) {
      delete db.requests[id];
    }
  }
  bump(other);
  saveDb();
  send(res, 200, {ok: true});
});

// --- Chat beenden = für BEIDE löschen (Kontakt endet, wartende Nachrichten weg)
route('DELETE', /^\/api\/contacts\/([^/]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const other = nameKey(safeDecode(m[1]));
  // 0.40.5 (Prüfung 25.12.): nur echte Kontakte trennen – vorher legte jeder erfundene Name einen Eintrag in db.rev an
  if (db.users[other] && (isContact(me, other) || Object.hasOwn(db.via[me] || {}, other))) {
    unlinkContacts(me, other);
    saveDb();
  }
  send(res, 200, {ok: true});
});

// --- Einladungslink erzeugen (gilt 7 Tage, nur einmal)
route('POST', /^\/api\/invites$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const home = (await readJson(req)).home === true; // 0.40.12 (31.12.): Familien-Link ins Zuhause – nur 24 Std., Bescheid beim Annehmen
  const mine = Object.values(db.invites).filter(i => i.from === me);
  if (mine.length >= MAX_OPEN_INVITES) {
    // ältesten offenen Link verfallen lassen (nach Erstellzeit: der Familien-Link läuft früher ab, ist aber nicht der älteste)
    const madeAt = i => i.exp - (i.home ? 1 : INVITE_DAYS) * 86400000;
    const oldest = Object.entries(db.invites)
      .filter(([, i]) => i.from === me)
      .sort((x, y) => madeAt(x[1]) - madeAt(y[1]))[0];
    delete db.invites[oldest[0]];
  }
  const token = crypto.randomBytes(16).toString('base64url');
  const exp = Date.now() + (home ? 1 : INVITE_DAYS) * 86400000;
  // id = Kennzeichen für den Einladenden: Er erfährt später, über WELCHEN Link jemand kam
  // (wichtig für Links aus dem Geheimen Bereich – der Chat landet dann auch dort).
  const id = newId();
  db.invites[sha256(token)] = {from: me, exp, id, ...(home ? {home: true} : {})};
  saveDb();
  send(res, 201, {token, id, expires: exp});
});

function findInvite(token) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) {
    return null;
  }
  const inv = db.invites[sha256(token)];
  return inv && inv.exp > Date.now() && db.users[inv.from] ? inv : null;
}

// --- Von wem ist dieser Einladungslink? (nur für angemeldete Nutzer)
route('GET', /^\/api\/invites\/([^/]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const inv = findInvite(m[1]);
  if (!inv) {
    return send(res, 404, {error: 'invite_invalid'});
  }
  send(res, 200, {from: shownName(inv.from), own: inv.from === me, alreadyContacts: isContact(me, inv.from)});
});

// --- Einladung annehmen → sofort verbunden
route('POST', /^\/api\/invites\/([^/]+)\/accept$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  if (limited('inv:' + me, 30, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const inv = findInvite(m[1]);
  if (!inv) {
    return send(res, 404, {error: 'invite_invalid'});
  }
  if (inv.from === me) {
    return send(res, 400, {error: 'own_invite'});
  }
  delete db.invites[sha256(m[1])]; // gilt nur einmal
  if (isBlocked(inv.from, me) || isBlocked(me, inv.from)) {
    saveDb();
    return send(res, 404, {error: 'invite_invalid'});
  }
  if (!isContact(me, inv.from)) {
    linkContacts(me, inv.from);
    (db.via[inv.from] = db.via[inv.from] || {})[me] = inv.id;
  } else if (inv.home) {
    (db.via[inv.from] = db.via[inv.from] || {})[me] = inv.id; // schon Kontakt: der Einladende muss trotzdem erfahren, dass er wartet
    bump(inv.from);
  }
  if (inv.home) {
    pushText(inv.from, 'joined', JOINED_TEXT);
  }
  saveDb();
  send(res, 200, {status: 'connected', username: shownName(inv.from)});
});

// --- Nachricht (verschlossener Umschlag) einwerfen
route('POST', /^\/api\/messages$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const to = nameKey(b.to);
  if (typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id)) {
    return send(res, 400, {error: 'id_invalid'});
  }
  if (typeof b.payload !== 'string' || !b.payload.length || b.payload.length > MAX_PAYLOAD) {
    return send(res, 400, {error: 'payload_invalid'});
  }
  if (!isContact(me, to)) {
    return send(res, 403, {error: 'not_contacts'});
  }
  if (limited('msg:' + me, 600, 60000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const q = (db.queue[to] = db.queue[to] || []);
  // 0.19.3 (22.10.): Schlüssel-Anfragen „k1:rekey“ schaukelten sich zwischen zwei Handys auf (450 in 15 s).
  // Liegt schon eine ungelesene vom selben Absender da, reicht die – weitere werden still verworfen.
  if (b.payload === REKEY_PAYLOAD && q.some(x => x.from === me && !x.group && x.payload === REKEY_PAYLOAD)) {
    return send(res, 201, {ok: true});
  }
  if (!q.some(x => x.id === b.id && x.from === me)) {
    if (queueFull(q)) {
      return send(res, 507, {error: 'mailbox_full'});
    }
    q.push({id: b.id, from: me, payload: b.payload, sent: Date.now()});
    saveDb();
    wake(to);
    if (b.push === true) {
      if (!isMuted(to, me)) {
        bumpBadge(to);
        notify(to, 'msg'); // nur echte Nachrichten, keine Lesebestätigungen (sagt die App)
      }
    } else if (b.push === 'call') {
      notify(to, 'call'); // Anruf (0.9.0): "Eingehender Anruf" mit Klingelton, ohne Absender
    } else if (b.push === 'trap' && !TRAP_FROM.has(me)) {
      // 0.40.6: Warn-Weckruf von einem nicht eingetragenen Konto → normale Nachricht
      if (!isMuted(to, me)) {
        bumpBadge(to);
        notify(to, 'msg');
      }
    } else if ((b.push === 'sos' || b.push === 'alarm' || b.push === 'trap') && limited('loud:' + me, 10, 3600000)) {
      // 0.33.0: höchstens 10 laute Notruf-Weckrufe je Stunde und Absender (Nachricht kommt trotzdem an)
    } else if (b.push === 'sos') {
      bumpBadge(to);
      notify(to, 'sos'); // SOS-Notruf (0.26.0, User 26.10.): „🆘 NOTFALL“ – auch bei Stummschaltung, ohne Absender/Ort
    } else if (b.push === 'trap') {
      bumpBadge(to);
      notify(to, 'trap'); // 0.40.6: „🚨 WARNUNG“ – laut wie SOS, auch bei Stummschaltung, ohne Inhalt
    } else if (b.push === 'alarm' && !db.watch[me]?.users?.includes(to)) {
      // 0.34.1 (Sicherheitsprüfung 18.11.): laut nur vom eingetragenen Zuhause-Bot (PUT /api/watch) – sonst normale Nachricht
      if (!isMuted(to, me)) {
        bumpBadge(to);
        notify(to, 'msg');
      }
    } else if (b.push === 'alarm') {
      bumpBadge(to);
      notify(to, 'alarm'); // Notfall vom Zuhause-Bot (0.30.0, User 03.11.): laut wie SOS, auch bei Stummschaltung, ohne Inhalt
    } else if ((b.push === 'wx' || b.push === 'kat') && db.watch[me]?.users?.includes(to) && !isMuted(to, me)) {
      // 0.38.7 (User 06.12.): Wetter-/Katastrophenwarnung vom eigenen Zuhause-Bot – leise, fester Text, zählt nicht als Ungelesen
      notify(to, b.push);
    }
  }
  send(res, 201, {ok: true});
});

// --- Briefkasten leeren: Was liegt für mich bereit? (wartet bis zu 25 s auf Neues)
route('GET', /^\/api\/messages$/, async (req, res, m, url) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  if (db.watch[me]) {
    watchSeen.set(me, Date.now()); // Zuhause-Bot meldet sich (0.29.0)
  }
  const wait = Math.min(Math.max(Number(url.searchParams.get('wait')) || 0, 0), POLL_MAX_SECONDS);
  const knownRev = url.searchParams.has('rev') ? Number(url.searchParams.get('rev')) : NaN;
  const hasNews = () => (db.queue[me] || []).length > 0 || (Number.isFinite(knownRev) && knownRev !== (db.rev[me] || 0));
  if (!wait || hasNews()) {
    return send(res, 200, inbox(me));
  }
  let done = false;
  const finish = () => {
    if (done) {
      return;
    }
    done = true;
    clearTimeout(timer);
    const set = waiters.get(me);
    if (set) {
      set.delete(finish);
    }
    if (!res.writableEnded && !res.destroyed) {
      send(res, 200, inbox(me));
    }
  };
  const timer = setTimeout(finish, wait * 1000);
  if (!waiters.has(me)) {
    waiters.set(me, new Set());
  }
  if (waiters.get(me).size >= 4) {
    [...waiters.get(me)][0](); // 0.33.0: höchstens 4 wartende Leitungen pro Konto – die älteste bekommt sofort Antwort
  }
  waiters.get(me).add(finish);
  res.on('close', () => {
    done = true;
    clearTimeout(timer);
    const set = waiters.get(me);
    if (set) {
      set.delete(finish);
    }
  });
});

// --- Abholung bestätigen → Nachrichten werden auf dem Server SOFORT gelöscht
route('POST', /^\/api\/messages\/ack$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const ids = new Set(Array.isArray(b.ids) ? b.ids.filter(x => typeof x === 'string').slice(0, 1000) : []);
  if (db.queue[me]) {
    db.queue[me] = db.queue[me].filter(x => !ids.has(x.id));
    if (!db.queue[me].length) {
      delete db.queue[me];
    }
    saveDb();
  }
  send(res, 200, {ok: true});
});

// ================================================================== Fotos (0.8.0)
// Das Handy verschlüsselt jedes Foto mit einem eigenen Schlüssel (AES-256-GCM). Hier liegt nur der unlesbare
// Datensalat; den Schlüssel bekommen die Empfänger Ende-zu-Ende in der Nachricht. Gelöscht wird, sobald alle
// Empfänger abgeholt haben – spätestens nach der Zeit des Chats (höchstens 4 Wochen).
const MAX_BLOB = 6 * 1024 * 1024; // Base64-Zeichen (~4,5 MB Foto; verkleinerte Fotos haben meist 0,2–0,5 MB)
const BLOB_ID = /^[A-Za-z0-9_-]{24}(?:[A-Za-z0-9_-]{8})?$/; // 24 = Fotofach (Base64-JSON), 32 = große Datei (0.15.0)
// Große Videos/Dateien (0.15.0, App 0.56): roh als Bytes hochladen/abholen, in Stücken verschlüsselt (das Handy
// verschlüsselt jedes 256-KB-Stück einzeln mit AES-256-GCM). Hier liegt nur Datensalat, der Schlüssel nie.
const BIG_MAX = 1024 * 1024 * 1024 + 4 * 1024 * 1024; // 1 GB + Platz für Prüfwerte (0.31.0: 500 MB, vorher 100 MB; 0.40.1: 1 GB)
const BIG_DAY = 4 * 1024 * 1024 * 1024; // pro Absender höchstens 4 GB am Tag (0.40.1: vorher 3)
const BIG_TOTAL = 25 * 1024 * 1024 * 1024; // Fotofach insgesamt höchstens 25 GB (Platte 40 GB)
const bigDay = new Map(); // Absender → {day, bytes} (nur im Arbeitsspeicher)
const USER_STORED = 6 * 1024 * 1024 * 1024; // 0.33.0: pro Absender höchstens 6 GB gleichzeitig im Fotofach
const DISK_RESERVE = 4 * 1024 * 1024 * 1024; // 0.33.0: so viel muss auf der Platte immer frei bleiben (db.json!)
// 0.33.0 (Sicherheitsprüfung): gilt für BEIDE Hochlade-Wege – vorher nur für große Dateien
function blobRoom(me, len) {
  const day = new Date().toISOString().slice(0, 10);
  const used = bigDay.get(me);
  const today = used && used.day === day ? used.bytes : 0;
  let total = 0;
  let mine = 0;
  for (const b of Object.values(db.blobs)) {
    total += b.size || 0;
    if (b.from === me) {
      mine += b.size || 0;
    }
  }
  let free = Infinity;
  try {
    const st = fs.statfsSync(BLOB_DIR);
    free = st.bavail * st.bsize;
  } catch {
    // Ordner gibt es noch nicht
  }
  return today + len <= BIG_DAY && total + len <= BIG_TOTAL && mine + len <= USER_STORED && free - len > DISK_RESERVE;
}
function countBlob(me, len) {
  const day = new Date().toISOString().slice(0, 10);
  const used = bigDay.get(me);
  bigDay.set(me, {day, bytes: (used && used.day === day ? used.bytes : 0) + len});
}
const sharesGroup = (a, b) => Object.values(db.groups).some(g => g.members.includes(a) && g.members.includes(b));

function dropBlob(id) {
  delete db.blobs[id];
  fs.rm(path.join(BLOB_DIR, id), {force: true}, () => {});
}

route('POST', /^\/api\/blobs$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req, MAX_BLOB + 64 * 1024);
  if (typeof b.data !== 'string' || !b.data.length || b.data.length > MAX_BLOB || !/^[A-Za-z0-9+/=]+$/.test(b.data)) {
    return send(res, 400, {error: 'data_invalid'});
  }
  const to = [...new Set((Array.isArray(b.to) ? b.to : []).slice(0, 300).map(nameKey))].filter(u => u && u !== me);
  if (!to.length || to.some(u => !db.users[u] || (!isContact(me, u) && !sharesGroup(me, u)))) {
    return send(res, 403, {error: 'not_contacts'});
  }
  if (limited('blob:' + me, 120, 3600000) || !blobRoom(me, b.data.length)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  countBlob(me, b.data.length);
  const ttl = Math.min(Math.max(Number(b.ttl) || MESSAGE_DAYS * 86400000, 3600000), MESSAGE_DAYS * 86400000);
  const id = crypto.randomBytes(18).toString('base64url');
  fs.mkdirSync(BLOB_DIR, {recursive: true, mode: 0o700});
  fs.writeFileSync(path.join(BLOB_DIR, id), b.data, {mode: 0o600});
  db.blobs[id] = {from: me, to, size: b.data.length, exp: Date.now() + ttl};
  saveDb();
  send(res, 201, {id});
});

route('POST', /^\/api\/blobs\/raw$/, async (req, res, m, url) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const len = Number(req.headers['content-length']);
  if (!Number.isInteger(len) || len < 28 || len > BIG_MAX) {
    req.resume();
    return send(res, 413, {error: 'too_large'});
  }
  const to = [...new Set((url.searchParams.get('to') || '').split(',').slice(0, 300).map(nameKey))].filter(u => u && u !== me);
  if (!to.length || to.some(u => !db.users[u] || (!isContact(me, u) && !sharesGroup(me, u)))) {
    req.resume();
    return send(res, 403, {error: 'not_contacts'});
  }
  if (limited('blob:' + me, 120, 3600000) || !blobRoom(me, len)) {
    req.resume();
    return send(res, 429, {error: 'too_many_requests'});
  }
  const ttl = Math.min(Math.max(Number(url.searchParams.get('ttl')) || MESSAGE_DAYS * 86400000, 3600000), MESSAGE_DAYS * 86400000);
  const id = crypto.randomBytes(24).toString('base64url');
  fs.mkdirSync(BLOB_DIR, {recursive: true, mode: 0o700});
  const file = path.join(BLOB_DIR, id);
  const tmp = file + '.part';
  const ok = await new Promise(resolve => {
    let got = 0;
    const out = fs.createWriteStream(tmp, {mode: 0o600});
    const fail = () => {
      out.destroy();
      fs.rm(tmp, {force: true}, () => {});
      resolve(false);
    };
    req.on('data', c => {
      got += c.length;
      if (got > len) {
        req.destroy();
        fail();
      }
    });
    req.on('aborted', fail);
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => resolve(got === len));
    req.pipe(out);
  });
  if (!ok) {
    fs.rm(tmp, {force: true}, () => {});
    return res.destroyed ? undefined : send(res, 400, {error: 'upload_incomplete'});
  }
  fs.renameSync(tmp, file);
  countBlob(me, len);
  db.blobs[id] = {from: me, to, size: len, exp: Date.now() + ttl, raw: true};
  saveDb();
  send(res, 201, {id});
});

route('GET', /^\/api\/blobs\/([A-Za-z0-9_-]+)\/raw$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const bl = BLOB_ID.test(m[1]) ? db.blobs[m[1]] : null;
  if (!bl || !bl.raw || !bl.to.includes(me)) {
    return send(res, 404, {error: 'not_found'});
  }
  const file = path.join(BLOB_DIR, m[1]);
  let size;
  try {
    size = fs.statSync(file).size;
  } catch {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

route('GET', /^\/api\/blobs\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const bl = BLOB_ID.test(m[1]) ? db.blobs[m[1]] : null;
  if (!bl || bl.raw || !bl.to.includes(me)) {
    return send(res, 404, {error: 'not_found'});
  }
  let data;
  try {
    data = fs.readFileSync(path.join(BLOB_DIR, m[1]), 'utf8');
  } catch {
    return send(res, 404, {error: 'not_found'});
  }
  send(res, 200, {data});
});

// Absender löscht das Foto (für alle) → sofort weg, auch wenn noch nicht alle abgeholt haben
route('DELETE', /^\/api\/blobs\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const bl = BLOB_ID.test(m[1]) ? db.blobs[m[1]] : null;
  if (bl && bl.from === me) {
    dropBlob(m[1]);
    saveDb();
  }
  send(res, 200, {ok: true});
});

// Abgeholt und entschlüsselt → für mich auf dem Server löschen (wenn alle haben: ganz weg)
route('POST', /^\/api\/blobs\/([A-Za-z0-9_-]+)\/done$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const bl = BLOB_ID.test(m[1]) ? db.blobs[m[1]] : null;
  if (bl && bl.to.includes(me)) {
    bl.to = bl.to.filter(x => x !== me);
    if (!bl.to.length) {
      dropBlob(m[1]);
    }
    saveDb();
  }
  send(res, 200, {ok: true});
});

// --- Öffentlicher Schlüssel (für die Verschlüsselung). Den GEHEIMEN Schlüssel sieht der Server nie.
route('PUT', /^\/api\/keys$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  if (typeof b.publicKey !== 'string' || b.publicKey.length < 16 || b.publicKey.length > 8192) {
    return send(res, 400, {error: 'key_invalid'});
  }
  const changed = db.keys[me] && db.keys[me].publicKey !== b.publicKey;
  db.keys[me] = {publicKey: b.publicKey, updated: today()};
  if (changed) {
    bump(me, ...Object.keys(db.contacts[me] || {}));
  }
  saveDb();
  send(res, 200, {ok: true});
});
route('GET', /^\/api\/keys\/([^/]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const u = nameKey(safeDecode(m[1]));
  if (u !== me && !isContact(me, u)) {
    return send(res, 403, {error: 'not_contacts'});
  }
  const k = db.keys[u];
  if (!k) {
    return send(res, 404, {error: 'no_key'});
  }
  send(res, 200, {username: shownName(u), publicKey: k.publicKey, updated: k.updated});
});

// --- Schlüssel-Pakete (MLS). Öffentlich, aber jedes normale Paket wird nur EINMAL herausgegeben.
//     Das Reserve-Paket ("lastResort") bleibt liegen, falls der Vorrat leer ist.
const MAX_KP = 100;
const KP_RE = /^[A-Za-z0-9+/=_-]{100,16384}$/;
route('PUT', /^\/api\/keypackages$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const list = Array.isArray(b.packages) ? b.packages : null;
  if (!list || list.length > MAX_KP || !list.every(x => typeof x === 'string' && KP_RE.test(x))) {
    return send(res, 400, {error: 'packages_invalid'});
  }
  if (typeof b.lastResort !== 'string' || !KP_RE.test(b.lastResort)) {
    return send(res, 400, {error: 'last_resort_invalid'});
  }
  db.kp[me] = {list: [...new Set(list)], lastResort: b.lastResort, updated: today()};
  saveDb();
  send(res, 200, {ok: true, count: db.kp[me].list.length});
});

// eigener Vorrat: wie viele Pakete liegen noch?
route('GET', /^\/api\/keypackages$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const k = db.kp[me];
  send(res, 200, {count: k ? k.list.length : 0, lastResort: !!(k && k.lastResort)});
});

// ein Paket von jemand anderem holen – nur Kontakte oder Mitglieder einer gemeinsamen Gruppe
route('GET', /^\/api\/keypackages\/([^/]+)$/, async (req, res, m) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const u = nameKey(safeDecode(m[1]));
  const sharesGroup = Object.values(db.groups).some(g => g.members.includes(me) && g.members.includes(u));
  if (u === me || (!isContact(me, u) && !sharesGroup)) {
    return send(res, 403, {error: 'not_allowed'});
  }
  if (limited('kp:' + me, 300, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const k = db.kp[u];
  if (!k || (!k.list.length && !k.lastResort)) {
    return send(res, 404, {error: 'no_packages'});
  }
  // 0.34.1 (Sicherheitsprüfung 18.11.): ein Abrufer bekommt pro Besitzer höchstens 6 Einmal-Pakete am Tag – danach das
  // Reserve-Paket. Sonst könnte ein Kontakt den Vorrat leerräumen und alle anderen landeten beim Reserve-Paket.
  const many = limited('kpp:' + me + ':' + u, 6, 86400000);
  const pkg = k.list.length && !(many && k.lastResort) ? k.list.shift() : k.lastResort;
  saveDb();
  if (k.list.length < 5) {
    bump(u); // Besitzer soll Nachschub hochladen
  }
  send(res, 200, {username: shownName(u), package: pkg, lastResort: pkg === k.lastResort});
});

// =====================================================================================
// Gruppen (Stufe 4)
// =====================================================================================
const MAX_GROUP = 50;
const GROUP_ID = '([A-Za-z0-9_-]{16})';

function groupView(id, g) {
  return {id, members: g.members.map(shownName), admins: g.admins.map(shownName)};
}
function myGroup(res, id, me) {
  const g = db.groups[id];
  if (!g || !g.members.includes(me)) {
    send(res, 404, {error: 'group_not_found'});
    return null;
  }
  return g;
}
function isAdmin(g, u) {
  return g.admins.includes(u);
}
// Mitglied verlässt die Gruppe oder wird entfernt. Ohne Admin → ältestes Mitglied wird Admin.
function groupDrop(id, u) {
  const g = db.groups[id];
  if (!g) {
    return;
  }
  g.members = g.members.filter(x => x !== u);
  g.admins = g.admins.filter(x => x !== u);
  if (!g.members.length) {
    delete db.groups[id];
  } else if (!g.admins.length) {
    g.admins = [g.members[0]];
  }
  if (db.queue[u]) {
    db.queue[u] = db.queue[u].filter(x => x.group !== id); // wartende Gruppen-Post für ihn weg
  }
  bump(u, ...(g.members || []));
}

// --- Gruppe erstellen: nur mit eigenen Kontakten
route('POST', /^\/api\/groups$/, async (req, res) => {
  const me = authed(req, res);
  if (!me) {
    return;
  }
  const b = await readJson(req);
  const names = [...new Set((Array.isArray(b.members) ? b.members : []).map(nameKey))].filter(k => k && k !== me);
  if (!names.length || names.length > MAX_GROUP - 1) {
    return send(res, 400, {error: 'members_invalid'});
  }
  if (names.some(k => !db.users[k] || !isContact(me, k))) {
    return send(res, 403, {error: 'not_contacts'});
  }
  if (limited('grp:' + me, 30, 3600000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const id = newId();
  db.groups[id] = {members: [me, ...names], admins: [me], created: today()};
  bump(me, ...names);
  saveDb();
  send(res, 201, groupView(id, db.groups[id]));
});

// --- Mitglied hinzufügen (nur Admins, nur eigene Kontakte)
route('POST', new RegExp(`^/api/groups/${GROUP_ID}/members$`), async (req, res, m) => {
  const me = authed(req, res);
  const g = me && myGroup(res, m[1], me);
  if (!g) {
    return;
  }
  if (!isAdmin(g, me)) {
    return send(res, 403, {error: 'not_admin'});
  }
  const k = nameKey((await readJson(req)).name);
  if (!db.users[k] || !isContact(me, k)) {
    return send(res, 403, {error: 'not_contacts'});
  }
  if (g.members.includes(k)) {
    return send(res, 409, {error: 'already_member'});
  }
  if (g.members.length >= MAX_GROUP) {
    return send(res, 400, {error: 'group_full'});
  }
  g.members.push(k);
  bump(...g.members);
  saveDb();
  send(res, 200, groupView(m[1], g));
});

// --- Mitglied entfernen (Admins) oder selbst austreten (alle)
route('DELETE', new RegExp(`^/api/groups/${GROUP_ID}/members/([^/]+)$`), async (req, res, m) => {
  const me = authed(req, res);
  const g = me && myGroup(res, m[1], me);
  if (!g) {
    return;
  }
  const k = nameKey(safeDecode(m[2]));
  if (k !== me && !isAdmin(g, me)) {
    return send(res, 403, {error: 'not_admin'});
  }
  if (!g.members.includes(k)) {
    return send(res, 404, {error: 'not_member'});
  }
  groupDrop(m[1], k);
  saveDb();
  send(res, 200, {ok: true});
});

// --- Weiteren Admin ernennen (nur Admins)
route('POST', new RegExp(`^/api/groups/${GROUP_ID}/admins$`), async (req, res, m) => {
  const me = authed(req, res);
  const g = me && myGroup(res, m[1], me);
  if (!g) {
    return;
  }
  if (!isAdmin(g, me)) {
    return send(res, 403, {error: 'not_admin'});
  }
  const k = nameKey((await readJson(req)).name);
  if (!g.members.includes(k)) {
    return send(res, 404, {error: 'not_member'});
  }
  if (!g.admins.includes(k)) {
    g.admins.push(k);
    bump(...g.members);
    saveDb();
  }
  send(res, 200, groupView(m[1], g));
});

// --- Gruppe für alle löschen (nur Admins): auch wartende Gruppen-Post verschwindet
route('DELETE', new RegExp(`^/api/groups/${GROUP_ID}$`), async (req, res, m) => {
  const me = authed(req, res);
  const g = me && myGroup(res, m[1], me);
  if (!g) {
    return;
  }
  if (!isAdmin(g, me)) {
    return send(res, 403, {error: 'not_admin'});
  }
  for (const u of g.members) {
    if (db.queue[u]) {
      db.queue[u] = db.queue[u].filter(x => x.group !== m[1]);
    }
  }
  delete db.groups[m[1]];
  bump(...g.members);
  saveDb();
  send(res, 200, {ok: true});
});

// --- Nachricht an die Gruppe: einmal schicken, der Server verteilt.
//     "to" (optional) = nur an diese Mitglieder (z.B. Lesebestätigung an den Absender)
//     "payloads" (ab 0.7.0) = pro Mitglied ein eigener Inhalt (Ende-zu-Ende-verschlüsselte Gruppen)
route('POST', new RegExp(`^/api/groups/${GROUP_ID}/messages$`), async (req, res, m) => {
  const me = authed(req, res);
  const g = me && myGroup(res, m[1], me);
  if (!g) {
    return;
  }
  // 0.30.2: ein Umschlag pro Mitglied – Schlüssel-Antworten (ML-KEM) sind ~20 KB, bei 4+ Empfängern lag das über
  // MAX_BODY → Verbindung zu, Handy sah 502 (User 07.11.). Grenze = alle Mitglieder mit vollem Umschlag.
  const b = await readJson(req, MAX_PAYLOAD * MAX_GROUP + 64 * 1024);
  if (typeof b.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(b.id)) {
    return send(res, 400, {error: 'id_invalid'});
  }
  const okPayload = p => typeof p === 'string' && p.length > 0 && p.length <= MAX_PAYLOAD;
  // 0.7.0: "payloads" = {mitglied: inhalt} – jeder bekommt seinen eigenen (für ihn verschlüsselten) Umschlag
  let per = null;
  if (b.payloads !== undefined) {
    if (!b.payloads || typeof b.payloads !== 'object' || Array.isArray(b.payloads)) {
      return send(res, 400, {error: 'payload_invalid'});
    }
    const entries = Object.entries(b.payloads);
    if (!entries.length || entries.length > MAX_GROUP || !entries.every(([, p]) => okPayload(p))) {
      return send(res, 400, {error: 'payload_invalid'});
    }
    per = new Map(entries.map(([k, p]) => [nameKey(k), p]));
  } else if (!okPayload(b.payload)) {
    return send(res, 400, {error: 'payload_invalid'});
  }
  if (limited('msg:' + me, 600, 60000)) {
    return send(res, 429, {error: 'too_many_requests'});
  }
  const only = per ? per : Array.isArray(b.to) ? new Set(b.to.map(nameKey)) : null;
  const sent = Date.now();
  for (const u of g.members) {
    if (u === me || (only && !only.has(u))) {
      continue;
    }
    const q = (db.queue[u] = db.queue[u] || []);
    const body = per ? per.get(u) : b.payload;
    if (body === REKEY_PAYLOAD && q.some(x => x.from === me && x.group === m[1] && x.payload === REKEY_PAYLOAD)) {
      continue; // Schlüssel-Anfrage liegt schon da (0.19.3)
    }
    if (queueFull(q) || q.some(x => x.id === b.id && x.from === me)) {
      continue;
    }
    q.push({id: b.id, from: me, group: m[1], payload: per ? per.get(u) : b.payload, sent});
    wake(u);
    if (b.push === true && !isMuted(u, me) && !isMuted(u, 'g:' + m[1])) {
      bumpBadge(u);
      notify(u, 'msg');
    }
  }
  saveDb();
  send(res, 201, {ok: true});
});

// --- Prüf-Link als normale Internet-Adresse (0.22.0, User 25.10.): thalixcrypt://pruefen/… war in Signal/WhatsApp/SMS
// nicht antippbar (Signal hielt die Ziffern für eine Telefonnummer). https://thalixcrypt.de/p/<absender>/<code>
// öffnet auf Android direkt die App (App-Link, assetlinks.json), sonst diese Seite mit Knopf zur App.
// 0.33.0: optional /<n> = Zufallszahl aus dem Link (App 0.131) – nur damit wird das Schild beim Absender grün
// 0.40.13: ab App 0.160 steht n hinter „#“ – das schickt der Browser nicht an den Server; ältere Links gehen weiter
route('GET', /^\/p\/([A-Za-z0-9_.-]{1,40})\/([0-9a-f]{48})(?:\/([0-9a-f]{16}))?\/?$/i, async (req, res, m) => {
  const app = `thalixcrypt://pruefen/${m[1]}/${m[2].toLowerCase()}${m[3] ? '/' + m[3].toLowerCase() : ''}`;
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
  res.end(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>thalixcrypt – Verbindung prüfen</title><style>
body{margin:0;background:#0E0E0C;color:#F0F3EC;font-family:system-ui,sans-serif;padding:40px 22px}
h1{font-size:30px;margin:0 0 14px}p{color:#C7CAC1;line-height:1.5}.h{color:#9A9D96;font-size:14px}
.btn{display:block;text-align:center;background:#BDFC4D;color:#0E0E0C;font-weight:800;font-size:18px;padding:18px;border-radius:18px;text-decoration:none;margin-top:18px}
.sec{background:#161815;color:#F0F3EC;border:1px solid #2a2c28}
</style></head><body><h1>Verbindung prüfen</h1>
<p>Tipp auf den Knopf – thalixcrypt prüft dann, ob eure Schlüssel übereinstimmen. Danach ist das Schild bei euch beiden grün.</p>
<a class="btn" id="b" href="${app}">In thalixcrypt prüfen</a>
<script>var h=/^#([0-9a-f]{16})$/i.exec(location.hash);if(h&&${m[3] ? 'false' : 'true'})document.getElementById('b').href+='/'+h[1].toLowerCase()</script>
<a class="btn sec" href="/testen">Noch keine App? Hier laden</a>
<p class="h">Klappt der Knopf nicht: diese Nachricht kopieren und in thalixcrypt im Chat auf das Schild → „Prüf-Link einfügen“ tippen.</p>
</body></html>`);
});
// Zuhause verbinden (0.35.0): Link aus der Home-Assistant-Mitteilung. Android öffnet die App direkt (App-Link),
// sonst (iPhone, Browser) diese Seite mit Knopf ins App-Schema und dem Code zum Abtippen.
route('GET', /^\/z\/([A-Za-z2-9]{6})\/?$/, async (req, res, m, url) => {
  const code = m[1].toUpperCase();
  const en = pickLang(req, url) === 'en';
  const T = en
    ? ['Connect your home', 'Tap the button – thalixcrypt opens and connects your Home Assistant with your phone.', 'Open in thalixcrypt', 'Button not working? In thalixcrypt go to Home → “Enter code” and type:', 'No app yet? Start here']
    : ['Zuhause verbinden', 'Tipp auf den Knopf – thalixcrypt öffnet sich und verbindet dein Home Assistant mit deinem Handy.', 'In thalixcrypt öffnen', 'Klappt der Knopf nicht? In thalixcrypt unter Zuhause → „Code eingeben“ tippen:', 'Noch keine App? Hier starten'];
  res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
  res.end(`<!doctype html><html lang="${en ? 'en' : 'de'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>thalixcrypt – ${T[0]}</title><style>
body{margin:0;background:#0E0E0C;color:#F0F3EC;font-family:system-ui,sans-serif;padding:40px 22px}
h1{font-size:30px;margin:0 0 14px}p{color:#C7CAC1;line-height:1.5}.h{color:#9A9D96;font-size:14px;margin-top:26px}
.btn{display:block;text-align:center;background:#BDFC4D;color:#0E0E0C;font-weight:800;font-size:18px;padding:18px;border-radius:18px;text-decoration:none;margin-top:18px}
.sec{background:#161815;color:#F0F3EC;border:1px solid #2a2c28}.code{font:800 34px/1 ui-monospace,Menlo,monospace;letter-spacing:6px;color:#BDFC4D;text-align:center;margin:10px 0 4px}
</style></head><body><h1>${T[0]}</h1><p>${T[1]}</p>
<a class="btn" id="b" href="thalixcrypt://zuhause/${code}">${T[2]}</a>
<script>var h=/^#([0-9a-f]{32})$/i.exec(location.hash);if(h)document.getElementById('b').href+='#'+h[1].toLowerCase()</script>
<p class="h">${T[3]}</p><div class="code">${code.slice(0, 3)} ${code.slice(3)}</div>
<a class="btn sec" href="/${en ? 'home/setup' : 'zuhause'}">${T[4]}</a>
</body></html>`);
});
// iPhone (0.40.14, App 0.160): Prüf- und Zuhause-Links öffnen direkt die App, ohne unsere Seite dazwischen – so sieht auch ein
// übernommener Server das Geheimnis hinter „#“ nicht. Apple holt diese Datei selbst ab und merkt sie sich.
route('GET', /^\/(?:\.well-known\/)?apple-app-site-association$/, async (req, res) => {
  send(res, 200, {applinks: {details: [{appIDs: ['QGZDW6BT8L.de.thalixcrypt.app'], components: [{'/': '/p/*'}, {'/': '/z/*'}, {'/': '/i/*', '?': {z: '1'}}]}]}});
});
// Android-App-Links (0.22.0): erlaubt der App, https://thalixcrypt.de/p/… direkt zu öffnen (Fingerabdruck des Signatur-Zertifikats)
route('GET', /^\/\.well-known\/assetlinks\.json$/, async (req, res) => {
  res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600'});
  // 0.33.0: Webseiten-Fassung hat ab App 0.131 einen eigenen Schlüssel (alter bleibt für Handys vor dem Wechsel)
  res.end(JSON.stringify([{relation: ['delegate_permission/common.handle_all_urls'], target: {namespace: 'android_app', package_name: 'com.cipher',
    sha256_cert_fingerprints: [
      '57:19:B9:EE:0F:B9:56:94:36:D6:79:52:CC:EE:06:C8:2D:86:29:77:10:C6:E8:D1:10:97:59:97:F0:EE:E7:C5',
      'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C',
    ]}},
  // 0.37.5 (25.11., Play-Start): Play-Fassung de.thalixcrypt.app, Schlüssel = Google-App-Signatur (Play Console → App-Signatur)
  // 0.40.2 (22.12.): Google signiert inzwischen mit einem neuen („quantenbereiten“) Schlüssel – alter bleibt mit drin
  {relation: ['delegate_permission/common.handle_all_urls'], target: {namespace: 'android_app', package_name: 'de.thalixcrypt.app',
    sha256_cert_fingerprints: [
      '00:FE:54:92:4A:74:D9:5C:32:7F:2D:28:C5:BB:D7:FA:B4:FD:22:55:55:C9:84:85:EE:2F:76:E0:D7:2C:E7:7D',
      '2A:94:DC:84:58:D1:01:19:4D:24:B5:A6:FF:B6:2B:DD:2A:62:32:FB:66:15:3F:23:E3:F1:81:CC:7D:57:7C:1D',
    ]}}]));
});

// --- Home-Assistant-Add-on (0.23.0, User 25.10.: „eigener Server“ statt GitHub). Home Assistant holt Add-on-Quellen per git
// (flach, --depth 1 – geht nur über „smart HTTP“), darum hier nur Lesen über `git upload-pack`. Repository: homeassistant.git (bare).
const HA_REPO = path.join(__dirname, 'homeassistant.git');
const pkt = s => (s.length + 4).toString(16).padStart(4, '0') + s;
// Im Browser: Erklärseite, Home Assistant selbst fragt nur info/refs + git-upload-pack
// 23.11. (User): Erklärseite heißt jetzt /home (Seite 2 „thalixcrypt + Home Assistant“), /homeassistant im Browser leitet dorthin
route('GET', /^\/homeassistant\/?$/, async (req, res, m, url) => {
  res.writeHead(301, {Location: '/home' + url.search});
  res.end();
});
route('GET', /^\/docker\/?$/, async (req, res, m, url) => sendPage(res, pickLang(req, url), 'docker')); // Home Assistant im Docker-Container (31.12.)
route('GET', /^\/home\/?$/, async (req, res, m, url) => sendPage(res, pickLang(req, url), 'zuhause-ha'));
// Landingpage für neue Home-Assistant-Nutzer (0.35.0, User 18.11.): /zuhause (DE) und /home/setup (EN, bis 23.11. /home) zeigen
// dieselbe Seite; ohne ?lang entscheidet die Adresse die Sprache
// 29.12.: Apps bis 0.157 öffnen immer /zuhause ohne ?lang → wer erkennbar kein Deutsch eingestellt hat, kommt auf die englische
// Seite. Google schickt keine Sprache mit und sieht weiter beide Adressen in ihrer Sprache.
route('GET', /^\/(zuhause|home\/setup)\/?$/, async (req, res, m, url) => {
  if (m[1] === 'zuhause' && !url.searchParams.get('lang') && req.headers['accept-language'] && pickLang(req, url) === 'en') {
    res.writeHead(302, {Location: '/home/setup' + url.search, Vary: 'Accept-Language', 'Cache-Control': 'no-cache'});
    return res.end();
  }
  sendPage(res, pathLang(req, url, m[1] === 'zuhause'), 'zuhause');
});
// KI-Agenten (0.25.0): /ki-agent und /ai-agent (auch /openclaw, /hermes) zeigen dieselbe Seite in der gewählten Sprache
route('GET', /^\/(ki-agent|ai-agent|openclaw|hermes)\/?$/, async (req, res, m, url) =>
  sendPage(res, pathLang(req, url, m[1] === 'ki-agent' ? true : m[1] === 'ai-agent' ? false : undefined), 'ki-agent'));
// 0.38.2 (Sicherheitsprüfung 03.12.): jeder Abruf startet ein git-Programm – höchstens 4 gleichzeitig, 60 je Stunde und Adresse
let gitRunning = 0;
function gitSlot(req, res) {
  if (gitRunning >= 4 || limited('git:' + ipKey(req), 60, 3600000)) {
    req.resume();
    send(res, 429, {error: 'too_many_requests'});
    return false;
  }
  gitRunning++;
  res.on('close', () => gitRunning--);
  return true;
}
route('GET', /^\/homeassistant\/info\/refs$/, async (req, res, m, url) => {
  if (url.searchParams.get('service') !== 'git-upload-pack' || !fs.existsSync(HA_REPO)) {
    return send(res, 404, {error: 'nicht gefunden'});
  }
  if (!gitSlot(req, res)) {
    return;
  }
  const p = spawn('git', ['upload-pack', '--stateless-rpc', '--advertise-refs', HA_REPO]);
  res.writeHead(200, {'Content-Type': 'application/x-git-upload-pack-advertisement', 'Cache-Control': 'no-cache'});
  res.write(pkt('# service=git-upload-pack\n') + '0000');
  p.stdout.pipe(res);
  p.on('error', () => res.destroy());
});
route('POST', /^\/homeassistant\/git-upload-pack$/, async (req, res) => {
  if (!fs.existsSync(HA_REPO)) {
    return send(res, 404, {error: 'nicht gefunden'});
  }
  if (!gitSlot(req, res)) {
    return;
  }
  const p = spawn('git', ['upload-pack', '--stateless-rpc', HA_REPO]);
  const kill = setTimeout(() => p.kill(), 60000);
  p.on('close', () => clearTimeout(kill));
  p.on('error', () => res.destroy());
  p.stdin.on('error', () => {});
  let size = 0;
  const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(zlib.createGunzip()) : req;
  body.on('data', c => {
    size += c.length;
    if (size > 1e6) {
      p.kill();
      req.destroy();
    }
  });
  body.on('error', () => p.kill());
  body.pipe(p.stdin);
  res.writeHead(200, {'Content-Type': 'application/x-git-upload-pack-result', 'Cache-Control': 'no-cache'});
  p.stdout.pipe(res);
});

// --- Hermes-Agent-Plugin (0.24.0, User 25.10.: Nachrichten der KI über thalixcrypt statt Telegram): Installationsskript + Paket
// … und OpenClaw-Plugin (0.25.0, gleicher Bot): /openclaw/install.sh + thalixcrypt-openclaw.tgz
const AGENT_FILES = {
  'hermes/install.sh': 'text/x-shellscript; charset=utf-8',
  'hermes/thalixcrypt-hermes.tgz': 'application/gzip',
  'openclaw/install.sh': 'text/x-shellscript; charset=utf-8',
  'openclaw/thalixcrypt-openclaw.tgz': 'application/gzip',
  'docker/thalixcrypt-docker.tgz': 'application/gzip', // Home Assistant im Docker-Container (30.12.)
};
route('GET', /^\/((?:hermes|openclaw|docker)\/[a-z.-]+)$/, async (req, res, m) => {
  const type = AGENT_FILES[m[1]];
  const file = path.join(__dirname, m[1]);
  if (!type || !fs.existsSync(file)) {
    return send(res, 404, {error: 'not_found'});
  }
  res.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-cache'});
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});

// --- Einladungs-Seite für den Browser (wenn jemand den Link ohne App öffnet)
route('GET', /^\/i\/([A-Za-z0-9_-]{16,40})$/, async (req, res, m, url) => {
  const valid = !!findInvite(m[1]);
  const home = url.searchParams.get('z') === '1'; // Familien-Link ins Zuhause (0.40.12)
  const en = home && pickLang(req, url) === 'en';
  const app = `cipher://einladung/${m[1]}${home ? '?z=1' : ''}`;
  // 0.40.15: Geheimnis hinter „#“ (bekommt der Server nicht) nur an den Knopf weiterreichen
  const pass = "<script>var h=/^#([0-9a-f]{32})$/i.exec(location.hash);if(h)document.getElementById('b').href+='#'+h[1].toLowerCase()</script>";
  res.writeHead(valid ? 200 : 404, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'});
  res.end(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>thalixcrypt – Einladung</title><style>
body{margin:0;background:#0E0E0C;color:#F0F3EC;font-family:system-ui,sans-serif;padding:40px 22px}
h1{font-size:34px;margin:0 0 2px}.s{color:#BDFC4D;font-weight:700;margin:0 0 18px}h1 i{display:inline-block;width:12px;height:12px;background:#BDFC4D;border-radius:3px;margin-right:10px}
p{color:#C7CAC1;line-height:1.5}.h{color:#9A9D96;font-size:14px}
.btn{display:block;text-align:center;background:#BDFC4D;color:#0E0E0C;font-weight:800;font-size:18px;padding:18px;border-radius:18px;text-decoration:none;margin-top:18px}
.sec{background:#161815;color:#F0F3EC;border:1px solid #2a2c28}
</style></head><body><h1><i></i>thalixcrypt</h1><p class="s">deine Daten gehören dir!</p>
${valid && home
    ? en
      ? `<p style="font-size:20px;color:#F0F3EC;font-weight:700">🏠 You’re invited to join a home.</p><p>You get alarms and alerts from the house on your phone and can chat with each other, end-to-end encrypted.</p>
<a class="btn" id="b" href="${app}">Open in thalixcrypt</a>${pass}
<a class="btn sec" href="/test">Don’t have the app? Get it for free</a>
<p class="h">After installing, <b>open this link once more</b>. It works once and for 24 hours. Only accept if you know who sent it.</p>`
      : `<p style="font-size:20px;color:#F0F3EC;font-weight:700">🏠 Du bist in ein Zuhause eingeladen.</p><p>Du bekommst Alarm und Meldungen des Hauses aufs Handy, und ihr könnt euch schreiben, Ende-zu-Ende verschlüsselt.</p>
<a class="btn" id="b" href="${app}">In thalixcrypt öffnen</a>${pass}
<a class="btn sec" href="/testen">Noch keine App? Hier kostenlos laden</a>
<p class="h">Nach der Installation <b>diesen Link noch einmal öffnen</b>. Er gilt einmal und 24 Stunden. Nur annehmen, wenn du weißt, von wem er kommt.</p>`
    : valid
    ? `<p>Du wurdest zu einem privaten, verschlüsselten Chat eingeladen.</p>
<a class="btn" href="${app}">In thalixcrypt öffnen</a>
<a class="btn sec" href="/testen">Noch keine App? Hier kostenlos laden</a>
<p class="h">Für iPhone und Android, mit Anleitung. Nach der Installation diesen Link einfach noch einmal öffnen – der Link gilt nur einmal.</p>`
    : '<p>Diese Einladung ist abgelaufen oder wurde schon benutzt. Bitte frag nach einem neuen Link.</p><a class="btn sec" href="/testen">thalixcrypt kostenlos laden</a>'}
</body></html>`);
});

// 0.38.3 Pflicht-Update (User 03.12., Entwurf docs/entwuerfe/pflicht-update.png): Apps ab 0.140 schicken X-App-Build mit.
// Steht in data/min-build.json {"build": n} eine Mindestversion, bekommt jede ältere App auf alle /api-Anfragen nur noch
// 426 update_required → Vollbild „Bitte aktualisieren“. Ohne Datei (oder eigener Server ohne sie): keine Sperre.
// Ältere Apps (< 140) schicken die Kopfzeile nicht und sind davon nicht betroffen.
const MIN_BUILD_FILE = path.join(DATA_DIR, 'min-build.json');
let minBuild = {n: 0, checked: 0};
function currentMinBuild() {
  if (Date.now() - minBuild.checked > 60000) {
    minBuild.checked = Date.now();
    try {
      minBuild.n = Number(JSON.parse(fs.readFileSync(MIN_BUILD_FILE, 'utf8')).build) || 0;
    } catch {
      minBuild.n = 0;
    }
  }
  return minBuild.n;
}
const UPDATE_FREE = /^\/api\/(health|app\/latest)$/; // Download der neuen Version muss immer gehen
async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const build = Number(req.headers['x-app-build']) || 0;
    if (build && url.pathname.startsWith('/api/') && !UPDATE_FREE.test(url.pathname)) {
      const min = currentMinBuild();
      if (min && build < min) {
        req.resume();
        return send(res, 426, {error: 'update_required', min});
      }
    }
    for (const r of routes) {
      const m = r.method === req.method && r.pattern.exec(url.pathname);
      if (m) {
        return await r.handler(req, res, m, url);
      }
    }
    send(res, 404, {error: 'not_found'});
  } catch (err) {
    send(res, err.status || 500, {error: err.status ? 'bad_request' : 'server_error'});
    if (!err.status) {
      console.error(`[${new Date().toISOString()}] Fehler:`, err.message);
    }
  }
}
// 0.38.0: eigener Server mit eigenem Zertifikat → https direkt hier (sonst macht das Caddy davor)
const server = TLS_CERT && TLS_KEY ? https.createServer({cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY)}, handle) : http.createServer(handle);

server.requestTimeout = 180 * 60 * 1000; // große Dateien über langsames Netz (0.15.0; 0.31.0: 90 min für 500 MB; 0.40.1: 180 min für 1 GB)

async function main() {
  loadDb();
  DUMMY_HASH = await makeSecretHash(crypto.randomBytes(16).toString('hex'));
  cleanupSessions();
  cleanupExpired();
  nina?.start();
  setInterval(cleanupSessions, 60 * 60 * 1000).unref();
  setInterval(cleanupExpired, 60 * 60 * 1000).unref();
  relay.cleanup(db);
  if (RELAY_URL && !push.enabled()) {
    relay.wrap(push, voip, DATA_DIR, RELAY_URL, VERSION);
    console.log(`[${new Date().toISOString()}] Benachrichtigungen über ${RELAY_URL} (ohne Inhalt)`);
  }
  // 0.38.0: Add-ons im selben Home Assistant (Zuhause) sprechen über eine nur im Gerät erreichbare Leitung mit dem Server
  if (LOCAL_PORT) {
    http.createServer(handle).listen(LOCAL_PORT, '127.0.0.1');
  }
  server.listen(PORT, HOST, () => {
    console.log(`[${new Date().toISOString()}] cipher-server ${VERSION} läuft auf ${TLS_CERT ? 'https' : 'http'}://${HOST}:${PORT}`);
  });
}

function shutdown() {
  clearTimeout(saveTimer);
  saveNow();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

if (require.main === module) {
  main();
}

module.exports = {server, main, _db: () => db, _checkRemind: checkRemind};
