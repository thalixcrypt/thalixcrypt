// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// thalixcrypt-Bot für Home Assistant (Add-on, User 25.10.2026: „Home Assistant soll Nachrichten verschicken können,
// wenn z. B. ein Fenster offen steht“). Nutzt denselben Verschlüsselungs-Kern wie die App (MLS mit X-Wing, Ende-zu-Ende).
//
//  Home Assistant → Handy:  Ereignis „thalixcrypt_send“ {message, to?}        → verschlüsselte Nachricht an die erlaubten Nutzer
//  Handy → Home Assistant:  Nachricht an den Bot                              → Ereignis „thalixcrypt_message“ {from, text}
//  Knopf in HA → Alarmanlage: Ereignis „thalixcrypt_arm“ {on?, by?}            → scharf/aus (ohne on = umschalten, aus beendet laufenden Alarm)
//  Schlüssel eines Nutzers geändert → gesperrt, bis Ereignis „thalixcrypt_trust“ {user} (Skript in HA, 1.14.0)
//
// Nur Nutzer aus „allowed_users“ werden Kontakt des Bots; alle anderen Anfragen bleiben unbeantwortet.
//
// Hermes-Agent (User 25.10.: „Nachrichten statt über Telegram über den Messenger“): mit THX_API_PORT läuft zusätzlich
// eine kleine Schnittstelle nur auf 127.0.0.1 (Schlüssel in $THX_DATA/api-token), die das Hermes-Plugin nutzt:
//  GET /events?after=<n>&wait=<s>  → eingegangene Nachrichten   POST /send {to, text}  → verschlüsselt senden   GET /status
import {webcrypto, randomBytes, timingSafeEqual, createDecipheriv, createCipheriv, createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import {execFile} from 'node:child_process';
import WebSocket from 'ws';
import {subtleShim} from '../../app/src/crypto/subtleShim';
import {setServer, call} from './shims/serverApi';
import {ensureKeyPackages} from '../../app/src/crypto/mls';
import {httpTransport} from '../../app/src/messaging/transport';
import {e2eTransport} from '../../app/src/messaging/e2eTransport';
import {seal, open} from '../../app/src/messaging/envelope';
import {makeRecoveryWords} from '../../app/src/lib/recoveryWords';
import {buildHaState, haServiceCall, type HaItem, type HaNetDev, type HaState, type ScanResult} from '../../app/src/home/haModel';
import {scanHome, type Found} from './scan';
import {radioSound} from './radioSound';
import {FIRETV_KEYS, MAX_CUSTOM, ONKYO_INPUT, ONKYO_NET, RC_DEVS, TV_KEYS, type RcDev, type RcView} from '../../app/src/home/haRemote';
import {applyFamSet, famCanControl, famView, type FamFile} from '../../app/src/home/haFamily';
import {SAY_PAUSE_MS, SAY_ROUNDS, sayVolume, validSayReq, type RadioSet, type SayStatus} from '../../app/src/home/haSay';
import {MON_DEFAULT, MON_EVERY_MS, isMesh, monDur, monStep, type MonSet, type MonTrack, type MonView} from '../../app/src/home/haMon';
import {applyChange, defaultRules, validRules, validAlarmCfg, wxKindOf, ALARM_CFG_DEFAULT, ENTRY_NAME, RULE_LEVEL, WX_DEFAULT, WX_INFO, type AlarmCfg, type ArmMode, type HaArm, type HaRule, type HaRulesView, type HomeNote, type HomeWarn, type Level, type RuleKind} from '../../app/src/home/haRules';

Object.defineProperty(globalThis, 'crypto', {
  value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto), subtle: subtleShim},
  configurable: true,
});

const DATA = process.env.THX_DATA || '/data';
declare const __BOT_VERSION__: string; // setzt build.mjs aus config.yaml
const VERSION = __BOT_VERSION__;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);

type Options = {name?: string; allowed_users: string[]; server?: string; greeting?: boolean; greeting_text?: string; alarm_sound?: boolean; radio_pin?: string; radio_ignore?: string[]};
const readJson = <T>(f: string): T | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) as T;
  } catch {
    return null;
  }
};
const writeJson = (f: string, v: unknown) => fs.writeFileSync(path.join(DATA, f), JSON.stringify(v, null, 1), {mode: 0o600});

const opts = readJson<Options>('options.json') ?? {};
// Name des Bots: früher von Hand eingetragen (bleibt für alte Installationen + KI-Agent), ab 1.16.0 im Zuhause-Modus
// ohne Formular: nach dem Verbinden heißt das Konto <besitzer>_zuhause bzw. _home (vergibt der Server, User 18.11.)
let NAME = opts.name?.trim() || readJson<{name: string}>('account.json')?.name || '';
if (NAME && !/^[A-Za-z0-9_.]{3,32}$/.test(NAME)) {
  log('FEHLER: Der Name des Bots darf nur Buchstaben, Zahlen, _ und . enthalten (3–20 Zeichen).');
  process.exit(1);
}
const API_PORT = Number(process.env.THX_API_PORT) || 0;
// s6-overlay im Basis-Image gibt die Umgebung des Containers nicht an CMD weiter (01.11., erster Test auf echtem HA:
// „SUPERVISOR_TOKEN fehlt“) → zur Not aus der von s6 abgelegten Datei lesen.
if (!process.env.SUPERVISOR_TOKEN) {
  try {
    process.env.SUPERVISOR_TOKEN = fs.readFileSync('/run/s6/container_environment/SUPERVISOR_TOKEN', 'utf8').trim() || undefined;
  } catch {}
}
const HA_MODE = !!(process.env.SUPERVISOR_TOKEN || process.env.THX_HA_URL);
// Support-Konto (User 30.11.): THX_OPEN=1 nimmt ohne Home Assistant JEDE Kontaktanfrage an und reicht Nachrichten aller Kontakte weiter
const OPEN = !HA_MODE && process.env.THX_OPEN === '1';
if (!NAME && !HA_MODE) {
  log('FEHLER: Bitte einen Namen für den Bot angeben (3–20 Zeichen: Buchstaben, Zahlen, _ und .).');
  process.exit(1);
}
// Töne der Alarmanlage über Internetradios im Haus (Ordner sounds/ gibt es nur im Add-on, nicht bei Hermes/OpenClaw)
// Abgeschaltete Radios (24.11.: in der App unter „Radios verwalten“, User: jeder soll das ohne Hilfe können) – radios.json
// {off: Kennungen/Adressen/Namen, cfg: zuletzt gesehene Einstellung radio_ignore}. Neue Einträge in radio_ignore kommen dazu,
// danach gilt die App (wer ein Radio dort wieder einschaltet, muss es nicht auch aus dem Formular löschen).
const radioCfg = readJson<{off: string[]; cfg: string[]}>('radios.json') ?? {off: [], cfg: []};
{
  const cfg = (opts.radio_ignore || []).map(x => x.trim().toLowerCase()).filter(Boolean);
  const neu = cfg.filter(x => !radioCfg.cfg.includes(x) && !radioCfg.off.includes(x));
  if (neu.length || cfg.join() !== radioCfg.cfg.join()) {
    radioCfg.off.push(...neu);
    radioCfg.cfg = cfg;
    try {
      writeJson('radios.json', radioCfg);
    } catch {}
  }
}
const sound = HA_MODE && opts.alarm_sound !== false ? radioSound({pin: opts.radio_pin, off: () => radioCfg.off, dir: path.join(__dirname, 'sounds'), log}) : null;
const GREETING = opts.greeting_text?.trim() ||
  (HA_MODE
    ? 'Hallo! Ich bin dein Zuhause – das thalixcrypt-Add-on in deinem Home Assistant. Ab jetzt bekommst du hier Nachrichten von deinem Zuhause. Schreib „ping“, um die Verbindung zu testen.'
    : `Hallo! Hier ist ${opts.name}. Ab jetzt erreichst du mich hier – verschlüsselt.`);
const lc = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
// Eigener Server im selben Home Assistant (Add-on „thalixcrypt Server“, 30.11.): ein noch nicht verbundenes Zuhause nimmt
// automatisch diesen (Leitung nur innerhalb des Geräts). Schon verbundene bleiben, wo ihr Konto ist (account.json server).
const LOCAL_SERVER = (() => {
  try {
    const i = JSON.parse(fs.readFileSync('/share/thalixcrypt-server/info.json', 'utf8')) as {url?: string};
    return typeof i.url === 'string' && /^http:\/\/127\.0\.0\.1:\d+$/.test(i.url) ? i.url : '';
  } catch {
    return '';
  }
})();
const ACC_SERVER = readJson<{server?: string}>('account.json');
const SERVER = (
  opts.server ||
  (LOCAL_SERVER && (!ACC_SERVER || ACC_SERVER.server === LOCAL_SERVER) ? LOCAL_SERVER : ACC_SERVER?.server) ||
  'https://thalixcrypt.de'
).replace(/\/+$/, '');
const OWN_SERVER = SERVER !== 'https://thalixcrypt.de';
setServer(SERVER);
// Besitzer = wer in der App „Verbinden“ getippt hat (pair.json, 1.16.0). allowed_users bleibt für Profis/alte Installationen.
const OWNER = () => lc(readJson<{owner: string}>('pair.json')?.owner || '');
const ALLOWED = new Set<string>();
// ---------- Familie (1.17.0, User 18.11., Entwurf docs/entwuerfe/zuhause-familie.png): der Besitzer lädt in der App ein
// (members.json). Erlaubt = Besitzer + angenommene Einladungen + Formular „Erlaubte Nutzer“ (ohne vom Besitzer Entfernte).
// Beim ersten Start werden die Formular-Einträge einmal als „Familie“ übernommen, damit der Besitzer sie in der App sieht.
let fam: FamFile = readJson<FamFile>('members.json') ?? {
  v: 1,
  m: Object.fromEntries((opts.allowed_users || []).map(lc).slice(OWNER() ? 0 : 1).filter(u => u && u !== OWNER()).map(u => [u, {r: 'fam' as const, st: 'ok' as const, at: Date.now()}])),
  gone: [],
};
const saveFam = () => writeJson('members.json', fam);
function rebuildAllowed() {
  ALLOWED.clear();
  const ok = Object.entries(fam.m).filter(([, x]) => x.st === 'ok').map(([u]) => u);
  for (const u of [OWNER(), ...(opts.allowed_users || []).map(lc).filter(u => !fam.gone.includes(u)), ...ok]) {
    if (u) {
      ALLOWED.add(u);
    }
  }
}
rebuildAllowed();
// „Nur Meldungen“ darf nichts steuern (Befehle, Alarmanlage, Fernbedienung, Suche, Text-Befehle an Home Assistant)
const canControl = (u: string) => famCanControl(fam, u);

// ---------- Verbinden per Tipp (1.16.0, User 18.11.: „alles am Handy, nichts eintippen“)
// Ohne Namen und ohne Konto: Code beim Server holen, in Home Assistant als Mitteilung mit Link zeigen, warten bis der
// Besitzer in der App „Verbinden“ tippt. Dann vergibt der Server den Namen, das Add-on legt das Konto an.
const haNote = async (service: 'create' | 'dismiss', data: object) => {
  const base = process.env.THX_HA_URL ? process.env.THX_HA_URL.replace(/^ws/, 'http').replace(/\/websocket$/, '') : 'http://supervisor/core/api';
  await fetch(`${base}/services/persistent_notification/${service}`, {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + (process.env.SUPERVISOR_TOKEN || process.env.THX_HA_TOKEN), 'Content-Type': 'application/json'},
    body: JSON.stringify({notification_id: 'thalixcrypt_pair', ...data}),
    signal: AbortSignal.timeout(15000),
  }).catch(e => log('Mitteilung in Home Assistant:', e?.message || e));
};
async function pairHome(): Promise<void> {
  for (;;) {
    const p = await call<{code: string; secret: string; minutes: number}>('/api/pair', {method: 'POST', body: '{}'});
    if (!p.ok) {
      log('Verbinden: Server nicht erreichbar –', p.error, '– neuer Versuch in 60 s');
      await new Promise(r => setTimeout(r, 60000));
      continue;
    }
    const {code, secret} = p.data;
    // eigener Server: Link direkt in die App (die Seite /z/ liegt nur auf thalixcrypt.de)
    const link = OWN_SERVER ? `thalixcrypt://zuhause/${code}` : `${SERVER}/z/${code}`;
    const pretty = code.slice(0, 3) + '-' + code.slice(3);
    log(`Verbinden: Mitteilung „Mit thalixcrypt verbinden“ in Home Assistant – Link ${link} (Code ${pretty}).`);
    await haNote('create', {
      title: 'Mit thalixcrypt verbinden',
      message: `**[In thalixcrypt öffnen](${link})**\n\nTippe auf den Link – thalixcrypt öffnet sich und verbindet dein Zuhause mit deinem Handy. ` +
        `Der Link gilt ${p.data.minutes} Minuten und nur einmal.\n\nKein Handy zur Hand? In thalixcrypt unter Zuhause → „Code eingeben“: **${pretty}**` +
        `\n\n---\n\n**[Open in thalixcrypt](${OWN_SERVER ? link : link + '?lang=en'})** – tap to connect your home with your phone. Code: **${pretty}**`,
    });
    for (;;) {
      await new Promise(r => setTimeout(r, 3000));
      const st = await call<{waiting?: boolean; owner?: string; name?: string}>('/api/pair/status', {method: 'POST', body: JSON.stringify({code, secret})});
      if (!st.ok) {
        if (st.status === 410 || st.status === 404) {
          log('Verbinden: Code abgelaufen – neuer Code.');
          break;
        }
        continue; // Server kurz weg → weiter warten
      }
      if (st.data.owner && st.data.name) {
        const password = randomBytes(24).toString('base64url');
        const r = await call<{token: string}>('/api/register', {method: 'POST', body: JSON.stringify({username: st.data.name, password, recoveryPhrase: makeRecoveryWords().join(' '), pair: {code, secret}})});
        if (!r.ok) {
          log('Verbinden: Konto konnte nicht angelegt werden –', r.error);
          break;
        }
        writeJson('account.json', {name: st.data.name, password, server: SERVER});
        writeJson('pair.json', {owner: st.data.owner, at: Date.now()});
        NAME = st.data.name;
        ALLOWED.add(lc(st.data.owner));
        log(`Verbunden mit ${st.data.owner} – Konto „${NAME}“ angelegt.`);
        await haNote('dismiss', {});
        return;
      }
    }
  }
}

// ---------- Konto: beim ersten Start anlegen (zufälliges Passwort, bleibt nur im Add-on-Ordner)
type Account = {name: string; password: string};
async function login(): Promise<string> {
  let acc = readJson<Account>('account.json');
  if (acc && opts.name?.trim() && lc(acc.name) !== lc(opts.name)) {
    log(`FEHLER: Der Bot ist schon als „${acc.name}“ angemeldet. Den Namen bitte nicht mehr ändern (oder das Add-on neu installieren).`);
    process.exit(1);
  }
  if (!acc) {
    const password = randomBytes(24).toString('base64url');
    const r = await call<{token: string}>('/api/register', {method: 'POST', body: JSON.stringify({username: NAME, password, recoveryPhrase: makeRecoveryWords().join(' ')})});
    if (!r.ok) {
      log(r.status === 409 ? `FEHLER: Der Name „${NAME}“ ist schon vergeben – bitte einen anderen wählen.` : `FEHLER: Konto konnte nicht angelegt werden (${r.error}).`);
      process.exit(1);
    }
    acc = {name: NAME, password};
    writeJson('account.json', {...acc, server: SERVER});
    log(`Konto „${NAME}“ angelegt.`);
  }
  for (;;) {
    const r = await call<{token: string}>('/api/login', {method: 'POST', body: JSON.stringify({username: acc.name, password: acc.password})});
    if (r.ok) {
      return r.data.token;
    }
    log('Anmeldung fehlgeschlagen:', r.error, '– neuer Versuch in 60 s');
    await new Promise(res => setTimeout(res, 60000));
  }
}

const rid = () => randomBytes(15).toString('base64url');
type State = {greeted: string[]; told?: string[]; batLow?: string[]; trustV?: number; trustTold?: string[]; avatarSent?: Record<string, number>; invited?: Record<string, number>; warnTold?: string[]}; // told: schon gemeldete Updates („entity@version“), batLow: schon gemeldete leere Batterien
const state: State = readJson<State>('state.json') ?? {greeted: []};

// ---------- Benachrichtigungen (03.11., Entwurf docs/entwuerfe/zuhause-meldungen.png) + Alarmanlage (zuhause-alarmknopf.png)
// Regeln in rules.json: pro Vorfall wer die Meldung bekommt und ob es ein Notfall ist. Ändern darf nur der Verwalter
// (erster Eintrag in allowed_users), die anderen nur sich selbst bei normalen Meldungen an-/abmelden.
// Verwalter = Besitzer aus dem Verbinden, sonst (alte Installationen) erster Eintrag in allowed_users
let ADMIN = '';
let PEOPLE: string[] = [];
type RulesFile = {v: number; rules: HaRule[]; known: string[]; arm: HaArm; ac?: AlarmCfg}; // ac fehlt = Verwalter hat noch nichts eingestellt (19.12.)
let rules: RulesFile = {v: 1, rules: [], known: [], arm: {on: false, at: 0, by: ''}};
function initRules() {
  ADMIN = OWNER() || lc(opts.allowed_users?.[0] || '');
  PEOPLE = [...ALLOWED];
  const rf0 = readJson<RulesFile>('rules.json');
  rules = {
    v: rf0?.v ?? 1,
    rules: validRules(rf0?.rules ?? defaultRules(PEOPLE, ADMIN), PEOPLE, ADMIN),
    known: rf0?.known ?? PEOPLE,
    arm: rf0?.arm ?? {on: false, at: 0, by: ''},
    ...(rf0?.ac ? {ac: validAlarmCfg(rf0.ac)} : {}),
  };
  // neu erlaubte Personen bekommen die Notfälle gleich mit (der Verwalter kann es danach ändern)
  const fresh = PEOPLE.filter(u => !rules.known.includes(u));
  if (fresh.length) {
    rules.rules = rules.rules.map(r => (r.e ? {...r, u: [...new Set([...r.u, ...fresh])]} : r));
  }
  rules.known = PEOPLE;
}
const saveRules = () => writeJson('rules.json', rules);
const MOTION = ['motion', 'occupancy', 'presence']; // Bewegungsmelder (zählen nur bei „Abwesend“)
// Meldungen-Liste (19.11., Meldestufen): to = an wen; cap = wessen App die Liste kennt (hat ha-notes-req geschickt) –
// an die gehen Hinweise der Stufe 3 nur noch in die Liste (ohne Ton), ältere Apps bekommen weiter eine Chat-Nachricht
type NotesFile = {list: (HomeNote & {to: string[]})[]; cap: string[]};
const notes: NotesFile = readJson<NotesFile>('notes.json') ?? {list: [], cap: []};
const saveNotes = () => writeJson('notes.json', notes);
// Familie geändert: Liste neu, Regeln ohne Entfernte, Neue bekommen die Notfälle (wie beim Start)
function peopleChanged() {
  rebuildAllowed();
  PEOPLE = [...ALLOWED];
  const fresh = PEOPLE.filter(u => !rules.known.includes(u));
  rules.rules = validRules(rules.rules, PEOPLE, ADMIN);
  if (fresh.length) {
    rules.rules = rules.rules.map(r => (r.e ? {...r, u: [...new Set([...r.u, ...fresh])]} : r));
  }
  rules.known = PEOPLE;
  rules.v++;
  saveRules();
}


async function main() {
  if (!NAME) {
    log(`thalixcrypt-Bot ${VERSION}: noch nicht verbunden – warte auf „Mit thalixcrypt verbinden“ in Home Assistant.`);
    await pairHome();
  }
  initRules();
  log(`thalixcrypt-Bot ${VERSION} startet als „${NAME}“, erlaubt: ${[...ALLOWED].join(', ') || '–'}`);
  if (!ALLOWED.size) {
    log('Hinweis: Noch kein erlaubter Nutzer eingetragen (allowed_users) – der Bot nimmt niemanden als Kontakt an.');
  }
  let token = await login();
  await ensureKeyPackages(token, NAME);
  // ---------- Ausweis-Prüfung (1.14.0, Sicherheitsprüfung 18.11.): wechselt der Schlüssel eines erlaubten Nutzers (neues Handy –
  // oder jemand mit Server-Zugang gibt sich als er aus), nimmt der Bot von ihm nichts mehr an und schickt ihm nichts mehr,
  // bis jemand in Home Assistant das Skript „thalixcrypt: <name> wieder freigeben“ ausführt (Ereignis thalixcrypt_trust).
  const blocked = new Set<string>();
  const onTrustChange = (peer: string) => {
    if (HA_MODE && ALLOWED.has(lc(peer))) { // ohne Home Assistant (KI-Agent) gibt es keinen Freigabe-Weg → wie bisher
      blocked.add(lc(peer));
      trustAlarm(lc(peer)).catch(e => log('Schlüsselwechsel melden:', e?.message || e));
    }
  };
  // nach außen: alles an gesperrte Nutzer fällt weg (Stand, Meldungen, Lesebestätigungen …)
  const guarded = (tr: ReturnType<typeof e2eTransport>) => {
    const raw = tr.send.bind(tr);
    return {
      ...tr,
      rawSend: raw,
      send: ((to, id, payload, push) =>
        blocked.has(lc(to)) ? Promise.resolve({ok: false, status: 403, error: 'trust'}) : raw(to, id, payload, push)) as typeof tr.send,
    };
  };
  const makeT = (tok: string) => guarded(e2eTransport(httpTransport(tok), tok, NAME, {onTrustChange, holdOnChange: false}));
  let t = makeT(token);
  // Einmalig beim Umstieg auf 1.14.0: alte, nie bestätigte Wechsel gelten als bestätigt (sonst wären alle sofort ausgesperrt)
  if (!state.trustV) {
    for (const u of ALLOWED) {
      await t.ackChanged(u).catch(() => {});
    }
    state.trustV = 1;
    writeJson('state.json', state);
  }
  for (const u of HA_MODE ? ALLOWED : []) {
    if ((await t.trust(u).catch(() => null))?.changed) {
      blocked.add(u);
    }
  }
  let contacts = new Set<string>();
  let watchSent: string | null = null;

  const greetFail = new Map<string, number>();
  // Kontakte: erlaubte Nutzer anfragen bzw. ihre Anfragen annehmen
  const syncContacts = async () => {
    const ov = await t.overview();
    if (!ov.ok) {
      return;
    }
    contacts = new Set(ov.data.contacts.map(c => lc(c.username)));
    for (const r of ov.data.incoming) {
      if (OPEN || ALLOWED.has(lc(r.from)) || fam.m[lc(r.from)]?.st === 'inv') {
        const a = await t.acceptRequest(r.id);
        log(a.ok ? `Kontaktanfrage von ${r.from} angenommen.` : `Anfrage von ${r.from} nicht angenommen: ${a.ok ? '' : a.error}`);
        if (a.ok) {
          contacts.add(lc(r.from));
        }
      }
    }
    const out = new Set(ov.data.outgoing.map(o => lc(o.to)));
    // Eingeladene (Familie): Anfrage einmal schicken; angenommen = dabei, Anfrage verschwunden ohne Kontakt = abgelehnt
    let famMoved = false;
    for (const [u, x] of Object.entries(fam.m)) {
      if (x.st !== 'inv') {
        continue;
      }
      if (contacts.has(u)) {
        fam.m[u] = {r: x.r, st: 'ok', at: Date.now()};
        famMoved = true;
        log(`${u} hat die Einladung ins Zuhause angenommen (${x.r === 'msg' ? 'nur Meldungen' : 'Familie'}).`);
      } else if (!x.req) {
        const s = await t.sendRequest(u);
        fam.m[u] = {...x, req: Date.now(), ...(s.ok ? {} : {st: 'no' as const})};
        famMoved = true;
        log(s.ok ? `Einladung ins Zuhause an ${u} geschickt.` : `Einladung an ${u} nicht möglich: ${s.ok ? '' : s.error}`);
        if (s.ok && s.data.status === 'connected') {
          contacts.add(u);
          fam.m[u] = {r: x.r, st: 'ok', at: Date.now()};
        }
      } else if (!out.has(u)) {
        fam.m[u] = {r: x.r, st: 'no', at: Date.now()};
        famMoved = true;
        log(`${u} hat die Einladung ins Zuhause abgelehnt.`);
      }
    }
    if (famMoved) {
      fam = {...fam, v: fam.v + 1};
      saveFam();
      peopleChanged();
      if (ADMIN && contacts.has(ADMIN)) {
        await t.send(ADMIN, rid(), seal({t: 'ha-fam', f: famView(fam, ADMIN, ADMIN)}), false).catch(() => null);
      }
    }
    for (const u of ALLOWED) {
      if (!contacts.has(u) && !out.has(u)) {
        const s = await t.sendRequest(u);
        log(s.ok ? `Kontaktanfrage an ${u} geschickt – bitte in thalixcrypt annehmen.` : `Anfrage an ${u} nicht möglich: ${s.ok ? '' : s.error}`);
      }
    }
    // Zuhause-Wächter (Server 0.29.0): meldet sich der Bot 15 Min. nicht, sagt der Server den erlaubten Nutzern Bescheid
    const watch = [...contacts].filter(u => ALLOWED.has(u)).sort().join(',');
    if (HA_MODE && watch !== watchSent) {
      const w = await call<{users: string[]}>('/api/watch', {method: 'PUT', body: JSON.stringify({users: watch ? watch.split(',') : []})}, token);
      if (w.ok) {
        watchSent = watch;
        log(`Zuhause-Wächter: ${w.data.users.join(', ') || '–'} bekommen Bescheid, wenn ich mich 15 Minuten nicht melde.`);
      }
    }
    for (const u of contacts) {
      if ((OPEN || ALLOWED.has(u)) && !state.greeted.includes(u) && opts?.greeting !== false) {
        // 03.12.: neue Konten sind gleich mit dem Support verbunden – deren Handy hat dann evtl. noch keine Schlüssel hochgeladen.
        // Darum erst nach geglücktem Senden abhaken; im offenen Modus wird es alle 20 s erneut versucht.
        if ((greetFail.get(u) ?? 0) >= 30) {
          continue; // nach 30 Fehlversuchen (≈ halbe Stunde) bis zum nächsten Neustart Ruhe
        }
        if (!(await send(u, GREETING))) {
          greetFail.set(u, (greetFail.get(u) ?? 0) + 1);
          continue;
        }
        state.greeted.push(u);
        writeJson('state.json', state);
        if (ha) {
          await sendState(u); // neuer Kontakt → der App gleich sagen, dass hier das Zuhause ist
        }
      }
    }
    await syncAvatar();
  };

  // Profilbild (03.12., Support-Konto mit Logo): liegt $THX_DATA/avatar.jpg, bekommt jeder Kontakt es wie von der App
  // ({t:'avatar'} + verschlüsselt im Fotofach). Version = Änderungszeit der Datei → neues Bild geht von selbst neu raus.
  // Nachhol-Weg: fragt ein Kontakt per avatar-req, wird es ihm erneut geschickt.
  const syncAvatar = async () => {
    const file = path.join(DATA, 'avatar.jpg');
    if (!fs.existsSync(file)) {
      return;
    }
    const v = Math.floor(fs.statSync(file).mtimeMs / 1000);
    const sent = (state.avatarSent ??= {});
    const todo = [...contacts].filter(u => sent[u] !== v);
    if (!todo.length) {
      return;
    }
    const key = randomBytes(32);
    const iv = randomBytes(12);
    const ci = createCipheriv('aes-256-gcm', key, iv);
    const sealed = Buffer.concat([iv, ci.update(fs.readFileSync(file)), ci.final(), ci.getAuthTag()]).toString('base64');
    const up = await call<{id: string}>('/api/blobs', {method: 'POST', body: JSON.stringify({data: sealed, to: todo})}, token, 60000);
    if (!up.ok) {
      log('Profilbild nicht hochgeladen:', up.error);
      return;
    }
    for (const u of todo) {
      const r = await t.send(u, rid(), seal({t: 'avatar', v, id: up.data.id, k: key.toString('base64')}), false);
      if (r.ok) {
        sent[u] = v;
      }
    }
    writeJson('state.json', state);
    log(`Profilbild an ${todo.length} Kontakt(e) geschickt.`);
  };

  // Anfragen aus einer Liste verschicken (03.12., Support meldet sich bei allen): $THX_DATA/invite.json {users: [...]},
  // jeder bekommt genau eine Anfrage, höchstens INVITE_PER_HOUR pro Stunde (Server-Bremse: 30). Nur im offenen Modus.
  const INVITE_PER_HOUR = 25;
  const inviteTick = async () => {
    const list = readJson<{users: string[]}>('invite.json')?.users ?? [];
    const inv = (state.invited ??= {});
    const budget = INVITE_PER_HOUR - Object.values(inv).filter(at => Date.now() - at < 3600e3).length;
    const next = list.map(lc).filter(u => u && u !== lc(NAME) && !inv[u] && !contacts.has(u)).slice(0, Math.max(0, budget));
    for (const u of next) {
      const s = await t.sendRequest(u);
      inv[u] = Date.now();
      writeJson('state.json', state);
      log(s.ok ? `Anfrage an ${u} geschickt (${s.data.status}).` : `Anfrage an ${u} nicht möglich: ${s.error}`);
      if (s.ok && s.data.status === 'connected') {
        contacts.add(u);
      }
    }
    const left = list.map(lc).filter(u => u && !inv[u] && !contacts.has(u)).length;
    if (next.length) {
      log(`Einladungen: ${next.length} verschickt, noch ${left} offen.`);
      await syncContacts();
    }
  };

  // extra = Zusatzfelder der Nachricht (hal = Notfall-Meldung), push = Weckruf (alarm = laut wie SOS, auch bei Stummschaltung)
  const send = async (to: string, text: string, extra: object = {}, push: boolean | 'alarm' = true): Promise<string | null> => {
    const id = rid();
    const r = await t.send(to, id, seal({t: 'msg', text: text.slice(0, 4000), ts: Date.now(), ...extra} as any), push);
    log(r.ok ? `Nachricht an ${to} gesendet.` : `Nachricht an ${to} fehlgeschlagen: ${r.ok ? '' : r.error}`);
    return r.ok ? id : null;
  };

  // ---------- Durchsage (23.11., Entwurf docs/entwuerfe/zuhause-durchsage.png): Sprachnachricht aus der App über die Radios.
  // Nur Familie (nicht „Nur Meldungen“). Immer nur eine Durchsage gleichzeitig; eine neue beendet die alte.
  const sayLast = new Map<string, SayStatus>(); // letzter Stand je Rufer (für ha-say-req = Nachhol-Weg)
  let sayCur: {to: string; id: string} | null = null;
  const sayNow = () => sayCur; // (TypeScript merkt nicht, dass sayCur in anderen Funktionen gesetzt wird)
  const sayView = async (u: string) => ({radios: sound ? await sound.radioList().catch(() => []) : [], ...(sayLast.get(u) ? {s: sayLast.get(u)} : {})});
  const sayPush = async (u: string) => {
    await t.send(u, rid(), seal({t: 'ha-say-st', v: await sayView(u)} as any), false).catch(() => null);
  };
  const sayUpdate = (u: string, s: SayStatus) => {
    sayLast.set(u, s);
    sayPush(u);
  };
  const radioName = async (ip: string) => (sound ? (await sound.radioList().catch(() => [])).find(r => r.id === ip)?.n : '') || ip;
  const startSay = async (from: string, req: ReturnType<typeof validSayReq> & object) => {
    const old = sayLast.get(from);
    if (old?.id === req.id) {
      await sayPush(from); // schon bekannt (App hat nachgefragt) → nur Stand schicken
      return;
    }
    if (!sound) {
      sayUpdate(from, {id: req.id, st: 'err', round: 0, of: SAY_ROUNDS, at: Date.now(), radios: [], err: 'Radio-Töne sind im Add-on ausgeschaltet'});
      return;
    }
    const who = [...ALLOWED].filter(u => u !== from);
    const base = {id: req.id, of: SAY_ROUNDS, radios: [] as string[], who};
    sayUpdate(from, {...base, st: 'run', round: 0, at: Date.now()});
    // Aufnahme aus dem Fotofach holen (verschlüsselt wie ein Foto: 12 Byte iv ‖ Datensalat ‖ 16 Byte Prüfwert)
    const b = await call<{data: string}>('/api/blobs/' + req.b, {}, token, 60000);
    let audio: Buffer | null = null;
    if (b.ok) {
      try {
        const all = Buffer.from(b.data.data, 'base64');
        const d = createDecipheriv('aes-256-gcm', Buffer.from(req.k, 'base64'), all.subarray(0, 12));
        d.setAuthTag(all.subarray(all.length - 16));
        audio = Buffer.concat([d.update(all.subarray(12, all.length - 16)), d.final()]);
      } catch {
        audio = null;
      }
      call('/api/blobs/' + req.b + '/done', {method: 'POST'}, token).catch(() => null);
    }
    if (!audio || audio.length < 500) {
      sayUpdate(from, {...base, st: 'err', round: 0, at: Date.now(), err: b.ok ? 'Aufnahme beschädigt' : 'Aufnahme nicht abholbar'});
      return;
    }
    if (sayCur) {
      sound.sayEnd('stop');
    }
    sayCur = {to: from, id: req.id};
    const hour = Number(new Intl.DateTimeFormat('de-DE', {timeZone: tz, hour: 'numeric', hourCycle: 'h23'}).format(new Date()));
    log(`Durchsage von ${from} (${Math.round(req.ms / 1000)} s) auf ${req.r?.join(', ') || 'allen Radios'}.`);
    let heardBy = '';
    sound.announce(audio, {ids: req.r, rounds: SAY_ROUNDS, pause: SAY_PAUSE_MS, ms: req.ms, vol: sayVolume(hour)}, {
      round: (n, next, radios) => sayUpdate(from, {...base, st: 'run', round: n, ...(next ? {next} : {}), at: Date.now(), radios}),
      heard: ip => {
        heardBy = ip;
      },
      end: async (why, err) => {
        const cur = sayLast.get(from);
        if (sayCur?.id === req.id) {
          sayCur = null;
        }
        if (cur?.id !== req.id) {
          return;
        }
        if (cur.st === 'heard' || cur.st === 'stop') {
          sayPush(from); // schon gemeldet (Knopf/Nachricht/Stopp) – Radios sind jetzt zurückgesetzt
          return;
        }
        const at = Date.now();
        if (why === 'heard' && heardBy) {
          const n = await radioName(heardBy);
          sayUpdate(from, {...cur, st: 'heard', how: 'radio', by: n, at, next: undefined});
          await send(from, `✓ Deine Durchsage wurde gehört – am ${n} auf Standby gedrückt (${clock(at)}).`);
        } else if (why === 'none') {
          sayUpdate(from, {...cur, st: 'none', at, next: undefined});
          await send(from, `Niemand hat auf deine Durchsage reagiert (${cur.round}-mal abgespielt, ${clock(at)}).`);
        } else if (why === 'err') {
          sayUpdate(from, {...cur, st: 'err', at, next: undefined, err: err || 'Radio spielt nicht'});
        } else {
          sayUpdate(from, {...cur, st: 'stop', at, next: undefined});
        }
      },
    });
  };
  // bestätigt ohne Radio: Knopf in Home Assistant (Ereignis thalixcrypt_heard) oder Nachricht eines Familienmitglieds an den Rufer
  const sayHeard = async (how: 'orb' | 'msg', by: string) => {
    if (!sayCur || !sound) {
      return;
    }
    const {to, id} = sayCur;
    const cur = sayLast.get(to);
    if (cur?.id !== id || cur.st !== 'run') {
      return;
    }
    const at = Date.now();
    sayUpdate(to, {...cur, st: 'heard', how, by, at, next: undefined});
    sound.sayEnd('heard');
    log(`Durchsage gehört (${how === 'orb' ? 'Knopf' : 'Nachricht'}: ${by}).`);
    if (how === 'orb') {
      await send(to, `✓ Deine Durchsage wurde gehört – ${by} (${clock(at)}).`);
    }
  };

  // ---------- Home Assistant: Ereignisse empfangen und auslösen (WebSocket über den Supervisor)
  let ha: WebSocket | null = null;
  let haId = 1;
  const pending = new Map<number, (r: {success: boolean; result?: any; error?: any}) => void>();
  const haCall = (msg: object, ms = 15000): Promise<any> =>
    new Promise((res, rej) => {
      if (ha?.readyState !== WebSocket.OPEN) {
        return rej(new Error('nicht verbunden'));
      }
      const id = ++haId;
      const timer = setTimeout(() => {
        pending.delete(id);
        rej(new Error('Zeitüberschreitung'));
      }, ms);
      pending.set(id, r => {
        clearTimeout(timer);
        r.success ? res(r.result) : rej(new Error(r.error?.message || 'Fehler'));
      });
      ha.send(JSON.stringify({id, ...msg}));
    });

  // ---------- Zuhause in der App (01.11.): Stand (ha-state) auf Anfrage (ha-req) + Befehle (ha-cmd), alles Ende-zu-Ende
  let lastState: HaState | null = null;
  let reg: {at: number; e: any[]; d: any[]; a: any[]} = {at: 0, e: [], d: [], a: []};
  const watchers = new Map<string, number>(); // wer die Seite gerade offen hat (bis wann Änderungen schicken)
  let raw = new Map<string, any>(); // letzter Rohstand aller Entitäten (für „Zu Hause“ und die FRITZ!Box-Liste)
  const noReg = new Set<string>(); // Entitäten ohne Eintrag in der Liste (z. B. zone.home) – lösen kein Neuholen aus
  const loadReg = async () => {
    const [e, d, a] = await Promise.all([
      haCall({type: 'config/entity_registry/list'}),
      haCall({type: 'config/device_registry/list'}),
      haCall({type: 'config/area_registry/list'}).catch(() => []), // Räume für die Kategorien-Seiten (1.8.0)
    ]);
    reg = {at: Date.now(), e, d, a};
  };
  const snapshot = async (): Promise<HaState> => {
    let fresh = false;
    if (Date.now() - reg.at > 10 * 60e3) {
      await loadReg();
      fresh = true;
    }
    const states = await haCall({type: 'get_states'});
    // 05.12.: Gerät taucht auf, das die gemerkte Liste noch nicht kennt (PS5-Internetschalter stand unter „Licht & Strom“) →
    // Liste sofort neu holen statt bis zu 10 Min. falsch einzusortieren (höchstens 1×/Min.)
    const unknown = (known: Set<string>) => states.map((x: any) => x.entity_id as string).filter((id: string) => !known.has(id) && !noReg.has(id));
    let miss = unknown(new Set(reg.e.map((x: any) => x.entity_id)));
    if (miss.length && !fresh && Date.now() - reg.at > 60e3) {
      await loadReg();
      fresh = true;
      miss = unknown(new Set(reg.e.map((x: any) => x.entity_id)));
    }
    if (fresh) {
      miss.forEach(id => noReg.add(id));
    }
    raw = new Map(states.map((x: any) => [x.entity_id, x]));
    const st = buildHaState(states, reg.e, reg.d, reg.a);
    await addFavorites(st);
    addUsage(st);
    st.items.push(srvItem());
    // Alarmanlage des Add-ons (03.11.): steht ganz oben auf der Zuhause-Seite
    // 19.12.: am = Modus, till = Zeit zum Rausgehen/Ausschalten läuft, ent = Eingangstür offen, mo = Bewegungsmelder da („Abwesend“ wählbar)
    const ar = rules.arm;
    const hasMotion = [...raw.values()].some(x => String(x.entity_id).startsWith('binary_sensor.') && MOTION.includes(x.attributes?.device_class));
    st.items.unshift({id: 'thx.alarm', n: 'Alarmanlage', g: 'alarm', k: 'thx', st: ar.on ? 'on' : 'off', ...(ar.by ? {v: ar.by.slice(0, 20)} : {}), ...(ar.at ? {since: ar.at} : {}),
      ...(ar.on ? {am: ar.m ?? 'night'} : {}), ...(ar.entry ? {till: ar.entry.till, ent: ar.entry.n.slice(0, 40)} : ar.exitTill ? {till: ar.exitTill} : {}), ...(hasMotion ? {mo: 1} : {})});
    lastState = st;
    return lastState;
  };
  // ---------- Fernbedienung (03.11., Entwurf docs/entwuerfe/zuhause-fernbedienung-4.png)
  // Angelernte Tasten (Infrarot über den BroadLink) gehen vor; sonst Fernseher/Onkyo übers WLAN. Die Codes speichert
  // Home Assistant (BroadLink, Gerätename thx_<gerät>), hier steht nur, welche Tasten angelernt sind + eigene Tasten.
  type RcFile = {v: number; ir: Partial<Record<RcDev, string[]>>; x: RcView['x']};
  const rc: RcFile = readJson<RcFile>('remote.json') ?? {v: 1, ir: {}, x: {}};
  let rcRes: RcView['res'];
  let rcBusy = false;
  const ent = (plat: string, dom: string, pick?: (id: string) => boolean) =>
    reg.e.filter(e => e.platform === plat && e.entity_id.startsWith(dom + '.') && !e.disabled_by).sort((a, b) => Number(!!a.hidden_by) - Number(!!b.hidden_by)).find(e => !pick || pick(e.entity_id))?.entity_id as string | undefined;
  const rcEnt = () => ({
    bl: ent('broadlink', 'remote'),
    tv: ent('samsungtv', 'remote'),
    tvMp: ent('samsungtv', 'media_player'),
    onkyo: ent('onkyo', 'media_player', id => !/zone/.test(id)),
    firetv: ent('androidtv_remote', 'remote') || ent('androidtv', 'media_player'),
    ftv: ent('androidtv', 'media_player'), // Fire TV über ADB (05.11.): Tasten per adb_command
  });
  const rcView = async (): Promise<RcView> => {
    if (!raw.size || Date.now() - reg.at > 10 * 60e3) {
      await snapshot();
    }
    const e = rcEnt();
    const on = (id?: string) => (id ? !['off', 'standby', 'unavailable', 'unknown'].includes(String(raw.get(id)?.state)) : undefined);
    const devs: RcView['devs'] = {};
    for (const d of RC_DEVS) {
      const net = d === 'tv' && e.tv ? Object.keys(TV_KEYS) : d === 'onkyo' && e.onkyo ? ONKYO_NET : d === 'firetv' && e.ftv ? ['power', ...Object.keys(FIRETV_KEYS)] : [];
      const has = d === 'tv' ? e.tv || e.bl : d === 'onkyo' ? e.onkyo || e.bl : d === 'sat' ? e.bl : e.firetv;
      if (has) {
        const o = on(d === 'tv' ? e.tvMp : d === 'onkyo' ? e.onkyo : d === 'firetv' ? e.ftv : undefined);
        devs[d] = {net, ir: rc.ir[d] ?? [], ...(o !== undefined ? {on: o} : {})};
      }
    }
    return {v: rc.v, bl: !!e.bl, devs, x: rc.x, ...(rcRes ? {res: rcRes} : {})};
  };
  const sendRc = async (to: string) => t.send(to, rid(), seal({t: 'ha-rc', r: await rcView()}), false);
  const rcKey = async (d: RcDev, k: string) => {
    if (!raw.size) {
      await snapshot();
    }
    const e = rcEnt();
    const svc = (domain: string, service: string, service_data: object) => haCall({type: 'call_service', domain, service, service_data});
    if (e.bl && rc.ir[d]?.includes(k)) {
      return svc('remote', 'send_command', {entity_id: e.bl, device: 'thx_' + d, command: k});
    }
    if (d === 'tv' && e.tv && TV_KEYS[k as keyof typeof TV_KEYS]) {
      return svc('remote', 'send_command', {entity_id: e.tv, command: TV_KEYS[k as keyof typeof TV_KEYS]});
    }
    if (d === 'firetv' && e.ftv) {
      if (k === 'power') {
        const st = String(raw.get(e.ftv)?.state);
        await svc('media_player', ['off', 'standby', 'unavailable', 'unknown'].includes(st) ? 'turn_on' : 'turn_off', {entity_id: e.ftv});
        await snapshot().catch(() => null); // nächster Tipp soll wieder umschalten
        return;
      }
      const code = FIRETV_KEYS[k as keyof typeof FIRETV_KEYS];
      if (code) {
        return svc('androidtv', 'adb_command', {entity_id: e.ftv, command: `input keyevent ${code}`});
      }
    }
    if (d === 'onkyo' && e.onkyo) {
      const st = raw.get(e.onkyo);
      const on = st && !['off', 'standby', 'unavailable', 'unknown'].includes(String(st.state));
      if (k === 'power') {
        return svc('media_player', on ? 'turn_off' : 'turn_on', {entity_id: e.onkyo});
      }
      if (k === 'volup' || k === 'voldn') {
        return svc('media_player', k === 'volup' ? 'volume_up' : 'volume_down', {entity_id: e.onkyo});
      }
      if (ONKYO_INPUT[k]) {
        const src = ((st?.attributes?.source_list ?? []) as string[]).find(x => ONKYO_INPUT[k].test(String(x).split('···').pop()!.trim()) || ONKYO_INPUT[k].test(String(x)));
        if (src) {
          return svc('media_player', 'select_source', {entity_id: e.onkyo, source: src});
        }
      }
      if (k === 'mute') {
        await svc('media_player', 'volume_mute', {entity_id: e.onkyo, is_volume_muted: !st?.attributes?.is_volume_muted});
        await snapshot().catch(() => null); // nächster Tipp soll wieder umschalten
        return;
      }
    }
    throw new Error(`Taste ${d}/${k} nicht angelernt`);
  };
  // Anlernen: Home Assistant wartet fest 30 s auf das Signal der Original-Fernbedienung. Ob es geklappt hat, verrät
  // der Dienst nicht (auch kein Protokolleintrag, getestet 03.11.) – kommt die Antwort vor Ablauf der 30 s, kam ein Signal.
  const rcLearn = async (to: string, d: RcDev, k: string, n?: string) => {
    const e = rcEnt();
    if (!e.bl || rcBusy) {
      rcRes = {d, k, ok: false, at: Date.now()};
      return sendRc(to);
    }
    rcBusy = true;
    const start = Date.now();
    let ok = false;
    try {
      await haCall({type: 'call_service', domain: 'remote', service: 'learn_command', service_data: {entity_id: e.bl, device: 'thx_' + d, command: k, command_type: 'ir'}}, 50e3);
      ok = Date.now() - start < 29e3;
    } catch (err: any) {
      log('Anlernen fehlgeschlagen:', err?.message || err);
    }
    rcBusy = false;
    if (ok) {
      rc.ir[d] = [...new Set([...(rc.ir[d] ?? []), k])];
      if (/^x[1-8]$/.test(k)) {
        const list = (rc.x[d] ?? []).filter(c => c.k !== k);
        const old = rc.x[d]?.find(c => c.k === k);
        rc.x[d] = [...list, {k, n: n || old?.n || k}].sort((a, b) => a.k.localeCompare(b.k)).slice(0, MAX_CUSTOM);
      }
      rc.v++;
      writeJson('remote.json', rc);
    }
    log(`Taste ${d}/${k} anlernen: ${ok ? 'ok' : 'nicht geklappt'}`);
    rcRes = {d, k, ok, at: Date.now()};
    await sendRc(to);
  };
  // eigene Taste entfernen (06.11.): aus der Liste nehmen + angelernten Code im BroadLink-Speicher löschen (scheitert das, bleibt nur ein ungenutzter Code liegen)
  const rcDel = async (to: string, d: RcDev, k: string) => {
    if ((rc.x[d] ?? []).some(c => c.k === k)) {
      rc.x[d] = (rc.x[d] ?? []).filter(c => c.k !== k);
      rc.ir[d] = (rc.ir[d] ?? []).filter(x => x !== k);
      rc.v++;
      writeJson('remote.json', rc);
      log(`Eigene Taste ${d}/${k} entfernt von ${to}.`);
      const e = rcEnt();
      if (e.bl) {
        await haCall({type: 'call_service', domain: 'remote', service: 'delete_command', service_data: {entity_id: e.bl, device: 'thx_' + d, command: k}}).catch((err: any) => log('Code löschen:', err?.message || err));
      }
    }
    await sendRc(to);
  };
  // ---------- FRITZ!Box (02.11., Entwurf docs/entwuerfe/zuhause-fritzbox-2.png)
  const fritzOf = (tk: string, dom?: string) => reg.e.find(e => e.platform === 'fritz' && e.translation_key === tk && (!dom || e.entity_id.startsWith(dom + '.')));
  const devName = (deviceId?: string | null) => {
    const d = reg.d.find(x => x.id === deviceId);
    return String(d?.name_by_user || d?.name || '');
  };
  const internetSwitches = () => netList().flatMap(d => (d.sw ? [d.sw] : []));
  // Datenverbrauch: die FRITZ!Box zählt nur seit ihrem Neustart → das Add-on zählt Tag und Monat selbst mit (usage.json)
  type Usage = {from: number; day: string; mon: string; last: {r: number; s: number} | null; acc: {r: number; s: number}; dayAt: {r: number; s: number}; monAt: {r: number; s: number}};
  let usage: Usage = readJson<Usage>('usage.json') ?? {from: Date.now(), day: '', mon: '', last: null, acc: {r: 0, s: 0}, dayAt: {r: 0, s: 0}, monAt: {r: 0, s: 0}};
  let tz = 'Europe/Berlin';
  const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone: tz}).format(new Date()); // JJJJ-MM-TT
  const clock = (ms: number) => new Intl.DateTimeFormat('de-DE', {timeZone: tz, hour: '2-digit', minute: '2-digit'}).format(new Date(ms));
  const addUsage = (st: HaState) => {
    const inet = st.items.find(i => i.k === 'inet');
    const r = Number(raw.get(fritzOf('gb_received')?.entity_id)?.state);
    const sn = Number(raw.get(fritzOf('gb_sent')?.entity_id)?.state);
    if (!inet || !isFinite(r) || !isFinite(sn)) {
      return;
    }
    const last = usage.last;
    // Zähler gestiegen → Unterschied dazu; gesunken (FRITZ!Box neu gestartet) → neuer Wert zählt ab 0
    const inc = (cur: number, prev?: number) => (prev === undefined ? 0 : cur >= prev ? cur - prev : cur);
    usage.acc = {r: usage.acc.r + inc(r, last?.r), s: usage.acc.s + inc(sn, last?.s)};
    usage.last = {r, s: sn};
    const d = today();
    if (usage.day !== d) {
      usage.day = d;
      usage.dayAt = {...usage.acc};
    }
    if (usage.mon !== d.slice(0, 7)) {
      usage.mon = d.slice(0, 7);
      usage.monAt = {...usage.acc};
    }
    writeJson('usage.json', usage);
    const g = (x: number) => Math.round(x * 10) / 10;
    inet.mon = g(usage.acc.r - usage.monAt.r);
    inet.monU = g(usage.acc.s - usage.monAt.s);
    inet.day = g(usage.acc.r - usage.dayAt.r);
    inet.from = usage.from; // App zeigt „gezählt ab …“, solange der erste Monat noch läuft
  };
  // ---------- Server-Puls (User 15.11., Entwurf docs/entwuerfe/zuhause-server-puls.png): jede Minute /api/health des
  // thalixcrypt-Servers abfragen, 24 Stunden merken (srvcheck.json, alle 10 Min. geschrieben); App zeigt Welle + 24-h-Leiste
  type Chk = [number, number]; // [Zeitpunkt, Antwortzeit in ms | -1 = keine Antwort]
  const srvBase = SERVER;
  let checks: Chk[] = (readJson<{c: Chk[]}>('srvcheck.json')?.c ?? []).filter(c => Array.isArray(c) && Date.now() - c[0] < 864e5);
  let checksSaved = Date.now();
  const checkServer = async () => {
    const t0 = Date.now();
    let ms = -1;
    try {
      const r = await fetch(srvBase + '/api/health', {signal: AbortSignal.timeout(15000), cache: 'no-store'} as any);
      if (r.ok) {
        ms = Date.now() - t0;
      }
      await r.text().catch(() => '');
    } catch {}
    const was = checks.length ? checks[checks.length - 1][1] >= 0 : true;
    checks.push([t0, ms]);
    checks = checks.filter(c => Date.now() - c[0] < 864e5);
    if (was !== ms >= 0) {
      log(ms >= 0 ? 'Server wieder erreichbar.' : 'Server antwortet nicht.');
    }
    if (Date.now() - checksSaved > 10 * 60e3 || was !== ms >= 0) {
      checksSaved = Date.now();
      writeJson('srvcheck.json', {c: checks});
    }
  };
  checkServer().catch(() => {});
  setInterval(() => checkServer().catch(() => {}), 60e3);
  const srvItem = (): HaItem => {
    const now = Date.now();
    const start = now - 864e5;
    let hb = '';
    for (let b = 0; b < 48; b++) {
      const inBin = checks.filter(c => c[0] >= start + b * 18e5 && c[0] < start + (b + 1) * 18e5);
      hb += !inBin.length ? '2' : inBin.some(c => c[1] < 0) ? '1' : '0';
    }
    const outs: number[][] = [];
    for (let i = 0; i < checks.length; i++) {
      if (checks[i][1] >= 0) {
        continue;
      }
      const last = outs[outs.length - 1];
      if (last && i > 0 && checks[i - 1][1] < 0) {
        last[1] = checks[i][0];
      } else {
        outs.push([checks[i][0], checks[i][0]]);
      }
    }
    const cur = checks[checks.length - 1];
    const down = !!cur && cur[1] < 0;
    if (down && outs.length) {
      outs[outs.length - 1][1] = 0; // läuft noch
    }
    const ok = checks.filter(c => c[1] >= 0).length;
    return {
      id: 'thx.srv', n: 'thalixcrypt-Server', g: 'fritz', k: 'srv', st: !cur ? 'unknown' : down ? 'off' : 'on',
      ...(cur && cur[1] >= 0 ? {ms: cur[1]} : {}), ...(cur ? {chk: cur[0]} : {}), ...(down && outs.length ? {since: outs[outs.length - 1][0]} : {}),
      ...(checks.length ? {pct: Math.round((ok / checks.length) * 1000) / 10} : {}), hb, outs: outs.slice(-20),
    };
  };
  // eigene Adressen (Home Assistant selbst): darf man sich nicht selbst das Internet sperren
  const ownIps = () => new Set(Object.values(os.networkInterfaces()).flatMap(l => (l || []).map(a => a.address)));
  const netList = (): HaNetDev[] =>
    reg.e
      .filter(e => e.platform === 'fritz' && e.entity_id.startsWith('device_tracker.') && !e.disabled_by)
      .map(e => {
        const st = raw.get(e.entity_id);
        const self = ownIps().has(String(st?.attributes?.ip || ''));
        const sw = self ? undefined : reg.e.find(x => x.platform === 'fritz' && x.translation_key === 'internet_access' && x.device_id === e.device_id && !x.disabled_by);
        return {
          id: e.entity_id, n: (devName(e.device_id) || String(st?.attributes?.friendly_name || e.entity_id)).slice(0, 40), home: st?.state === 'home',
          ...(sw ? {sw: sw.entity_id, ok: raw.get(sw.entity_id)?.state !== 'off'} : {}),
        };
      });
  // ---------- Überwachung intern (User 14.12., Entwurf docs/entwuerfe/zuhause-ueberwachung.png): jede Minute Internet (FRITZ!Box),
  // WLAN (Funknetze der FRITZ!Box) und die ausgewählten Geräte (Ping an die Adresse aus der FRITZ!Box-Liste) prüfen.
  // 3 Fehlversuche hintereinander = weg → Meldung (Regel 'mon', Stufe 2 oder leise 3); wieder da → Entwarnung mit Dauer.
  type MonFile = {v: number; inet: boolean; wlan: boolean; loud: boolean; w: string[] | null; net: [number, number][]}; // w null = Standard-Auswahl; net = [Zeit, 1 ok | 0 weg]
  const mon: MonFile = {v: 1, inet: true, wlan: true, loud: true, w: null, net: [], ...(readJson<Partial<MonFile>>('monitor.json') ?? {})};
  mon.net = (mon.net ?? []).filter(c => Date.now() - c[0] < 864e5);
  let monSaved = Date.now();
  const saveMon = () => {
    monSaved = Date.now();
    writeJson('monitor.json', mon);
  };
  const monT = new Map<string, MonTrack>(); // Stand je Gerät/Funknetz (nur Arbeitsspeicher)
  let monNet: MonTrack | undefined;
  let monAt = 0;
  let pingBroken = false; // Ping geht im Container nicht (fehlendes Recht) → Geräte nur über die FRITZ!Box-Liste
  const pingMs = (ip: string) =>
    new Promise<number | null>(res => {
      const args = process.platform === 'darwin' ? ['-c', '1', '-t', '2', ip] : ['-c', '1', '-W', '2', ip];
      execFile('ping', args, {timeout: 4000}, (err, out, errOut) => {
        const m = /time[=<]([\d.]+)/.exec(String(out));
        if (m) {
          return res(parseFloat(m[1]));
        }
        if (err && /permission|not permitted|socket/i.test(String(errOut) + String(err.message))) {
          if (!pingBroken) {
            log('Überwachung: Ping nicht erlaubt – nehme die Geräteliste der FRITZ!Box.');
          }
          pingBroken = true;
        }
        res(null);
      });
    });
  const monCands = () =>
    reg.e
      .filter(e => e.platform === 'fritz' && e.entity_id.startsWith('device_tracker.') && !e.disabled_by)
      .map(e => {
        const s = raw.get(e.entity_id);
        const n = (devName(e.device_id) || String(s?.attributes?.friendly_name || e.entity_id)).slice(0, 40);
        const ip = String(s?.attributes?.ip || '');
        return {id: e.entity_id as string, n, ip: /^[0-9a-f.:]{3,45}$/i.test(ip) ? ip : '', home: s?.state === 'home'};
      });
  const monWatched = (c: {id: string; n: string}) => (mon.w ? mon.w.includes(c.id) : MON_DEFAULT.test(c.n) && !ownIps().has(raw.get(c.id)?.attributes?.ip));
  const monBands = () =>
    reg.e
      .filter(e => e.platform === 'fritz' && e.entity_id.startsWith('switch.') && /wi_?fi|wlan/i.test(e.entity_id) && !/guest|gast/i.test(e.entity_id) && !e.disabled_by)
      .map(e => {
        const id = e.entity_id as string;
        const band = /2_4/.test(id) ? '2,4 GHz' : /6_?ghz/.test(id) ? '6 GHz' : /5_?ghz/.test(id) ? '5 GHz' : '';
        return {id, n: band ? `WLAN ${band}` : String(raw.get(id)?.attributes?.friendly_name || id).replace(/^.*?(Wi-?Fi|WLAN)\s*/i, 'WLAN ').slice(0, 30), on: raw.get(id)?.state === 'on'};
      });
  const monAlert = new Map<string, string>(); // Gerät → offene orange Karte (geht bei „wieder da“ von selbst zu)
  const monTell = async (key: string, title: string, text: string, up = false) => {
    log('Überwachung:', title);
    const open = up ? active.get(monAlert.get(key) ?? '') : undefined;
    monAlert.delete(key);
    if (open && !open.done) {
      // Karte schließen: als erledigt melden, die Entwarnung steht als Text dabei
      open.done = {by: NAME, how: 'me'};
      if (open.timer) {
        clearInterval(open.timer);
      }
      for (const u of open.to) {
        await send(u, text, {hal: {id: open.id, n: open.n, at: open.at, k: 'mon', lv: 2, done: open.done}}, false).catch(() => null);
      }
      await putNote({id: open.id, k: open.k, lv: open.lv, n: open.n, at: open.at, done: open.done}, open.to);
      await notifyRule('mon', text, title, undefined, 3);
      return;
    }
    const id = await notifyRule('mon', text, title, undefined, up || !mon.loud ? 3 : 2);
    if (id && !up) {
      monAlert.set(key, id);
    }
  };
  const monCheck = async () => {
    if (!HA_MODE || !raw.size) {
      return;
    }
    const now = Date.now();
    monAt = now;
    // Internet: FRITZ!Box „verbunden“ (ohne FRITZ!Box: unser Server erreichbar)
    const conn = fritzOf('is_connected', 'binary_sensor')?.entity_id;
    const cs = conn ? raw.get(conn)?.state : undefined;
    const lastSrv = checks[checks.length - 1];
    const netOk = cs === 'on' ? true : cs === 'off' ? false : lastSrv ? lastSrv[1] >= 0 : true;
    mon.net.push([now, netOk ? 1 : 0]);
    mon.net = mon.net.filter(c => now - c[0] < 864e5);
    const n = monStep(monNet, netOk ? 1 : null, now);
    monNet = n.t;
    if (n.change === 'up' && mon.inet && n.was) {
      // während des Ausfalls kann nichts raus → Meldung erst jetzt (20 s warten, bis auch der Weg zum Server wieder steht)
      setTimeout(() => monTell('inet', `Internet war ${monDur(now - n.was!)} weg`, `🌐 Internet war ${monDur(now - n.was!)} weg (${clock(n.was!)}–${clock(now)}). Jetzt wieder verbunden.`, true), 20000);
    }
    // WLAN der FRITZ!Box
    for (const b of monBands()) {
      const r = monStep(monT.get(b.id), b.on ? 1 : null, now);
      monT.set(b.id, r.t);
      if (mon.wlan && r.change === 'down') {
        await monTell(b.id, `${b.n} ist aus`, `📶 ${b.n} der FRITZ!Box ist aus (3× geprüft, seit ${clock(now)}).`);
      } else if (mon.wlan && r.change === 'up' && r.was) {
        await monTell(b.id, `${b.n} wieder an`, `✅ ${b.n} ist wieder an (war ${monDur(now - r.was)} aus).`, true);
      }
    }
    // Geräte: nur die überwachten prüfen (Ping parallel; ohne Ping bzw. ohne Adresse: Stand in der FRITZ!Box-Liste)
    const list = monCands().filter(monWatched);
    const res = await Promise.all(list.map(async c => (c.ip && !pingBroken ? await pingMs(c.ip) : c.home ? 0 : null)));
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const r = monStep(monT.get(c.id), res[i], now);
      monT.set(c.id, r.t);
      const wl = isMesh(c.n) ? !mon.wlan : false; // Mesh-Würfel zählen zum WLAN
      if (wl) {
        continue;
      }
      if (r.change === 'down') {
        await monTell(c.id, `${c.n} nicht erreichbar`, `📡 ${c.n} ist im Heimnetz nicht erreichbar (3× geprüft, seit ${clock(r.t.since ?? now)}).${netOk ? ' Internet läuft.' : ''}`);
      } else if (r.change === 'up' && r.was) {
        await monTell(c.id, `${c.n} wieder da`, `✅ ${c.n} ist wieder erreichbar (war ${monDur(now - r.was)} weg).`, true);
      }
    }
    if (now - monSaved > 10 * 60e3) {
      saveMon();
    }
    if (monWatchers.size) {
      for (const [u, till] of monWatchers) {
        if (till < now) {
          monWatchers.delete(u);
        } else {
          await t.send(u, rid(), seal({t: 'ha-mon', v: monView()}), false).catch(() => null);
        }
      }
    }
  };
  const monAsked = new Set<string>(); // nur fürs Protokoll: wer die Überwachung schon einmal abgefragt hat
  const monWatchers = new Map<string, number>(); // wer die Seite offen hat (bekommt jede Minute den neuen Stand, 5 Min. lang)
  const monView = (): MonView => {
    const now = Date.now();
    const start = now - 864e5;
    let hb = '';
    for (let b = 0; b < 48; b++) {
      const bin = mon.net.filter(c => c[0] >= start + b * 18e5 && c[0] < start + (b + 1) * 18e5);
      hb += !bin.length ? '2' : bin.some(c => !c[1]) ? '1' : '0';
    }
    const outs: number[][] = [];
    for (let i = 0; i < mon.net.length; i++) {
      if (mon.net[i][1]) {
        continue;
      }
      const last = outs[outs.length - 1];
      if (last && i > 0 && !mon.net[i - 1][1]) {
        last[1] = mon.net[i][0];
      } else {
        outs.push([mon.net[i][0], mon.net[i][0]]);
      }
    }
    const inet = lastState?.items.find(x => x.k === 'inet');
    const tr = (id: string) => monT.get(id);
    return {
      v: mon.v, at: monAt, inet: mon.inet, wlan: mon.wlan, loud: mon.loud,
      net: {st: monNet?.st ?? 'unk', ...(monNet?.st !== 'down' && inet?.since ? {since: inet.since} : monNet?.since ? {since: monNet.since} : {}), ...(inet?.dmax ? {dn: inet.dmax} : {}), ...(inet?.umax ? {up: inet.umax} : {}), hb, outs: outs.slice(-20)},
      bands: monBands().map(b => ({n: b.n, on: b.on})),
      devs: monCands()
        .map(c => {
          const w = monWatched(c);
          const s = tr(c.id);
          return {
            id: c.id, n: c.n, ...(c.ip ? {ip: c.ip} : {}), w, ...(isMesh(c.n) ? {g: 'wlan' as const} : {}),
            st: w && s ? s.st : 'unk', ...(w && s?.ms !== undefined ? {ms: Math.round(s.ms)} : {}), ...(w && s?.since ? {since: s.since} : {}), ...(w && s?.f ? {f: s.f} : {}),
          };
        })
        .sort((a, b) => Number(b.w) - Number(a.w) || a.n.localeCompare(b.n))
        .slice(0, 150),
    };
  };
  const monApply = (s: MonSet, by: string) => {
    if (s.inet !== undefined) {
      mon.inet = s.inet;
    }
    if (s.wlan !== undefined) {
      mon.wlan = s.wlan;
    }
    if (s.loud !== undefined) {
      mon.loud = s.loud;
    }
    if (s.w) {
      const known = new Set(monCands().map(c => c.id));
      mon.w = s.w.filter(id => known.has(id));
      for (const id of [...monT.keys()]) {
        if (id.startsWith('device_tracker.') && !mon.w.includes(id)) {
          monT.delete(id);
        }
      }
    }
    mon.v++;
    saveMon();
    log(`Überwachung geändert von ${by}.`);
  };
  setTimeout(() => {
    monCheck().catch(e => log('Überwachung:', e?.message || e));
    setInterval(() => monCheck().catch(e => log('Überwachung:', e?.message || e)), MON_EVERY_MS);
  }, 30000); // erst prüfen, wenn Home Assistant + Geräteliste geladen sind
  const presence = new Map<string, string[]>(); // wer welche Handys oben unter „Zu Hause“ sehen will (kommt mit ha-req)
  const peopleItems = (to: string): HaItem[] =>
    (presence.get(lc(to)) ?? [])
      .filter(id => raw.has(id))
      .map(id => ({id, n: (devName(reg.e.find(e => e.entity_id === id)?.device_id) || id).slice(0, 40), g: 'people' as const, k: 'person', st: String(raw.get(id).state)}));
  // Gespeicherte Sender der Radios (Frontier/Kenwood, User 01.11.): über die Medien-Übersicht von Home Assistant,
  // pro Radio 10 min bzw. bis zum Quellenwechsel gemerkt (das Radio antwortet langsam)
  const favCache = new Map<string, {at: number; src?: string; fav: string[]}>();
  const presetNode = async (entity_id: string) => {
    const root = await haCall({type: 'media_player/browse_media', entity_id});
    return (root?.children || []).find((c: any) => /\/preset$/.test(String(c.media_content_id))) as {media_content_id: string; media_content_type: string} | undefined;
  };
  const addFavorites = async (st: HaState) => {
    for (const it of st.items) {
      if (it.k !== 'media' || reg.e.find(e => e.entity_id === it.id)?.platform !== 'frontier_silicon') {
        continue;
      }
      const c = favCache.get(it.id);
      if (c && Date.now() - c.at < 10 * 60e3 && c.src === it.src) {
        it.fav = c.fav;
        continue;
      }
      try {
        const node = await presetNode(it.id);
        const list = node ? await haCall({type: 'media_player/browse_media', entity_id: it.id, media_content_type: node.media_content_type, media_content_id: node.media_content_id}) : null;
        const fav = (list?.children || []).slice(0, 20).map((x: any) => String(x.title || '').slice(0, 40));
        favCache.set(it.id, {at: Date.now(), src: it.src, fav});
        it.fav = fav;
      } catch (e: any) {
        // z. B. Bluetooth: dort gibt es keine Senderliste. Fehler auch merken (10 min bzw. bis Quellenwechsel),
        // alte Liste behalten und nur einmal je Quelle ins Protokoll schreiben – sonst alle paar Sekunden (20.12.)
        if (!c || c.src !== it.src) {
          log('Sender von', it.id, 'nicht lesbar:', e?.message || e);
        }
        favCache.set(it.id, {at: Date.now(), src: it.src, fav: c?.fav ?? []});
        it.fav = c?.fav ?? [];
      }
    }
  };
  const playPreset = async (entity_id: string, n: number) => {
    if (lastState?.items.find(i => i.id === entity_id)?.st === 'off') {
      await haCall({type: 'call_service', domain: 'media_player', service: 'turn_on', service_data: {entity_id}});
      await new Promise(res => setTimeout(res, 2500)); // Radio braucht kurz, bis es seine Betriebsart kennt
    }
    const node = await presetNode(entity_id); // z. B. „Internetradio/preset“
    if (!node) {
      throw new Error('keine Senderliste');
    }
    await haCall({type: 'call_service', domain: 'media_player', service: 'play_media', service_data: {entity_id, media_content_type: 'channel', media_content_id: `${node.media_content_id}/${n}`}});
  };

  // ---------- Geräte im Haus suchen (02.11.) + ohne Passwort einbinden
  const haRest = async (method: string, p: string, body?: object): Promise<any> => {
    const base = process.env.THX_HA_URL ? process.env.THX_HA_URL.replace(/^ws/, 'http').replace(/\/websocket$/, '') : 'http://supervisor/core/api';
    const r = await fetch(base + p, {
      method,
      headers: {Authorization: 'Bearer ' + (process.env.SUPERVISOR_TOKEN || process.env.THX_HA_TOKEN), 'Content-Type': 'application/json'},
      ...(body ? {body: JSON.stringify(body)} : {}),
      signal: AbortSignal.timeout(40000),
    });
    return r.json().catch(() => ({}));
  };
  const trustScript = (u: string) => 'thalixcrypt_freigeben_' + u.replace(/[^a-z0-9_]/g, '_');
  async function trustAlarm(u: string) {
    state.trustTold ??= [];
    const first = !state.trustTold.includes(u);
    if (ha) {
      await haRest('POST', `/config/script/config/${trustScript(u)}`, {
        alias: `thalixcrypt: ${u} wieder freigeben`,
        description: `Nur ausführen, wenn ${u} wirklich ein neues Handy hat oder die App neu installiert hat.`,
        sequence: [{event: 'thalixcrypt_trust', event_data: {user: u}}],
        mode: 'single',
      });
      await haCall({type: 'call_service', domain: 'persistent_notification', service: 'create', service_data: {
        notification_id: 'thalixcrypt_trust_' + u,
        title: 'thalixcrypt: Schlüssel geändert',
        message: `Der Schlüssel von **${u}** hat sich geändert (neues Handy, App neu installiert – oder jemand gibt sich als ${u} aus). ` +
          `Bis zur Freigabe nimmt das Zuhause keine Befehle von ${u} an.\n\nFreigeben: Einstellungen → Automationen & Szenen → Skripte → ` +
          `„thalixcrypt: ${u} wieder freigeben“ → Ausführen.`,
      }}).catch(() => {});
    }
    if (!first) {
      return;
    }
    state.trustTold.push(u);
    writeJson('state.json', state);
    log(`Schlüssel von ${u} hat sich geändert – Befehle gesperrt bis zur Freigabe in Home Assistant.`);
    const msg = (text: string) => seal({t: 'msg', text, ts: Date.now()} as any);
    await t.rawSend(u, rid(), msg(
      `Dein Schlüssel hat sich geändert (neues Handy oder App neu installiert?). Zur Sicherheit nehme ich keine Befehle mehr von dir an, ` +
      `bis jemand das in Home Assistant freigibt: Einstellungen → Automationen & Szenen → Skripte → „thalixcrypt: ${u} wieder freigeben“ → Ausführen.`), true).catch(() => {});
    for (const o of ALLOWED) {
      if (o !== u && contacts.has(o)) {
        await send(o, `Achtung: Der Schlüssel von ${u} hat sich geändert. Bis zur Freigabe in Home Assistant nehme ich von ${u} keine Befehle an. ` +
          `Hat ${u} kein neues Handy, NICHT freigeben.`);
      }
    }
  }
  async function trustOk(u: string) {
    await t.ackChanged(u);
    blocked.delete(u);
    state.trustTold = (state.trustTold ?? []).filter(x => x !== u);
    writeJson('state.json', state);
    await haRest('DELETE', `/config/script/config/${trustScript(u)}`).catch(() => {});
    await haCall({type: 'call_service', domain: 'persistent_notification', service: 'dismiss', service_data: {notification_id: 'thalixcrypt_trust_' + u}}).catch(() => {});
    log(`${u} in Home Assistant wieder freigegeben.`);
    await send(u, 'Du bist wieder freigegeben – das Zuhause nimmt deine Befehle wieder an.');
    await sendState(u);
  }
  let lastScan: Found[] = [];
  let scanning = false;
  const shown = (): ScanResult['items'] => lastScan.map(({host: _h, domain: _d, flowId: _f, model: _m, ...r}) => r);
  const sendScan = (to: string, r: ScanResult) => t.send(to, rid(), seal({t: 'ha-scan-res', r}), false);
  const runScan = async (to: string) => {
    if (scanning) {
      return;
    }
    scanning = true;
    let count = 0;
    let sentCount = 0;
    await sendScan(to, {running: true, count: 0, items: []});
    // Zwischenstand alle 2 s, solange sich die Zahl ändert (vorher nur beim nächsten neuen Gerät → blieb bei „1“ stehen)
    const tick = setInterval(() => {
      if (count !== sentCount) {
        sentCount = count;
        sendScan(to, {running: true, count, items: []}).catch(() => {});
      }
    }, 2000);
    try {
      const flows = await haCall({type: 'config_entries/flow/progress'}).catch(() => []);
      const ents = (await haCall({type: 'config/entity_registry/list'}).catch(() => [])) as any[];
      const devs = (await haCall({type: 'config/device_registry/list'}).catch(() => [])) as any[];
      // Name, den der Nutzer in Home Assistant vergeben hat: Haupt-Entität (media_player zuerst), sonst Gerät
      const nameOf = (id: string): string | undefined => {
        const own = ents.filter(x => x.config_entry_id === id && !x.hidden_by && !x.disabled_by);
        own.sort((x, y) => Number(!String(x.entity_id).startsWith('media_player.')) - Number(!String(y.entity_id).startsWith('media_player.')));
        const en = own.find(x => x.name);
        return en?.name || devs.find(d => (d.config_entries || []).includes(id) && d.name_by_user)?.name_by_user;
      };
      // „aus“ = alle Entitäten des Eintrags nicht verfügbar (z. B. Radio Küche ohne Strom) → kann nicht das gefundene Gerät sein
      const states = new Map(((await haCall({type: 'get_states'}).catch(() => [])) as any[]).map(x => [x.entity_id, x.state]));
      const off = (id: string) => {
        const own = ents.filter(x => x.config_entry_id === id && !x.disabled_by && states.has(x.entity_id));
        return own.length > 0 && own.every(x => states.get(x.entity_id) === 'unavailable');
      };
      const entries = ((await haCall({type: 'config_entries/get'}).catch(() => [])) as any[]).map(e => ({domain: e.domain, title: e.title, name: nameOf(e.entry_id), off: off(e.entry_id)}));
      lastScan = await scanHome({
        flows,
        entries,
        onCount: n => {
          count = n;
        },
      });
      clearInterval(tick);
      log(`Suche für ${to}: ${count} Geräte im Netz, ${lastScan.length} erkannt: ${lastScan.map(f => `${f.n} (${f.how})`).join(', ')}`);
      await sendScan(to, {running: false, count, items: shown()});
    } catch (e: any) {
      clearInterval(tick);
      log('Suche fehlgeschlagen:', e?.message || e);
      await sendScan(to, {running: false, count, items: [], msg: 'Suche fehlgeschlagen'});
    }
    scanning = false;
  };
  const addFound = async (to: string, key: string) => {
    const f = lastScan.find(x => x.key === key && x.how === 'add');
    if (!f || !f.domain || !f.host || !['frontier_silicon', 'samsungtv'].includes(f.domain)) {
      return;
    }
    let r = await haRest('POST', '/config/config_entries/flow', {handler: f.domain, show_advanced_options: false});
    const id = r.flow_id;
    if (r.type === 'form' && r.step_id === 'user') {
      r = await haRest('POST', '/config/config_entries/flow/' + id, {host: f.host, ...(f.domain === 'frontier_silicon' ? {port: 80} : {})});
    }
    // Schritte ohne Pflichtfelder (z. B. „am Fernseher bestätigen“) noch bis zu dreimal bestätigen
    for (let i = 0; i < 3 && r.type === 'form' && !(r.data_schema || []).some((x: any) => x.required); i++) {
      await new Promise(res => setTimeout(res, 8000));
      r = await haRest('POST', '/config/config_entries/flow/' + id, {});
    }
    if (r.type === 'create_entry' || r.reason === 'already_configured') {
      f.how = 'known';
      f.note = r.type === 'create_entry' ? 'hinzugefügt' : undefined;
      reg.at = 0; // neue Geräte gleich mitnehmen
      log(`Gerät eingebunden (${to}): ${f.domain} ${f.host}`);
    } else {
      if (r.type === 'form' && id) {
        await haRest('DELETE', '/config/config_entries/flow/' + id).catch(() => {});
      }
      f.how = 'pw';
      f.note = f.domain === 'samsungtv' ? 'am Fernseher nicht bestätigt – nochmal suchen' : 'braucht PIN – in Home Assistant einrichten';
      log(`Gerät nicht eingebunden: ${f.domain} ${f.host} → ${r.type} ${r.step_id || r.reason || ''}`);
    }
    await sendScan(to, {running: false, count: lastScan.length, items: shown()});
    await sendState(to);
  };

  const errSent = new Map<string, number>(); // wann zuletzt „Home Assistant nicht erreichbar“ an wen
  const sendState = async (to: string) => {
    try {
      const st = await snapshot();
      await t.send(to, rid(), seal({t: 'ha-state', s: {...st, items: [...st.items, ...peopleItems(to)]}}), false);
    } catch (e: any) {
      log('Stand für die App nicht verfügbar:', e?.message || e);
      // App bekommt einen klaren Hinweis statt nur „keine Antwort“ (24.11.); höchstens alle 20 s je Nutzer
      if (Date.now() - (errSent.get(to) ?? 0) > 20e3) {
        errSent.set(to, Date.now());
        await t.send(to, rid(), seal({t: 'ha-err', e: 'ha'} as any), false).catch(() => null);
      }
    }
  };
  // Befehl ging nicht / abgelehnt → kurzer Hinweis in der App (24.11.)
  const cmdErr = (to: string, e: 'cmd' | 'deny', id: string, m?: string) => {
    const n = lastState?.items.find(i => i.id === id)?.n || '';
    t.send(to, rid(), seal({t: 'ha-err', e, ...(n ? {n} : {}), ...(m ? {m: String(m).slice(0, 120)} : {})} as any), false).catch(() => null);
  };
  let pushTimer: ReturnType<typeof setTimeout> | null = null;
  let downSince = 0; // FRITZ!Box meldet Internet weg (02.11.: Nachricht „Internet war … weg“, sobald es wieder da ist)
  // ---------- Pi-hole + Updates melden (02.11., Entwurf docs/entwuerfe/zuhause-pihole.png)
  const phOf = (pred: (e: any) => boolean) => reg.e.find(e => e.platform === 'pi_hole' && !e.disabled_by && pred(e))?.entity_id as string | undefined;
  let phDown = 0; // seit wann Pi-hole nicht antwortet
  let phTold = false;
  let phTimer: ReturnType<typeof setTimeout> | null = null;
  let filterTimer: ReturnType<typeof setTimeout> | null = null;
  const onPihole = (entity: string, from?: string, to?: string) => {
    const status = phOf(e => e.entity_id.startsWith('binary_sensor.') && e.translation_key === 'status');
    const sw = phOf(e => e.entity_id.startsWith('switch.'));
    if (status && entity === status && from !== to) {
      if (to !== 'on' && !phDown) {
        phDown = Date.now();
        // erst nach 3 Minuten melden – kurze Aussetzer (Neustart von Pi-hole) sollen nicht stören
        phTimer = setTimeout(() => {
          if (phDown && raw.get(status)?.state !== 'on') {
            phTold = true;
            notifyRule('pihole', `🛡️ Pi-hole antwortet nicht (seit ${clock(phDown)}). Wenn im Haus Seiten nicht laden: Pi-hole kurz vom Strom nehmen und wieder einstecken.`);
          }
        }, 3 * 60e3);
      } else if (to === 'on' && phDown) {
        const min = Math.max(1, Math.round((Date.now() - phDown) / 60e3));
        if (phTold) {
          notifyRule('pihole', `✅ Pi-hole läuft wieder (war ${min} ${min === 1 ? 'Minute' : 'Minuten'} weg).`);
        }
        phDown = 0;
        phTold = false;
        if (phTimer) {
          clearTimeout(phTimer);
        }
      }
    }
    if (sw && entity === sw && from !== to) {
      if (to === 'off') {
        if (filterTimer) {
          clearTimeout(filterTimer);
        }
        filterTimer = setTimeout(() => {
          if (raw.get(sw)?.state === 'off') {
            notifyRule('pihole', '🛡️ Werbefilter ist seit 30 Minuten aus. Einschalten: in der App unter Zuhause → Pi-hole.');
          }
        }, 30 * 60e3);
      } else if (filterTimer) {
        clearTimeout(filterTimer);
        filterTimer = null;
      }
    }
  };
  // Updates (Pi-hole, FRITZ!OS): jede neue Version nur einmal melden
  let updTimer: ReturnType<typeof setTimeout> | null = null;
  const checkUpdates = () => {
    if (updTimer) {
      return;
    }
    updTimer = setTimeout(async () => {
      updTimer = null;
      const told = new Set(state.told ?? []);
      const fresh = reg.e.filter(e => (e.platform === 'pi_hole' || e.platform === 'fritz') && e.entity_id.startsWith('update.') && !e.disabled_by).flatMap(e => {
        const st = raw.get(e.entity_id);
        const key = `${e.entity_id}@${st?.attributes?.latest_version}`;
        return st?.state === 'on' && !told.has(key) ? [{e, st, key}] : [];
      });
      if (!fresh.length) {
        return;
      }
      const ph = fresh.filter(x => x.e.platform === 'pi_hole');
      const fb = fresh.filter(x => x.e.platform === 'fritz');
      const part = (x: any) => {
        const nm = String(x.st.attributes?.title || x.st.attributes?.friendly_name || '').replace(/^Pi-hole\s*/i, '').replace(/\s*Update.*$/i, '');
        return `${nm ? nm + ' ' : ''}${x.st.attributes?.installed_version ?? ''} → ${x.st.attributes?.latest_version ?? ''}`.trim();
      };
      if (ph.length) {
        await notifyRule('pihole', `⬆️ Pi-hole-Update verfügbar (${ph.map(part).join(', ')}). Aktualisieren am Pi-hole mit „pihole -up“.`);
      }
      for (const x of fb) {
        await notifyRule('pihole', `⬆️ FRITZ!OS ${x.st.attributes?.latest_version ?? ''} verfügbar. Aktualisieren in der App unter Zuhause (2 Sekunden halten).`);
      }
      state.told = [...told, ...fresh.map(x => x.key)].slice(-50);
      writeJson('state.json', state);
    }, 60e3); // eine Minute sammeln, damit mehrere Pi-hole-Updates in EINE Nachricht kommen
  };
  const onStateChanged = (entity: string, data?: any) => {
    if (data?.new_state && raw.size) {
      raw.set(entity, data.new_state); // Rohstand aktuell halten (Zeitgeber prüfen ihn später)
    }
    if (warnIds.has(entity)) {
      soonWarnings();
    }
    onPihole(entity, data?.old_state?.state, data?.new_state?.state);
    const ns = data?.new_state;
    const ol = data?.old_state;
    if (ns && ol && ns.state !== ol.state) {
      if (entity.startsWith('binary_sensor.')) {
        onSensor(entity, ol.state, ns.state, ns.attributes);
      } else if (entity.startsWith('alarm_control_panel.') && ns.state === 'triggered') {
        notifyRule('alarm', `Alarmanlage ausgelöst – ${ns.attributes?.friendly_name || entity} (${clock(Date.now())}).`, 'Alarmanlage ausgelöst');
      } else if (entity.startsWith('sensor.') && ns.attributes?.device_class === 'battery' && isFinite(Number(ns.state))) {
        onBattery(entity, Number(ns.state), ns.attributes);
      }
    }
    if (entity.startsWith('update.') && data?.new_state?.state === 'on') {
      checkUpdates();
    }
    const conn = fritzOf('is_connected', 'binary_sensor')?.entity_id;
    if (conn && entity === conn) {
      const from = data?.old_state?.state;
      const to = data?.new_state?.state;
      if (from === 'on' && to === 'off') {
        downSince = Date.now();
        log('Internet weg (laut FRITZ!Box).');
      } else if (from === 'off' && to === 'on' && downSince) {
        const min = Math.max(1, Math.round((Date.now() - downSince) / 60e3));
        const text = `🌐 Internet war weg: ${min} ${min === 1 ? 'Minute' : 'Minuten'} (${clock(downSince)}–${clock(Date.now())}). Jetzt wieder verbunden.`;
        downSince = 0;
        // nach dem Ausfall kurz warten, bis auch der Weg zum thalixcrypt-Server wieder steht
        if (!mon.inet) {
          setTimeout(() => notifyRule('net', text), 20000); // mit Überwachung intern meldet die das (14.12.)
        }
      }
    }
    const watched = [...presence.values()].some(l => l.includes(entity));
    if (pushTimer || !watchers.size || !(watched || lastState?.items.some(i => i.id === entity || entity.startsWith('sensor.')))) {
      return;
    }
    pushTimer = setTimeout(async () => {
      pushTimer = null;
      const now = Date.now();
      for (const [u, until] of watchers) {
        if (until < now) {
          watchers.delete(u);
        } else {
          await sendState(u);
        }
      }
    }, 1500);
  };
  // ---------- Meldungen nach den Regeln (03.11.): normale Meldung = Nachricht; Notfall = lauter Weckruf + Karte in der App,
  // alle 2 Min. wiederholt (höchstens 5×), bis jemand „Ich kümmere mich“ oder „Fehlalarm“ tippt
  type Active = {id: string; k: RuleKind; lv: Level; n: string; text: string; at: number; to: string[]; r: number; timer: ReturnType<typeof setInterval> | null; done?: {by: string; how: 'me' | 'false'; off?: boolean; keep?: boolean}};
  const active = new Map<string, Active>();
  const ruleOf = (k: RuleKind) => rules.rules.find(x => x.k === k);
  // für welche Vorfälle es passende Geräte gibt (App zeigt die anderen grau „noch kein Gerät“)
  const rulesView = (): HaRulesView => {
    const dcs = new Set([...raw.values()].filter(x => String(x.entity_id).startsWith('binary_sensor.')).map(x => x.attributes?.device_class));
    const plat = new Set(reg.e.map(e => e.platform));
    const has: RuleKind[] = ['alarm'];
    // „Tür nachts geöffnet“ gibt es nicht mehr (User 18.11.: Türen nur bei scharfer Alarmanlage überwachen)
    if (dcs.has('window')) {
      has.push('window_open');
    }
    if (dcs.has('moisture')) {
      has.push('water');
    }
    if (dcs.has('smoke') || dcs.has('gas') || dcs.has('carbon_monoxide')) {
      has.push('smoke');
    }
    if ([...raw.values()].some(x => x.attributes?.device_class === 'battery')) {
      has.push('battery');
    }
    if (plat.has('fritz')) {
      has.push('net');
    }
    if (plat.has('pi_hole') || plat.has('fritz')) {
      has.push('pihole');
    }
    if (plat.has('dwd_weather_warnings')) {
      has.push('weather');
    }
    if (plat.has('nina')) {
      has.push('disaster');
    }
    return {v: rules.v, rules: rules.rules, people: PEOPLE, admin: ADMIN, has, ac: alarmCfg()};
  };
  // ---------- Meldungen-Liste (19.11.)
  const notesFor = (u: string): HomeNote[] =>
    notes.list.filter(x => x.to.includes(u)).slice(-40).map(({to: _to, ...x}) => x);
  // push = leiser Weckruf mit festem Text (Wetter-/Katastrophenwarnung, 06.12.) – der Inhalt steht nur Ende-zu-Ende in der Liste
  const sendNotes = async (u: string, push: false | 'wx' | 'kat' = false) => {
    await t.send(u, rid(), seal({t: 'ha-notes', l: notesFor(u)}), push).catch(() => null);
  };
  const putNote = async (x: HomeNote, to: string[], push: false | 'wx' | 'kat' = false) => {
    const old = notes.list.findIndex(y => y.id === x.id);
    if (old >= 0) {
      notes.list[old] = {...notes.list[old], ...x};
    } else {
      notes.list.push({...x, to});
    }
    notes.list = notes.list.filter(y => Date.now() - y.at < 14 * 86400e3).slice(-150); // 14 Tage
    saveNotes();
    for (const u of old >= 0 ? notes.list.find(y => y.id === x.id)!.to : to) {
      if (notes.cap.includes(u)) {
        await sendNotes(u, push); // Liste aktualisieren – ohne Ton
      }
    }
  };
  // Hinweis (Stufe 3): in die Liste; ältere Apps (kein cap) bekommen ihn wie bisher als Chat-Nachricht
  const hint = async (k: HomeNote['k'], to: string[], text: string, n = text, d?: string) => {
    const clean = n.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, '').replace(/\.$/, ''); // Liste ohne Emoji vorne
    await putNote({id: rid().slice(0, 16), k, lv: 3, n: clean.slice(0, 120), ...(d ? {d} : {}), at: Date.now()}, to);
    for (const u of to) {
      if (!notes.cap.includes(u)) {
        await send(u, text).catch(() => null);
      }
    }
  };
  // d = zweite Zeile in der Meldungen-Liste (nur Hinweise; ohne d steht der ganze Text als Überschrift)
  // lvSet/wx (06.12.): amtliche Warnungen – Wetter leiser Hinweis mit Weckruf ohne Ton; NINA seit 19.12. immer Gefahr (2)
  // nid = feste Kennung (Warnungen): wird dieselbe Warnung erneut gemeldet (z. B. nach Datenverlust), ersetzt sie den alten Eintrag
  const notifyRule = async (k: RuleKind, text: string, title = text, d?: string, lvSet?: Level, wx?: HomeWarn, nid?: string) => {
    const r = ruleOf(k);
    const to = (r?.u ?? []).filter(u => ALLOWED.has(u) && contacts.has(u));
    if (!r || !to.length) {
      log(`Meldung (${k}) an niemanden – keine Person eingetragen bzw. Kontakt noch nicht angenommen.`);
      return;
    }
    const lv = lvSet ?? RULE_LEVEL[k];
    if (lv === 3 && wx) {
      // Warnung: in die Liste + leiser Weckruf (fester Text, ohne Inhalt); ältere Apps bekommen den Text als Nachricht
      await putNote({id: nid ?? rid().slice(0, 16), k, lv: 3, n: title.slice(0, 120), ...(d ? {d} : {}), at: Date.now(), wx}, to, k === 'weather' ? 'wx' : 'kat');
      for (const u of to.filter(u => !notes.cap.includes(u))) {
        await send(u, text).catch(() => null);
      }
      return;
    }
    if (lv === 3) {
      await hint(k, to, text, d ? title : text, d);
      return;
    }
    // Stufe 1 (Einbruch) = laut wie SOS, alle 2 Min. wiederholt; Stufe 2 (Wasser, Rauch) = normaler Ton, alle 10 Min. (max. 3×)
    const a: Active = {id: nid ?? rid().slice(0, 16), k, lv, n: title.slice(0, 80), text, at: Date.now(), to, r: 0, timer: null};
    active.set(a.id, a);
    log(`NOTFALL Stufe ${lv} (${k}, ${a.id}): ${title} → ${to.join(', ')}`);
    fire('thalixcrypt_notfall', {kind: k, title: a.n, text, level: lv}); // z. B. für eine Sirene in Home Assistant
    await putNote({id: a.id, k, lv, n: a.n, d: text.slice(0, 200), at: a.at, ...(wx ? {wx} : {})}, to);
    const once = async () => {
      for (const u of a.to) {
        const head = lv === 2 ? (a.r ? `⚠️ Erinnerung ${a.r}: ` : '⚠️ ') : a.r ? `🚨 NOTFALL (Erinnerung ${a.r}): ` : '🚨 NOTFALL: ';
        await send(u, head + text + (a.r ? '\nNoch kümmert sich niemand.' : ''), {hal: {id: a.id, n: a.n, at: a.at, ...(a.k === 'alarm' ? {k: 'alarm'} : a.k === 'disaster' ? {k: 'warn'} : a.k === 'mon' ? {k: 'mon'} : {}), ...(lv === 2 ? {lv: 2} : {}), to: a.to, ...(a.r ? {r: a.r} : {})}}, lv === 1 ? 'alarm' : true).catch(() => null);
      }
    };
    await once();
    if (k === 'disaster' && wx?.c !== 4) {
      setTimeout(() => active.delete(a.id), 24 * 3600e3);
      return a.id; // amtliche Warnung: einmal mit Ton, Erinnerungen nur bei der höchsten Stufe
    }
    a.timer = setInterval(() => {
      if (a.done || a.r >= (lv === 1 ? 5 : 3)) {
        if (a.timer) {
          clearInterval(a.timer);
        }
        return;
      }
      a.r++;
      once();
    }, (lv === 1 ? 2 : 10) * 60e3);
    // nach einem Tag vergessen
    setTimeout(() => active.delete(a.id), 24 * 3600e3);
    return a.id;
  };
  // off = durch Ausschalten der Alarmanlage erledigt („Alarm deaktiviert“), sonst bleibt sie scharf („Alarm pausiert“, User 18.11.)
  const resolve = async (id: string, by: string, how: 'me' | 'false', off = false) => {
    const a = active.get(id);
    if (!a || (a.done && !(a.done.keep && canControl(by)))) {
      return; // schon erledigt (z. B. zweiter Tipp oder Nachhol-Versuch der App); „kümmert sich“ von „Nur Meldungen“ kann die Familie noch beenden
    }
    // Sicherheitsprüfung 19.11. (User: „alles wie vorgeschlagen“): „Nur Meldungen“ darf sich kümmern, aber die Sirene
    // nicht ausschalten und keinen Fehlalarm melden – das kann nur die Familie
    // 1.21.2 (Sicherheitsprüfung 03.12.): gilt auch für Wasser/Rauch – vorher konnte „Nur Meldungen“ dort Fehlalarm melden und den
    // Notfall für alle beenden
    const keep = !off && !canControl(by);
    if (keep && how === 'false') {
      log(`Fehlalarm von ${by} abgelehnt (nur Meldungen).`);
      return;
    }
    a.done = {by, how, ...(off ? {off: true} : {}), ...(keep ? {keep: true} : {})};
    if (a.timer) {
      clearInterval(a.timer);
    }
    log(`Notfall „${a.n}“: ${how === 'me' ? 'kümmert sich' : 'Fehlalarm'} – ${by}${keep ? ' (Sirene läuft weiter)' : ''}`);
    if (a.k === 'alarm' && !keep) {
      siren(false);
    }
    fire('thalixcrypt_notfall_ok', {kind: a.k, title: a.n, by, false_alarm: how === 'false'});
    const text = off
      ? `🔓 Alarm deaktiviert von ${by}: ${a.n}`
      : keep && a.k === 'alarm'
        ? `🚨 ${by} kümmert sich: ${a.n}. Die Sirene läuft weiter.`
        : keep
        ? `✅ ${by} kümmert sich: ${a.n}`
        : a.k === 'alarm'
        ? `⏸ Alarm pausiert – ${how === 'me' ? `${by} kümmert sich` : `Fehlalarm laut ${by}`}: ${a.n}. Die Alarmanlage bleibt scharf.`
        : how === 'me' ? `✅ ${by} kümmert sich: ${a.n}` : `✅ Fehlalarm laut ${by}: ${a.n}`;
    for (const u of a.to) {
      await send(u, text, {hal: {id: a.id, n: a.n, at: a.at, ...(a.k === 'alarm' ? {k: 'alarm'} : a.k === 'disaster' ? {k: 'warn'} : a.k === 'mon' ? {k: 'mon'} : {}), ...(a.lv === 2 ? {lv: 2} : {}), done: a.done}}, u !== by).catch(() => null);
    }
    await putNote({id: a.id, k: a.k, lv: a.lv, n: a.n, at: a.at, done: a.done}, a.to);
  };
  // Sirene über die Radios im Haus: läuft bis „kümmert sich“/Fehlalarm/Ausschalten (max. 30 Min.)
  let sirenOn = false;
  const siren = (on: boolean) => {
    if (on && !sirenOn) {
      sound?.play('alarm');
    } else if (!on && sirenOn) {
      sound?.stop();
    }
    sirenOn = on;
  };
  // Alarmanlage: „Nacht“ = Türen + Fenster (man ist zu Hause); „Abwesend“ (19.12., Entwurf docs/entwuerfe/alarm-modi.png) =
  // zusätzlich Bewegungsmelder + Zeit zum Rausgehen; Türen aus entryIds geben Zeit zum Ausschalten beim Heimkommen (beide Modi)
  const alarmCfg = (): AlarmCfg => {
    if (rules.ac) {
      return rules.ac;
    }
    const doors = [...raw.values()].filter(x => String(x.entity_id).startsWith('binary_sensor.') && ['door', 'garage_door'].includes(x.attributes?.device_class));
    return {...ALARM_CFG_DEFAULT, entryIds: doors.filter(x => ENTRY_NAME.test(String(x.attributes?.friendly_name || ''))).map(x => x.entity_id)};
  };
  let exitTimer: ReturnType<typeof setTimeout> | null = null;
  let entryTimer: ReturnType<typeof setTimeout> | null = null;
  let entryMsg: {id: string; n: string; at: number; till: number; to: string[]} | null = null;
  const pushArm = async () => {
    for (const u of [...watchers.entries()].filter(([, until]) => until > Date.now()).map(([u]) => u)) {
      await sendState(u);
    }
  };
  const armedNow = () => {
    // Zeit zum Rausgehen ist um → scharf (Beep wie beim sofortigen Einschalten)
    exitTimer = null;
    if (!rules.arm.on || !rules.arm.exitTill) {
      return;
    }
    delete rules.arm.exitTill;
    saveRules();
    log('Alarmanlage jetzt scharf (Zeit zum Rausgehen vorbei).');
    sound?.play('ein');
    pushArm();
  };
  const trigger = (n: string, motion = false) => {
    // läuft schon ein Einbruch-Alarm, um den sich noch niemand kümmert: kein zweiter (Bewegungsmelder melden ständig)
    const running = [...active.values()].some(a => a.k === 'alarm' && !a.done && Date.now() - a.at < 30 * 60e3);
    if (running) {
      log(`Weiterer Auslöser während des Alarms: ${motion ? 'Bewegung ' : ''}${n}`);
      return;
    }
    siren(true);
    const now = clock(Date.now());
    if (motion) {
      notifyRule('alarm', `Alarmanlage ausgelöst – Bewegung: ${n} (${now}).`, `Bewegung: ${n}`);
    } else {
      notifyRule('alarm', `Alarmanlage ausgelöst – ${n} geöffnet (${now}).`, `${n} geöffnet`);
    }
  };
  // Eingangstür geöffnet: noch kein Alarm – alle in der Regel „Alarmanlage“ sehen den Countdown, die Radios piepen schnell
  const startEntry = async (id: string, n: string, secs: number) => {
    const till = Date.now() + secs * 1000;
    rules.arm.entry = {id, n: n.slice(0, 60), till};
    saveRules();
    log(`Eingangstür ${n} geöffnet – ${secs} s Zeit zum Ausschalten.`);
    sound?.play('tickfast');
    entryTimer = setTimeout(endEntry, secs * 1000);
    const to = (ruleOf('alarm')?.u ?? []).filter(u => ALLOWED.has(u) && contacts.has(u));
    entryMsg = {id: rid().slice(0, 16), n: `${n} geöffnet`, at: Date.now(), till, to};
    for (const u of to) {
      await send(u, `⚠️ ${n} geöffnet – Alarm in ${secs} Sekunden. Jetzt die Alarmanlage ausschalten!`, {hal: {id: entryMsg.id, n: entryMsg.n, at: entryMsg.at, k: 'entry', till, lv: 2, to}}, true).catch(() => null);
    }
    pushArm();
  };
  const endEntry = () => {
    entryTimer = null;
    const e = rules.arm.entry;
    if (!rules.arm.on || !e) {
      return;
    }
    delete rules.arm.entry;
    saveRules();
    log(`Niemand hat ausgeschaltet – Alarm (${e.n}).`);
    entryMsg = null;
    trigger(e.n);
    pushArm();
  };
  const setArm = async (on: boolean, by: string, m: ArmMode = 'night') => {
    if (rules.arm.on === on && (!on || (rules.arm.m ?? 'night') === m)) {
      return;
    }
    const wasEntry = entryMsg;
    if (exitTimer) {
      clearTimeout(exitTimer);
      exitTimer = null;
    }
    if (entryTimer) {
      clearTimeout(entryTimer);
      entryTimer = null;
    }
    entryMsg = null;
    const cfg = alarmCfg();
    const exitTill = on && m === 'away' && cfg.exit > 0 ? Date.now() + cfg.exit * 1000 : 0;
    rules.arm = {on, at: Date.now(), by, ...(on ? {m} : {}), ...(exitTill ? {exitTill} : {})};
    saveRules();
    log(`Alarmanlage ${on ? `eingeschaltet (${m === 'away' ? 'Abwesend' : 'Nacht'}${exitTill ? `, ${cfg.exit} s zum Rausgehen` : ''})` : 'ausgeschaltet'} von ${by}.`);
    fire('thalixcrypt_alarm', {armed: on, by, mode: on ? m : undefined});
    siren(false);
    if (exitTill) {
      sound?.play('tick'); // piept, bis die Zeit um ist (armedNow spielt dann den Beep)
      exitTimer = setTimeout(armedNow, cfg.exit * 1000);
    } else {
      sound?.play(on ? 'ein' : 'aus'); // Beep über die Radios im Haus (User 18.11.)
    }
    if (wasEntry && !on) {
      for (const u of wasEntry.to) {
        await send(u, `🔓 Alarmanlage ausgeschaltet von ${by}: ${wasEntry.n}`, {hal: {id: wasEntry.id, n: wasEntry.n, at: wasEntry.at, k: 'entry', till: wasEntry.till, lv: 2, done: {by, how: 'me', off: true}}}, false).catch(() => null);
      }
    }
    if (!on) {
      for (const a of active.values()) {
        if (a.k === 'alarm' && !a.done) {
          await resolve(a.id, by, 'me', true); // Ausschalten beendet den Alarm → „Alarm deaktiviert“
        }
      }
    }
    // Liste: alle (auch wer selbst geschaltet hat – User 10.12.: „Meldung fehlt“); Chat-Text nur an die anderen
    const all = [...contacts].filter(u => ALLOWED.has(u));
    if (all.length) {
      const text = on ? `🔒 Alarmanlage eingeschaltet von ${by}.` : `🔓 Alarmanlage ausgeschaltet von ${by}.`;
      await putNote({id: rid().slice(0, 16), k: 'arm', lv: 3, n: on ? 'Alarmanlage eingeschaltet' : 'Alarmanlage ausgeschaltet', d: `von ${by}`, at: Date.now()}, all);
      for (const u of all.filter(u => u !== by && !notes.cap.includes(u))) {
        await send(u, text).catch(() => null);
      }
    }
  };
  // Neustart des Add-ons während einer laufenden Zeit (Rausgehen/Heimkommen): weiterzählen
  if (rules.arm.on && rules.arm.exitTill) {
    exitTimer = setTimeout(armedNow, Math.max(1000, rules.arm.exitTill - Date.now()));
  }
  if (rules.arm.on && rules.arm.entry) {
    entryTimer = setTimeout(endEntry, Math.max(5000, rules.arm.entry.till - Date.now()));
  }
  // ---------- Amtliche Warnungen (06.12., User: Entwurf docs/entwuerfe/zuhause-wetterwarnung.png „genau so umsetzen“)
  // Wetter: Home-Assistant-Anbindung „DWD Wetterwarnungen“ (Sensor „aktuelle Warnstufe“ mit warning_<n>_*-Werten).
  // Katastrophen: Anbindung „NINA“ (je Warnung ein binary_sensor mit headline/severity/…); Wetter-Meldungen in NINA
  // (Absender Wetterdienst) überspringen, die kommen schon vom DWD. Jede Warnung wird genau einmal gemeldet (state.warnTold).
  const warnIds = new Set<string>();
  const ts = (x: unknown) => {
    const n = typeof x === 'string' || typeof x === 'number' ? new Date(x).getTime() : NaN;
    return isFinite(n) && n > 0 ? n : undefined;
  };
  const dayTime = (ms: number) => new Intl.DateTimeFormat('de-DE', {timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'}).format(new Date(ms));
  const nice = (x: string) => x.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
  const span = (w: HomeWarn) => (w.from && w.till ? `${dayTime(w.from)} – ${dayTime(w.till)}` : w.till ? `bis ${dayTime(w.till)}` : '');
  const checkWarnings = async () => {
    if (!reg.at) {
      await loadReg();
    }
    const ents = reg.e.filter(e => (e.platform === 'dwd_weather_warnings' || e.platform === 'nina') && !e.disabled_by);
    warnIds.clear();
    ents.forEach(e => warnIds.add(e.entity_id));
    if (!ents.length) {
      return;
    }
    const states = raw.size ? null : new Map<string, any>((await haCall({type: 'get_states'})).map((x: any) => [x.entity_id, x]));
    const get = (id: string) => (states ?? raw).get(id);
    const told = new Set(state.warnTold ?? []);
    const fresh: {key: string; k: 'weather' | 'disaster'; n: string; wx: HomeWarn; lv: Level; wk?: string}[] = [];
    for (const e of ents) {
      const st = get(e.entity_id);
      const a = st?.attributes ?? {};
      if (e.platform === 'dwd_weather_warnings') {
        // nur „aktuelle Warnstufe“, nicht die Vorabinformation
        if (/advance|vorab/i.test(`${e.translation_key ?? ''} ${e.entity_id}`) || typeof a.warning_count !== 'number') {
          continue;
        }
        for (let i = 1; i <= Math.min(a.warning_count, 10); i++) {
          const name = String(a[`warning_${i}_name`] ?? '');
          const wk = wxKindOf(name);
          const from = ts(a[`warning_${i}_start`]);
          const till = ts(a[`warning_${i}_end`]);
          if (!name || !wk || (till && till < Date.now())) {
            continue;
          }
          const tx = [a[`warning_${i}_description`], a[`warning_${i}_instruction`]].filter(x => typeof x === 'string' && x).join('\n\n');
          const c = Number(a[`warning_${i}_level`]);
          fresh.push({key: `dwd:${name}@${from ?? ''}`, k: 'weather', wk, lv: 3, n: nice(name), wx: {...(from ? {from} : {}), ...(till ? {till} : {}), ...(c >= 1 && c <= 4 ? {c} : {}), ...(tx ? {tx: tx.slice(0, 1200)} : {}), src: 'Deutscher Wetterdienst'}});
        }
      } else if (st?.state === 'on' && e.entity_id.startsWith('binary_sensor.')) {
        // ab HA 2026.11 stehen Überschrift/Text nicht mehr am binary_sensor, sondern nur noch über die Aktion nina.get_details
        if (!a.headline) {
          try {
            const r = await haCall({type: 'call_service', domain: 'nina', service: 'get_details', target: {entity_id: e.entity_id}, return_response: true});
            Object.assign(a, r?.response?.[e.entity_id] ?? {});
          } catch (err) {
            log(`NINA-Einzelheiten nicht lesbar (${e.entity_id}): ${(err as Error).message}`);
          }
          if (!a.headline) {
            continue;
          }
        }
        const sender = String(a.sender ?? '');
        if (/wetterdienst|\bdwd\b/i.test(sender)) {
          continue;
        }
        // 19.12. (User: Gelbmeldung „Ausfall Trinkwasserversorgung“ kam nur leise): jede NINA-Warnung = Gefahr (orange Karte, Ton)
        const sev = String(a.severity ?? '').toLowerCase();
        const c = ({minor: 1, moderate: 2, severe: 3, extreme: 4} as Record<string, number>)[sev];
        const from = ts(a.start) ?? ts(a.sent);
        const till = ts(a.expires);
        const tx = [a.description, a.recommended_actions].filter(x => typeof x === 'string' && x).join('\n\n').replace(/<[^>]+>/g, '');
        fresh.push({key: `nina:${a.id ?? a.headline}`, k: 'disaster', lv: 2, n: String(a.headline).slice(0, 120), wx: {...(from ? {from} : {}), ...(till ? {till} : {}), ...(c ? {c} : {}), ...(tx ? {tx: tx.slice(0, 1200)} : {}), ...(sender ? {src: sender.slice(0, 80)} : {})}});
      }
    }
    for (const f of fresh.filter(x => !told.has(x.key))) {
      told.add(f.key);
      if (f.k === 'weather' && !(ruleOf('weather')?.w ?? WX_DEFAULT).includes(f.wk as any)) {
        log(`Wetterwarnung „${f.n}“ (${f.wk}) – Art ist ausgeschaltet.`);
        continue;
      }
      const when = span(f.wx);
      const icon = f.k === 'weather' ? WX_INFO[f.wk as keyof typeof WX_INFO].icon : '📢';
      const title = f.k === 'weather' ? `Wetterwarnung: ${f.n}` : f.n;
      log(`${f.k === 'weather' ? 'Wetterwarnung' : 'Katastrophenwarnung'}${f.lv === 2 ? ' (mit Ton)' : ''}: ${f.n} ${when}`);
      await notifyRule(f.k, `${icon} ${title}${when ? ` (${when})` : ''}${f.wx.tx ? `\n${f.wx.tx.slice(0, 400)}` : ''}`, title, when || undefined, f.lv, f.wx, 'w' + createHash('sha256').update(f.key).digest('base64url').slice(0, 15));
    }
    state.warnTold = [...told].slice(-200);
    writeJson('state.json', state);
  };
  let warnTimer: ReturnType<typeof setTimeout> | null = null;
  const soonWarnings = () => {
    if (!warnTimer) {
      warnTimer = setTimeout(() => {
        warnTimer = null;
        checkWarnings().catch(e => log('Warnungen:', e?.message || e));
      }, 5000);
    }
  };
  const winTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const onSensor = (id: string, from: string, to: string, a: any) => {
    const dc = a?.device_class;
    const n = String(a?.friendly_name || id);
    const opened = from === 'off' && to === 'on';
    const now = clock(Date.now());
    if (dc === 'door' || dc === 'garage_door' || dc === 'window') {
      // 1.17.0 (User 18.11.: Notfall „Kellertür geöffnet“ um 22:29 bei ausgeschalteter Anlage): Türen/Fenster lösen NUR bei
      // scharfer Alarmanlage aus – die frühere Regel „Tür nachts geöffnet“ (22–6 Uhr, unabhängig von der Anlage) ist abgeschaltet
      const ar = rules.arm;
      if (opened && ar.on && !ar.exitTill) {
        const cfg = alarmCfg();
        const isEntry = !!cfg.set && dc !== 'window' && cfg.entry > 0 && cfg.entryIds.includes(id); // erst nach dem ersten Speichern
        if (isEntry && !ar.entry) {
          startEntry(id, n, cfg.entry);
        } else if (!(isEntry && ar.entry)) {
          trigger(n); // andere Türen/Fenster lösen sofort aus – auch während die Eingangstür-Zeit läuft
        }
      }
      if (dc === 'window' && opened) {
        const min = ruleOf('window_open')?.min ?? 15;
        clearTimeout(winTimers.get(id));
        winTimers.set(id, setTimeout(() => {
          if (raw.get(id)?.state === 'on') {
            notifyRule('window_open', `🪟 ${n} ist seit ${min} Minuten offen.`, `${n} seit ${min} Min. offen`, 'Fenster lange offen');
          }
        }, min * 60e3));
      } else if (to === 'off') {
        clearTimeout(winTimers.get(id));
        winTimers.delete(id);
      }
    } else if (opened && MOTION.includes(dc)) {
      // Bewegungsmelder zählen nur bei „Abwesend“ – nicht während man rausgeht oder gerade heimkommt (Eingangstür-Zeit)
      const ar = rules.arm;
      if (ar.on && ar.m === 'away' && !ar.exitTill && !ar.entry && !alarmCfg().motionOff.includes(id)) {
        trigger(n, true);
      }
    } else if (opened && dc === 'moisture') {
      notifyRule('water', `Wasser erkannt – ${n} (${now}).`, `Wasser: ${n}`);
    } else if (opened && (dc === 'smoke' || dc === 'gas' || dc === 'carbon_monoxide')) {
      notifyRule('smoke', `${dc === 'smoke' ? 'Rauch' : dc === 'gas' ? 'Gas' : 'Kohlenmonoxid'} erkannt – ${n} (${now}).`, `${dc === 'smoke' ? 'Rauchmelder' : 'Gasmelder'}: ${n}`);
    }
  };
  const onBattery = (id: string, v: number, a: any) => {
    const low = new Set(state.batLow ?? []);
    if (v <= 15 && !low.has(id)) {
      low.add(id);
      const dev = String(a?.friendly_name || id).replace(/\s*(Batterie|Battery)$/i, '');
      notifyRule('battery', `🔋 Batterie fast leer: ${dev} (${Math.round(v)} %).`, 'Batterie fast leer', `${dev} · ${Math.round(v)} %`);
    } else if (v > 30 && low.has(id)) {
      low.delete(id);
    } else {
      return;
    }
    state.batLow = [...low];
    writeJson('state.json', state);
  };
  // Neues Gerät im WLAN: die FRITZ!Box-Anbindung legt für jedes neue Gerät einen Eintrag an → melden, „sperren“ als Antwort
  let lastNew: {tracker: string; n: string; at: number} | null = null;
  const onRegistry = async (data: any) => {
    const id = String(data?.entity_id || '');
    if (data?.action !== 'create' || !id.startsWith('device_tracker.')) {
      return;
    }
    await new Promise(res => setTimeout(res, 15000)); // Name und Schalter kommen kurz danach
    reg.at = 0;
    await snapshot().catch(() => null);
    const e = reg.e.find(x => x.entity_id === id);
    if (e?.platform !== 'fritz') {
      return;
    }
    const n = devName(e.device_id) || String(raw.get(id)?.attributes?.friendly_name || id);
    lastNew = {tracker: id, n, at: Date.now()};
    log('Neues Gerät im WLAN:', n); // keine Nachricht mehr (User 15.11.: „möchte diese Meldungen nicht mehr“)
  };
  const blockNew = async (to: string) => {
    if (!lastNew || Date.now() - lastNew.at > 24 * 3600e3) {
      await send(to, 'Es gibt gerade kein neues Gerät zum Sperren. Einzelne Geräte sperrst du in der App unter Zuhause → „Internet für Gerät sperren“.');
      return;
    }
    reg.at = 0;
    await snapshot().catch(() => null);
    const dev = reg.e.find(x => x.entity_id === lastNew?.tracker)?.device_id;
    const sw = reg.e.find(x => x.platform === 'fritz' && x.translation_key === 'internet_access' && x.device_id === dev);
    if (!sw) {
      await send(to, `„${lastNew.n}“ kann ich nicht sperren – die FRITZ!Box bietet dafür keinen Schalter an.`);
      return;
    }
    try {
      await haCall({type: 'call_service', domain: 'switch', service: 'turn_off', service_data: {entity_id: sw.entity_id}});
      log(`Neues Gerät gesperrt (${to}): ${lastNew.n}`);
      await send(to, `⛔ „${lastNew.n}“ ist jetzt ohne Internet. Freigeben kannst du es in der App unter Zuhause → „Internet für Gerät sperren“.`);
    } catch (e: any) {
      await send(to, `Sperren hat nicht geklappt: ${e?.message || e}`);
    }
  };
  const fire = (event_type: string, event_data: object) => {
    if (ha?.readyState === WebSocket.OPEN) {
      ha.send(JSON.stringify({id: ++haId, type: 'fire_event', event_type, event_data}));
    }
  };
  const connectHa = () => {
    const tok = process.env.SUPERVISOR_TOKEN;
    const url = process.env.THX_HA_URL || 'ws://supervisor/core/websocket';
    if (!HA_MODE) {
      if (!API_PORT) {
        log('Kein Home Assistant gefunden (SUPERVISOR_TOKEN fehlt) – nur Nachrichten-Betrieb.');
      }
      return;
    }
    const ws = new WebSocket(url);
    ws.on('message', async raw => {
      const m = JSON.parse(String(raw));
      if (m.type === 'auth_required') {
        ws.send(JSON.stringify({type: 'auth', access_token: tok || process.env.THX_HA_TOKEN}));
      } else if (m.type === 'auth_ok') {
        ha = ws;
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'thalixcrypt_send'}));
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'state_changed'}));
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'entity_registry_updated'}));
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'thalixcrypt_arm'}));
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'thalixcrypt_trust'}));
        ws.send(JSON.stringify({id: ++haId, type: 'subscribe_events', event_type: 'thalixcrypt_heard'}));
        for (const u of blocked) {
          trustAlarm(u).catch(() => {}); // Hinweis + Skript in HA anlegen (falls beim Wechsel HA nicht verbunden war)
        }
        haCall({type: 'get_config'}).then(c => (tz = c?.time_zone || tz)).catch(() => {});
        log('Mit Home Assistant verbunden – warte auf Ereignis „thalixcrypt_send“.');
        // Bei der App melden: so weiß sie, welcher Kontakt das Zuhause ist (ältere Apps überlesen das)
        for (const u of contacts) {
          if (ALLOWED.has(u)) {
            await sendState(u);
          }
        }
        await snapshot().catch(() => null);
        checkUpdates(); // offene Updates beim Start einmal melden
      } else if (m.type === 'result' && pending.has(m.id)) {
        const f = pending.get(m.id);
        pending.delete(m.id);
        f?.(m);
      } else if (m.type === 'event' && m.event?.event_type === 'state_changed') {
        onStateChanged(String(m.event.data?.entity_id || ''), m.event.data);
      } else if (m.type === 'event' && m.event?.event_type === 'entity_registry_updated') {
        onRegistry(m.event.data).catch(e => log('Neues Gerät:', e?.message || e));
      } else if (m.type === 'auth_invalid') {
        log('Home Assistant lehnt die Anmeldung ab:', m.message);
      } else if (m.type === 'event' && m.event?.event_type === 'thalixcrypt_send') {
        const d = m.event.data || {};
        const text = String(d.message ?? d.text ?? '').trim();
        if (!text) {
          log('Ereignis ohne „message“ – nichts gesendet.');
          return;
        }
        const wanted = (Array.isArray(d.to) ? d.to : d.to ? [d.to] : [...ALLOWED]).map((x: string) => lc(String(x)));
        for (const u of wanted) {
          if (!ALLOWED.has(u)) {
            log(`${u} steht nicht in allowed_users – übersprungen.`);
          } else if (!contacts.has(u)) {
            log(`${u} hat die Kontaktanfrage noch nicht angenommen – übersprungen.`);
          } else {
            await send(u, text);
          }
        }
      } else if (m.type === 'event' && m.event?.event_type === 'thalixcrypt_trust') {
        // nur aus Home Assistant auslösbar (wer HA bedienen darf, darf auch freigeben)
        const u = lc(String(m.event.data?.user || ''));
        if (blocked.has(u)) {
          await trustOk(u);
        }
      } else if (m.type === 'event' && m.event?.event_type === 'thalixcrypt_heard') {
        // Knopf in HA (z. B. Orb-Taste 2, 23.11.): {by?} – „Hab's gehört“ für eine laufende Durchsage
        await sayHeard('orb', String(m.event.data?.by || 'Knopf zu Hause').slice(0, 40));
      } else if (m.type === 'event' && m.event?.event_type === 'thalixcrypt_arm') {
        // Knopf in HA (z. B. SONOFF Orb, User 17.11.): {on?: true|false, by?} – ohne on = umschalten.
        // Ausschalten beendet auch einen laufenden Einbruch-Alarm (setArm → resolve).
        const d = m.event.data || {};
        const by = String(d.by || 'Knopf').slice(0, 40);
        await setArm(typeof d.on === 'boolean' ? d.on : !rules.arm?.on, by, d.mode === 'away' ? 'away' : 'night');
        for (const u of [...watchers.entries()].filter(([, until]) => until > Date.now()).map(([u]) => u)) {
          await sendState(u);
        }
      }
    });
    ws.on('close', () => {
      ha = null;
      pending.forEach(f => f({success: false, error: {message: 'getrennt'}}));
      pending.clear();
      log('Verbindung zu Home Assistant getrennt – neuer Versuch in 10 s.');
      setTimeout(connectHa, 10000);
    });
    ws.on('error', e => log('Home-Assistant-Verbindung:', e.message));
  };

  // ---------- Schnittstelle für das Hermes-Plugin (nur 127.0.0.1, mit Schlüssel)
  type Ev = {seq: number; id: string; from: string; text: string; ts: number};
  const events: Ev[] = [];
  let seq = 0;
  let waiters: (() => void)[] = [];
  const pushEvent = (e: Omit<Ev, 'seq'>) => {
    events.push({...e, seq: ++seq});
    if (events.length > 500) {
      events.splice(0, events.length - 500);
    }
    const w = waiters;
    waiters = [];
    w.forEach(f => f());
  };
  if (API_PORT) {
    const tokFile = path.join(DATA, 'api-token');
    if (!fs.existsSync(tokFile)) {
      fs.writeFileSync(tokFile, randomBytes(24).toString('base64url'), {mode: 0o600});
    }
    const apiTok = Buffer.from(fs.readFileSync(tokFile, 'utf8').trim());
    const authed = (req: http.IncomingMessage) => {
      const h = Buffer.from(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      return h.length === apiTok.length && timingSafeEqual(h, apiTok);
    };
    const reply = (res: http.ServerResponse, code: number, body: object) => {
      res.writeHead(code, {'Content-Type': 'application/json'});
      res.end(JSON.stringify(body));
    };
    http
      .createServer(async (req, res) => {
        const url = new URL(req.url || '/', 'http://x');
        if (!authed(req)) {
          return reply(res, 401, {error: 'unauthorized'});
        }
        if (req.method === 'GET' && url.pathname === '/status') {
          return reply(res, 200, {ok: true, name: NAME, contacts: [...contacts], allowed: [...ALLOWED]});
        }
        if (req.method === 'GET' && url.pathname === '/events') {
          const after = Number(url.searchParams.get('after')) || 0;
          const wait = Math.min(Number(url.searchParams.get('wait')) || 0, 50);
          const pick = () => events.filter(e => e.seq > after);
          if (!pick().length && wait > 0) {
            await new Promise<void>(r => {
              const timer = setTimeout(r, wait * 1000);
              waiters.push(() => {
                clearTimeout(timer);
                r();
              });
            });
          }
          return reply(res, 200, {events: pick(), last: seq});
        }
        if (req.method === 'POST' && url.pathname === '/send') {
          let raw = '';
          for await (const c of req) {
            raw += c;
            if (raw.length > 100000) {
              return reply(res, 413, {error: 'too_large'});
            }
          }
          let b: {to?: string; text?: string};
          try {
            b = JSON.parse(raw);
          } catch {
            return reply(res, 400, {error: 'bad_json'});
          }
          const to = lc(String(b.to || ''));
          const text = String(b.text || '').trim();
          if (!text || !(OPEN || ALLOWED.has(to))) {
            return reply(res, 400, {error: !text ? 'empty' : 'not_allowed'});
          }
          if (!contacts.has(to)) {
            return reply(res, 409, {error: 'not_contact'});
          }
          const ids: string[] = [];
          for (let i = 0; i < text.length; i += 4000) {
            const id = await send(to, text.slice(i, i + 4000));
            if (!id) {
              return reply(res, 502, {error: 'send_failed'});
            }
            ids.push(id);
          }
          return reply(res, 200, {ok: true, id: ids[0]});
        }
        reply(res, 404, {error: 'not_found'});
      })
      .listen(API_PORT, '127.0.0.1', () => log(`Schnittstelle für den KI-Agenten bereit (127.0.0.1:${API_PORT}).`));
  }

  await syncContacts();
  if (OPEN) {
    const tick = () => inviteTick().catch(e => log('Einladungen:', e?.message || e));
    tick();
    setInterval(tick, 10 * 60e3);
    // Begrüßung nachholen, die beim ersten Versuch nicht ging (nur wenn jemand offen ist – sonst kein Server-Aufruf)
    setInterval(() => {
      if ([...contacts].some(u => !state.greeted.includes(u) && (greetFail.get(u) ?? 0) < 30)) {
        syncContacts().catch(() => null);
      }
    }, 20e3);
  }
  connectHa();
  sound?.start();
  if (HA_MODE) {
    // Amtliche Warnungen (06.12.): kurz nach dem Start, dann alle 5 Minuten (Änderungen der Sensoren lösen es sofort aus)
    setTimeout(soonWarnings, 30e3);
    setInterval(soonWarnings, 5 * 60e3);
  }

  // ---------- Nachrichten abholen
  let rev: number | null = null;
  const goneTold = new Map<string, number>(); // ha-gone höchstens 1× pro Stunde und Person
  let lastKeys = Date.now();
  for (;;) {
    try {
      const r = await t.poll(rev, 25);
      if (!r.ok) {
        if (r.status === 401) {
          log('Sitzung abgelaufen – melde neu an.');
          token = await login();
          t = makeT(token);
        } else {
          await new Promise(res => setTimeout(res, 5000));
        }
        continue;
      }
      for (const env of r.data.messages) {
        try {
          const from = lc(env.from);
          const c = env.group ? null : open(env.payload);
          if (ALLOWED.has(from) && !blocked.has(from) && c && (await t.trust(from).catch(() => null))?.changed) {
            onTrustChange(from); // Hook kam nicht (z. B. Wechsel vor dem Neustart) → hier nachholen
          }
          const ok = HA_MODE && env.e2e && ALLOWED.has(from) && !blocked.has(from);
          const full = ok && canControl(from); // „Nur Meldungen“ (1.17.0) sieht, steuert aber nichts
          if (HA_MODE && env.e2e && !ALLOWED.has(from) && fam.gone.includes(from) && c?.t?.startsWith('ha-') && Date.now() - (goneTold.get(from) ?? 0) > 3600e3) {
            goneTold.set(from, Date.now()); // Nachhol-Weg: wer entfernt wurde und noch fragt, erfährt es erneut
            await t.send(env.from, rid(), seal({t: 'ha-gone'}), false).catch(() => null);
          }
          if (full && (c?.t === 'ha-mon-req' || c?.t === 'ha-mon-set')) { // Überwachung intern (14.12.) nur für die Familie
            if (c.t === 'ha-mon-set') {
              monApply(c.s, from);
            }
            if (!raw.size) {
              await snapshot().catch(() => null);
            }
            monWatchers.set(env.from, Date.now() + 5 * 60e3);
            if (!monAsked.has(from)) {
              monAsked.add(from);
              log(`Überwachung: Stand an ${from} (${monView().devs.filter(d => d.w).length} Geräte überwacht).`);
            }
            await t.send(env.from, rid(), seal({t: 'ha-mon', v: monView()}), false).catch(() => null);
          }
          if (ok && c?.t === 'ha-say-req') {
            if (full) {
              await sayPush(from);
            }
          }
          if (full && c?.t === 'ha-say') {
            const req = validSayReq((c as any).r);
            if (req) {
              startSay(from, req).catch(e => log('Durchsage:', e?.message || e));
            }
          }
          if (full && c?.t === 'ha-say-stop' && sayNow()?.to === from && sayNow()?.id === (c as any).id) {
            const by = lc(String((c as any).by || ''));
            if (by && ALLOWED.has(by) && by !== from) {
              await sayHeard('msg', by); // Familienmitglied hat dem Rufer geschrieben (merkt die App des Rufers)
            } else if (!by) {
              const cur = sayLast.get(from);
              if (cur?.st === 'run') {
                sayUpdate(from, {...cur, st: 'stop', at: Date.now(), next: undefined});
              }
              sound?.sayEnd('stop');
            }
          }
          // Neuer Kontakt meldet nur „Öffnung“ (24.11.): Familie sagt in der App, ob Tür oder Fenster → hier in Home Assistant
          // eintragen (wie „Anzeigen als“ in den Entitäts-Einstellungen). Danach zählt er für Alarmanlage + Fenster & Türen.
          // Nachhol-Weg: die App schickt erneut, solange der Stand ihn noch als „Öffnung“ zeigt.
          if (full && c?.t === 'ha-kind') {
            const id = String((c as any).id || '');
            const k = (c as any).k;
            const cur = raw.get(id);
            if (/^binary_sensor\.[a-z0-9_]{1,80}$/.test(id) && (k === 'door' || k === 'window') && cur && (cur.attributes?.device_class || 'opening') === 'opening') {
              try {
                await haCall({type: 'config/entity_registry/update', entity_id: id, device_class: k});
                log(`${cur.attributes?.friendly_name || id} ist jetzt ${k === 'door' ? 'eine Tür' : 'ein Fenster'} (von ${from}).`);
                reg.at = 0;
              } catch (e: any) {
                log(`${id}: ${e?.message || e}`);
              }
            }
            await sendState(from);
          }
          // Radios verwalten (24.11.): an/aus für Durchsage + Alarm-Töne, umbenennen. Nur Familie. Antwort = neue Liste (ha-say-st);
          // die App schickt erneut, bis die Liste die Änderung zeigt (Nachhol-Weg)
          if (full && c?.t === 'ha-radio' && sound) {
            const r = (c as any).r as RadioSet;
            if (r.find) {
              await sound.find();
            }
            const known = (await sound.radioList().catch(() => [])).find(x => x.id === r.ip);
            if (known) {
              try {
                if (r.n && r.n !== known.n) {
                  await sound.rename(r.ip, r.n);
                  log(`Radio ${r.ip} heißt jetzt „${r.n}“ (von ${from}).`);
                }
                if (typeof r.on === 'boolean' && r.on === !!known.off) {
                  const keys = sound.keysOf(r.ip);
                  radioCfg.off = radioCfg.off.filter(x => !keys.includes(x));
                  if (!r.on) {
                    radioCfg.off.push(sound.ridOf(r.ip) || r.ip); // Kennung des Radios, sonst Adresse
                  }
                  writeJson('radios.json', radioCfg);
                  sound.reapply();
                  log(`Radio ${r.n || known.n} ${r.on ? 'spielt wieder mit' : 'spielt nicht mehr mit'} (von ${from}).`);
                }
              } catch (e: any) {
                log(`Radio ${r.ip}: ${e?.message || e}`);
              }
            }
            await sayPush(from);
          }
          if (ok && c?.t === 'ha-notes-req') {
            if (!notes.cap.includes(from)) {
              notes.cap.push(from);
              saveNotes();
            }
            await sendNotes(from);
          }
          if (ok && c?.t === 'ha-fam-req') {
            await t.send(env.from, rid(), seal({t: 'ha-fam', f: famView(fam, ADMIN, from)}), false);
          }
          if (ok && c?.t === 'ha-fam-set') {
            const prev = fam.m[c.s.u];
            const next = applyFamSet(fam, c.s, from, ADMIN, Date.now());
            if (next) {
              fam = next;
              saveFam();
              if (c.s.del) {
                log(`${c.s.u} aus dem Zuhause entfernt (von ${from}).`);
                if (contacts.has(c.s.u)) {
                  await t.send(c.s.u, rid(), seal({t: 'ha-gone'}), false).catch(() => null);
                  await t.deleteContact(c.s.u).catch(() => null);
                  contacts.delete(c.s.u);
                } else if (prev?.st === 'inv') {
                  const ov = await t.overview();
                  const o = ov.ok ? ov.data.outgoing.find(x => lc(x.to) === c.s.u) : null;
                  if (o) {
                    await t.declineRequest(o.id, false).catch(() => null); // Einladung zurückgezogen
                  }
                }
              } else {
                log(`${c.s.u}: ${c.s.r === 'msg' ? 'nur Meldungen' : 'Familie'} (von ${from}).`);
              }
              peopleChanged();
              await syncContacts();
            }
            await t.send(env.from, rid(), seal({t: 'ha-fam', f: famView(fam, ADMIN, from)}), false);
          }
          if (full && (c?.t === 'ha-scan' || c?.t === 'ha-add')) {
            watchers.set(from, Date.now() + 120e3);
            (c.t === 'ha-scan' ? runScan(env.from) : addFound(env.from, c.key)).catch(e => log('Suche/Einbinden:', e?.message || e)); // läuft nebenher, Abholen geht weiter
          }
          if (full && c?.t === 'ha-net-req') { // Geräteliste der FRITZ!Box nur für die Familie (Sicherheitsprüfung 19.11.)
            try {
              if (!raw.size) {
                await snapshot();
              }
              await t.send(env.from, rid(), seal({t: 'ha-net', devs: netList()}), false);
            } catch (e: any) {
              log('Geräteliste:', e?.message || e);
            }
          }
          if (ok && (c?.t === 'ha-rules-req' || c?.t === 'ha-rules-set')) {
            if (!raw.size) {
              await snapshot().catch(() => null);
            }
            if (c.t === 'ha-rules-set') {
              rules.rules = applyChange(rules.rules, validRules(c.rules, PEOPLE, ADMIN), from, ADMIN);
              if (c.ac && from === ADMIN) {
                rules.ac = {...validAlarmCfg(c.ac), set: 1}; // Alarmanlage-Einstellungen nur vom Verwalter (19.12.)
              }
              rules.v++;
              saveRules();
              log(`Benachrichtigungen geändert von ${from}.`);
            }
            await t.send(env.from, rid(), seal({t: 'ha-rules', r: rulesView()}), false);
          }
          if (ok && (c?.t === 'ha-rc-req' || c?.t === 'ha-rc-key' || c?.t === 'ha-rc-learn' || c?.t === 'ha-rc-del')) {
            try {
              if (c.t !== 'ha-rc-req' && !full) {
                log(`Fernbedienung von ${env.from} abgelehnt (nur Meldungen).`);
              } else if (c.t === 'ha-rc-key') {
                await rcKey(c.d, c.k);
                log(`Taste von ${env.from}: ${c.d}/${c.k}`);
              } else if (c.t === 'ha-rc-del') {
                await rcDel(env.from, c.d, c.k);
              } else if (c.t === 'ha-rc-learn') {
                rcLearn(env.from, c.d, c.k, c.n).catch(e => log('Anlernen:', e?.message || e)); // läuft nebenher (bis 30 s)
              } else {
                const r = await sendRc(env.from);
                log(`Fernbedienung an ${env.from}: ${r.ok ? 'gesendet' : 'fehlgeschlagen'}`);
              }
            } catch (e: any) {
              log('Fernbedienung:', e?.message || e);
            }
          }
          if (ok && c?.t === 'ha-ack') {
            await resolve(c.id, from, c.how);
          }
          if (full && c?.t === 'ha-arm') {
            await setArm(c.on, from, c.m === 'away' ? 'away' : 'night');
            for (const u of new Set([from, ...[...watchers.entries()].filter(([, until]) => until > Date.now()).map(([u]) => u)])) {
              await sendState(u);
            }
          }
          if (ok && (c?.t === 'ha-req' || c?.t === 'ha-cmd')) {
            watchers.set(from, Date.now() + 120e3);
            if (c.t === 'ha-req') {
              presence.set(from, full ? c.p ?? [] : []); // wer zu Hause ist, sieht nur die Familie (Sicherheitsprüfung 19.11.)
            }
            if (c.t === 'ha-cmd' && !full) {
              log(`Befehl von ${env.from} abgelehnt (nur Meldungen).`);
              cmdErr(from, 'deny', c.c.e);
            } else if (c.t === 'ha-cmd') {
              if (!lastState) {
                await snapshot().catch(() => null);
              }
              const sc = haServiceCall(c.c, lastState, internetSwitches());
              if (!sc) {
                log(`Befehl von ${env.from} abgelehnt: ${c.c.d}.${c.c.sv} ${c.c.e}`);
                cmdErr(from, 'deny', c.c.e);
              } else {
                try {
                  if (sc.service === 'play_preset') {
                    await playPreset(c.c.e, Number(sc.data.preset));
                  } else {
                    await haCall({type: 'call_service', domain: sc.domain, service: sc.service, service_data: sc.data});
                  }
                  log(`Befehl von ${env.from}: ${sc.domain}.${sc.service} ${c.c.e}`);
                } catch (e: any) {
                  log(`Befehl ${sc.domain}.${sc.service} fehlgeschlagen:`, e?.message || e);
                  cmdErr(from, 'cmd', c.c.e, e?.message || String(e));
                }
                await new Promise(res => setTimeout(res, 700)); // kurz warten, bis Home Assistant den neuen Stand kennt
              }
            }
            await sendState(env.from);
          }
          if (c?.t === 'avatar-req' && state.avatarSent?.[from] !== undefined) {
            delete state.avatarSent[from]; // Kontakt hat mein Profilbild nicht → beim nächsten Abgleich erneut schicken
            await syncAvatar();
          }
          if (c?.t === 'msg' && (OPEN || ALLOWED.has(from)) && !blocked.has(from) && c.text) {
            log(`Nachricht von ${env.from}.`);
            await t.send(env.from, rid(), seal({t: 'read', ids: [env.id]}), false); // zwei Haken beim Absender
            pushEvent({id: env.id, from: lc(env.from), text: c.text, ts: c.ts || Date.now()});
            if (HA_MODE && c.text.trim().toLowerCase() === 'sperren' && canControl(from)) { // „Nur Meldungen“ steuert nichts (Sicherheitsprüfung 19.11.)
              await blockNew(env.from);
            }
            if (HA_MODE && c.text.trim().toLowerCase() === 'ping') {
              await send(env.from, `pong – Bot läuft (Version ${VERSION}), Home Assistant ${ha ? 'verbunden' : 'nicht verbunden'}.`);
            }
            if (canControl(from)) {
              fire('thalixcrypt_message', {from: env.from, text: c.text}); // „Nur Meldungen“ löst keine Automationen aus
            }
          }
        } catch (e: any) {
          // 02.12.: eine einzelne Nachricht, die schiefgeht, darf das Zuhause nicht beenden (Add-on startet nicht von selbst neu)
          log(`Nachricht von ${env.from} nicht verarbeitet:`, e?.message || e);
        }
      }
      if (r.data.messages.length) {
        await t.ack(r.data.messages.map(m => m.id));
      }
      if (rev !== r.data.rev) {
        rev = r.data.rev;
        await syncContacts();
      }
      if (Date.now() - lastKeys > 6 * 3600e3) {
        lastKeys = Date.now();
        await ensureKeyPackages(token, NAME); // Schlüssel-Vorrat beim Server auffüllen
      }
    } catch (e: any) {
      // 02.12. (Android-Test): bricht eine Antwort des Servers mittendrin ab, stürzte das Programm hier ab – und Home Assistant
      // startet das Add-on nicht von selbst neu → Zuhause bis zum nächsten HA-Neustart stumm. Jetzt: melden, kurz warten, weiter.
      log('Fehler beim Abholen:', e?.message || e);
      await new Promise(res => setTimeout(res, 5000));
    }
  }
}

main().catch(e => {
  log('Unerwarteter Fehler:', e?.stack || e);
  process.exit(1);
});
