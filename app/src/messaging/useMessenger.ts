// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ensureKeyPackages, clearStore as clearMlsStore, clearPeerStates} from '../crypto/mls';
import {e2eTransport} from './e2eTransport';
import type {E2ETransport} from './e2eTransport';
import {AppState as RNAppState, Platform, Vibration} from 'react-native';
import {badgeDirty} from '../lib/badge';
import * as Keychain from 'react-native-keychain';
import type {Chat, Message, Quote, MediaExtra} from '../data/mockData';
import {getHealth, abortLongPolls, uploadBlob, fetchBlob, blobDone, deleteBlob, blockUser, putMutes, sendFeedback} from '../state/serverApi';
import {sealPhoto, openPhoto, media} from '../lib/photo';
import {loadChats, saveChats, clearChats} from '../state/chatDb';
import {secretChatStore, dropSecret, readDrops, removeDrops, wipeSecretDb} from '../state/secretDb';
import {hasSecretVault, onSecretChange, removeSecretVault, secretMaster, secretPub, secretReady, secretUnlocked} from '../state/secretArea';
import {httpTransport, inviteUrl, parseInvite} from './transport';
import type {Transport, IncomingRequest, OutgoingRequest, Envelope, GroupInfo} from './transport';
import {fakeTransport, resetFake} from './fakeTransport';
import {open, seal, TTL_DEFAULT, validTtl, ttlLabel} from './envelope';
import type {AvatarMsg, AttRef, GroupPicMsg} from './envelope';
import {avatarFile, MY_AVATAR, forgetAvatar, ownPicFile, groupPicFile} from '../lib/avatars';
import {callNeedsNet, type CallSignal} from '../calls/callManager';
import {clock, listTime} from '../lib/time';
import {clockOf, big as bigFile, AUTO_DOWNLOAD_BYTES} from '../lib/media';
import {setBackgroundFetch} from '../lib/push';
import {APP_BUILD} from '../state/appVersion';
import {initProve, pairMsgIn, proveMember, provePending} from '../home/homeProve';
import {currentHomeBot, currentHomeFam, famKeySteps, famNotTold, mySecret, noteMySecret, checkHomeLinks, setHomeState, setHomeScan, setHomeNet, setHomeRules, setHomeRc, homeAlarmIn, setHomeKeyChanged, clearHomeKeyChanged, justPaired, usePaired, setHomeFam, homeGone, setHomeNotes, setHomeSay, setHomeErr, setHomeSndRes, setHomeMon, setHomeUpdView, setHomeZb, setHomeFlow, setHomeAuto, setHomeEdit, sayHeardBy, sayOutgoing} from '../home/homeStore';
import {type MonSet} from '../home/haMon';
import {type UpdSet} from '../home/haUpd';
import type {FlowReq, ZbReq} from '../home/haSetup';
import type {AutoReq} from '../home/haAuto';
import type {EditReq} from '../home/haEdit';
import {SAY_MAX_MS, type RadioSet, type SayReq} from '../home/haSay';
import type {RcDev} from '../home/haRemote';
import type {FamSet} from '../home/haFamily';
import type {HaCmd} from '../home/haModel';
import type {AlarmCfg, ArmMode, HaRule, RuleKind} from '../home/haRules';
import {saveDraft} from '../lib/drafts';
import {getLang} from '../lib/i18n';

// =====================================================================================
//  Der "Nachrichten-Motor" der App (ab Version 0.8)
//  - holt neue Nachrichten ab (lange Leitung: das Handy fragt, der Server antwortet,
//    sobald etwas da ist – höchstens 25 s Wartezeit), bestätigt die Abholung
//    → erst dann löscht der Server sie
//  - verschickt eigene Nachrichten (und versucht es erneut, falls gerade kein Netz ist)
//  - verwaltet Kontaktanfragen, Einladungen und den Bereich (offen / geheim) jedes Chats
//    → der Bereich steht NUR auf diesem Handy, der Server erfährt nie, was geheim ist
//  - speichert die Chats im Tresor des Handys (Testphase; später verschlüsselte Datenbank)
//  - löscht Nachrichten automatisch nach 4 Wochen
// =====================================================================================

export type Area = 'open' | 'secret';
export type Mode = 'server' | 'fake' | null;

type Meta = {
  areas: Record<string, Area>; // partnerName (klein) -> Bereich (für Anfragen, die noch laufen)
  inviteAreas: Record<string, Area>; // Einladungs-Kennzeichen -> Bereich
  pendingDeletes: string[]; // "Für beide löschen", das der Server noch nicht bestätigt hat
  // nur EINEN Bereich für beide löschen (Kontakt bleibt, weil es noch den anderen Chat gibt), noch nicht zugestellt
  pendingChatDels: Array<{name: string; sec: boolean; at?: number}>;
  // Gruppen (0.15): austreten / für alle löschen, noch nicht beim Server angekommen
  pendingGroupLeaves: Array<{gid: string; dissolve: boolean}>;
  // Nachrichten für alle löschen (langes Tippen), noch nicht zugestellt
  pendingUnsends: Array<{to?: string; gid?: string; ids: string[]}>;
  // Bearbeitungen + Reaktionen (0.16), noch nicht zugestellt (payload = fertig verschlossener Umschlag)
  pendingCtl: Array<{to?: string; gid?: string; payload: string; only?: string[]}>; // only = Gruppe: nur an diese Mitglieder (Nachholen, 0.48)
  // Was ich in den letzten 3 Tagen an Löschungen/Änderungen verschickt habe – bekommt ein Kontakt neue Schlüssel, geht es noch einmal raus (0.48)
  sentLog?: Array<{to?: string; gid?: string; payload: string; ts: number}>;
  // Spitznamen + Kontaktfarben (0.37) – nur auf diesem Handy, der Kontakt erfährt davon nie (Schlüssel: Username klein)
  people?: Record<string, Person>;
  peopleInit?: boolean; // beim Update auf 0.37: alte Kontakte nicht mehr nach einem Namen fragen
  // Profilbilder (0.37): eigenes Bild (Schlüssel + Version), Bilder der Kontakte, wem meine aktuelle Version schon geschickt wurde
  myAvatar?: {k: string; v: number} | null;
  avatars?: Record<string, {k: string; v: number}>;
  avatarSent?: Record<string, number>;
  avatarAsked?: Record<string, number>;
  avatarAskV?: number; // Stand der Nachfrage-Liste (2 = ab 0.78 neu gestartet)
  // Stummschalten (0.79, User 23.10.): Username klein bzw. 'g:<gid>' → stumm bis (ms). Gilt für eine Person in BEIDEN Bereichen
  // (der Server darf nie wissen, was geheim ist). mutesSent = zuletzt beim Server angekommene Liste (als Text).
  mutes?: Record<string, number>;
  mutesSent?: string;
  sosContacts?: string[]; // SOS-Notruf (26.10.): Notfall-Kontakte (Username klein)
  sosActive?: {at: number; to: string[]} | null; // laufender Notruf – bis „Ich bin in Sicherheit“
  // Gruppenbild (User 04.11.): Gruppen-Nummer → Schlüssel + Version (v = wann gesetzt), del = entfernt. Datei gp_<gid>.
  gpics?: Record<string, {k?: string; v: number; del?: boolean}>;
  gpicAsked?: Record<string, number>; // wann ich zuletzt nach dem Gruppenbild gefragt habe
  // Prüf-Links (0.131): Username klein → selbst verschickte Zufallszahlen (n) mit Zeitpunkt, 30 Tage gültig
  checkNonces?: Record<string, Array<{n: string; at: number}>>;
  gmetaAsked?: Record<string, number>; // Gruppen-Nummer → wann ich zuletzt nach dem Namen gefragt habe (0.47) // wann ich einen Kontakt zuletzt nach seinem Profilbild gefragt habe (0.46)
};
export type NetIssue = {at: number; where: 'abholen' | 'senden' | 'foto'; error: string; status?: number; detail?: string};
// pic (0.84): eigenes Bild für diesen Kontakt nur auf meinem Handy ({k} = Schlüssel der Datei ov_<name>), 'none' = Bild ausblenden
export type Person = {nick?: string; color?: string; pat?: number; asked?: boolean; pic?: 'none' | {k: string; v: number}}; // pat = Muster 1–16 (0.75)
type Stored = Meta & {owner: string; chats: Chat[]};

export type StartResult =
  | {ok: true; chatId: string; status: 'pending' | 'connected'}
  | {ok: false; reason: 'not_found' | 'self' | 'offline' | 'too_many' | 'invite_invalid' | 'own_invite' | 'error'};

const KEEP_MS = TTL_DEFAULT; // 4 Wochen (pro Chat kürzer einstellbar, 0.30)
const MAX_MESSAGES = 500; // pro Chat im Speicher
const MIN_SERVER = [0, 3, 0];
const CLEARED = 'Alle Nachrichten gelöscht'; // Vorschau nach dem Kill-Switch (0.81, wird beim Anzeigen übersetzt)

const PALETTE: Array<[string, string]> = [
  ['#222D1C', '#CFEFA0'],
  ['#1C2628', '#99CEED'],
  ['#2D1F16', '#E8B99A'],
  ['#26192B', '#D0A8E4'],
  ['#1D2822', '#A8DCC4'],
  ['#2D2A1B', '#E7E0B6'],
  ['#181C28', '#AFB2E9'],
];

// sicherer Zufall statt Math.random (Sicherheitsprüfung 16.11.: Kennungen sollen nicht vorhersagbar sein)
const rnd = (n: number) => (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const rid = (n = 20) => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const b = rnd(n);
  let s = '';
  for (let i = 0; i < n; i++) {
    s += abc[b[i] & 63];
  }
  return s;
};
const randHex = (bytes: number) => Array.from(rnd(bytes), x => x.toString(16).padStart(2, '0')).join('');
const NONCE_DAYS = 30;
const keyOf = (name: string) => name.trim().toLowerCase();
const mutedNow = (m: Meta, k: string) => (m.mutes?.[k] ?? 0) > Date.now();
export const MUTE_FOREVER = 8.64e15; // „Immer“ – größter Zeitpunkt, den JavaScript kennt
// Ab 0.11 kann ein Kontakt zwei Chats haben: offen (u:name) und geheim (s:name).
export const chatIdOf = (name: string, area: Area = 'open') => (area === 'secret' ? 's:' : 'u:') + keyOf(name);
const areaOf = (c: Chat): Area => (c.area === 'secret' ? 'secret' : 'open');
const EMPTY_META: Meta = {areas: {}, inviteAreas: {}, pendingDeletes: [], pendingChatDels: [], pendingGroupLeaves: [], pendingUnsends: [], pendingCtl: []};
const groupChatId = (gid: string) => 'g:' + gid;

// Prüf-Link (0.19): thalixcrypt://pruefen/<absender>/<code>[/<n>] (Code = Prüfwert über beide Ausweis-Schlüssel)
// n (0.131, Sicherheitsprüfung): Zufallszahl, die nur im Link steckt. Den Code kann jeder ausrechnen, der in der
// Verbindung sitzt – n kennt nur, wer den Link wirklich bekommen hat. Nur mit n wird das Schild beim Absender grün.
export function parseCheckLink(text: string): {from: string; code: string; n?: string} | null {
  // 0.84: auch https://thalixcrypt.de/p/<absender>/<code> (in Signal/WhatsApp antippbar)
  const m =
    /(?:thalixcrypt|orbicrypt|cipher):\/\/pruefen\/([A-Za-z0-9_.-]{1,40})\/([0-9a-f]{48})(?:\/([0-9a-f]{16}))?/i.exec(text) ??
    /thalixcrypt\.(?:de|com)\/p\/([A-Za-z0-9_.-]{1,40})\/([0-9a-f]{48})(?:\/?[/#]([0-9a-f]{16}))?/i.exec(text);
  return m ? {from: m[1], code: m[2].toLowerCase(), ...(m[3] ? {n: m[3].toLowerCase()} : {})} : null;
}
export type CheckResult = 'ok' | 'mismatch' | 'nokeys' | 'own' | 'unknown' | 'error';

function initialsOf(name: string) {
  const parts = name.split(/[_.\s]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function newChat(name: string, area: Area, pending: boolean): Chat {
  let h = 0;
  for (const ch of keyOf(name)) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  }
  const [bg, fg] = PALETTE[h % PALETTE.length];
  const now = Date.now();
  return {
    id: chatIdOf(name, area),
    username: name,
    partner: name,
    initials: initialsOf(name),
    avatarBg: bg,
    avatarFg: fg,
    area,
    pending,
    lastMessage: pending ? 'Anfrage gesendet · wartet auf Antwort' : 'Neu verbunden – sag hallo 👋',
    time: listTime(now),
    lastTs: now,
    unread: 0,
    messages: [],
  };
}

// Chat gelöscht, Kontakt bleibt (06.12.): ganz neuer leerer Chat, unsichtbar in der Chatliste bis zur nächsten Nachricht.
// Nur der Prüf-Stand bleibt (gehört zum Kontakt, nicht zum Chat).
function emptiedChat(c: Chat): Chat {
  const fresh = newChat(c.partner as string, c.area === 'secret' ? 'secret' : 'open', false);
  return {...fresh, hidden: true, lastMessage: '', lastTs: 0, verified: c.verified, warning: c.warning};
}

function newGroupChat(gid: string, name: string, area: Area, info?: GroupInfo): Chat {
  const base = newChat(name, area, false);
  return {
    ...base,
    id: groupChatId(gid),
    partner: undefined,
    isGroup: true,
    groupId: gid,
    members: info?.members ?? [],
    admins: info?.admins ?? [],
    lastMessage: 'Neue Gruppe',
  };
}

// Gruppen: ✓✓ erst, wenn alle anderen Mitglieder gelesen haben
function groupReadDone(chat: Chat, readBy: string[] | undefined, me: string) {
  const others = (chat.members ?? []).filter(n => keyOf(n) !== keyOf(me));
  const got = new Set((readBy ?? []).map(keyOf));
  return others.length > 0 && others.every(n => got.has(keyOf(n)));
}

// Bearbeitung / Reaktion auf eine Nachricht anwenden (0.16).
// Bearbeiten darf nur, wer die Nachricht geschrieben hat; reagieren darf jeder im Chat.
function applyEdit(c: Chat, id: string, text: string, author: string): Chat {
  let hit = false;
  const messages = c.messages.map(m => {
    const mine = keyOf(author) === keyOf(ME.current);
    const ok = mine ? m.fromMe : !m.fromMe && (c.groupId ? keyOf(m.from ?? '') === keyOf(author) : true);
    if (m.id !== id || !ok) {
      return m;
    }
    hit = true;
    return {...m, text, edited: true};
  });
  return hit ? refreshSummary({...c, messages}) : c;
}
function applyReact(c: Chat, id: string, emoji: string, who: string): Chat {
  if (!c.messages.some(m => m.id === id)) {
    return c;
  }
  return {
    ...c,
    messages: c.messages.map(m => {
      if (m.id !== id) {
        return m;
      }
      const reactions = {...(m.reactions ?? {})};
      const k = Object.keys(reactions).find(n => keyOf(n) === keyOf(who));
      if (k) {
        delete reactions[k];
      }
      if (emoji) {
        reactions[who] = emoji;
      }
      return {...m, reactions};
    }),
  };
}
const ME = {current: ''}; // eigener Username (für applyEdit)
const AVATAR_ASK_MS = 12 * 3600 * 1000; // Profilbild fehlt → so oft nachfragen (0.46: 3 Tage, seit 22.10.: 12 Std – Antworten gingen bei Schlüsselwechseln verloren)
const GMETA_ASK_MS = 24 * 3600 * 1000; // Gruppenname fehlt → so oft nachfragen (0.47)
const LOG_MS = 3 * 24 * 3600 * 1000; // so lange merkt sich die App verschickte Löschungen/Änderungen zum Nachholen (0.48)
// Diese Arten werden nach neuen Schlüsseln beim Gegenüber nachgeholt (Texte + Notizen haben eigene Wege)
let keyErrorReported = false; // Schlüssel-Speicher-Fehler höchstens einmal pro App-Start melden (28.10.)
const LOGGED = new Set(['unsend', 'del', 'ttl', 'edit', 'react', 'note-del', 'clear', 'move', 'verify']); // clear (0.81), move (26.10.), verify (28.10.: Bestätigung ging nach neuer Installation im Rekey verloren → Dreieck blieb): Nachhol-Weg nach Rekey

// letzte Nachricht/Uhrzeit in der Liste neu berechnen
function refreshSummary(c: Chat): Chat {
  const last = c.messages[c.messages.length - 1];
  if (!last) {
    return c;
  }
  return {
    ...c,
    lastMessage: (last.kind === 'info' ? '' : last.fromMe ? 'Du: ' : last.from ? last.from + ': ' : '') + last.text.replace(/\s+/g, ' '),
    lastTs: last.ts ?? c.lastTs,
    time: listTime(last.ts ?? Date.now()),
  };
}

// Zeit für verschwindende Nachrichten übernehmen + Hinweiszeile im Chat (0.30). who = Name oder '' für mich selbst.
function applyTtl(c: Chat, ms: number, who: string, id: string, at?: number): Chat {
  if (c.messages.some(m => m.id === id)) {
    return c;
  }
  if (who && (c.ttl ?? KEEP_MS) === ms) {
    return at && at > (c.ttlAt ?? 0) ? {...c, ttlAt: at} : c; // schon so eingestellt (z.B. nachgeholt) → keine Hinweiszeile
  }
  const ts = Date.now();
  const text = `${who ? who + ' hat' : 'Du hast'} verschwindende Nachrichten auf ${ttlLabel(ms)} gestellt.`;
  const info: Message = {id, text, fromMe: !who, time: clock(ts), ts, kind: 'info', read: true, status: 'sent', ttl: ms};
  return refreshSummary({...c, ttl: ms, ttlAt: at ?? ts, disappearing: ms < KEEP_MS, messages: [...c.messages, info]});
}

// Einzelchat in den Geheimen Bereich verschieben (26.10., Tester): alle Nachrichten bis „at“ wandern aus dem offenen
// Chat in den geheimen (wird bei Bedarf angelegt), dazu eine Hinweiszeile. Nachgeholte Wiederholungen (sentLog) ändern
// nichts mehr, und Nachrichten, die danach wieder offen geschrieben wurden, bleiben offen. who = Name oder '' für mich.
export function applyMove(list: Chat[], partner: string, at: number, who: string, infoId: string): Chat[] {
  const openId = chatIdOf(partner, 'open');
  const secretId = chatIdOf(partner, 'secret');
  const from = list.find(c => c.id === openId);
  const moving = from ? from.messages.filter(m => (m.ts ?? 0) <= at) : [];
  if (!from || !moving.length) {
    return list;
  }
  const staying = from.messages.filter(m => (m.ts ?? 0) > at);
  const existing = list.find(c => c.id === secretId);
  const base: Chat = existing ?? {
    ...from,
    id: secretId,
    area: 'secret',
    messages: [],
    unread: 0,
  };
  const ids = new Set(base.messages.map(m => m.id));
  const ts = Math.max(at, ...moving.map(m => m.ts ?? 0)) + 1;
  const info: Message = {
    id: infoId,
    text: who ? `${who} hat diesen Chat in den Geheimen Bereich verschoben.` : 'Du hast diesen Chat in den Geheimen Bereich verschoben.',
    fromMe: !who,
    time: clock(ts),
    ts,
    kind: 'info',
    read: true,
    status: 'sent',
  };
  const merged = [...base.messages, ...moving.filter(m => !ids.has(m.id)), ...(ids.has(infoId) ? [] : [info])].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
  const secret = refreshSummary({...base, messages: merged, unread: base.unread + (who ? from.unread : 0)});
  const rest = list.filter(c => c.id !== openId && c.id !== secretId);
  return staying.length ? [secret, refreshSummary({...from, messages: staying}), ...rest] : [secret, ...rest];
}

// Inhalt einer eigenen Nachricht für den Umschlag (Text, Foto, Zeit) – auch für Wiederholungen nach Rekey
// Anhang (0.51) → intern wie ein Foto (gleiche Wege zum Hochladen/Abholen/Löschen)
function attPhoto(a: AttRef): NonNullable<Message['photo']> {
  return {id: a.id, k: a.k, w: a.w || 1, h: a.h || 1, m: a.m, ...pick(a, ['d', 'n', 'mt', 'sz', 'th']), ...(a.id.length === 32 ? {big: true} : {})};
}
function pick<T extends object>(o: T, keys: string[]): Partial<T> {
  const r: Record<string, unknown> = {};
  for (const k of keys) {
    const v = (o as Record<string, unknown>)[k];
    if (v !== undefined) {
      r[k] = v;
    }
  }
  return r as Partial<T>;
}
// Text, den ältere Apps (und die Chatliste) für einen Anhang zeigen
export function attText(p: MediaExtra & {c?: string}): string {
  if (p.m === 'voice') {
    return `🎤 Sprachnachricht${p.d ? ` (${clockOf(p.d)})` : ''}`;
  }
  if (p.m === 'video') {
    return p.c ? '🎬 ' + p.c : `🎬 Video${p.d ? ` (${clockOf(p.d)})` : ''}`;
  }
  if (p.m === 'file') {
    return `📎 ${p.n || 'Datei'}`;
  }
  return p.c ? '📷 ' + p.c : '📷 Foto';
}

function msgPayload(m: Message, sec: boolean, ta?: number, gp?: number): string {
  const p = m.photo;
  const photo = !p?.id
    ? {}
    : p.m
    ? {att: {id: p.id, k: p.k, m: p.m, ...pick(p, ['d', 'n', 'mt', 'sz', 'th']), ...(p.m === 'video' ? {w: p.w, h: p.h} : {})}} // Anhang (0.51)
    : {photo: {id: p.id, k: p.k, w: p.w, h: p.h, ...(p.c ? {c: p.c} : {})}};
  return seal({t: 'msg', text: m.text, ts: m.ts ?? Date.now(), sec, ...(m.fwd ? {fwd: true} : {}), ...(m.ttl ? {ttl: m.ttl} : {}), ...(ta ? {ta} : {}), ...(gp ? {gp} : {}), ...photo, ...(m.reply ? {r: m.reply} : {}), ...(m.sos ? {sos: m.sos} : {})});
}

function versionAtLeast(v: string, min: number[]) {
  const p = v.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((p[i] || 0) !== min[i]) {
      return (p[i] || 0) > min[i];
    }
  }
  return true;
}

// bis 0.20: alle Chats als EIN Eintrag im Tresor (wird beim ersten Start von 0.21 umgezogen)
const storeName = (mode: Mode) => (mode === 'fake' ? 'cipher.chats.dev' : 'cipher.chats');
// ab 0.21: verschlüsselte Ablage, ein Eintrag pro Chat (src/state/chatStore.ts)
const nsOf = (mode: Mode) => (mode === 'fake' ? 'fake' : 'server');
type StoredMeta = Meta;

// ---------- Geheimer Bereich mit eigenem Schlüssel (17.11., src/state/secretArea.ts)
// Sobald es den eigenen Schlüssel gibt, stehen geheime Chats vollständig nur noch in der geheimen Ablage (secretDb.ts).
// Die offene Ablage kennt von ihnen nur das Gerüst (Kontakt, Gruppe, Zähler, Zeit) ohne Nachrichten. Ist der Bereich
// zu, hat die App nur dieses Gerüst plus das, was seitdem kam: Neues wird mit dem öffentlichen Schlüssel eingeworfen
// (Drop {t:'chat'}), Änderungen an älteren Nachrichten (gelesen/gelöscht/bearbeitet/Reaktion/Verlauf leeren) werden als
// Umschlag eingeworfen ({t:'env'}) und nach der PIN noch einmal verarbeitet; ebenso neue Schlüssel eines Kontakts ({t:'rekey'}).
type SecretDrop = {t: 'chat'; c: Chat} | {t: 'env'; env: Envelope} | {t: 'rekey'; peer: string};
const isSecret = (c: Chat) => areaOf(c) === 'secret';
const sealedNow = () => hasSecretVault() && !secretUnlocked(); // geheime Chats im Speicher = nur Gerüst + Neues
const DEFER = new Set(['read', 'unsend', 'edit', 'react', 'clear', 'gmeta', 'gmeta-req']); // brauchen ältere Nachrichten (gmeta: Gruppenname steht nur in der geheimen Ablage)
const stubCache = new WeakMap<Chat, Chat>();
// Gruppen-Gerüst ohne Namen (17.11.): der Name einer geheimen Gruppe steht nur in der geheimen Ablage
const hideName = (c: Chat) => !!c.groupId && c.username !== 'Gruppe';
function stubOf(c: Chat): Chat {
  if (!c.messages.length && !c.lastMessage && !hideName(c)) {
    return c;
  }
  let s = stubCache.get(c);
  if (!s) {
    s = {...c, messages: [], lastMessage: '', ...(c.groupId ? {username: 'Gruppe', initials: 'G', named: true} : {})};
    stubCache.set(c, s);
  }
  return s;
}
// Was nur den Geheimen Bereich betrifft, steht nicht in der offenen Ablage (17.11.): Spitznamen/Farben von Kontakten, die
// es nur im Geheimen Bereich gibt, und gemerkte eigene Änderungen (sentLog: z. B. bearbeitete Texte) an geheimen Chats.
type SecretMeta = {sentLog?: Meta['sentLog']; people?: Meta['people']};
function secretParts(list: Chat[], meta: Meta) {
  const openPartners = new Set(list.filter(c => c.partner && !isSecret(c)).map(c => keyOf(c.partner as string)));
  const onlySecret = new Set(list.filter(c => c.partner && isSecret(c) && !openPartners.has(keyOf(c.partner as string))).map(c => keyOf(c.partner as string)));
  const secretGids = new Set(list.filter(c => c.groupId && isSecret(c)).map(c => c.groupId as string));
  const openMsgIds = new Set<string>();
  list.forEach(c => !isSecret(c) && c.messages.forEach(m => openMsgIds.add(m.id)));
  const secretEntry = (x: NonNullable<Meta['sentLog']>[number]) => {
    if (x.gid) {
      return secretGids.has(x.gid);
    }
    const c = open(x.payload) as ({sec?: boolean; id?: string; ids?: string[]} & object) | null;
    if (!c) {
      return false;
    }
    if (typeof c.sec === 'boolean') {
      return c.sec;
    }
    const ids = c.id ? [c.id] : c.ids ?? [];
    return !!x.to && onlySecret.has(keyOf(x.to)) ? true : ids.length > 0 && !ids.some(id => openMsgIds.has(id)) && list.some(ch => isSecret(ch) && ch.partner && keyOf(ch.partner) === keyOf(x.to ?? ''));
  };
  const log = meta.sentLog ?? [];
  const people = meta.people ?? {};
  return {
    open: {...meta, sentLog: log.filter(x => !secretEntry(x)), people: Object.fromEntries(Object.entries(people).filter(([k]) => !onlySecret.has(k)))},
    secret: {sentLog: log.filter(secretEntry), people: Object.fromEntries(Object.entries(people).filter(([k]) => onlySecret.has(k)))} as SecretMeta,
  };
}
let dropSeq = 0;
const dropKey = () => Date.now().toString(36).padStart(9, '0') + (dropSeq++ % 1296).toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 6);

// 'broken' = Ablage da, aber nicht lesbar → in dieser Sitzung NICHTS speichern (sonst wäre sie überschrieben)
type Loaded = {stored: Stored; missing: string[]; rewrite: boolean} | null | 'broken';
async function loadNew(mode: Mode, owner: string): Promise<Loaded> {
  try {
    const r = await loadChats<Chat, StoredMeta>(nsOf(mode));
    if (!r) {
      return null;
    }
    if (keyOf(r.head.owner) !== keyOf(owner)) {
      return 'broken'; // anderes Konto (sollte nach Abmelden nicht vorkommen) → nichts überschreiben
    }
    return {stored: {owner: r.head.owner, chats: r.chats, ...EMPTY_META, ...r.head.meta}, missing: r.missing, rewrite: r.legacy};
  } catch {
    return 'broken';
  }
}

async function loadOld(mode: Mode, owner: string): Promise<Stored | null> {
  try {
    const r = await Keychain.getGenericPassword({service: storeName(mode)});
    if (!r) {
      return null;
    }
    const s = JSON.parse(r.password) as Stored;
    return keyOf(s.owner) === keyOf(owner) ? s : null; // anderes Konto → nicht anzeigen
  } catch {
    return null;
  }
}

export function useMessenger({loaded, token, username, onAuthLost}: {loaded: boolean; token: string | null; username: string; onAuthLost?: () => void}) {
  const authLostRef = useRef(onAuthLost);
  authLostRef.current = onAuthLost;
  const [mode, setMode] = useState<Mode>(null);
  const [online, setOnlineState] = useState(true);
  // gespeicherte Chats geladen? (0.84: vorher blitzte beim Start kurz die „Mit wem willst du schreiben?“-Karte auf)
  const [chatsLoaded, setChatsLoaded] = useState(false);
  // offlineRef: nach einem Aussetzer erst kurz (ohne Warten) nachfragen – sonst stand „Offline“ bis zu 25 s länger da (0.80)
  const offlineRef = useRef(false);
  const setOnline = useCallback((v: boolean) => {
    offlineRef.current = !v;
    setOnlineState(v);
  }, []);
  // Warum „Offline“ (0.80, User 23.10.): letzter Fehlschlag + letzter erfolgreicher Abruf – Tipp auf „Offline“ zeigt es an
  const [netIssue, setNetIssue] = useState<NetIssue | null>(null);
  const markOffline = useCallback((where: NetIssue['where'], r?: {error?: string; status?: number; detail?: string}) => {
    setNetIssue({at: Date.now(), where, error: r?.error ?? 'offline', status: r?.status, detail: r?.detail});
    setOnline(false);
  }, [setOnline]);
  const kickRef = useRef<() => void>(() => {});
  const pollWaiters = useRef<Array<() => void>>([]);
  const [chats, setChatsState] = useState<Chat[]>([]);
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [outgoing, setOutgoing] = useState<OutgoingRequest[]>([]);
  const [metaRev, setMetaRev] = useState(0); // Spitznamen/Farben/Profilbilder geändert → Anzeige neu

  const transportRef = useRef<Transport | null>(null);
  const modeRef = useRef<Mode>(null);
  const chatsRef = useRef<Chat[]>([]);
  const metaRef = useRef<Meta>(EMPTY_META);
  const activeRef = useRef<string | null>(null);
  const inFlight = useRef(new Set<string>());
  const ownerRef = useRef('');
  const readyRef = useRef(false); // erst speichern, wenn geladen
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLoop = useRef<() => void>(() => {});
  const resumedAtRef = useRef(Date.now()); // wann die App zuletzt geöffnet / nach vorne geholt wurde (0.52)
  const markActiveReadRef = useRef<(chatId: string) => void>(() => {});
  const outboxRef = useRef<() => void>(() => {}); // eigene Nachrichten jetzt verschicken (große Dateien, 0.56)
  const flushRef = useRef<() => void>(() => {}); // Löschungen/Änderungen jetzt verschicken (für den Rekey-Haken, 0.48)
  const ttlToldRef = useRef(new Map<string, number>()); // Chat → wann ich meine Zeit zuletzt nachgeschickt habe (0.48)
  const groupsRef = useRef<Record<string, GroupInfo>>({}); // Gruppen laut Server (Mitglieder, Admins)
  // Prüf-Nachricht des Gegenübers (0.19) – wird unten gesetzt, braucht die Schlüssel
  const syncTrustRef = useRef<(peer: string) => Promise<void>>(async () => {});
  const onVerifyMsgRef = useRef<(from: string, code: string, n?: string) => Promise<void>>(async () => {});
  const qrShownRef = useRef<Record<string, {n: string; at: number}>>({}); // Username klein → Zufallszahl meines QR-Codes + wann zuletzt zu sehen (0.131, Zahl seit 0.157)
  // Notizen (0.24): geteilte Notizen kommen als Steuer-Nachricht und gehen an den Notizblock (notes/useNotebook.ts)
  // Kontakt hat neue Schlüssel (Rekey) → Notizblock schickt geteilte Notizen nochmal (0.24)
  const rekeyHandlerRef = useRef<(peer: string) => void>(() => {});
  const callHandlerRef = useRef<(from: string, c: CallSignal) => void>(() => {});
  const avatarInRef = useRef<(from: string, c: AvatarMsg) => void>(() => {});
  const gpicInRef = useRef<(gid: string, c: GroupPicMsg) => void>(() => {});
  const sendGroupPicRef = useRef<(gid: string, only?: string[]) => void>(() => {});
  const gpicToldRef = useRef(new Map<string, number>()); // Gruppe/Mitglied → wann ich das Gruppenbild zuletzt geschickt habe
  const syncAvatarsRef = useRef<() => void>(() => {});
  const syncMutesRef = useRef<() => void>(() => {});
  const askGroupNamesRef = useRef<() => void>(() => {});
  const rekeyHandledRef = useRef(new Map<string, number>());
  const noteHandlerRef = useRef<(from: string, c: {t: 'note'; n: unknown} | {t: 'note-del'; id: string}) => void>(() => {});
  // Gruppen-Nachrichten, die nach einem Rekey nur an EIN Mitglied neu gehen (gleiche Kennung, 0.19)
  const resendRef = useRef<Array<{gid: string; id: string; payload: string; to: string}>>([]);
  // Fotos (0.30)
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const fetchPhotosRef = useRef<() => void>(() => {});
  const photoBusy = useRef(new Set<string>());

  // ---------- Speichern (gebündelt, max. alle 0,6 s) – nur geänderte Chats (0.21)
  const savedRef = useRef(new Map<string, Chat>()); // zuletzt gespeicherter Stand je Chat
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const migrateRef = useRef<Mode>(null); // alter Tresor-Eintrag, der nach dem ersten Speichern weg kann
  const missingRef = useRef<string[]>([]); // gerade nicht lesbare Chats – bleiben in der Liste (nie verwerfen)
  const saveBlocked = useRef(false); // Ablage nicht lesbar → nicht überschreiben
  // Geheimer Bereich (17.11.): Ablage nur bei offenem Bereich; zuletzt gespeicherter Stand je geheimem Chat; Einwürfe
  const secStoreRef = useRef<ReturnType<typeof secretChatStore> | null>(null);
  const savedSecRef = useRef(new Map<string, Chat>());
  const secMissingRef = useRef<string[]>([]);
  const secBrokenRef = useRef(false); // geheime Ablage nicht lesbar → nicht überschreiben, keine Fotos aufräumen
  const dropRef = useRef(new Map<string, {key: string; obj: Chat}>()); // Chat → sein Einwurf (wird überschrieben)
  const dropDoneRef = useRef<string[]>([]); // eingelesene Einwürfe → nach dem nächsten Speichern weg
  const secMetaSavedRef = useRef(''); // zuletzt gespeicherte geheime Meta-Teile (sentLog/Spitznamen)
  // Verschlüsselte Foto-Dateien ohne Nachricht dazu löschen (0.30). Nie, solange Chats nicht lesbar sind –
  // auch nicht bei geschlossenem Geheimen Bereich (dessen Nachrichten sind dann nicht im Speicher).
  const gcMedia = useCallback(async () => {
    if (!readyRef.current || missingRef.current.length || saveBlocked.current || sealedNow() || secBrokenRef.current || secMissingRef.current.length) {
      return;
    }
    const keep = new Set<string>();
    chatsRef.current.forEach(c => c.messages.forEach(m => m.kind === 'photo' && keep.add(m.id)));
    for (const f of await media.list()) {
      // av_ = Profilbilder, ov_ = eigene Bilder für Kontakte (0.84 – bis 0.90 hier versehentlich mitgelöscht), gp_ = Gruppenbilder (04.11.)
      if (!keep.has(f) && !f.startsWith('av_') && !f.startsWith('ov_') && !f.startsWith('gp_')) {
        await media.remove(f);
      }
    }
  }, []);

  const runSaveRef = useRef<() => Promise<void>>(async () => {});
  const scheduleSave = useCallback(() => {
    if (!readyRef.current || saveBlocked.current) {
      return;
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
    }
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      saveChain.current = saveChain.current.then(() => runSaveRef.current());
    }, 600);
  }, []);

  runSaveRef.current = async () => {
    if (!readyRef.current || saveBlocked.current) {
      return;
    }
    const all = chatsRef.current;
    const vault = hasSecretVault();
    const secStore = secStoreRef.current;
    const pub = secretPub();
    if (vault && secStore && !secBrokenRef.current) {
      // geheime Chats vollständig in die eigene Ablage – ZUERST (erst danach verschwinden sie aus der offenen)
      const sec = all.filter(isSecret);
      const ss = savedSecRef.current;
      const sChanged = sec.filter(c => ss.get(c.id) !== c);
      const sIds = new Set(sec.map(c => c.id));
      const sRemoved = [...ss.keys()].filter(id => !sIds.has(id));
      const sMeta = JSON.stringify(secretParts(all, metaRef.current).secret);
      if (sChanged.length || sRemoved.length || dropDoneRef.current.length || sMeta !== secMetaSavedRef.current) {
        const sShrunk = sChanged.some(c => (ss.get(c.id)?.messages.length ?? 0) > c.messages.length);
        try {
          await secStore.save(
            nsOf(modeRef.current),
            {owner: ownerRef.current, ids: [...sec.map(c => c.id), ...secMissingRef.current.filter(id => !sIds.has(id))], meta: secretParts(all, metaRef.current).secret},
            sChanged.map(c => (c.messages.length > MAX_MESSAGES ? {...c, messages: c.messages.slice(-MAX_MESSAGES)} : c)),
            sRemoved,
            sRemoved.length > 0 || sShrunk,
          );
        } catch {
          return; // nichts verlieren: offene Ablage erst, wenn die geheime geklappt hat
        }
        sChanged.forEach(c => ss.set(c.id, c));
        sRemoved.forEach(id => ss.delete(id));
        secMetaSavedRef.current = sMeta;
        removeDrops(dropDoneRef.current);
        dropDoneRef.current = [];
      }
    } else if (vault && pub) {
      // Bereich zu: Neues in geheimen Chats nur einwerfen (lesbar erst nach der PIN)
      for (const c of all) {
        if (!isSecret(c) || !c.messages.length) {
          continue;
        }
        const d = dropRef.current.get(c.id);
        if (d?.obj !== c) {
          const key = d?.key ?? dropKey();
          dropSecret(pub, key, {t: 'chat', c} satisfies SecretDrop);
          dropRef.current.set(c.id, {key, obj: c});
        }
      }
    }
    // offene Ablage: geheime Chats nur als Gerüst ohne Nachrichten (sobald es den eigenen Schlüssel gibt;
    // Schlüssel-Eintrag gerade nicht lesbar → wie bisher vollständig, damit nichts verloren geht)
    const stubbing = vault && (secStore || pub) && !secBrokenRef.current;
    const list = stubbing ? all.map(c => (isSecret(c) ? stubOf(c) : c)) : all;
    const openMeta = stubbing ? secretParts(all, metaRef.current).open : metaRef.current;
    const saved = savedRef.current;
    const changed = list.filter(c => saved.get(c.id) !== c);
    const ids = new Set(list.map(c => c.id));
    const removed = [...saved.keys()].filter(id => !ids.has(id));
    // Nachrichten gelöscht → Datei neu schreiben, damit alte Inhalte auch physisch verschwinden
    const shrunk = changed.some(c => (saved.get(c.id)?.messages.length ?? 0) > c.messages.length);
    try {
      await saveChats(
        nsOf(modeRef.current),
        {owner: ownerRef.current, ids: [...list.map(c => c.id), ...missingRef.current.filter(id => !ids.has(id))], meta: openMeta},
        changed.map(c => (c.messages.length > MAX_MESSAGES ? {...c, messages: c.messages.slice(-MAX_MESSAGES)} : c)),
        removed,
        removed.length > 0 || shrunk,
      );
      for (const c of changed) {
        saved.set(c.id, c);
      }
      for (const id of removed) {
        saved.delete(id);
      }
      if (removed.length || shrunk) {
        gcMedia(); // Fotos gelöschter Nachrichten/Chats auch von der Platte
      }
      if (migrateRef.current) {
        const m = migrateRef.current;
        migrateRef.current = null;
        await Keychain.resetGenericPassword({service: storeName(m)}).catch(() => {});
      }
    } catch {
      // Speichern fehlgeschlagen – beim nächsten Mal nochmal (savedRef unverändert)
    }
  };

  const updateChats = useCallback(
    (fn: (list: Chat[]) => Chat[]) => {
      // gelöschter Chat (hidden) bekommt eine neue Nachricht → wieder ein ganz normaler Chat (06.12.)
      chatsRef.current = fn(chatsRef.current).map(c => (c.hidden && c.messages.length ? {...c, hidden: false} : c));
      setChatsState(chatsRef.current);
      scheduleSave();
    },
    [scheduleSave],
  );
  const updateMeta = useCallback(
    (fn: (m: Meta) => Meta) => {
      const before = metaRef.current;
      metaRef.current = fn(metaRef.current);
      if (before.people !== metaRef.current.people || before.avatars !== metaRef.current.avatars || before.myAvatar !== metaRef.current.myAvatar || before.gpics !== metaRef.current.gpics || before.mutes !== metaRef.current.mutes || before.sosContacts !== metaRef.current.sosContacts || before.sosActive !== metaRef.current.sosActive) {
        setMetaRev(r => r + 1);
      }
      scheduleSave();
    },
    [scheduleSave],
  );

  // ---------- abgelaufene Nachrichten löschen (Standard 4 Wochen, pro Nachricht kürzer möglich – 0.30)
  const prune = useCallback(() => {
    const now = Date.now();
    const alive = (m: Message) => (m.ts ?? now) + (m.ttl ?? KEEP_MS) > now;
    if (!chatsRef.current.some(c => c.messages.some(m => !alive(m)))) {
      return;
    }
    updateChats(list =>
      list.map(c => {
        const kept = c.messages.filter(alive);
        if (kept.length === c.messages.length) {
          return c;
        }
        const n = {...c, messages: kept};
        return kept.length ? refreshSummary(n) : {...n, lastMessage: 'Ältere Nachrichten automatisch gelöscht'};
      }),
    );
  }, [updateChats]);

  // ---------- Lesebestätigung schicken
  const sendReceipt = useCallback(async (chat: Chat) => {
    const t = transportRef.current;
    if (!t || (!chat.partner && !chat.groupId)) {
      return;
    }
    const unread = chat.messages.filter(m => !m.fromMe && !m.read);
    const ids = unread.map(m => m.id);
    if (!ids.length) {
      return;
    }
    let r: {ok: boolean};
    if (chat.noRead) {
      // Lesebestätigungen für diesen Chat aus (User 25.12.): nur bei mir als gelesen markieren, nichts verschicken
      r = {ok: true};
    } else if (chat.groupId) {
      // Gruppe: jedem Absender nur seine eigenen Kennungen schicken
      const bySender = new Map<string, string[]>();
      for (const m of unread) {
        const k = m.from ?? '';
        bySender.set(k, [...(bySender.get(k) ?? []), m.id]);
      }
      const results = await Promise.all(
        [...bySender].map(([from, list]) => t.sendGroup(chat.groupId as string, rid(), seal({t: 'read', ids: list}), false, [from])),
      );
      r = {ok: results.every(x => x.ok)};
    } else {
      r = await t.send(chat.partner as string, rid(), seal({t: 'read', ids}));
    }
    if (r.ok) {
      updateChats(list =>
        list.map(c => (c.id === chat.id ? {...c, messages: c.messages.map(m => (ids.includes(m.id) ? {...m, read: true} : m))} : c)),
      );
    }
  }, [updateChats]);

  const famKeysRef = useRef<() => Promise<void>>(async () => {});
  // ---------- Eingegangene Umschläge verarbeiten
  const handleEnvelopes = useCallback(
    (all: Envelope[]) => {
      // Zuhause, das sich noch nicht ausgewiesen hat: nichts annehmen außer der Prüfung selbst (Prüfung 0.160, vorher kamen
      // normale Chat-Nachrichten und Alarmkarten durch)
      const envs = all.filter(e => e.group || !provePending(e.from) || open(e.payload)?.t === 'ha-pair');
      // Geheimer Bereich zu (17.11.): Änderungen an älteren geheimen Nachrichten zusätzlich einwerfen – sie werden
      // nach der PIN noch einmal verarbeitet (wiederholt verarbeiten schadet nicht: gleiches Ergebnis)
      const pub = sealedNow() ? secretPub() : null;
      if (pub) {
        for (const env of envs) {
          const c = open(env.payload);
          if (!c || !DEFER.has(c.t)) {
            continue;
          }
          const target = env.group
            ? chatsRef.current.some(x => x.id === groupChatId(env.group as string) && isSecret(x))
            : c.t === 'clear'
            ? c.sec
            : chatsRef.current.some(x => x.id === chatIdOf(env.from, 'secret'));
          if (target) {
            dropSecret(pub, dropKey(), {t: 'env', env} satisfies SecretDrop);
          }
        }
      }
      for (const env of envs) {
        const v = !env.group && env.e2e ? open(env.payload) : null;
        if (v && v.t === 'verify') {
          onVerifyMsgRef.current(env.from, v.code, v.n).catch(() => {});
        }
        if (v && (v.t === 'note' || v.t === 'note-del')) {
          noteHandlerRef.current(env.from, v); // nur verschlüsselt angekommene Notizen werden angenommen
        }
        if (v && v.t === 'call') {
          callHandlerRef.current(env.from, v); // Anrufe (0.33): nur Ende-zu-Ende-verschlüsselt
        }
        if (v && v.t === 'fam-sec') {
          const from = env.from;
          (async () => {
            // nur von jemandem, mit dem ich auch einen Chat habe (Prüfung 01.01.2027)
            const known = chatsRef.current.some(x => !x.groupId && !!x.partner && keyOf(x.partner) === keyOf(from));
            if (known && !(await e2eT()?.trust?.(from).catch(() => null))?.changed) {
              noteMySecret(from, v.s, false);
              const bot = currentHomeBot();
              if (bot) {
                transportRef.current?.send(bot, rid(), seal({t: 'ha-fam-req'}), false).catch(() => {}); // Antwort startet die Prüfung
              }
            }
          })().catch(() => {});
        }
        if (v && v.t === 'avatar') {
          avatarInRef.current(env.from, v); // Profilbild eines Kontakts (0.37), nur Ende-zu-Ende
        }
        if (v && (v.t === 'msg' || (v.t === 'call' && v.a === 'offer'))) {
          // Durchsage (23.11.): ein Familienmitglied schreibt oder ruft mich an, während meine Durchsage läuft → gilt als gehört
          const h = sayHeardBy(env.from);
          if (h) {
            transportRef.current?.send(h.bot, rid(), seal({t: 'ha-say-stop', id: h.id, by: env.from.toLowerCase()}), false).catch(() => {});
          }
        }
        if (v && (v.t.startsWith('ha-') || (v.t === 'msg' && v.hal))) {
          // Sicherheitsprüfung 18.11.: hat sich der Schlüssel des Absenders geändert (orangenes Dreieck), nimmt die App von ihm
          // keinen Zuhause-Stand und keinen Alarm an, bis man das im Chat bestätigt – sonst könnte sich jemand mit
          // Server-Zugang als das Zuhause ausgeben
          const from = env.from;
          (async () => {
            if ((await e2eT()?.trust?.(from).catch(() => null))?.changed) {
              if (!justPaired(from)) {
                setHomeKeyChanged(from);
                return;
              }
              usePaired();
              await e2eT()?.ackChanged?.(from); // gerade selbst neu verbunden → neuen Schlüssel annehmen (einmal)
              clearHomeKeyChanged(from);
            }
            if (v && v.t === 'ha-pair') {
              if (keyOf(currentHomeBot() ?? '') === keyOf(from)) {
                await pairMsgIn(from, v.p); // Schlüssel beim Verbinden prüfen (31.12.), nur mit meinem Zuhause
              }
              return;
            }
            if (provePending(from)) {
              return; // noch nicht geprüft → keinen Stand, keine Meldung annehmen
            }
            if (v && v.t === 'ha-state') {
              // Zuhause (01.11.): Stand vom Home-Assistant-Bot, nur Ende-zu-Ende. Ein anderer Kontakt darf den bekannten Bot nicht
              // ersetzen (Sicherheitsprüfung 16.11.) – nur wenn der alte Bot kein Kontakt mehr ist.
              const botIsContact = (b: string) => chatsRef.current.some(c => !c.groupId && c.partner && keyOf(c.partner) === keyOf(b));
              setHomeState(from, v.s, botIsContact);
            }
            if (v && v.t === 'ha-scan-res') {
              setHomeScan(from, v.r); // Geräte-Suche (02.11.)
            }
            if (v && v.t === 'ha-net') {
              setHomeNet(from, v.devs); // Geräteliste der FRITZ!Box (02.11.)
            }
            if (v && v.t === 'ha-rules') {
              setHomeRules(from, v.r); // Benachrichtigungs-Regeln (03.11.)
            }
            if (v && v.t === 'ha-rc') {
              setHomeRc(from, v.r); // Fernbedienung (03.11.)
            }
            if (v && v.t === 'ha-fam') {
              setHomeFam(from, v.f); // Familie (18.11.)
              await famKeysRef.current();
            }
            if (v && v.t === 'ha-gone') {
              homeGone(from); // aus diesem Zuhause entfernt (18.11.)
            }
            if (v && v.t === 'ha-notes') {
              setHomeNotes(from, v.l); // Meldungen-Liste (19.11.)
            }
            if (v && v.t === 'ha-say-st') {
              setHomeSay(from, v.v); // Durchsage (23.11.)
            }
            if (v && v.t === 'ha-snd-res') {
              setHomeSndRes(from, v.r); // Probealarm (25.12.)
            }
            if (v && v.t === 'ha-err') {
              setHomeErr(from, v.e, v.n, v.m); // Fehlerhinweis (24.11.)
            }
            if (v && v.t === 'ha-mon') {
              setHomeMon(from, v.v); // Überwachung intern (14.12.)
            }
            if (v && v.t === 'ha-upd') {
              setHomeUpdView(from, v.v); // Updates – Bereich Home Assistant (21.12.)
            }
            if (v && v.t === 'ha-zb-st') {
              setHomeZb(from, v.v); // Funk-Gerät koppeln (23.12.)
            }
            if (v && v.t === 'ha-flow-st') {
              setHomeFlow(from, v.v); // Gerät mit Anmeldung (23.12.)
            }
            if (v && v.t === 'ha-auto-st') {
              setHomeAuto(from, v.v); // Zeitpläne + Tasten (24.12.)
            }
            if (v && v.t === 'ha-edit-st') {
              setHomeEdit(from, v.v); // Namen, Räume, neu verbinden (24.12.)
            }
            if (v && v.t === 'msg' && v.hal) {
              // Notfall vom Zuhause-Bot (03.11.): Vollbild öffnen bzw. schließen; schon bestätigt, aber Wiederholung kommt → nochmal bestätigen (Nachhol-Weg)
              const again = homeAlarmIn(from, v.hal);
              if (again) {
                transportRef.current?.send(from, rid(), seal({t: 'ha-ack', id: v.hal.id, how: again}), false).catch(() => {});
              }
            }
          })().catch(() => {});
        }
        if (v && v.t === 'avatar-req') {
          // Kontakt hat mein Profilbild nicht (z.B. war seine App beim Verschicken zu alt) → noch einmal schicken (0.46)
          const k = keyOf(env.from);
          updateMeta(m => {
            const avatarSent = {...m.avatarSent};
            delete avatarSent[k];
            return {...m, avatarSent};
          });
          syncAvatarsRef.current();
        }
      }
      const touched = new Set<string>();
      const gmetaReplies: Array<{gid: string; to: string; name: string; sec: boolean}> = [];
      // Gruppenbild (04.11.): angekommene Bilder, Antworten an Mitglieder, Nachfragen
      const gpicIn: Array<{gid: string; c: GroupPicMsg}> = [];
      const gpicSend: Array<{gid: string; to: string}> = [];
      const gpicAsk: Array<{gid: string; to: string[]}> = [];
      // Timer abgleichen (0.48): jede Nachricht sagt, wann ihr Absender die Zeit zuletzt eingestellt hat.
      // Seine neuer → übernehmen. Meine neuer → er hat meine Änderung verpasst → ihm meine Zeit noch einmal schicken.
      const ttlFix: string[] = [];
      const healTtl = (chat: Chat, ttl: number | undefined, ta: number | undefined, from: string, id: string, mayAdopt: boolean, mayTell: boolean): Chat => {
        const theirs = ttl ?? KEEP_MS;
        if (!ta || theirs === (chat.ttl ?? KEEP_MS)) {
          return chat;
        }
        if (ta > (chat.ttlAt ?? 0)) {
          return mayAdopt ? applyTtl(chat, theirs, from, 'ttl-' + id, ta) : chat;
        }
        if (mayTell && chat.ttlAt && ta < chat.ttlAt) {
          ttlFix.push(chat.id);
        }
        return chat;
      };
      let buzz = false; // neue Nachricht in einem Chat, der gerade nicht offen ist
      updateChats(list => {
        let next = [...list];
        for (const env of envs) {
          const c = open(env.payload);
          if (!c) {
            continue;
          }
          if (env.group) {
            // ---------- Gruppen-Post
            const gid = env.group;
            if (metaRef.current.pendingGroupLeaves.some(x => x.gid === gid)) {
              continue; // ich trete gerade aus
            }
            const gIdx = next.findIndex(x => x.id === groupChatId(gid));
            const info = groupsRef.current[gid];
            // 0.140 (Sicherheitsprüfung 03.12.): Lesebestätigung/Bearbeiten/Reaktion nur von Mitgliedern (sonst bräuchte es nur einen
            // manipulierten Server, um im Namen Fremder Haken oder Reaktionen zu setzen)
            const mem = info?.members ?? (gIdx >= 0 ? next[gIdx].members : undefined);
            if ((c.t === 'read' || c.t === 'edit' || c.t === 'react') && mem?.length && !mem.some(n => keyOf(n) === keyOf(env.from))) {
              continue;
            }
            if (c.t === 'read') {
              if (gIdx >= 0) {
                const ids = new Set(c.ids);
                const g = next[gIdx];
                next[gIdx] = {
                  ...g,
                  messages: g.messages.map(m => {
                    if (!m.fromMe || !ids.has(m.id) || (m.readBy ?? []).some(n => keyOf(n) === keyOf(env.from))) {
                      return m;
                    }
                    const readBy = [...(m.readBy ?? []), env.from];
                    return {...m, readBy, status: 'sent', read: groupReadDone(g, readBy, ownerRef.current)};
                  }),
                };
              }
              continue;
            }
            if (c.t === 'unsend') {
              if (gIdx >= 0) {
                // Admins dürfen alles löschen, alle anderen nur ihre eigenen Nachrichten
                const isAdm = (info?.admins ?? next[gIdx].admins ?? []).some(a => keyOf(a) === keyOf(env.from));
                const ids = new Set(c.ids);
                const g = next[gIdx];
                const kept = g.messages.filter(m => !(ids.has(m.id) && (isAdm || (!m.fromMe && keyOf(m.from ?? '') === keyOf(env.from)))));
                next[gIdx] = kept.length ? refreshSummary({...g, messages: kept}) : {...g, messages: kept, lastMessage: 'Nachricht gelöscht'};
              }
              continue;
            }
            if (c.t === 'edit' || c.t === 'react') {
              if (gIdx >= 0) {
                next[gIdx] = c.t === 'edit' ? applyEdit(next[gIdx], c.id, c.text, env.from) : applyReact(next[gIdx], c.id, c.emoji, env.from);
              }
              continue;
            }
            if (c.t === 'gpic' || c.t === 'gpic-req') {
              // Gruppenbild setzen nur Admins; nachfragen darf jedes Mitglied – antworten tun Admins, die das Bild haben
              const admins = info?.admins ?? (gIdx >= 0 ? next[gIdx].admins : undefined) ?? [];
              if (c.t === 'gpic' && admins.some(a => keyOf(a) === keyOf(env.from))) {
                gpicIn.push({gid, c});
              } else if (c.t === 'gpic-req' && admins.some(a => keyOf(a) === keyOf(ownerRef.current)) && metaRef.current.gpics?.[gid]) {
                gpicSend.push({gid, to: env.from});
              }
              continue;
            }
            if (c.t === 'gmeta-req') {
              // Ein Mitglied kennt den Gruppennamen nicht → als Admin nur ihm den Namen noch einmal schicken (0.47)
              const g = gIdx >= 0 ? next[gIdx] : null;
              const amAdm = !!g && (info?.admins ?? g.admins ?? []).some(a => keyOf(a) === keyOf(ownerRef.current));
              // Bereich zu (17.11.): das Gerüst einer geheimen Gruppe kennt den Namen nicht → erst nach der PIN antworten
              if (g && amAdm && (g.named || g.username !== 'Gruppe') && !(sealedNow() && isSecret(g))) {
                gmetaReplies.push({gid, to: env.from, name: g.username, sec: areaOf(g) === 'secret'});
              }
              continue;
            }
            if (c.t === 'del' || c.t === 'clear' || c.t === 'move' || c.t === 'verify' || c.t === 'note' || c.t === 'note-del' || c.t === 'call' || c.t === 'avatar' || c.t === 'avatar-req' || c.t === 'ha-req' || c.t === 'ha-state' || c.t === 'ha-cmd' || c.t === 'ha-scan' || c.t === 'ha-add' || c.t === 'ha-scan-res' || c.t === 'ha-net-req' || c.t === 'ha-net' || c.t === 'ha-rules-req' || c.t === 'ha-rules' || c.t === 'ha-rules-set' || c.t === 'ha-arm' || c.t === 'ha-ack' || c.t === 'ha-rc-req' || c.t === 'ha-rc' || c.t === 'ha-rc-key' || c.t === 'ha-rc-learn' || c.t === 'ha-rc-del' || c.t === 'ha-fam-req' || c.t === 'ha-fam' || c.t === 'ha-fam-set' || c.t === 'ha-gone' || c.t === 'ha-notes-req' || c.t === 'ha-notes' || c.t === 'ha-say' || c.t === 'ha-say-req' || c.t === 'ha-say-stop' || c.t === 'ha-say-st' || c.t === 'ha-radio' || c.t === 'ha-kind' || c.t === 'ha-err' || c.t === 'ha-mon-req' || c.t === 'ha-mon' || c.t === 'ha-mon-set' || c.t === 'ha-upd-req' || c.t === 'ha-upd' || c.t === 'ha-upd-set' || c.t === 'ha-zb' || c.t === 'ha-zb-st' || c.t === 'ha-flow' || c.t === 'ha-flow-st' || c.t === 'ha-auto' || c.t === 'ha-auto-st' || c.t === 'ha-edit' || c.t === 'ha-edit-st' || c.t === 'ha-snd-test' || c.t === 'ha-snd-res' || c.t === 'ha-pair' || c.t === 'fam-sec') {
              continue;
            }
            const gArea: Area = c.sec ? 'secret' : 'open';
            if (c.t === 'ttl') {
              // nur Admins dürfen die Zeit ändern
              const isAdm = gIdx >= 0 && (info?.admins ?? next[gIdx].admins ?? []).some(a => keyOf(a) === keyOf(env.from));
              if (isAdm && !(c.at && next[gIdx].ttlAt && c.at < (next[gIdx].ttlAt as number))) {
                next[gIdx] = applyTtl(next[gIdx], c.ms, env.from, env.id, c.at);
              }
              continue;
            }
            if (c.t === 'gmeta') {
              // Name nur von Admins; der Bereich (offen/geheim) einer bestehenden Gruppe bleibt fest – sonst könnte jedes
              // Mitglied eine geheime Gruppe in die offene Liste schieben (Sicherheitsprüfung 16.11.)
              const admins = info?.admins ?? (gIdx >= 0 ? next[gIdx].admins : undefined);
              if (admins && admins.length && !admins.some(a => keyOf(a) === keyOf(env.from))) {
                continue;
              }
              if (gIdx < 0) {
                next = [{...newGroupChat(gid, c.name, gArea, info), named: true}, ...next];
              } else {
                // Bereich nur beim ersten Namen setzen (Platzhalter „Gruppe“ aus einer früheren Nachricht)
                const area = next[gIdx].named ? next[gIdx].area : gArea;
                next[gIdx] = {...next[gIdx], username: c.name, initials: initialsOf(c.name), area, named: true};
              }
              continue;
            }
            let i = gIdx;
            if (i < 0) {
              next = [newGroupChat(gid, 'Gruppe', gArea, info), ...next];
              i = 0;
            }
            const g = next[i];
            if (g.messages.some(m => m.id === env.id)) {
              continue;
            }
            const gts = Math.min(c.ts, Date.now());
            const gmsg: Message = {
              id: env.id,
              text: c.text,
              fromMe: false,
              from: env.from,
              time: clock(gts),
              ts: gts,
              kind: 'text',
              ...(c.fwd ? {fwd: true} : {}),
              ...(env.e2e ? {e2e: true} : {}),
              ...(c.ttl && c.ttl < KEEP_MS ? {ttl: c.ttl} : {}),
              ...(c.photo ? {kind: 'photo' as const, photo: c.photo} : c.att ? {kind: 'photo' as const, photo: attPhoto(c.att)} : {}),
              ...(c.r ? {reply: c.r} : {}),
            };
            const gActive = activeRef.current === g.id && RNAppState.currentState === 'active'; // im Hintergrund abgeholt = noch ungelesen (0.53)
            next[i] = refreshSummary({...g, messages: [...g.messages, gmsg], unread: gActive ? 0 : g.unread + 1});
            {
              // Zeit gilt in Gruppen nur von Admins (0.48)
              const adm = info?.admins ?? next[i].admins ?? [];
              next[i] = healTtl(next[i], c.ttl, c.ta, env.from, env.id, adm.some(a => keyOf(a) === keyOf(env.from)), adm.some(a => keyOf(a) === keyOf(ownerRef.current)));
              // Gruppenbild abgleichen (04.11.): Absender kennt ein neueres → nachfragen; ich kenne ein neueres und bin Admin → ihm schicken
              const mine = metaRef.current.gpics?.[gid]?.v ?? 0;
              if (c.gp && c.gp > mine) {
                gpicAsk.push({gid, to: adm.some(a => keyOf(a) === keyOf(env.from)) ? [env.from] : adm.filter(a => keyOf(a) !== keyOf(ownerRef.current))});
              } else if (c.gp && c.gp < mine && adm.some(a => keyOf(a) === keyOf(ownerRef.current))) {
                gpicSend.push({gid, to: env.from});
              }
            }
            if (gActive) {
              touched.add(g.id);
            } else if (!mutedNow(metaRef.current, 'g:' + g.id) && !mutedNow(metaRef.current, keyOf(env.from))) {
              buzz = true;
            }
            continue;
          }
          if (metaRef.current.pendingDeletes.some(n => keyOf(n) === keyOf(env.from))) {
            continue; // Chat wird gerade für beide gelöscht
          }
          if (c.t === 'gmeta' || c.t === 'gpic' || c.t === 'gpic-req' || c.t === 'verify' || c.t === 'note' || c.t === 'note-del' || c.t === 'call' || c.t === 'avatar' || c.t === 'avatar-req' || c.t === 'gmeta-req' || c.t === 'ha-req' || c.t === 'ha-state' || c.t === 'ha-cmd' || c.t === 'ha-scan' || c.t === 'ha-add' || c.t === 'ha-scan-res' || c.t === 'ha-net-req' || c.t === 'ha-net' || c.t === 'ha-rules-req' || c.t === 'ha-rules' || c.t === 'ha-rules-set' || c.t === 'ha-arm' || c.t === 'ha-ack' || c.t === 'ha-rc-req' || c.t === 'ha-rc' || c.t === 'ha-rc-key' || c.t === 'ha-rc-learn' || c.t === 'ha-rc-del' || c.t === 'ha-fam-req' || c.t === 'ha-fam' || c.t === 'ha-fam-set' || c.t === 'ha-gone' || c.t === 'ha-notes-req' || c.t === 'ha-notes' || c.t === 'ha-say' || c.t === 'ha-say-req' || c.t === 'ha-say-stop' || c.t === 'ha-say-st' || c.t === 'ha-radio' || c.t === 'ha-kind' || c.t === 'ha-err' || c.t === 'ha-mon-req' || c.t === 'ha-mon' || c.t === 'ha-mon-set' || c.t === 'ha-upd-req' || c.t === 'ha-upd' || c.t === 'ha-upd-set' || c.t === 'ha-zb' || c.t === 'ha-zb-st' || c.t === 'ha-flow' || c.t === 'ha-flow-st' || c.t === 'ha-auto' || c.t === 'ha-auto-st' || c.t === 'ha-edit' || c.t === 'ha-edit-st' || c.t === 'ha-snd-test' || c.t === 'ha-snd-res' || c.t === 'ha-pair' || c.t === 'fam-sec') {
            continue; // verify: siehe onVerifyMsg (braucht die Schlüssel, läuft nebenher); call: siehe callHandlerRef
          }
          if (c.t === 'edit' || c.t === 'react') {
            const k = keyOf(env.from);
            next = next.map(x =>
              x.partner && keyOf(x.partner) === k
                ? c.t === 'edit'
                  ? applyEdit(x, c.id, c.text, env.from)
                  : applyReact(x, c.id, c.emoji, env.from)
                : x,
            );
            continue;
          }
          if (c.t === 'clear') {
            // Kill-Switch des anderen (0.81): alle Nachrichten dieses Chat-Bereichs bis „at“ weg – Kontakt + Chat bleiben
            const k = keyOf(env.from);
            const area: Area = c.sec ? 'secret' : 'open';
            next = next.map(x => {
              if (!x.partner || keyOf(x.partner) !== k || areaOf(x) !== area) {
                return x;
              }
              const kept = x.messages.filter(m => (m.ts ?? 0) > c.at);
              // Hinweis mit drei Totenköpfen (0.96, User 29.10.), bleibt bis zum Antippen; nachgeholte ältere clear überschreiben keinen neueren
              const y = c.why && !(x.wiped && x.wiped.at >= c.at) ? {...x, wiped: {at: c.at, why: c.why}} : x;
              return kept.length === x.messages.length ? y : kept.length ? refreshSummary({...y, messages: kept}) : {...y, messages: kept, unread: 0, lastMessage: CLEARED};
            });
            continue;
          }
          if (c.t === 'move') {
            next = applyMove(next, env.from, c.at, env.from, env.id); // der andere hat unseren Chat in den Geheimen Bereich verschoben
            const sid = chatIdOf(env.from, 'secret');
            if (activeRef.current === sid && RNAppState.currentState === 'active') {
              next = next.map(x => (x.id === sid ? {...x, unread: 0} : x)); // gerade offen → gilt als gelesen
              touched.add(sid);
            }
            continue;
          }
          if (c.t === 'unsend') {
            // der andere hat Nachrichten für alle gelöscht → bei mir auch weg (in beiden Bereichen nachsehen).
            // Seit 0.133 (User 21.11.) darf er im Einzelchat auch MEINE Nachrichten für alle löschen.
            const ids = new Set(c.ids);
            const k = keyOf(env.from);
            next = next.map(x => {
              if (!x.partner || keyOf(x.partner) !== k || !x.messages.some(m => ids.has(m.id))) {
                return x;
              }
              const kept = x.messages.filter(m => !ids.has(m.id));
              return kept.length ? refreshSummary({...x, messages: kept}) : {...x, messages: kept, lastMessage: 'Nachricht gelöscht'};
            });
            continue;
          }
          if (c.t === 'read') {
            // Nachrichten-Kennungen sind eindeutig → in beiden Chats des Kontakts nachsehen
            const ids = new Set(c.ids);
            const k = keyOf(env.from);
            next = next.map(x =>
              x.partner && keyOf(x.partner) === k
                ? {...x, messages: x.messages.map(m => (m.fromMe && ids.has(m.id) ? {...m, read: true, status: 'sent'} : m))}
                : x,
            );
            continue;
          }
          const area: Area = c.sec ? 'secret' : 'open';
          const id = chatIdOf(env.from, area);
          if (c.t === 'del') {
            // der andere hat diesen Chat gelöscht → für beide weg. Mit Zeitpunkt (Sicherheitsprüfung 18.11.): nur was bis dahin
            // da war – ein wiedereingespielter alter Löschbefehl trifft so keinen neuen Chat (ältere Apps schicken keinen)
            const at = c.at;
            next = at
              ? next.flatMap(x => {
                  if (x.id !== id) {
                    return [x];
                  }
                  const kept = x.messages.filter(m => (m.ts ?? 0) > at);
                  return [kept.length ? refreshSummary({...x, messages: kept}) : emptiedChat(x)];
                })
              : next.map(x => (x.id === id ? emptiedChat(x) : x));
            continue;
          }
          if (c.t === 'ttl') {
            // ältere Änderung als meine eigene → nicht übernehmen (0.48)
            next = next.map(x => (x.id === id && !(c.at && x.ttlAt && c.at < x.ttlAt) ? applyTtl(x, c.ms, env.from, env.id, c.at) : x));
            continue;
          }
          let idx = next.findIndex(x => x.id === id);
          if (idx < 0) {
            next = [newChat(env.from, area, false), ...next];
            idx = 0;
          }
          const chat = next[idx];
          if (chat.messages.some(m => m.id === env.id)) {
            continue; // schon da (doppelt abgeholt)
          }
          const ts = Math.min(c.ts, Date.now());
          const msg: Message = {
            id: env.id,
            text: c.text,
            fromMe: false,
            time: clock(ts),
            ts,
            kind: 'text',
            ...(c.fwd ? {fwd: true} : {}),
            ...(env.e2e ? {e2e: true} : {}),
            ...(c.ttl && c.ttl < KEEP_MS ? {ttl: c.ttl} : {}),
            ...(c.photo ? {kind: 'photo' as const, photo: c.photo} : c.att ? {kind: 'photo' as const, photo: attPhoto(c.att)} : {}),
            ...(c.r ? {reply: c.r} : {}),
            ...(c.sos ? {sos: c.sos} : {}),
            ...(c.hal && env.e2e ? {hal: c.hal} : {}),
          };
          const isActive = activeRef.current === chat.id && RNAppState.currentState === 'active';
          next[idx] = refreshSummary({
            ...chat,
            pending: false,
            messages: [...chat.messages, msg],
            unread: isActive ? 0 : chat.unread + 1,
          });
          next[idx] = healTtl(next[idx], c.ttl, c.ta, env.from, env.id, true, true);
          if (isActive) {
            touched.add(chat.id);
          } else if (!mutedNow(metaRef.current, keyOf(env.from))) {
            buzz = true;
          }
        }
        return next;
      });
      setTimeout(() => fetchPhotosRef.current(), 0); // neue Fotos abholen
      // Timer: meine neuere Einstellung noch einmal schicken (höchstens alle 10 Minuten pro Chat)
      const fixNow = Date.now();
      const fix = [...new Set(ttlFix)]
        .map(id => chatsRef.current.find(x => x.id === id))
        .filter((x): x is Chat => !!x && fixNow - (ttlToldRef.current.get(x.id) ?? 0) > 600000);
      if (fix.length) {
        fix.forEach(x => ttlToldRef.current.set(x.id, fixNow));
        updateMeta(m => ({
          ...m,
          pendingCtl: [
            ...m.pendingCtl,
            ...fix.map(x => {
              const payload = seal({t: 'ttl', ms: x.ttl ?? KEEP_MS, sec: areaOf(x) === 'secret', at: x.ttlAt});
              return x.groupId ? {gid: x.groupId, payload} : {to: x.partner as string, payload};
            }),
          ],
        }));
        setTimeout(() => flushRef.current(), 500);
      }
      // Gruppenbild (04.11.)
      gpicIn.forEach(x => gpicInRef.current(x.gid, x.c));
      const gpicNow = Date.now();
      const sentPic = new Set<string>();
      gpicSend.forEach(x => {
        const key = x.gid + '/' + keyOf(x.to);
        if (!sentPic.has(key) && gpicNow - (gpicToldRef.current.get(key) ?? 0) > 600000) {
          sentPic.add(key);
          gpicToldRef.current.set(key, gpicNow);
          sendGroupPicRef.current(x.gid, [x.to]);
        }
      });
      const askedPic = metaRef.current.gpicAsked ?? {};
      const askNow = gpicAsk.filter((x, i) => x.to.length && gpicAsk.findIndex(y => y.gid === x.gid) === i && gpicNow - (askedPic[x.gid] ?? 0) > 6 * 3600000);
      if (askNow.length) {
        updateMeta(m => ({...m, gpicAsked: {...m.gpicAsked, ...Object.fromEntries(askNow.map(x => [x.gid, gpicNow]))}}));
        askNow.forEach(x => transportRef.current?.sendGroup(x.gid, rid(), seal({t: 'gpic-req'}), false, x.to).catch(() => {}));
      }
      // Gruppennamen nachliefern (0.47) – nur an das fragende Mitglied
      const seen = new Set<string>();
      gmetaReplies.forEach(r => {
        const key = r.gid + '/' + keyOf(r.to);
        if (!seen.has(key)) {
          seen.add(key);
          transportRef.current?.sendGroup(r.gid, rid(), seal({t: 'gmeta', name: r.name, sec: r.sec}), false, [r.to]).catch(() => {});
        }
      });
      // App ist offen, aber ein anderer Chat → kurz vibrieren (bei geschlossener App klingelt der Weckruf)
      // nicht direkt nach dem Öffnen: dann hat die Benachrichtigung schon vibriert (0.52)
      if (buzz && RNAppState.currentState === 'active' && Date.now() - resumedAtRef.current > 6000) {
        Vibration.vibrate(250);
      }
      // Chat ist gerade offen → sofort als gelesen melden
      if (touched.size) {
        badgeDirty();
      }
      touched.forEach(id => {
        const chat = chatsRef.current.find(c => c.id === id);
        if (chat) {
          sendReceipt(chat);
        }
      });
    },
    [updateChats, updateMeta, sendReceipt],
  );
  const handleEnvelopesRef = useRef(handleEnvelopes);
  handleEnvelopesRef.current = handleEnvelopes;
  // Gegenüber hat neue Schlüssel: meine noch ungelesenen Nachrichten (letzte 3 Tage) neu verschlüsselt schicken.
  // onlySecret (17.11.): nach der PIN für geheime Chats nachholen, deren Nachrichten beim Rekey nicht im Speicher waren.
  const rekeyMsgsRef = useRef<(peer: string, onlySecret: boolean) => void>(() => {});
  rekeyMsgsRef.current = (peer, onlySecret) => {
    const since = Date.now() - 3 * 86400000;
    const pick = (c: Chat) => !onlySecret || isSecret(c);
    // Gruppen (0.19): nur an dieses Mitglied, gleiche Kennung (die anderen haben sie schon)
    for (const c of chatsRef.current) {
      if (!c.groupId || !pick(c) || !(c.members ?? []).some(n => keyOf(n) === keyOf(peer))) {
        continue;
      }
      for (const m of c.messages) {
        if (m.fromMe && m.status === 'sent' && (m.ts ?? 0) > since && !(m.readBy ?? []).some(n => keyOf(n) === keyOf(peer))) {
          if (!resendRef.current.some(x => x.id === m.id && keyOf(x.to) === keyOf(peer))) {
            const payload = msgPayload(m, areaOf(c) === 'secret', c.ttlAt, metaRef.current.gpics?.[c.groupId]?.v);
            resendRef.current.push({gid: c.groupId, id: m.id, payload, to: peer});
          }
        }
      }
    }
    updateChats(list =>
      list.map(c =>
        c.partner && pick(c) && c.partner.toLowerCase() === peer.toLowerCase()
          ? {
              ...c,
              messages: c.messages.map(m =>
                m.fromMe && !m.read && (m.ts ?? 0) > since && m.status === 'sent' ? {...m, status: 'sending'} : m,
              ),
            }
          : c,
      ),
    );
    if (onlySecret) {
      setTimeout(() => wakeLoop.current(), 300);
    }
  };

  // ---------- Geheimer Bereich öffnen / schließen (17.11.)
  const flushSave = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    saveChain.current = saveChain.current.then(() => runSaveRef.current());
    await saveChain.current;
  }, []);

  // geöffnet: geheime Ablage lesen, Eingeworfenes einsortieren, eingeworfene Änderungen noch einmal verarbeiten
  const openSecretArea = useCallback(
    async (m: Uint8Array) => {
      if (!readyRef.current || secStoreRef.current || modeRef.current === null) {
        return; // noch nicht geladen → passiert am Ende des Ladens
      }
      const store = secretChatStore(m);
      let full: Chat[] = [];
      let sMeta: SecretMeta = {};
      try {
        const r = await store.load<Chat, SecretMeta>(nsOf(modeRef.current));
        if (r && keyOf(r.head.owner) !== keyOf(ownerRef.current)) {
          throw new Error('anderes Konto');
        }
        full = r?.chats ?? [];
        sMeta = r?.head.meta ?? {};
        secMissingRef.current = r?.missing ?? [];
        secBrokenRef.current = false;
      } catch {
        secBrokenRef.current = true; // nicht lesbar → nichts überschreiben (Neues wird weiter eingeworfen)
        return;
      }
      const drops = readDrops<SecretDrop>(m);
      const deltas = new Map<string, Message[]>();
      const envs: Envelope[] = [];
      const rekeys = new Set<string>();
      for (const {value: d} of drops) {
        if (d.t === 'chat' && d.c?.id) {
          deltas.set(d.c.id, [...(deltas.get(d.c.id) ?? []), ...(d.c.messages ?? [])]);
        } else if (d.t === 'env' && d.env) {
          envs.push(d.env);
        } else if (d.t === 'rekey' && d.peer) {
          rekeys.add(d.peer);
        }
      }
      if (!readyRef.current) {
        return; // inzwischen abgemeldet
      }
      const byId = new Map(full.map(c => [c.id, c]));
      // Speicher hat das aktuelle Gerüst (+ Neues); Nachrichten: gespeichert ∪ eingeworfen ∪ im Speicher (Neuestes gewinnt)
      chatsRef.current = chatsRef.current.map(c => {
        if (!isSecret(c)) {
          return c;
        }
        const base = byId.get(c.id);
        const msgs = new Map<string, Message>();
        [...(base?.messages ?? []), ...(deltas.get(c.id) ?? []), ...c.messages].forEach(x => msgs.set(x.id, x));
        const messages = [...msgs.values()].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
        // Name einer geheimen Gruppe steht nur in der geheimen Ablage (das Gerüst heißt „Gruppe“) – inzwischen
        // umbenannt (gmeta bei geschlossenem Bereich) wird beim Nachverarbeiten der Einwürfe wieder gesetzt
        const named = base && c.groupId ? {username: base.username, initials: base.initials, named: base.named} : {};
        return refreshSummary({...c, ...named, messages, lastMessage: c.lastMessage || base?.lastMessage || ''});
      });
      // Spitznamen + gemerkte Änderungen aus der geheimen Ablage zurück (fehlende ergänzen, Vorhandenes gewinnt)
      const have = new Set((metaRef.current.sentLog ?? []).map(x => x.ts + x.payload));
      metaRef.current = {
        ...metaRef.current,
        people: {...(sMeta.people ?? {}), ...metaRef.current.people},
        sentLog: [...(metaRef.current.sentLog ?? []), ...(sMeta.sentLog ?? []).filter(x => !have.has(x.ts + x.payload))].sort((a, b) => a.ts - b.ts),
      };
      secMetaSavedRef.current = JSON.stringify(sMeta);
      setMetaRev(v => v + 1);
      // Chats, deren Gerüst in der offenen Ablage gerade nicht lesbar ist, NICHT als gelöscht behandeln
      const unread = new Set(missingRef.current);
      secMissingRef.current = [...secMissingRef.current, ...full.filter(c => unread.has(c.id)).map(c => c.id)];
      savedSecRef.current = new Map(full.filter(c => !unread.has(c.id)).map(c => [c.id, c]));
      dropDoneRef.current = drops.map(d => d.key);
      dropRef.current = new Map();
      secStoreRef.current = store;
      setChatsState(chatsRef.current);
      scheduleSave();
      if (envs.length) {
        handleEnvelopesRef.current(envs);
      }
      rekeys.forEach(p => rekeyMsgsRef.current(p, true));
      setTimeout(() => {
        prune();
        fetchPhotosRef.current();
      }, 0);
    },
    [scheduleSave, prune],
  );

  const openSecretAreaRef = useRef(openSecretArea);
  openSecretAreaRef.current = openSecretArea;

  // geschlossen: alles sicher in die geheime Ablage, dann die Nachrichten aus dem Speicher werfen
  const closeSecretArea = useCallback(async () => {
    if (!secStoreRef.current) {
      return;
    }
    await flushSave();
    const saved = savedSecRef.current;
    secStoreRef.current = null;
    savedSecRef.current = new Map();
    dropRef.current = new Map();
    // nur behalten, was noch nicht sicher gespeichert ist (wird dann eingeworfen) – und eigene Nachrichten, die noch
    // verschickt werden müssen (sonst gingen sie erst nach der nächsten PIN raus)
    chatsRef.current = chatsRef.current.map(c => {
      if (!isSecret(c)) {
        return c;
      }
      const s = saved.get(c.id);
      const have = new Map(s?.messages.map(x => [x.id, x]) ?? []);
      return {...c, messages: c.messages.filter(x => have.get(x.id) !== x || (x.fromMe && x.status === 'sending')), lastMessage: ''};
    });
    setChatsState(chatsRef.current);
    scheduleSave();
  }, [flushSave, scheduleSave]);

  useEffect(
    () =>
      onSecretChange((isOpen, m) => (isOpen ? openSecretArea(m) : closeSecretArea())),
    [openSecretArea, closeSecretArea],
  );

  // Verschickte Löschungen/Änderungen 3 Tage merken (Nachholen nach neuen Schlüsseln, 0.48)
  const logSent = useCallback(
    (items: Array<{to?: string; gid?: string; payload: string}>) => {
      const keep = items.filter(x => LOGGED.has(open(x.payload)?.t ?? ''));
      if (!keep.length) {
        return;
      }
      const now = Date.now();
      updateMeta(m => ({
        ...m,
        sentLog: [...(m.sentLog ?? []).filter(x => now - x.ts < LOG_MS), ...keep.map(x => ({...x, ts: now}))].slice(-300),
      }));
    },
    [updateMeta],
  );

  // ---------- "Für beide löschen" beim Server erledigen
  const flushDeletes = useCallback(async () => {
    const t = transportRef.current;
    if (!t) {
      return;
    }
    const sent: Array<{to?: string; gid?: string; payload: string}> = [];
    for (const name of [...metaRef.current.pendingDeletes]) {
      const r = await t.deleteContact(name);
      if (r.ok) {
        updateMeta(m => ({...m, pendingDeletes: m.pendingDeletes.filter(x => x !== name)}));
      }
    }
    for (const d of [...metaRef.current.pendingChatDels]) {
      const payload = seal({t: 'del', sec: d.sec, at: d.at ?? Date.now()});
      const r = await t.send(d.name, rid(), payload);
      if (r.ok) {
        sent.push({to: d.name, payload});
      }
      if (r.ok || (r.status && r.status >= 400 && r.status < 500)) {
        updateMeta(m => ({...m, pendingChatDels: m.pendingChatDels.filter(x => x !== d)}));
      }
    }
    for (const u of [...metaRef.current.pendingUnsends]) {
      const payload = seal({t: 'unsend', ids: u.ids});
      const r = u.gid ? await t.sendGroup(u.gid, rid(), payload) : await t.send(u.to as string, rid(), payload);
      if (r.ok) {
        sent.push({to: u.to, gid: u.gid, payload});
      }
      if (r.ok || (r.status && r.status >= 400 && r.status < 500)) {
        updateMeta(m => ({...m, pendingUnsends: m.pendingUnsends.filter(x => x !== u)}));
      }
    }
    for (const x of [...metaRef.current.pendingCtl]) {
      const r = x.gid ? await t.sendGroup(x.gid, rid(), x.payload, false, x.only) : await t.send(x.to as string, rid(), x.payload);
      if (r.ok && !x.only) {
        sent.push({to: x.to, gid: x.gid, payload: x.payload});
      }
      if (r.ok || (r.status && r.status >= 400 && r.status < 500)) {
        updateMeta(m => ({...m, pendingCtl: m.pendingCtl.filter(y => y !== x)}));
      }
    }
    logSent(sent);
    for (const g of [...metaRef.current.pendingGroupLeaves]) {
      const r = g.dissolve ? await t.deleteGroup(g.gid) : await t.removeGroupMember(g.gid, ownerRef.current);
      if (r.ok || (r.status && r.status >= 400 && r.status < 500)) {
        updateMeta(m => ({...m, pendingGroupLeaves: m.pendingGroupLeaves.filter(x => x !== g)}));
      }
    }
  }, [updateMeta, logSent]);
  flushRef.current = () => {
    flushDeletes().catch(() => {});
  };

  // ---------- Anfragen + Kontakte abgleichen
  // Gruppen, deren Namen ich nie bekommen habe (zeigen nur „Gruppe“): höchstens 1× am Tag bei den Admins nachfragen (0.47)
  const askGroupNames = useCallback(() => {
    const t = transportRef.current;
    if (!t || modeRef.current !== 'server' || !readyRef.current) {
      return;
    }
    const asked = metaRef.current.gmetaAsked ?? {};
    const now = Date.now();
    const me = keyOf(ownerRef.current);
    const todo: {groupId: string; admins?: string[]; members?: string[]}[] = chatsRef.current.filter(
      c => c.groupId && !c.named && c.username === 'Gruppe' && now - (asked[c.groupId] ?? 0) > GMETA_ASK_MS,
    ) as {groupId: string}[];
    // Gruppen, in denen ich laut Server Mitglied bin, die hier aber fehlen (neues Gerät, 0.69): Namen + Bereich
    // bei den Admins erfragen – die Antwort (gmeta) legt den Chat im richtigen Bereich an (geheim bleibt geheim).
    const local = new Set(chatsRef.current.map(c => c.groupId).filter(Boolean));
    for (const g of Object.values(groupsRef.current)) {
      if (!local.has(g.id) && !metaRef.current.pendingGroupLeaves.some(x => x.gid === g.id) && now - (asked[g.id] ?? 0) > GMETA_ASK_MS) {
        todo.push({groupId: g.id});
      }
    }
    if (!todo.length) {
      return;
    }
    updateMeta(m => ({...m, gmetaAsked: {...m.gmetaAsked, ...Object.fromEntries(todo.map(c => [c.groupId, now]))}}));
    todo.forEach(c => {
      const info = groupsRef.current[c.groupId];
      const admins = (info?.admins ?? c.admins ?? []).filter(a => keyOf(a) !== me);
      const to = admins.length ? admins : (info?.members ?? c.members ?? []).filter(a => keyOf(a) !== me);
      if (to.length) {
        t.sendGroup(c.groupId, rid(), seal({t: 'gmeta-req'}), false, to).catch(() => {});
      }
    });
  }, [updateMeta]);
  askGroupNamesRef.current = askGroupNames;

  // true = Liste neu geladen. 18.11. (Einladung ins Zuhause kam in der laufenden App nicht an): hing das Nachholen von
  // Löschungen (z. B. an einen Kontakt, der mich gerade entfernt hat), blieb auch die Anfragen-Liste stehen → höchstens 8 s warten
  const refreshOverview = useCallback(async (): Promise<boolean> => {
    const t = transportRef.current;
    if (!t) {
      return false;
    }
    await Promise.race([flushDeletes().catch(() => {}), new Promise<void>(res => setTimeout(() => res(), 8000))]);
    const r = await t.overview();
    if (!r.ok) {
      return false;
    }
    const {contacts, outgoing: out} = r.data;
    setIncoming(r.data.incoming);
    setOutgoing(out);
    const deleting = new Set(metaRef.current.pendingDeletes.map(keyOf));
    const had = new Set(chatsRef.current.filter(c => c.partner && !c.pending).map(c => keyOf(c.partner as string)));
    checkHomeLinks(contacts.filter(c => !deleting.has(keyOf(c.username))), u => had.has(keyOf(u)));
    const contactKeys = new Set(contacts.map(c => keyOf(c.username)));
    const outKeys = new Set(out.map(o => keyOf(o.to)));
    updateChats(list => {
      let next = list.filter(c => {
        if (!c.partner) {
          return true;
        }
        const k = keyOf(c.partner);
        if (contactKeys.has(k)) {
          return true;
        }
        // Anfrage läuft noch → behalten; sonst hat der andere gelöscht/abgelehnt → für beide weg
        return !!c.pending && outKeys.has(k);
      });
      for (const ct of contacts) {
        const k = keyOf(ct.username);
        if (deleting.has(k)) {
          continue;
        }
        if (next.some(c => c.partner && keyOf(c.partner) === k)) {
          next = next.map(c =>
            c.partner && keyOf(c.partner) === k && c.pending
              ? {...c, pending: false, lastMessage: 'Anfrage angenommen – sag hallo 👋'}
              : c,
          );
          continue;
        }
        const area =
          metaRef.current.areas[k] ?? (ct.viaInvite ? metaRef.current.inviteAreas[ct.viaInvite] : undefined) ?? 'open';
        next = [newChat(ct.username, area, false), ...next];
      }
      return next;
    });
    // Gruppen: Mitglieder/Admins übernehmen. Gruppe weg (aufgelöst/ausgetreten) → Chat weg.
    // Wer nicht mehr Mitglied ist, dessen Nachrichten verschwinden (User-Entscheidung 11.10.).
    if (r.data.groups) {
      groupsRef.current = Object.fromEntries(r.data.groups.map(g => [g.id, g]));
      updateChats(list =>
        list
          .filter(c => !c.groupId || (groupsRef.current[c.groupId] && !metaRef.current.pendingGroupLeaves.some(x => x.gid === c.groupId)))
          .map(c => {
            if (!c.groupId) {
              return c;
            }
            const g = groupsRef.current[c.groupId];
            const inGroup = new Set(g.members.map(keyOf));
            const upd: Chat = {...c, members: g.members, admins: g.admins};
            const kept = c.messages
              .filter(m => m.fromMe || !m.from || inGroup.has(keyOf(m.from)))
              .map(m => (m.fromMe ? {...m, read: groupReadDone(upd, m.readBy, ownerRef.current)} : m));
            return kept.length === c.messages.length ? {...upd, messages: kept} : refreshSummary({...upd, messages: kept});
          }),
      );
    }
    // Spitznamen/Farben/Profilbilder von Kontakten, die es nicht mehr gibt, vergessen (0.37) – sonst erschiene
    // ein Fremder, der den frei gewordenen Usernamen nimmt, unter dem alten Spitznamen
    if (!missingRef.current.length) {
      const alive = new Set(chatsRef.current.filter(c => c.partner).map(c => keyOf(c.partner as string)));
      const m = metaRef.current;
      const gone = [...new Set([...Object.keys(m.people ?? {}), ...Object.keys(m.avatars ?? {}), ...Object.keys(m.avatarSent ?? {}), ...Object.keys(m.avatarAsked ?? {})])].filter(k => !alive.has(k));
      if (gone.length) {
        gone.forEach(k => {
          if (m.avatars?.[k]) {
            media.remove(avatarFile(k));
            forgetAvatar(avatarFile(k));
          }
          if (typeof m.people?.[k]?.pic === 'object') {
            media.remove(ownPicFile(k)); // eigenes Bild für den Kontakt (0.84)
          }
        });
        const drop = <T,>(r: Record<string, T> | undefined) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => !gone.includes(k)));
        updateMeta(x => ({...x, people: drop(x.people), avatars: drop(x.avatars), avatarSent: drop(x.avatarSent), avatarAsked: drop(x.avatarAsked)}));
      }
      // Stummschaltungen für Kontakte/Gruppen, die es nicht mehr gibt, und abgelaufene vergessen (0.79)
      const groups = new Set(chatsRef.current.filter(c => c.groupId).map(c => 'g:' + c.groupId));
      const mutes = metaRef.current.mutes ?? {};
      const keep = Object.entries(mutes).filter(([k, until]) => until > Date.now() && (k.startsWith('g:') ? groups.has(k) : alive.has(k)));
      if (keep.length !== Object.keys(mutes).length) {
        updateMeta(x => ({...x, mutes: Object.fromEntries(keep)}));
        syncMutesRef.current();
      }
    }
    syncAvatarsRef.current();
    askGroupNames();
    return true;
  }, [flushDeletes, updateChats, updateMeta, askGroupNames]);

  // ---------- Fotos (0.30): eigenes Foto ins Fotofach (Kennung) bzw. fremde Fotos abholen
  const uploadPhoto = useCallback(async (chat: Chat, m: Message): Promise<string | 'later' | 'fail' | null> => {
    const tok = tokenRef.current;
    const me = keyOf(ownerRef.current);
    const to = chat.groupId ? (chat.members ?? []).filter(n => keyOf(n) !== me) : [chat.partner as string];
    if (m.photo?.big) {
      // große Datei (0.56): Android lädt die verschlüsselte Datei direkt hoch
      return tok ? bigFile.upload(m.id, tok, to, m.ttl) : null;
    }
    const sealed = await media.read(m.id);
    if (!sealed) {
      return 'later';
    }
    if (!tok) {
      return null;
    }
    const r = await uploadBlob(tok, sealed, to, m.ttl);
    if (r.ok) {
      return r.data.id;
    }
    return r.status && r.status >= 400 && r.status < 500 ? 'fail' : null;
  }, []);

  const fetchPhotos = useCallback(async () => {
    const tok = tokenRef.current;
    if (!tok || modeRef.current !== 'server') {
      return;
    }
    const mark = (chatId: string, msgId: string, flag: 'ok' | 'failed') =>
      updateChats(list =>
        list.map(c =>
          c.id === chatId
            ? {...c, messages: c.messages.map(x => (x.id === msgId && x.photo ? {...x, photo: {...x.photo, [flag]: true}} : x))}
            : c,
        ),
      );
    for (const c of chatsRef.current) {
      for (const m of c.messages) {
        const p = m.photo;
        if (m.kind !== 'photo' || m.fromMe || !p?.id || p.ok || p.failed || photoBusy.current.has(m.id)) {
          continue;
        }
        if (p.big) {
          // große Datei (0.56): im Hintergrund in Android abholen; über 20 MB erst nach Antippen („Laden“)
          if ((p.sz ?? 0) > AUTO_DOWNLOAD_BYTES && !p.want) {
            continue;
          }
          photoBusy.current.add(m.id);
          const chatId = c.id;
          const blobId = p.id;
          bigFile
            .download(m.id, blobId, tok, p.k)
            .then(async code => {
              if (code === 200) {
                await blobDone(tok, blobId);
                mark(chatId, m.id, 'ok');
              } else if (code === 404 || code === 403 || code === -1) {
                mark(chatId, m.id, 'failed');
              }
            })
            .finally(() => photoBusy.current.delete(m.id));
          continue;
        }
        photoBusy.current.add(m.id);
        try {
          const r = await fetchBlob(tok, p.id);
          if (r.ok) {
            try {
              openPhoto(r.data.data, p.k); // Schlüssel passt + unverändert? (GCM prüft das)
            } catch {
              mark(c.id, m.id, 'failed');
              continue;
            }
            await media.write(m.id, r.data.data); // bleibt verschlüsselt auf dem Handy
            await blobDone(tok, p.id);
            mark(c.id, m.id, 'ok');
          } else if (r.status === 404 || r.status === 403) {
            mark(c.id, m.id, 'failed'); // abgelaufen oder gelöscht
          } else {
            return; // kein Netz → später nochmal
          }
        } finally {
          photoBusy.current.delete(m.id);
        }
      }
    }
  }, [updateChats]);
  fetchPhotosRef.current = () => {
    fetchPhotos().catch(() => {});
  };

  // ---------- eigene Nachrichten verschicken (auch Wiederholungen)
  const flushOutbox = useCallback(async () => {
    const t = transportRef.current;
    if (!t) {
      return;
    }
    for (const x of [...resendRef.current]) {
      const r = await t.sendGroup(x.gid, x.id, x.payload, true, [x.to]);
      if (!r.ok && !(r.status && r.status >= 400 && r.status < 500)) {
        break; // kein Netz → später nochmal
      }
      resendRef.current = resendRef.current.filter(y => y !== x);
    }
    for (const chat of chatsRef.current) {
      if ((!chat.partner && !chat.groupId) || chat.pending) {
        continue;
      }
      for (let m of chat.messages) {
        if (!m.fromMe || m.status !== 'sending' || inFlight.current.has(m.id)) {
          continue;
        }
        inFlight.current.add(m.id);
        if (m.kind === 'photo' && !m.photo?.id && m.photo?.big) {
          // große Datei (0.56): Hochladen läuft nebenher, damit andere Nachrichten nicht warten; danach geht die
          // Nachricht mit Kennung + Schlüssel raus (nächster Durchlauf)
          const bigMsg = m;
          const chatId = chat.id;
          uploadPhoto(chat, bigMsg).then(id => {
            inFlight.current.delete(bigMsg.id);
            if (id === 'fail') {
              updateChats(list => list.map(c => (c.id === chatId ? {...c, messages: c.messages.map(x => (x.id === bigMsg.id ? {...x, status: 'failed', fail: 'upload'} : x))} : c)));
            } else if (id && id !== 'later') {
              updateChats(list =>
                list.map(c => (c.id === chatId ? {...c, messages: c.messages.map(x => (x.id === bigMsg.id && x.photo ? {...x, photo: {...x.photo, id}} : x))} : c)),
              );
              setTimeout(() => outboxRef.current(), 0);
            }
          });
          continue;
        }
        if (m.kind === 'photo' && !m.photo?.id) {
          // Foto zuerst verschlüsselt ins Fotofach, dann die Nachricht mit Kennung + Schlüssel (0.30)
          const id = await uploadPhoto(chat, m);
          if (id === 'later') {
            inFlight.current.delete(m.id);
            continue; // Datei noch nicht fertig geschrieben
          }
          if (id === 'fail') {
            inFlight.current.delete(m.id);
            const failedId = m.id;
            updateChats(list => list.map(c => (c.id === chat.id ? {...c, messages: c.messages.map(x => (x.id === failedId ? {...x, status: 'failed', fail: 'upload'} : x))} : c)));
            continue;
          }
          if (!id) {
            inFlight.current.delete(m.id);
            markOffline('foto');
            return; // kein Netz → später nochmal
          }
          m = {...m, photo: {...(m.photo as NonNullable<Message['photo']>), id}};
          const done = m;
          updateChats(list => list.map(c => (c.id === chat.id ? {...c, messages: c.messages.map(x => (x.id === done.id ? {...x, photo: done.photo} : x))} : c)));
        }
        const payload = msgPayload(m, areaOf(chat) === 'secret', chatsRef.current.find(c => c.id === chat.id)?.ttlAt, chat.groupId ? metaRef.current.gpics?.[chat.groupId]?.v : undefined);
        const r = chat.groupId
          ? await t.sendGroup(chat.groupId, m.id, payload, true)
          : await t.send(chat.partner as string, m.id, payload, m.sos && !m.sos.end ? 'sos' : true); // Notruf: „🆘 NOTFALL“-Benachrichtigung
        inFlight.current.delete(m.id);
        if (r.ok || (r.status && r.status >= 400 && r.status < 500)) {
          const status: Message['status'] = r.ok ? 'sent' : 'failed';
          const fail = r.ok ? undefined : `${r.status ?? ''} ${r.error ?? ''}`.trim(); // Grund merken (0.81)
          updateChats(list =>
            list.map(c =>
              c.id === chat.id ? {...c, messages: c.messages.map(x => (x.id === m.id && !x.read ? {...x, status, ...(fail ? {fail} : {})} : x))} : c,
            ),
          );
        } else {
          markOffline('senden', r);
          return; // kein Netz → später nochmal
        }
      }
    }
  }, [updateChats, uploadPhoto, markOffline]);
  outboxRef.current = () => {
    flushOutbox().catch(() => {});
  };

  // ---------- Hauptschleife: läuft, solange jemand angemeldet ist
  useEffect(() => {
    if (!loaded || !token || !username) {
      return;
    }
    let stop = false;
    let resumedAt = Date.now(); // Start / Rückkehr aus dem Hintergrund
    let backoff = 1000;
    ownerRef.current = username;
    ME.current = username;
    // 31.10. (Nutzerin): Fehler beim Abholen/Auspacken einmal pro App-Start ohne Inhalt melden (nur Fehlertext + Versionen)
    let recvErrorReported = false;
    const reportRecvError = (where: string, e: unknown) => {
      if (recvErrorReported) {
        return;
      }
      recvErrorReported = true;
      const msg = e instanceof Error ? e.message : String(e);
      sendFeedback(token, `[automatisch] Empfang (${where}): ${msg}`.slice(0, 300), {
        app: String(APP_BUILD),
        os: `${Platform.OS} ${Platform.Version}`,
      }).catch(() => {});
    };
    (async () => {
      // Welcher Briefträger? Handy-Version: immer der echte Server.
      // Einzelchats Ende-zu-Ende-verschlüsselt (0.18): Verschlüsselungs-Schicht um die Server-Verbindung
      let t: Transport = e2eTransport(httpTransport(token), token, username, {
       onTrustChange: peer => {
         syncTrustRef.current(peer).catch(() => {});
       },
       onOpenError: e => reportRecvError('öffnen', e),
       onRekey: peer => {
        // Bremse (22.10.): auf Schlüssel-Anfragen desselben Kontakts höchstens alle 20 s reagieren (nicht alles x-mal neu senden)
        const rk = keyOf(peer);
        if (Date.now() - (rekeyHandledRef.current.get(rk) ?? 0) < 20000) {
          return;
        }
        rekeyHandledRef.current.set(rk, Date.now());
        rekeyHandlerRef.current(peer);
        rekeyMsgsRef.current(peer, false);
        // Geheimer Bereich zu (17.11.): ältere geheime Nachrichten sind nicht im Speicher → nach der PIN nachholen
        const pubNow = sealedNow() ? secretPub() : null;
        if (pubNow && chatsRef.current.some(c => isSecret(c) && (c.partner ? keyOf(c.partner) === keyOf(peer) : (c.members ?? []).some(n => keyOf(n) === keyOf(peer))))) {
          dropSecret(pubNow, dropKey(), {t: 'rekey', peer} satisfies SecretDrop);
        }
        // Löschungen/Änderungen der letzten 3 Tage für ihn noch einmal (0.48) – nur, was noch stimmt
        const pk = keyOf(peer);
        const now = Date.now();
        const again: Meta['pendingCtl'] = [];
        for (const x of metaRef.current.sentLog ?? []) {
          if (now - x.ts > LOG_MS) {
            continue;
          }
          const c = open(x.payload);
          if (x.to && keyOf(x.to) === pk) {
            // Chat-Bereich gelöscht, aber inzwischen neu angefangen → nicht nochmal löschen
            if (c?.t === 'del' && chatsRef.current.some(ch => ch.partner && keyOf(ch.partner) === pk && areaOf(ch) === (c.sec ? 'secret' : 'open'))) {
              continue;
            }
            if (c?.t === 'ttl' && (chatsRef.current.find(ch => ch.id === chatIdOf(peer, c.sec ? 'secret' : 'open'))?.ttl ?? KEEP_MS) !== c.ms) {
              continue; // Zeit inzwischen wieder geändert
            }
            again.push({to: peer, payload: x.payload});
          } else if (x.gid && chatsRef.current.some(ch => ch.groupId === x.gid && (ch.members ?? []).some(n => keyOf(n) === pk))) {
            if (c?.t === 'ttl' && (chatsRef.current.find(ch => ch.groupId === x.gid)?.ttl ?? KEEP_MS) !== c.ms) {
              continue;
            }
            again.push({gid: x.gid, payload: x.payload, only: [peer]});
          }
        }
        if (again.length) {
          updateMeta(m => ({...m, pendingCtl: [...m.pendingCtl, ...again]}));
          setTimeout(() => flushRef.current(), 1500);
        }
        // Profilbilder + Gruppennamen (0.69, neues iPhone): Bild und Nachfragen können im Rekey verloren gegangen sein
        // → mein Bild ihm neu schicken, seins und fehlende Gruppennamen sofort wieder erfragen (nicht erst in 3 Tagen)
        const drop = <T,>(r?: Record<string, T>) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => k !== pk));
        const gids = chatsRef.current.filter(c => c.groupId && (c.members ?? []).some(n => keyOf(n) === pk)).map(c => c.groupId as string);
        updateMeta(m => ({
          ...m,
          avatarSent: drop(m.avatarSent),
          avatarAsked: drop(m.avatarAsked),
          gmetaAsked: Object.fromEntries(Object.entries(m.gmetaAsked ?? {}).filter(([g]) => !gids.includes(g) && !groupsRef.current[g]?.members.some(n => keyOf(n) === pk))),
        }));
        setTimeout(() => {
          syncAvatarsRef.current();
          askGroupNamesRef.current();
        }, 4000);
        setTimeout(() => wakeLoop.current(), 300);
       },
      });
      let m: Mode = 'server';
      if (__DEV__) {
        const h = await getHealth();
        if (!h.ok || !versionAtLeast(h.data.version, MIN_SERVER)) {
          t = await fakeTransport(username);
          m = 'fake';
        }
      }
      if (stop) {
        return;
      }
      transportRef.current = t;
      modeRef.current = m;
      setMode(m);
      await secretReady(); // eigener Schlüssel des Geheimen Bereichs da? (bestimmt, wie geheime Chats gespeichert werden)
      const fresh = await loadNew(m, username);
      saveBlocked.current = fresh === 'broken';
      let stored: Stored | null = fresh && fresh !== 'broken' ? fresh.stored : null;
      missingRef.current = fresh && fresh !== 'broken' ? fresh.missing : [];
      const rewrite = !!fresh && fresh !== 'broken' && fresh.rewrite;
      if (!fresh) {
        stored = await loadOld(m, username); // Umzug aus dem alten Tresor-Eintrag (bis 0.20)
        if (stored) {
          migrateRef.current = m;
        }
      }
      if (stop) {
        return;
      }
      if (stored) {
        // bis 0.10 hatten auch geheime Chats die Kennung u:name → auf s:name umstellen
        chatsRef.current = stored.chats.map(c => ({
          ...c,
          id: c.partner && c.id.startsWith('u:') ? chatIdOf(c.partner, areaOf(c)) : c.id,
          time: c.lastTs ? listTime(c.lastTs) : c.time,
        }));
        metaRef.current = {
          areas: stored.areas || {},
          inviteAreas: stored.inviteAreas || {},
          pendingDeletes: stored.pendingDeletes || [],
          pendingChatDels: stored.pendingChatDels || [],
          pendingGroupLeaves: stored.pendingGroupLeaves || [],
          pendingUnsends: stored.pendingUnsends || [],
          pendingCtl: stored.pendingCtl || [],
          people: stored.people || {},
          peopleInit: stored.peopleInit,
          myAvatar: stored.myAvatar ?? null,
          avatars: stored.avatars || {},
          avatarSent: stored.avatarSent || {},
          // 22.10.: einmalig neu fragen – bis 0.77 gingen Antworten auf dem iPhone verloren (Ablage-Fehler, Schlüsselwechsel)
          avatarAsked: stored.avatarAskV === 2 ? stored.avatarAsked || {} : {},
          avatarAskV: 2,
          gmetaAsked: stored.gmetaAsked || {},
          gpics: stored.gpics || {},
          gpicAsked: stored.gpicAsked || {},
          sentLog: stored.sentLog || [],
          // 26.10.: fehlten bisher beim Laden → Stummschaltungen waren nach jedem Neustart weg (auch beim Server)
          mutes: stored.mutes || {},
          mutesSent: stored.mutesSent,
          sosContacts: stored.sosContacts || [],
          sosActive: stored.sosActive ?? null,
        };
        if (!metaRef.current.peopleInit) {
          // Update auf 0.37: bestehende Kontakte nicht alle auf einmal nach einem Spitznamen fragen
          const people = {...metaRef.current.people};
          chatsRef.current.forEach(c => {
            if (c.partner) {
              const k = keyOf(c.partner);
              people[k] = {...people[k], asked: true};
            }
          });
          metaRef.current = {...metaRef.current, people, peopleInit: true};
        }
        setChatsState(chatsRef.current);
        // schon in der neuen Ablage → nur Änderungen schreiben; Umzug → alles einmal schreiben
        // Umzug (oder Vorabversion) → beim ersten Speichern alle Chats einmal neu schreiben
        savedRef.current = migrateRef.current || rewrite ? new Map() : new Map(chatsRef.current.map(c => [c.id, c]));
      }
      if (!stored) {
        metaRef.current = {...metaRef.current, peopleInit: true};
      }
      setMetaRev(r => r + 1);
      readyRef.current = true;
      setChatsLoaded(true);
      const sm = secretMaster();
      if (sm) {
        openSecretAreaRef.current(sm); // Bereich wurde schon geöffnet, bevor alles geladen war
      }
      prune();
      fetchPhotosRef.current();
      // eigenes Kontaktbild, dessen Datei fehlt (bis 0.90 vom Aufräumen gelöscht) → wieder das Bild des Kontakts zeigen
      media.list().then(files => {
        const have = new Set(files);
        const lost = Object.entries(metaRef.current.people ?? {}).filter(([k, p]) => typeof p.pic === 'object' && !have.has(ownPicFile(k)));
        if (files.length && lost.length) {
          updateMeta(x => ({...x, people: {...x.people, ...Object.fromEntries(lost.map(([k, p]) => [k, (({pic: _, ...rest}) => rest)(p)]))}}));
        }
      });
      scheduleSave(); // z.B. Umzug aus dem alten Tresor-Eintrag sofort abschließen
      await refreshOverview();
      // Vertrauen (0.19): grünes Schild / Warnung aus den gespeicherten Schlüsseln übernehmen
      const partners = new Set(chatsRef.current.filter(c => c.partner).map(c => keyOf(c.partner as string)));
      for (const p of partners) {
        await syncTrustRef.current(p).catch(() => {});
      }
      // Verschlüsselung (0.18): Schlüssel-Vorrat dieses Handys beim Server prüfen/auffüllen (läuft nebenher)
      let lastKpCheck = 0;
      const checkKeys = () => {
        if (m === 'server' && Date.now() - lastKpCheck > 120000) {
          lastKpCheck = Date.now();
          // Update von 0.18: neuer fester Ausweis → alte Einzelchat-Gruppen weg, bauen sich von selbst neu auf
          ensureKeyPackages(token, username, () => clearPeerStates(), e => {
            // 28.10. (Nutzerin, Huawei/Xiaomi): Schlüssel ließen sich nicht speichern → stiller Fehler, keiner konnte ihr
            // schreiben. Jetzt einmal pro App-Start ohne Inhalt melden (nur Fehlertext, App- und Android-Version).
            if (!keyErrorReported) {
              keyErrorReported = true;
              const msg = e instanceof Error ? e.message : String(e);
              sendFeedback(token, `[automatisch] Schlüssel-Speicher: ${msg}`.slice(0, 300), {
                app: String(APP_BUILD),
                os: `${Platform.OS} ${Platform.Version}`,
              }).catch(() => {});
            }
          });
        }
      };
      checkKeys();

      let rev: number | null = null;
      while (!stop) {
        // im Hintergrund ruhen – außer ein Anruf klingelt/läuft (iPhone gesperrt, Annehmen im Auto)
        if (RNAppState.currentState !== 'active' && !(await callNeedsNet())) {
          // im Hintergrund ruhen – beim Öffnen sofort weiter (wakeLoop), nicht erst nach Ablauf der Pause (0.52)
          await new Promise<void>(res => {
            const timer = setTimeout(res, 1500);
            wakeLoop.current = () => {
              clearTimeout(timer);
              res();
            };
          });
          continue;
        }
        flushOutbox();
        // 31.10.: ein Fehler hier darf die Abhol-Schleife nie beenden (sonst kommt bis zum Neustart nichts mehr an)
        let r: Awaited<ReturnType<Transport['poll']>>;
        try {
          r = await t.poll(rev, offlineRef.current ? 0 : 25);
        } catch (e) {
          reportRecvError('abholen', e);
          r = {ok: false, error: 'offline'};
        }
        if (stop) {
          break;
        }
        // Runterziehen (0.80) wartet auf diesen Abruf
        if (r.ok || Date.now() - resumedAt > 1500) {
          pollWaiters.current.splice(0).forEach(fn => fn());
        }
        if (!r.ok) {
          if (r.status === 401) {
            authLostRef.current?.(); // 01.12.: Karte „Anmeldung abgelaufen“ statt still aufhören
            break; // abgemeldet / Konto weg
          }
          // Gerade erst geöffnet / zurück aus dem Hintergrund: Verbindung baut sich neu auf → noch nicht "offline"
          // anzeigen, sondern gleich nochmal versuchen (User-Hinweis 12.10.: kurzzeitig "offline" nach dem Öffnen)
          const fresh = Date.now() - resumedAt < 10000;
          if (!fresh && RNAppState.currentState === 'active') {
            markOffline('abholen', r);
          }
          // gerade beim Öffnen abgebrochen (alte Leitung) → sofort neu abholen (0.52)
          const justResumed = Date.now() - resumedAt < 1500;
          await new Promise<void>(res => {
            const timer = setTimeout(res, justResumed ? 0 : fresh ? 700 : backoff);
            wakeLoop.current = () => {
              clearTimeout(timer);
              res();
            };
          });
          if (!fresh) {
            backoff = Math.min(backoff * 2, 10000); // höchstens 10 s warten (20.10.: iPhone blieb nach Netzwechsel zu lange „offline“)
          }
          continue;
        }
        backoff = 1000;
        setOnline(true);
        syncMutesRef.current();
        try {
          if (r.data.messages.length) {
            try {
              handleEnvelopes(r.data.messages);
            } catch (e) {
              // einzeln nochmal – nur der kaputte Umschlag geht verloren, nicht alle (sonst hinge die Abholung daran fest)
              reportRecvError('verarbeiten', e);
              for (const env of r.data.messages) {
                try {
                  handleEnvelopes([env]);
                } catch {}
              }
            }
            await t.ack(r.data.messages.map(x => x.id));
          }
          if (rev !== r.data.rev) {
            // Stand erst merken, wenn die Liste wirklich neu geladen ist – sonst beim nächsten Abholen nochmal (18.11.)
            if (await refreshOverview()) {
              rev = r.data.rev;
            } else {
              await new Promise<void>(res => setTimeout(() => res(), 3000));
            }
            checkKeys();
          }
        } catch (e) {
          reportRecvError('verarbeiten', e);
          await new Promise<void>(res => setTimeout(res, 2000));
        }
      }
    })();
    const pruneTimer = setInterval(() => {
      prune();
      fetchPhotosRef.current(); // nicht abgeholte Fotos (z.B. vorher kein Netz) erneut versuchen
    }, 60 * 1000); // jede Minute (kürzeste Zeit: 1 Stunde)
    // App kommt zurück in den Vordergrund → alte (im Hintergrund oft gekappte) Leitung abbrechen und sofort neu abholen
    // alte Leitung abbrechen und sofort neu abholen – beim Öffnen der App und beim Runterziehen der Liste (0.80)
    kickRef.current = () => {
      resumedAt = Date.now();
      resumedAtRef.current = resumedAt;
      backoff = 1000;
      abortLongPolls();
      wakeLoop.current();
    };
    const sub = RNAppState.addEventListener('change', s => {
      if (s === 'active') {
        // offener Chat: im Hintergrund abgeholte Nachrichten jetzt als gelesen melden (0.53)
        if (activeRef.current) {
          markActiveReadRef.current(activeRef.current);
        }
        kickRef.current();
      }
    });
    return () => {
      stop = true;
      readyRef.current = false;
      clearInterval(pruneTimer);
      sub.remove();
      transportRef.current = null;
    };
  }, [loaded, token, username, prune, refreshOverview, flushOutbox, handleEnvelopes, updateChats, updateMeta, scheduleSave, markOffline, setOnline]);

  // „Erneut senden“ (0.81, User 23.10.): gescheiterte eigene Nachricht wieder in die Warteschlange (gleiche Kennung –
  // Server und Empfänger erkennen Doppelte daran)
  const retryMessage = useCallback(
    (chatId: string, id: string) => {
      updateChats(list =>
        list.map(c =>
          c.id === chatId
            ? {...c, messages: c.messages.map(x => (x.id === id && x.status === 'failed' ? {...x, status: 'sending' as const, fail: undefined} : x))}
            : c,
        ),
      );
      setTimeout(() => outboxRef.current(), 0);
    },
    [updateChats],
  );

  // Runterziehen in der Chatliste (0.80): sofort abholen + Wartendes senden; fertig, wenn der neue Abruf zurück ist (max. 8 s)
  const refreshNow = useCallback(async () => {
    const done = new Promise<void>(res => {
      const timer = setTimeout(res, 8000);
      pollWaiters.current.push(() => {
        clearTimeout(timer);
        res();
      });
    });
    kickRef.current();
    outboxRef.current();
    refreshOverview().catch(() => {}); // Runterziehen holt auch Anfragen + Kontakte neu (18.11.)
    await done;
  }, [refreshOverview]);

  // ================================================================== Aktionen für die Bildschirme

  const sendText = useCallback(
    (chatId: string, text: string, fwd?: boolean, reply?: Quote) => {
      const clean = text.trim();
      if (!clean) {
        return;
      }
      const ts = Date.now();
      const ttl = chatsRef.current.find(c => c.id === chatId)?.ttl;
      const msg: Message = {
        id: rid(),
        text: clean,
        fromMe: true,
        time: clock(ts),
        ts,
        kind: 'text',
        status: 'sending',
        ...(fwd ? {fwd: true} : {}),
        ...(ttl && ttl < KEEP_MS ? {ttl} : {}),
        ...(reply ? {reply} : {}),
      };
      updateChats(list => list.map(c => (c.id === chatId ? refreshSummary({...c, messages: [...c.messages, msg]}) : c)));
      flushOutbox();
    },
    [updateChats, flushOutbox],
  );

  // Foto schicken (0.30): erst verschlüsselt auf dem Handy ablegen, dann hochladen (flushOutbox)
  const sendPhoto = useCallback(
    async (chatId: string, jpegB64: string, w: number, h: number, caption?: string, reply?: Quote) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat) {
        return;
      }
      const c = caption?.trim().slice(0, 2000);
      const {sealed, key} = sealPhoto(jpegB64);
      const ts = Date.now();
      const ttl = chat.ttl;
      const msg: Message = {
        id: rid(),
        text: c ? '📷 ' + c : '📷 Foto', // ältere App-Versionen zeigen nur diesen Text
        fromMe: true,
        time: clock(ts),
        ts,
        kind: 'photo',
        status: 'sending',
        photo: {k: key, w, h, ...(c ? {c} : {})},
        ...(ttl && ttl < KEEP_MS ? {ttl} : {}),
        ...(reply ? {reply} : {}), // Foto als Antwort (15.12.)
      };
      updateChats(list => list.map(c => (c.id === chatId ? refreshSummary({...c, messages: [...c.messages, msg]}) : c)));
      await media.write(msg.id, sealed);
      flushOutbox();
    },
    [updateChats, flushOutbox],
  );

  // Sprachnachricht, Datei oder Video schicken (0.51) – gleicher Weg wie Fotos.
  // Große Datei (0.56): kein data, sondern bigId + key – Android hat sie beim Auswählen schon verschlüsselt abgelegt.
  const sendMedia = useCallback(
    async (
      chatId: string,
      a: {m: 'voice' | 'file' | 'video'; data?: string; bigId?: string; key?: string; w?: number; h?: number; caption?: string; reply?: Quote} & Omit<MediaExtra, 'm'>,
    ) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat) {
        return;
      }
      const c = a.caption?.trim().slice(0, 2000);
      const isBig = !!(a.bigId && a.key);
      if (!isBig && !a.data) {
        return;
      }
      const {sealed, key} = isBig ? {sealed: '', key: a.key as string} : sealPhoto(a.data as string);
      const ts = Date.now();
      const ttl = chat.ttl;
      const photo = {k: key, w: a.w || 1, h: a.h || 1, m: a.m, ...pick(a, ['d', 'n', 'mt', 'sz', 'th']), ...(c ? {c} : {}), ...(isBig ? {big: true} : {})};
      const msg: Message = {
        id: isBig ? (a.bigId as string) : rid(),
        text: attText(photo),
        fromMe: true,
        time: clock(ts),
        ts,
        kind: 'photo',
        status: 'sending',
        photo,
        ...(ttl && ttl < KEEP_MS ? {ttl} : {}),
        ...(a.reply ? {reply: a.reply} : {}), // Antwort per Sprachnachricht/Datei/Video (15.12., Nutzer)
      };
      updateChats(list => list.map(x => (x.id === chatId ? refreshSummary({...x, messages: [...x.messages, msg]}) : x)));
      if (!isBig) {
        await media.write(msg.id, sealed);
      }
      flushOutbox();
    },
    [updateChats, flushOutbox],
  );

  // Große Datei laden (0.56): Empfänger tippt auf „Laden“ (über 20 MB wird nicht von selbst geladen)
  const requestDownload = useCallback(
    (chatId: string, msgId: string) => {
      updateChats(list =>
        list.map(c => (c.id === chatId ? {...c, messages: c.messages.map(x => (x.id === msgId && x.photo ? {...x, photo: {...x.photo, want: true}} : x))} : c)),
      );
      setTimeout(() => fetchPhotosRef.current(), 0);
    },
    [updateChats],
  );

  // Foto weiterleiten (0.32): gleiche verschlüsselte Datei kopieren, für die neuen Empfänger neu hochladen
  const forwardPhoto = useCallback(
    async (chatIds: string[], p: {src: string; k: string; w: number; h: number; c?: string} & MediaExtra) => {
      const sealed = p.big ? '' : await media.read(p.src);
      if (!p.big && !sealed) {
        return false;
      }
      for (const chatId of chatIds) {
        const chat = chatsRef.current.find(c => c.id === chatId);
        if (!chat) {
          continue;
        }
        const ts = Date.now();
        const msg: Message = {
          id: rid(),
          text: attText(p),
          fromMe: true,
          time: clock(ts),
          ts,
          kind: 'photo',
          status: 'sending',
          fwd: true,
          photo: {k: p.k, w: p.w, h: p.h, ...(p.c ? {c: p.c} : {}), ...pick(p, ['m', 'd', 'n', 'mt', 'sz', 'th', 'big'])},
          ...(chat.ttl && chat.ttl < KEEP_MS ? {ttl: chat.ttl} : {}),
        };
        if (p.big && !(await bigFile.copy(p.src, msg.id))) {
          return false; // große Datei (0.56): verschlüsselte Datei kopieren – fehlt sie (noch nicht geladen), geht es nicht
        }
        updateChats(list => list.map(c => (c.id === chatId ? refreshSummary({...c, messages: [...c.messages, msg]}) : c)));
        if (!p.big) {
          await media.write(msg.id, sealed as string);
        }
      }
      flushOutbox();
      return true;
    },
    [updateChats, flushOutbox],
  );

  const acceptInvite = useCallback(
    async (inviteToken: string, area: Area): Promise<StartResult> => {
      const t = transportRef.current;
      if (!t) {
        return {ok: false, reason: 'offline'};
      }
      const r = await t.acceptInvite(inviteToken);
      if (!r.ok) {
        const reason = r.error === 'own_invite' ? 'own_invite' : r.error === 'offline' ? 'offline' : 'invite_invalid';
        return {ok: false, reason};
      }
      const name = r.data.username;
      updateMeta(m => ({...m, areas: {...m.areas, [keyOf(name)]: area}}));
      if (!chatsRef.current.some(c => c.id === chatIdOf(name, area))) {
        updateChats(list => [newChat(name, area, false), ...list]);
      }
      refreshOverview();
      return {ok: true, chatId: chatIdOf(name, area), status: 'connected'};
    },
    [updateChats, updateMeta, refreshOverview],
  );

  // Chat mit einem bestehenden Kontakt im gewünschten Bereich öffnen (legt ihn an, falls es ihn dort noch nicht gibt).
  // Für den Geheimen Bereich: kein neuer Kontakt, keine Einladung – ihr seid ja schon verbunden.
  const openWith = useCallback(
    (name: string, area: Area): string => {
      const id = chatIdOf(name, area);
      if (!chatsRef.current.some(c => c.id === id)) {
        const shown = chatsRef.current.find(c => c.partner && keyOf(c.partner) === keyOf(name))?.partner ?? name;
        updateChats(list => [newChat(shown, area, false), ...list]);
      }
      return id;
    },
    [updateChats],
  );

  // Username ODER Einladungslink
  const startChat = useCallback(
    async (input: string, area: Area): Promise<StartResult> => {
      const t = transportRef.current;
      if (!t) {
        return {ok: false, reason: 'offline'};
      }
      const invite = parseInvite(input);
      if (invite) {
        return acceptInvite(invite, area);
      }
      const name = input.trim().replace(/^@/, '');
      const r = await t.sendRequest(name);
      if (!r.ok) {
        if (r.status === 409) {
          // schon verbunden → Chat öffnen
          return {ok: true, chatId: openWith(name, area), status: 'connected'};
        }
        const reason =
          r.status === 404 ? 'not_found' : r.status === 400 ? 'self' : r.status === 429 ? 'too_many' : r.error === 'offline' ? 'offline' : 'error';
        return {ok: false, reason};
      }
      const shown = r.data.username;
      const pending = r.data.status === 'pending';
      updateMeta(m => ({...m, areas: {...m.areas, [keyOf(shown)]: area}}));
      const existing = chatsRef.current.find(c => c.id === chatIdOf(shown, area));
      if (!existing) {
        updateChats(list => [newChat(shown, area, pending), ...list]);
      }
      refreshOverview();
      return {ok: true, chatId: chatIdOf(shown, area), status: pending ? 'pending' : 'connected'};
    },
    [acceptInvite, openWith, updateChats, updateMeta, refreshOverview],
  );

  const acceptRequest = useCallback(
    async (req: IncomingRequest, area: Area) => {
      const t = transportRef.current;
      if (!t) {
        return false;
      }
      updateMeta(m => ({...m, areas: {...m.areas, [keyOf(req.from)]: area}}));
      const r = await t.acceptRequest(req.id);
      if (!r.ok) {
        if (r.error === 'request_not_found') {
          setIncoming(list => list.filter(x => x.id !== req.id)); // Anfrage gibt es nicht mehr (06.12.) → nicht stehen lassen
          refreshOverview();
        }
        return false;
      }
      setIncoming(list => list.filter(x => x.id !== req.id));
      if (!chatsRef.current.some(c => c.id === chatIdOf(req.from, area))) {
        updateChats(list => [newChat(req.from, area, false), ...list]);
      }
      refreshOverview();
      return true;
    },
    [updateChats, updateMeta, refreshOverview],
  );

  const declineRequest = useCallback(
    async (id: string, block: boolean) => {
      const t = transportRef.current;
      if (!t) {
        return false;
      }
      const r = await t.declineRequest(id, block);
      // 06.12. (User: Support-Anfrage ließ sich nicht ablehnen): gibt es die Anfrage beim Server nicht mehr (zurückgezogen,
      // ohne dass die App davon erfahren hat), war sie bisher nicht wegzubekommen → dann einfach aus der Liste nehmen.
      const gone = !r.ok && r.error === 'request_not_found';
      if (r.ok || gone) {
        setIncoming(list => list.filter(x => x.id !== id));
        setOutgoing(list => list.filter(x => x.id !== id));
        refreshOverview();
      }
      return r.ok || gone;
    },
    [refreshOverview],
  );

  const createInvite = useCallback(
    async (area: Area): Promise<string | null> => {
      const t = transportRef.current;
      if (!t) {
        return null;
      }
      const r = await t.createInvite();
      if (!r.ok) {
        return null;
      }
      updateMeta(m => ({...m, inviteAreas: {...m.inviteAreas, [r.data.id]: area}}));
      return inviteUrl(r.data.token);
    },
    [updateMeta],
  );

  // Familie mit einem Link ins Zuhause (31.12.): Kennzeichen des Links merken, damit die App weiß, wer darüber kommt
  const createHomeInvite = useCallback(
    async (): Promise<{url: string; id: string} | null> => {
      const t = transportRef.current;
      const r = t ? await t.createInvite(true) : null;
      if (!r?.ok) {
        return null;
      }
      updateMeta(m => ({...m, inviteAreas: {...m.inviteAreas, [r.data.id]: 'open'}}));
      return {url: inviteUrl(r.data.token) + '?z=1', id: r.data.id};
    },
    [updateMeta],
  );

  // Zuhause (01.11.): Stand anfordern bzw. Gerät schalten – direkt, ohne Weckruf, nicht gespeichert
  const sendHome = useCallback(async (bot: string, c: {t: 'ha-req'; p?: string[]} | {t: 'ha-cmd'; c: HaCmd} | {t: 'ha-scan'} | {t: 'ha-add'; key: string} | {t: 'ha-net-req'} | {t: 'ha-rules-req'} | {t: 'ha-rules-set'; rules: HaRule[]; ac?: AlarmCfg} | {t: 'ha-arm'; on: boolean; m?: ArmMode; code?: string} | {t: 'ha-ack'; id: string; how: 'me' | 'false'} | {t: 'ha-rc-req'} | {t: 'ha-rc-key'; d: RcDev; k: string} | {t: 'ha-rc-learn'; d: RcDev; k: string; n?: string} | {t: 'ha-rc-del'; d: RcDev; k: string} | {t: 'ha-fam-req'} | {t: 'ha-fam-set'; s: FamSet} | {t: 'ha-notes-req'} | {t: 'ha-say'; r: SayReq} | {t: 'ha-say-req'} | {t: 'ha-say-stop'; id: string; by?: string} | {t: 'ha-radio'; r: RadioSet} | {t: 'ha-kind'; id: string; k: 'door' | 'window' | 'motion'} | {t: 'ha-mon-req'} | {t: 'ha-mon-set'; s: MonSet} | {t: 'ha-upd-req'} | {t: 'ha-upd-set'; s: UpdSet} | {t: 'ha-zb'; r: ZbReq} | {t: 'ha-flow'; r: FlowReq} | {t: 'ha-auto'; r: AutoReq} | {t: 'ha-edit'; r: EditReq} | {t: 'ha-snd-test'; k: RuleKind}) => {
    const t = transportRef.current;
    if (provePending(bot)) {
      return false; // noch nicht geprüft → auch nichts hinschicken (Codes, Passwörter aus der Einrichtung)
    }
    // App-Sprache mitschicken → das Zuhause schreibt seine Meldungen in dieser Sprache (29.12.)
    return t ? (await t.send(bot, rid(), seal(c.t === 'ha-req' ? {...c, l: getLang()} : c), false)).ok : false;
  }, []);

  // Schlüssel der Familie prüfen (31.12., home/homeFamKey.ts): nach jeder Familienliste des Zuhauses. Besitzer verteilt die
  // Geheimnisse, Mitglied weist sich aus – beides von selbst.
  famKeysRef.current = async () => {
    const t = transportRef.current;
    const bot = currentHomeBot();
    const me = ownerRef.current;
    if (!t || !bot || !me) {
      return;
    }
    const mine = mySecret(me);
    if (mine) {
      proveMember(bot, mine.s, mine.sure);
    }
    if (currentHomeFam()?.owner !== me.toLowerCase() || provePending(bot)) {
      return;
    }
    const r = famKeySteps(u => chatsRef.current.some(c => !c.groupId && !!c.partner && keyOf(c.partner) === u));
    for (const s of r?.home ?? []) {
      await t.send(bot, rid(), seal({t: 'ha-fam-set', s}), false);
    }
    for (const x of r?.member ?? []) {
      if (!(await t.send(x.u, rid(), seal({t: 'fam-sec', s: x.s}), false)).ok) {
        famNotTold(x.u);
      }
    }
  };

  // Schlüssel des Zuhauses prüfen (31.12.): Schritte verschicken, Schlüssel nachsehen, Ergebnis merken
  useEffect(() => {
    initProve({
      send: async (bot, p) => (await transportRef.current?.send(bot, rid(), seal({t: 'ha-pair', p}), false))?.ok ?? false,
      keys: async bot => (await e2eT()?.fingerprint?.(bot)) ?? null,
      me: () => ownerRef.current,
      verified: async (bot, key) => {
        const good = (await e2eT()?.setVerified?.(bot, true, key)) ?? false;
        if (good) {
          usePaired(); // geprüft → kein weiterer Schlüsselwechsel ohne Warnung
        }
        await syncTrustRef.current(bot);
        return good;
      },
      accept: async bot => {
        if ((await e2eT()?.trust?.(bot).catch(() => null))?.changed) {
          await e2eT()?.ackChanged?.(bot);
          clearHomeKeyChanged(bot);
        }
      },
      ready: bot => {
        transportRef.current?.send(bot, rid(), seal({t: 'ha-req', l: getLang()}), false).catch(() => {});
      },
    });
  }, []);

  // Durchsage (23.11.): Aufnahme (m4a, Base64) wie ein Foto verschlüsseln, nur für den Bot ins Fotofach (1 Std.), dann ha-say
  const sendHomeSay = useCallback(async (bot: string, data: string, ms: number, radios?: string[]) => {
    const t = transportRef.current;
    const tok = tokenRef.current;
    if (!t || !tok || ms > SAY_MAX_MS + 2000) {
      return false;
    }
    const {sealed, key} = sealPhoto(data);
    const up = await uploadBlob(tok, sealed, [bot], 3600e3);
    if (!up.ok) {
      return false;
    }
    const r: SayReq = {id: rid().slice(0, 20), b: up.data.id, k: key, ms: Math.round(ms), ...(radios?.length ? {r: radios} : {})};
    sayOutgoing(r);
    return (await t.send(bot, rid(), seal({t: 'ha-say', r}), false)).ok;
  }, []);

  const inviteInfo = useCallback(async (inviteToken: string) => {
    const t = transportRef.current;
    return t ? t.inviteInfo(inviteToken) : null;
  }, []);

  // ================================================================== Bearbeiten, Reagieren, Weiterleiten (0.16)

  const sendCtl = useCallback(
    (chat: Chat, payload: string) => {
      updateMeta(m => ({
        ...m,
        pendingCtl: [...m.pendingCtl, chat.groupId ? {gid: chat.groupId, payload} : {to: chat.partner as string, payload}],
      }));
      flushDeletes();
    },
    [updateMeta, flushDeletes],
  );

  // Eigene Nachricht bearbeiten (ohne Zeitlimit, User 11.10.). Noch nicht verschickt → nur Text tauschen.
  const editMessage = useCallback(
    (chatId: string, msgId: string, text: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      const msg = chat?.messages.find(m => m.id === msgId && m.fromMe);
      const clean = text.trim();
      if (!chat || !msg || !clean || clean === msg.text) {
        return;
      }
      const unsent = msg.status === 'sending';
      updateChats(list =>
        list.map(c =>
          c.id === chatId
            ? refreshSummary({...c, messages: c.messages.map(m => (m.id === msgId ? {...m, text: clean, edited: !unsent || m.edited} : m))})
            : c,
        ),
      );
      if (!unsent) {
        sendCtl(chat, seal({t: 'edit', id: msgId, text: clean}));
      }
    },
    [updateChats, sendCtl],
  );

  // Reaktion setzen; dieselbe nochmal = zurücknehmen (eine pro Person)
  const reactMessage = useCallback(
    (chatId: string, msgId: string, emoji: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      const msg = chat?.messages.find(m => m.id === msgId);
      if (!chat || !msg) {
        return;
      }
      const mine = Object.entries(msg.reactions ?? {}).find(([n]) => keyOf(n) === keyOf(ownerRef.current))?.[1];
      const value = mine === emoji ? '' : emoji;
      updateChats(list => list.map(c => (c.id === chatId ? applyReact(c, msgId, value, ownerRef.current) : c)));
      sendCtl(chat, seal({t: 'react', id: msgId, emoji: value}));
    },
    [updateChats, sendCtl],
  );

  // Weiterleiten = als neue Nachricht mit Hinweis "Weitergeleitet" (ohne ursprünglichen Absender)
  const forwardMessage = useCallback(
    (chatIds: string[], text: string) => {
      chatIds.forEach(id => sendText(id, text, true));
    },
    [sendText],
  );

  // Zeit für verschwindende Nachrichten in diesem Chat ändern – gilt für alle im Chat (0.30)
  const setTimer = useCallback(
    (chatId: string, ms: number) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat || !validTtl(ms) || (chat.ttl ?? KEEP_MS) === ms) {
        return;
      }
      const id = rid();
      const at = Date.now();
      updateChats(list => list.map(c => (c.id === chatId ? applyTtl(c, ms, '', id, at) : c)));
      sendCtl(chat, seal({t: 'ttl', ms, sec: areaOf(chat) === 'secret', at}));
    },
    [updateChats, sendCtl],
  );

  // ---------- Anrufe (0.33): Vermittlung als E2E-Nachricht (wird nicht im Chat gespeichert) + Hinweiszeile
  const sendCallSignal = useCallback(async (to: string, c: CallSignal, push?: 'call') => {
    const t = transportRef.current;
    if (!t) {
      return false;
    }
    const r = await t.send(to, rid(), seal(c), push);
    return r.ok;
  }, []);
  const addInfo = useCallback(
    (chatId: string, text: string, call?: Message['call']) => {
      const ts = Date.now();
      updateChats(list =>
        list.map(c => {
          if (c.id !== chatId) {
            return c;
          }
          const info: Message = {id: rid(), text, fromMe: false, time: clock(ts), ts, kind: 'info', read: true, ...(call ? {call} : {}), ...(c.ttl && c.ttl < KEEP_MS ? {ttl: c.ttl} : {})};
          return refreshSummary({...c, messages: [...c.messages, info]});
        }),
      );
    },
    [updateChats],
  );
  const setCallHandler = useCallback((fn: (from: string, c: CallSignal) => void) => {
    callHandlerRef.current = fn;
  }, []);

  // ================================================================== Stummschalten (0.79)
  // Die Weckrufe schickt der Server – darum bekommt er die (abgelaufene bereinigte) Liste. Nur wenn sie sich geändert hat.
  const muteSyncing = useRef(false);
  const muteRetryAt = useRef(0); // nach einem Fehlschlag (z. B. alter Server) erst in 10 Minuten wieder
  const syncMutes = useCallback((force?: boolean) => {
    const tok = tokenRef.current;
    if (!tok || muteSyncing.current || (!force && Date.now() < muteRetryAt.current)) {
      return;
    }
    const now = Date.now();
    const list = Object.fromEntries(Object.entries(metaRef.current.mutes ?? {}).filter(([, until]) => until > now).sort(([a], [b]) => (a < b ? -1 : 1)));
    const text = JSON.stringify(list);
    if (text === metaRef.current.mutesSent) {
      return;
    }
    muteSyncing.current = true;
    putMutes(tok, list)
      .then(r => {
        if (r.ok) {
          updateMeta(m => ({...m, mutesSent: text}));
        } else {
          muteRetryAt.current = Date.now() + 600000;
        }
      })
      .catch(() => {
        muteRetryAt.current = Date.now() + 600000;
      })
      .finally(() => {
        muteSyncing.current = false;
      });
  }, [updateMeta]);
  syncMutesRef.current = syncMutes;
  // key = Username (offen und geheim gemeinsam) bzw. 'g:<gid>'; until null = aufheben
  const setMute = useCallback(
    (key: string, until: number | null) => {
      const k = key.startsWith('g:') ? key : keyOf(key);
      updateMeta(m => {
        const mutes = {...m.mutes};
        if (until && until > Date.now()) {
          mutes[k] = until;
        } else {
          delete mutes[k];
        }
        return {...m, mutes};
      });
      syncMutes(true);
    },
    [updateMeta, syncMutes],
  );

  // ================================================================== Spitznamen, Farben, Profilbilder (0.37)
  const setPerson = useCallback(
    (name: string, patch: Person) => {
      const k = keyOf(name);
      updateMeta(m => ({...m, people: {...m.people, [k]: {...m.people?.[k], ...patch}}}));
    },
    [updateMeta],
  );

  // Aussehen eines Chats nur für mich: Farbe meiner Sprechblasen + Hintergrund
  const setChatLook = useCallback(
    (chatId: string, look: {bubble?: string | null; bg?: string | null; plainBubbles?: boolean; noRead?: boolean; ttlAck?: number; wiped?: null}) => {
      updateChats(list =>
        list.map(c => {
          if (c.id !== chatId) {
            return c;
          }
          const n = {...c};
          if (look.bubble !== undefined) {
            n.bubble = look.bubble || undefined;
          }
          if (look.bg !== undefined) {
            n.bg = look.bg || undefined;
          }
          if (look.ttlAck !== undefined) {
            n.ttlAck = look.ttlAck;
          }
          if (look.plainBubbles !== undefined) {
            n.plainBubbles = look.plainBubbles || undefined;
          }
          if (look.noRead !== undefined) {
            n.noRead = look.noRead || undefined;
          }
          if (look.wiped === null) {
            delete n.wiped; // Totenkopf-Hinweis gelesen (0.96)
          }
          return n;
        }),
      );
    },
    [updateChats],
  );

  // Eigenes Profilbild setzen (JPEG Base64, klein) oder entfernen (null) → geht an alle Kontakte
  const setMyAvatar = useCallback(
    async (jpegB64: string | null) => {
      if (jpegB64) {
        const {sealed, key} = sealPhoto(jpegB64);
        await media.write(MY_AVATAR, sealed);
        updateMeta(m => ({...m, myAvatar: {k: key, v: Date.now()}}));
      } else {
        await media.remove(MY_AVATAR);
        updateMeta(m => ({...m, myAvatar: null}));
      }
      forgetAvatar(MY_AVATAR);
      syncAvatarsRef.current();
    },
    [updateMeta],
  );

  // Profilbild eines Kontakts nur für mich ändern (0.84): jpeg = eigenes Bild, 'none' = keins anzeigen, null = wieder seins
  const setContactPic = useCallback(
    async (name: string, pic: string | 'none' | null) => {
      const k = keyOf(name);
      const file = ownPicFile(k);
      if (pic && pic !== 'none') {
        const {sealed, key} = sealPhoto(pic);
        await media.write(file, sealed);
        updateMeta(m => ({...m, people: {...m.people, [k]: {...m.people?.[k], pic: {k: key, v: Date.now()}}}}));
      } else {
        await media.remove(file).catch(() => false);
        updateMeta(m => {
          const p = {...m.people?.[k]};
          if (pic === 'none') {
            p.pic = 'none';
          } else {
            delete p.pic;
          }
          return {...m, people: {...m.people, [k]: p}};
        });
      }
      forgetAvatar(file);
    },
    [updateMeta],
  );

  // Meine aktuelle Version an alle Kontakte, die sie noch nicht haben (auch neue Kontakte)
  const avatarBusy = useRef(false);
  syncAvatarsRef.current = () => {
    (async () => {
      const t = transportRef.current;
      const tok = tokenRef.current;
      if (!t || !tok || avatarBusy.current || modeRef.current !== 'server' || !readyRef.current) {
        return;
      }
      const my = metaRef.current.myAvatar ?? null;
      const v = my?.v ?? 0;
      const sent = metaRef.current.avatarSent ?? {};
      const contacts = [...new Set(chatsRef.current.filter(c => c.partner && !c.pending).map(c => keyOf(c.partner as string)))];
      const todo = contacts.filter(k => (sent[k] ?? 0) !== v && (v > 0 || (sent[k] ?? 0) > 0));
      // Kontakte, deren Profilbild ich nicht habe: höchstens alle 3 Tage nachfragen (0.46). Wer keins hat, antwortet einfach nicht.
      const asked = metaRef.current.avatarAsked ?? {};
      const have = metaRef.current.avatars ?? {};
      const now = Date.now();
      const ask = contacts.filter(k => !have[k] && now - (asked[k] ?? 0) > AVATAR_ASK_MS);
      if (!todo.length && !ask.length) {
        return;
      }
      avatarBusy.current = true;
      try {
        const name = (k: string) => chatsRef.current.find(c => c.partner && keyOf(c.partner) === k)?.partner ?? k;
        const askedNow: string[] = [];
        for (const k of ask) {
          const r = await t.send(name(k), rid(), seal({t: 'avatar-req'}), false);
          if (r.ok) {
            askedNow.push(k);
          }
        }
        if (askedNow.length) {
          updateMeta(m => ({...m, avatarAsked: {...m.avatarAsked, ...Object.fromEntries(askedNow.map(k => [k, now]))}}));
        }
        if (!todo.length) {
          return;
        }
        let msg: AvatarMsg = {t: 'avatar', v, del: true};
        if (my) {
          const sealed = await media.read(MY_AVATAR);
          if (!sealed) {
            return;
          }
          const up = await uploadBlob(tok, sealed, todo);
          if (!up.ok) {
            return;
          }
          msg = {t: 'avatar', v, id: up.data.id, k: my.k};
        }
        const done: string[] = [];
        for (const k of todo) {
          const r = await t.send(name(k), rid(), seal(msg), false);
          if (r.ok) {
            done.push(k);
          }
        }
        updateMeta(m => ({...m, avatarSent: {...m.avatarSent, ...Object.fromEntries(done.map(k => [k, v]))}}));
      } finally {
        avatarBusy.current = false;
      }
    })().catch(() => {});
  };

  // Profilbild eines Kontakts empfangen (oder entfernt)
  avatarInRef.current = (from, c) => {
    (async () => {
      const k = keyOf(from);
      const have = metaRef.current.avatars?.[k];
      if (have && have.v >= c.v) {
        return;
      }
      const file = avatarFile(k);
      if (c.del || !c.id || !c.k) {
        await media.remove(file);
        updateMeta(m => {
          const avatars = {...m.avatars};
          delete avatars[k];
          return {...m, avatars};
        });
        forgetAvatar(file);
        return;
      }
      const tok = tokenRef.current;
      if (!tok) {
        return;
      }
      const r = await fetchBlob(tok, c.id);
      if (!r.ok) {
        return;
      }
      try {
        openPhoto(r.data.data, c.k); // Schlüssel passt + unverändert?
      } catch {
        return;
      }
      await media.write(file, r.data.data);
      await blobDone(tok, c.id);
      updateMeta(m => ({...m, avatars: {...m.avatars, [k]: {k: c.k as string, v: c.v}}}));
      forgetAvatar(file);
    })().catch(() => {});
  };

  // ---------- Gruppenbild (User 04.11.: Admins dürfen es setzen). Wie das Profilbild: verschlüsselt über das Fotofach.
  // Nachhol-Weg: jede Gruppen-Nachricht trägt gp = Version, die der Absender kennt (msgPayload) → gpic-req bzw. Admin schickt neu.
  sendGroupPicRef.current = (gid, only) => {
    (async () => {
      const t = transportRef.current;
      const tok = tokenRef.current;
      const pic = metaRef.current.gpics?.[gid];
      const g = groupsRef.current[gid];
      const chat = chatsRef.current.find(c => c.groupId === gid);
      if (!t || !tok || !pic) {
        return;
      }
      let msg: GroupPicMsg = {t: 'gpic', v: pic.v, del: true};
      if (!pic.del && pic.k) {
        const sealed = await media.read(groupPicFile(gid));
        if (!sealed) {
          return;
        }
        const members = (only ?? g?.members ?? chat?.members ?? []).filter(n => keyOf(n) !== keyOf(ownerRef.current));
        if (!members.length) {
          return;
        }
        const up = await uploadBlob(tok, sealed, members);
        if (!up.ok) {
          return;
        }
        msg = {t: 'gpic', v: pic.v, id: up.data.id, k: pic.k};
      }
      await t.sendGroup(gid, rid(), seal(msg), false, only);
    })().catch(() => {});
  };

  gpicInRef.current = (gid, c) => {
    (async () => {
      const have = metaRef.current.gpics?.[gid];
      if (have && have.v >= c.v) {
        return;
      }
      const file = groupPicFile(gid);
      if (c.del || !c.id || !c.k) {
        await media.remove(file).catch(() => false);
        updateMeta(m => ({...m, gpics: {...m.gpics, [gid]: {v: c.v, del: true}}}));
        forgetAvatar(file);
        return;
      }
      const tok = tokenRef.current;
      if (!tok) {
        return;
      }
      const r = await fetchBlob(tok, c.id);
      if (!r.ok) {
        return;
      }
      try {
        openPhoto(r.data.data, c.k);
      } catch {
        return;
      }
      await media.write(file, r.data.data);
      await blobDone(tok, c.id);
      updateMeta(m => ({...m, gpics: {...m.gpics, [gid]: {k: c.k as string, v: c.v}}}));
      forgetAvatar(file);
    })().catch(() => {});
  };

  // Admin setzt (jpeg) oder entfernt (null) das Gruppenbild → an alle Mitglieder
  const setGroupPic = useCallback(
    async (chatId: string, jpegB64: string | null) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat?.groupId) {
        return;
      }
      const gid = chat.groupId;
      const file = groupPicFile(gid);
      const v = Date.now();
      if (jpegB64) {
        const {sealed, key} = sealPhoto(jpegB64);
        await media.write(file, sealed);
        updateMeta(m => ({...m, gpics: {...m.gpics, [gid]: {k: key, v}}}));
      } else {
        await media.remove(file).catch(() => false);
        updateMeta(m => ({...m, gpics: {...m.gpics, [gid]: {v, del: true}}}));
      }
      forgetAvatar(file);
      sendGroupPicRef.current(gid);
    },
    [updateMeta],
  );

  // ================================================================== Gruppen (0.15)

  const createGroup = useCallback(
    async (name: string, members: string[], area: Area): Promise<Chat | null> => {
      const t = transportRef.current;
      if (!t) {
        return null;
      }
      const r = await t.createGroup(members);
      if (!r.ok) {
        return null;
      }
      groupsRef.current[r.data.id] = r.data;
      const chat = {...newGroupChat(r.data.id, name, area, r.data), named: true, lastMessage: 'Gruppe erstellt – sag hallo 👋'};
      updateChats(list => [chat, ...list]);
      // Name + Bereich nur im Umschlag – der Server sieht beides nie
      t.sendGroup(r.data.id, rid(), seal({t: 'gmeta', name, sec: area === 'secret'}));
      return chat;
    },
    [updateChats],
  );

  const updateGroup = useCallback(
    (info: GroupInfo) => {
      groupsRef.current[info.id] = info;
      updateChats(list => list.map(c => (c.groupId === info.id ? {...c, members: info.members, admins: info.admins} : c)));
    },
    [updateChats],
  );

  const addGroupMember = useCallback(
    async (chatId: string, name: string) => {
      const t = transportRef.current;
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!t || !chat?.groupId) {
        return false;
      }
      const r = await t.addGroupMember(chat.groupId, name);
      if (r.ok) {
        updateGroup(r.data);
        // damit das neue Mitglied Name und Bereich erfährt
        t.sendGroup(chat.groupId, rid(), seal({t: 'gmeta', name: chat.username, sec: areaOf(chat) === 'secret'}));
        if (metaRef.current.gpics?.[chat.groupId]) {
          sendGroupPicRef.current(chat.groupId, [name]); // und das Gruppenbild (04.11.)
        }
      }
      return r.ok;
    },
    [updateGroup],
  );

  const removeGroupMember = useCallback(
    async (chatId: string, name: string) => {
      const t = transportRef.current;
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!t || !chat?.groupId) {
        return false;
      }
      const r = await t.removeGroupMember(chat.groupId, name);
      if (r.ok) {
        refreshOverview();
      }
      return r.ok;
    },
    [refreshOverview],
  );

  const makeGroupAdmin = useCallback(
    async (chatId: string, name: string) => {
      const t = transportRef.current;
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!t || !chat?.groupId) {
        return false;
      }
      const r = await t.makeGroupAdmin(chat.groupId, name);
      if (r.ok) {
        updateGroup(r.data);
      }
      return r.ok;
    },
    [updateGroup],
  );

  // Austreten: Gruppe weg bei mir, meine Nachrichten verschwinden bei den anderen
  const leaveGroup = useCallback(
    (chatId: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat?.groupId) {
        return;
      }
      updateChats(list => list.filter(c => c.id !== chatId));
      updateMeta(m => ({...m, pendingGroupLeaves: [...m.pendingGroupLeaves, {gid: chat.groupId as string, dissolve: false}]}));
      flushDeletes();
    },
    [updateChats, updateMeta, flushDeletes],
  );

  // Nachrichten löschen (langes Tippen). Für alle: eigene; im Einzelchat auch fremde (21.11.); in Gruppen als Admin alle.
  // onlyMe (User 21.11.): nur bei mir weg, nichts wird verschickt
  const deleteMessages = useCallback(
    (chatId: string, ids: string[], onlyMe = false) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat || (!chat.partner && !chat.groupId) || !ids.length) {
        return;
      }
      const set = new Set(ids);
      // eigene Fotos: auch sofort aus dem Fotofach des Servers (falls noch nicht alle abgeholt haben)
      const tok = tokenRef.current;
      chat.messages.forEach(m => {
        if (tok && !onlyMe && set.has(m.id) && m.fromMe && m.photo?.id) {
          deleteBlob(tok, m.photo.id).catch(() => {});
        }
      });
      updateChats(list =>
        list.map(c => {
          if (c.id !== chatId) {
            return c;
          }
          const kept = c.messages.filter(m => !set.has(m.id));
          return kept.length ? refreshSummary({...c, messages: kept}) : {...c, messages: kept, lastMessage: 'Nachricht gelöscht'};
        }),
      );
      if (onlyMe) {
        return;
      }
      updateMeta(m => ({
        ...m,
        pendingUnsends: [...m.pendingUnsends, chat.groupId ? {gid: chat.groupId, ids} : {to: chat.partner as string, ids}],
      }));
      flushDeletes();
    },
    [updateChats, updateMeta, flushDeletes],
  );

  // Kontakt löschen = IMMER für beide (Entscheidung 02.10.; seit 06.12. nur noch über „Kontakt löschen“)
  const deleteContact = useCallback(
    (chatId: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (chat?.groupId) {
        // Gruppe für alle löschen (nur Admins – prüft auch der Server)
        updateChats(list => list.filter(c => c.id !== chatId));
        updateMeta(m => ({...m, pendingGroupLeaves: [...m.pendingGroupLeaves, {gid: chat.groupId as string, dissolve: true}]}));
        flushDeletes();
        return;
      }
      if (!chat || !chat.partner) {
        return;
      }
      updateChats(list => list.filter(c => c.id !== chatId));
      const partnerKey = keyOf(chat.partner);
      if (!chat.pending && chatsRef.current.some(c => c.partner && keyOf(c.partner) === partnerKey)) {
        // Es gibt noch den Chat im anderen Bereich → Kontakt bleibt, nur dieser Chat verschwindet für beide
        updateMeta(m => ({...m, pendingChatDels: [...m.pendingChatDels, {name: chat.partner as string, sec: areaOf(chat) === 'secret', at: Date.now()}]}));
        flushDeletes();
        return;
      }
      if (chat.pending) {
        const req = outgoing.find(o => keyOf(o.to) === keyOf(chat.partner as string));
        if (req) {
          declineRequest(req.id, false); // Anfrage zurückziehen
        }
        return;
      }
      updateMeta(m => ({...m, pendingDeletes: [...m.pendingDeletes, chat.partner as string]}));
      flushDeletes();
      (transportRef.current as Partial<E2ETransport> | null)?.forgetPeer?.(chat.partner); // Schlüssel des Chats wegwerfen
    },
    [outgoing, updateChats, updateMeta, flushDeletes, declineRequest],
  );

  // Chat löschen (06.12., User): alle Nachrichten für beide weg, der Kontakt BLEIBT. Der Chat verschwindet aus der
  // Chatliste; mit der nächsten Nachricht beginnt ein ganz neuer, leerer Chat. Gruppen + eigene Anfragen wie bisher.
  const deleteChat = useCallback(
    (chatId: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat || chat.groupId || !chat.partner || chat.pending) {
        deleteContact(chatId);
        return;
      }
      updateChats(list => list.map(c => (c.id === chatId ? emptiedChat(c) : c)));
      saveDraft(chatId, '');
      updateMeta(m => ({...m, pendingChatDels: [...m.pendingChatDels, {name: chat.partner as string, sec: areaOf(chat) === 'secret', at: Date.now()}]}));
      flushDeletes();
    },
    [updateChats, updateMeta, flushDeletes, deleteContact],
  );

  // Bestehenden Kontakt blockieren (0.57): alle Einzelchats mit ihm verschwinden für beide (beide Bereiche),
  // danach blockiert der Server ihn – seine Anfragen kommen nie mehr an. false = Server nicht erreichbar.
  const blockContact = useCallback(
    async (partner: string): Promise<boolean> => {
      const tok = tokenRef.current;
      if (!tok) {
        return false;
      }
      const k = keyOf(partner);
      const had = chatsRef.current.some(c => !c.groupId && c.partner && keyOf(c.partner) === k && !c.pending);
      updateChats(list => list.filter(c => c.groupId || !c.partner || keyOf(c.partner) !== k));
      if (had) {
        updateMeta(m => ({...m, pendingDeletes: [...m.pendingDeletes, partner]}));
        await flushDeletes().catch(() => {}); // erst die Lösch-Nachricht an ihn, dann blockieren
        (transportRef.current as Partial<E2ETransport> | null)?.forgetPeer?.(partner);
      }
      const r = await blockUser(tok, partner);
      return r.ok;
    },
    [updateChats, updateMeta, flushDeletes],
  );

  // Kill-Switch / falsche PIN: Chats weg – und zwar für beide (auch beim Gegenüber)
  const wipe = useCallback(
    (area?: Area) => {
      // Gruppen im Bereich: austreten (eigene Nachrichten verschwinden dort bei allen)
      const goneGroups = chatsRef.current.filter(c => c.groupId && (!area || areaOf(c) === area));
      if (goneGroups.length) {
        updateChats(list => list.filter(c => !goneGroups.includes(c)));
        updateMeta(m => ({
          ...m,
          pendingGroupLeaves: [...m.pendingGroupLeaves, ...goneGroups.map(c => ({gid: c.groupId as string, dissolve: false}))],
        }));
      }
      const gone = chatsRef.current.filter(c => c.partner && (!area || areaOf(c) === area));
      const stays = new Set(chatsRef.current.filter(c => c.partner && !gone.includes(c)).map(c => keyOf(c.partner as string)));
      updateChats(list => list.filter(c => !gone.includes(c)));
      const real = gone.filter(c => !c.pending);
      updateMeta(m => ({
        ...m,
        // Kontakt hat noch einen Chat im anderen Bereich → nur diesen Chat für beide löschen, sonst den ganzen Kontakt
        pendingDeletes: [...m.pendingDeletes, ...real.filter(c => !stays.has(keyOf(c.partner as string))).map(c => c.partner as string)],
        pendingChatDels: [
          ...m.pendingChatDels,
          ...real
            .filter(c => stays.has(keyOf(c.partner as string)))
            .map(c => ({name: c.partner as string, sec: areaOf(c) === 'secret', at: Date.now()})),
        ],
      }));
      gone
        .filter(c => c.pending)
        .forEach(c => {
          const req = outgoing.find(o => keyOf(o.to) === keyOf(c.partner as string));
          if (req) {
            declineRequest(req.id, false);
          }
        });
      flushDeletes();
    },
    [outgoing, updateChats, updateMeta, flushDeletes, declineRequest],
  );

  // Kill-Switch NEU (0.81, User 23.10.): „alle Nachrichten löschen, aber NICHT die Kontakte“. Einzelchats: {t:'clear'} löscht
  // den Verlauf bei beiden (ältere Apps: zusätzlich „unsend“ meiner Nachrichten). Gruppen: ich bleibe Mitglied, meine
  // Nachrichten verschwinden bei allen, bei mir ist der Verlauf leer. Kontakte, Gruppen, Spitznamen, Schlüssel bleiben.
  // area (0.81, User 23.10.): 3× falsche PIN = nur der Geheime Bereich, ebenfalls ohne Kontakte zu löschen
  const clearAllMessages = useCallback((area?: Area) => {
    const at = Date.now();
    // Geheimer Bereich zu (17.11.): Nachrichten sind nicht im Speicher → trotzdem bei allen geheimen Chats löschen
    const sealed = sealedNow();
    const chats = chatsRef.current.filter(c => (c.partner || c.groupId) && !c.pending && (c.messages.length || (sealed && isSecret(c))) && (!area || areaOf(c) === area));
    if ((!area || area === 'secret') && hasSecretVault()) {
      // geheime Ablage samt Einwürfen weg – geht auch ohne PIN
      wipeSecretDb();
      savedSecRef.current = new Map();
      secMissingRef.current = [];
      dropRef.current = new Map();
      dropDoneRef.current = [];
    }
    const tok = tokenRef.current;
    const unsends: Meta['pendingUnsends'] = [];
    const ctl: Meta['pendingCtl'] = [];
    for (const c of chats) {
      const mine = c.messages.filter(m => m.fromMe && m.kind !== 'info').map(m => m.id);
      c.messages.forEach(m => {
        if (tok && m.fromMe && m.photo?.id) {
          deleteBlob(tok, m.photo.id).catch(() => {}); // eigene Fotos auch aus dem Fotofach
        }
      });
      for (let i = 0; i < mine.length; i += 500) {
        const ids = mine.slice(i, i + 500);
        unsends.push(c.groupId ? {gid: c.groupId, ids} : {to: c.partner as string, ids});
      }
      if (c.partner) {
        ctl.push({to: c.partner, payload: seal({t: 'clear', sec: areaOf(c) === 'secret', at, why: area ? 'pin' : 'kill'})});
      }
    }
    const ids = new Set(chats.map(c => c.id));
    updateChats(list => list.map(c => (ids.has(c.id) ? {...c, messages: [], unread: 0, lastMessage: CLEARED} : c)));
    updateMeta(m => ({...m, pendingUnsends: [...m.pendingUnsends, ...unsends], pendingCtl: [...m.pendingCtl, ...ctl]}));
    flushDeletes();
  }, [updateChats, updateMeta, flushDeletes]);

  // SOS-Notruf (26.10., User): an die Notfall-Kontakte, mit Standort (falls ermittelt). Chat: der offene, sonst der geheime.
  const sosTargets = (names: string[]) =>
    names
      .map(n => chatsRef.current.find(c => c.id === chatIdOf(n, 'open') && !c.pending) ?? chatsRef.current.find(c => c.id === chatIdOf(n, 'secret') && !c.pending))
      .filter((c): c is Chat => !!c);
  const sendSosTo = useCallback(
    (targets: Chat[], text: string, sos: Message['sos']) => {
      const ts = Date.now();
      const ids = new Map(targets.map(c => [c.id, rid()]));
      updateChats(list =>
        list.map(c =>
          ids.has(c.id)
            ? refreshSummary({...c, messages: [...c.messages, {id: ids.get(c.id) as string, text, fromMe: true, time: clock(ts), ts, kind: 'text', status: 'sending', sos}]})
            : c,
        ),
      );
      flushOutbox();
    },
    [updateChats, flushOutbox],
  );
  const setSosContacts = useCallback((names: string[]) => updateMeta(m => ({...m, sosContacts: [...new Set(names.map(keyOf))]})), [updateMeta]);
  const sendSos = useCallback(
    (fix: {lat: number; lon: number; acc: number} | null, myName: string, mapUrl: string | null) => {
      const targets = sosTargets(metaRef.current.sosContacts ?? []);
      if (!targets.length) {
        return 0;
      }
      // Text für ältere App-Versionen (und Vorschau): Notruf + Kartenlink
      const text = `🆘 NOTFALL – ${myName} braucht Hilfe.` + (mapUrl ? ` Standort: ${mapUrl}` : ' (Standort nicht verfügbar)');
      sendSosTo(targets, text, fix ? {lat: fix.lat, lon: fix.lon, ...(fix.acc > 0 ? {acc: fix.acc} : {})} : {});
      updateMeta(m => ({...m, sosActive: {at: Date.now(), to: targets.map(c => c.partner as string)}}));
      return targets.length;
    },
    [sendSosTo, updateMeta],  
  );
  const endSos = useCallback(
    (myName: string) => {
      const active = metaRef.current.sosActive;
      if (active) {
        sendSosTo(sosTargets(active.to), `✓ Entwarnung – ${myName} ist in Sicherheit.`, {end: true});
      }
      updateMeta(m => ({...m, sosActive: null}));
    },
    [sendSosTo, updateMeta],  
  );

  // Laufenden Einzelchat für beide in den Geheimen Bereich verschieben (26.10., Tester – einseitig, der andere muss nicht zustimmen)
  const moveChatToSecret = useCallback(
    (chatId: string) => {
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (!chat?.partner || chat.groupId || areaOf(chat) !== 'open' || chat.pending) {
        return;
      }
      const at = Date.now();
      updateChats(list => applyMove(list, chat.partner as string, at, '', rid()));
      sendCtl(chat, seal({t: 'move', at}));
    },
    [updateChats, sendCtl],
  );

  // Abmelden: alles auf DIESEM Handy vergessen (beim Gegenüber bleibt der Chat)
  const clearLocal = useCallback(async () => {
    readyRef.current = false;
    chatsRef.current = [];
    metaRef.current = EMPTY_META;
    groupsRef.current = {};
    savedRef.current = new Map();
    missingRef.current = [];
    saveBlocked.current = false;
    secStoreRef.current = null;
    savedSecRef.current = new Map();
    secMissingRef.current = [];
    secBrokenRef.current = false;
    dropRef.current = new Map();
    dropDoneRef.current = [];
    wipeSecretDb();
    setChatsState([]);
    setIncoming([]);
    setOutgoing([]);
    await Promise.all([
      Keychain.resetGenericPassword({service: storeName('server')}).catch(() => {}),
      Keychain.resetGenericPassword({service: storeName('fake')}).catch(() => {}),
      clearChats().catch(() => {}),
      removeSecretVault().catch(() => {}),
      resetFake(),
      clearMlsStore(),
      clearPeerStates(),
      media.wipe(),
    ]);
  }, []);

  // Benachrichtigung kam, App liegt im Hintergrund (0.53): Nachrichten gleich abholen, entschlüsseln und ablegen,
  // damit sie beim Öffnen schon im Chat stehen. Erst bestätigen (ack), wenn gespeichert ist.
  const bgBusy = useRef(false);
  const fetchInBackground = useCallback(async () => {
    const t = transportRef.current;
    if (!t || modeRef.current !== 'server' || !readyRef.current || bgBusy.current) {
      return;
    }
    bgBusy.current = true;
    try {
      for (let round = 0; round < 3; round++) {
        const r = await t.poll(null, 0);
        if (!r.ok || !r.data.messages.length) {
          return;
        }
        handleEnvelopes(r.data.messages);
        await new Promise<void>(res => setTimeout(res, 800)); // gebündeltes Speichern abwarten
        await saveChain.current;
        await t.ack(r.data.messages.map(x => x.id));
      }
    } finally {
      bgBusy.current = false;
    }
  }, [handleEnvelopes]);
  useEffect(() => {
    setBackgroundFetch(fetchInBackground);
    return () => setBackgroundFetch(null);
  }, [fetchInBackground]);

  const setActiveChat = useCallback(
    (chatId: string | null) => {
      activeRef.current = chatId;
      if (!chatId) {
        return;
      }
      const chat = chatsRef.current.find(c => c.id === chatId);
      if (chat && chat.unread) {
        updateChats(list => list.map(c => (c.id === chatId ? {...c, unread: 0} : c)));
      }
      if (chat) {
        sendReceipt(chat);
      }
    },
    [updateChats, sendReceipt],
  );
  markActiveReadRef.current = setActiveChat;

  // Verschlüsselung (0.18): Ist der Einzelchat mit X Ende-zu-Ende-verschlüsselt? + Fingerabdruck für die Sicherheitsnummer
  const e2eStatus = useCallback(async (partner: string) => {
    const t = transportRef.current as Partial<E2ETransport> | null;
    return t?.hasSession ? t.hasSession(partner) : false;
  }, []);
  const e2eFingerprint = useCallback(async (partner: string) => {
    const t = transportRef.current as Partial<E2ETransport> | null;
    return t?.fingerprint ? t.fingerprint(partner) : null;
  }, []);

  // ---------- Vertrauen (0.19): Prüf-Link, Verifizierung, Warnung bei Schlüsselwechsel
  const e2eT = () => transportRef.current as Partial<E2ETransport> | null;

  // grünes Schild (verified) / orange Warnung (warning) der Chats mit diesem Kontakt aus dem Schlüssel-Speicher übernehmen
  const syncTrust = useCallback(async (peer: string) => {
    const t = e2eT();
    if (!t?.trust) {
      return;
    }
    const tr = await t.trust(peer);
    const k = keyOf(peer);
    const differs = (c: Chat) => !!c.partner && keyOf(c.partner) === k && (!!c.verified !== tr.verified || !!c.warning !== tr.changed);
    if (chatsRef.current.some(differs)) {
      updateChats(list => list.map(c => (differs(c) ? {...c, verified: tr.verified, warning: tr.changed} : c)));
    }
  }, [updateChats]);
  syncTrustRef.current = syncTrust;

  // Das Gegenüber hat meinen Prüf-Link geöffnet und bestätigt denselben Code → bei mir auch grün.
  // 0.131: nur mit der Zufallszahl aus MEINEM Link (oder während mein QR-Code gerade zu sehen ist) – sonst könnte
  // jemand, der sich in die Verbindung gemogelt hat, das Schild selbst grün machen.
  const onVerifyMsg = useCallback(async (from: string, code: string, n?: string) => {
    const t = e2eT();
    const shown = await t?.fingerprint?.(from); // vor dem Vergleich: genau dieser Schlüssel bekommt den Haken
    if (!t?.checkCode || !t.setVerified || !shown || (await t.checkCode(from)) !== code) {
      return;
    }
    const k = keyOf(from);
    const fresh = (metaRef.current.checkNonces?.[k] ?? []).filter(x => Date.now() - x.at < NONCE_DAYS * 864e5);
    const byLink = !!n && fresh.some(x => x.n === n);
    // 0.157 (Prüfung 25.12.): QR nur noch mit der Zufallszahl aus meinem QR-Code – vorher reichte ein offenes Fenster,
    // und wer sich in die Verbindung gemogelt hatte, konnte das Schild grün machen, sobald ich die Seite öffne
    const qr = qrShownRef.current[k];
    const byQr = !!n && !!qr && qr.n === n && Date.now() - qr.at < 5 * 60e3;
    if (!byLink && !byQr) {
      return;
    }
    if (byLink) {
      updateMeta(m => ({...m, checkNonces: {...m.checkNonces, [k]: fresh.filter(x => x.n !== n)}}));
    }
    await t.setVerified(from, true, shown.theirs);
    await syncTrust(from);
  }, [syncTrust, updateMeta]);
  onVerifyMsgRef.current = onVerifyMsg;
  // Sicherheitsnummer-Seite zeigt gerade meinen QR-Code für diesen Kontakt (nur im Arbeitsspeicher). Gibt die
  // Zufallszahl zurück, die in den QR-Code kommt; bleibt gleich, solange die Seite offen ist.
  const noteQrShown = useCallback((partner: string): string => {
    const k = keyOf(partner);
    const old = qrShownRef.current[k];
    const n = old && Date.now() - old.at < 5 * 60e3 ? old.n : randHex(8);
    qrShownRef.current[k] = {n, at: Date.now()};
    return n;
  }, []);

  // Prüf-Link zum Verschicken (null = noch nicht verschlüsselt)
  const checkLink = useCallback(async (partner: string) => {
    const code = await e2eT()?.checkCode?.(partner);
    if (!code) {
      return null;
    }
    const n = randHex(8);
    const k = keyOf(partner);
    updateMeta(m => {
      const keep = (m.checkNonces?.[k] ?? []).filter(x => Date.now() - x.at < NONCE_DAYS * 864e5).slice(-4);
      return {...m, checkNonces: {...m.checkNonces, [k]: [...keep, {n, at: Date.now()}]}};
    });
    return `https://thalixcrypt.de/p/${ownerRef.current}/${code}#${n}`; // 0.84: normaler Link statt thalixcrypt://; 0.160: n hinter # – das schickt der Browser nicht an den Server
  }, [updateMeta]);

  // Codes stimmen: bei mir grün + dem anderen Bescheid geben (verschlüsselt) → bei ihm wird das Schild auch grün
  const confirmVerified = useCallback(async (partner: string, code: string, n?: string): Promise<boolean> => {
    const ok = (await e2eT()?.setVerified?.(partner, true)) !== false;
    await syncTrust(partner);
    if (!ok) {
      return false; // Haken ließ sich nicht setzen → nicht „stimmt überein“ melden (21.10.)
    }
    const payload = seal({t: 'verify', code, ...(n ? {n} : {})});
    const r = await (transportRef.current as Transport).send(partner, rid(), payload);
    if (!r.ok) {
      updateMeta(m => ({...m, pendingCtl: [...m.pendingCtl, {to: partner, payload}]}));
    }
    logSent([{to: partner, payload}]); // nach neuen Schlüsseln beim anderen noch einmal schicken (28.10.)
    return true;
  }, [syncTrust, updateMeta, logSent]);

  // Prüf-Link vom Gegenüber geöffnet / eingefügt
  const applyCheck = useCallback(async (text: string): Promise<{result: CheckResult; partner?: string}> => {
    const p = parseCheckLink(text);
    if (!p) {
      return {result: 'error'};
    }
    if (keyOf(p.from) === keyOf(ownerRef.current)) {
      return {result: 'own'};
    }
    const chat = chatsRef.current.find(c => c.partner && keyOf(c.partner) === keyOf(p.from));
    if (!chat) {
      return {result: 'unknown', partner: p.from};
    }
    const partner = chat.partner as string;
    const t = e2eT();
    const mine = t?.checkCode ? await t.checkCode(partner) : null;
    if (!mine || !t?.setVerified) {
      return {result: 'nokeys', partner};
    }
    if (mine !== p.code) {
      return {result: 'mismatch', partner};
    }
    return (await confirmVerified(partner, mine, p.n)) ? {result: 'ok', partner} : {result: 'nokeys', partner};
  }, [confirmVerified]);

  // Sicherheitsnummer-QR-Code des Gegenübers gescannt (0.21)
  const verifyQr = useCallback(async (partner: string, text: string): Promise<CheckResult> => {
    const m = /^(?:orbicrypt|thalixcrypt):sn:1:([0-9a-f]{48})(?::([0-9a-f]{8,32}))?$/i.exec(text.trim());
    if (!m) {
      return 'error';
    }
    const t = e2eT();
    const mine = t?.checkCode ? await t.checkCode(partner) : null;
    if (!mine) {
      return 'nokeys';
    }
    if (mine !== m[1].toLowerCase()) {
      return 'mismatch';
    }
    return (await confirmVerified(partner, mine, m[2]?.toLowerCase())) ? 'ok' : 'nokeys';
  }, [confirmVerified]);

  // Sicherheitsnummer verglichen → von Hand als verifiziert markieren / aufheben
  const setVerified = useCallback(async (partner: string, on: boolean) => {
    const ok = (await e2eT()?.setVerified?.(partner, on)) ?? false;
    await syncTrust(partner);
    return ok;
  }, [syncTrust]);
  // Warnung "Schlüssel geändert" ausblenden, ohne zu prüfen
  const ackChanged = useCallback(async (partner: string) => {
    await e2eT()?.ackChanged?.(partner);
    await syncTrust(partner);
  }, [syncTrust]);
  // Notizen (0.24): Empfänger anmelden + Steuer-Nachricht an einen Kontakt (geht nur verschlüsselt raus;
  // ohne Netz wartet sie in pendingCtl und geht später)
  const setNoteHandler = useCallback(
    (fn: (from: string, c: {t: 'note'; n: unknown} | {t: 'note-del'; id: string}) => void, onRekey: (peer: string) => void) => {
      noteHandlerRef.current = fn;
      rekeyHandlerRef.current = onRekey;
    },
    [],
  );
  const sendNoteCtl = useCallback(async (to: string, c: {t: 'note'; n: unknown} | {t: 'note-del'; id: string}) => {
    const t = transportRef.current;
    const payload = seal(c);
    const r = t ? await t.send(to, rid(), payload) : {ok: false};
    if (r.ok) {
      logSent([{to, payload}]);
    } else if (!('status' in r && r.status === 409)) {
      updateMeta(m => ({...m, pendingCtl: [...m.pendingCtl, {to, payload}]}));
    }
    return r.ok;
  }, [updateMeta, logSent]);
  // Kontakte (für "Teilen mit …")
  const contacts = useMemo(
    () => [...new Map(chats.filter(c => c.partner && !c.pending).map(c => [keyOf(c.partner as string), c])).values()],
    [chats],
  );

  // Gruppe: alle anderen Mitglieder verschlüsselt erreichbar?
  const groupE2E = useCallback(async (gid: string) => {
    const t = e2eT();
    return t?.groupE2E ? t.groupE2E(gid) : false;
  }, []);

  return useMemo(() => ({
    mode,
    e2eStatus,
    e2eFingerprint,
    checkLink,
    noteQrShown,
    applyCheck,
    verifyQr,
    setNoteHandler,
    sendNoteCtl,
    contacts,
    setVerified,
    ackChanged,
    groupE2E,
    online,
    realChats: chats,
    incoming,
    outgoing,
    sendText,
    startChat,
    openWith,
    editMessage,
    reactMessage,
    forwardMessage,
    setTimer,
    sendPhoto,
    sendMedia,
    sendHomeSay,
    setPerson,
    setChatLook,
    setMyAvatar,
    setContactPic,
    people: metaRef.current.people ?? {},
    netIssue,
    chatsLoaded,
    refreshNow,
    retryMessage,
    mutes: metaRef.current.mutes ?? {},
    sosContacts: metaRef.current.sosContacts ?? [],
    sosActive: metaRef.current.sosActive ?? null,
    setSosContacts,
    sendSos,
    endSos,
    setMute,
    avatars: metaRef.current.avatars ?? {},
    gpics: metaRef.current.gpics ?? {},
    setGroupPic,
    myAvatar: metaRef.current.myAvatar ?? null,
    sendCallSignal,
    addInfo,
    setCallHandler,
    forwardPhoto,
    requestDownload,
    blockContact,
    createGroup,
    addGroupMember,
    removeGroupMember,
    makeGroupAdmin,
    leaveGroup,
    deleteMessages,
    acceptRequest,
    declineRequest,
    createInvite,
    createHomeInvite,
    inviteInfo,
    sendHome,
    acceptInvite,
    deleteChat,
    deleteContact,
    wipeReal: wipe,
    clearAllMessages,
    moveChatToSecret,
    clearLocal,
    setActiveChat,
    // metaRev: Spitznamen/Profilbilder stehen in metaRef → bei Änderung neu ausgeben
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [noteQrShown, clearAllMessages, moveChatToSecret, setSosContacts, sendSos, endSos, mode, e2eStatus, e2eFingerprint, checkLink, applyCheck, verifyQr, setNoteHandler, sendNoteCtl, contacts, setVerified, ackChanged, groupE2E, online, chats, incoming, outgoing, sendText, startChat, openWith, editMessage, reactMessage, forwardMessage, setTimer, sendPhoto, sendMedia, sendHomeSay, setPerson, setChatLook, setMyAvatar, setContactPic, setGroupPic, metaRev, forwardPhoto, requestDownload, blockContact, setMute, netIssue, chatsLoaded, refreshNow, retryMessage, sendCallSignal, addInfo, setCallHandler, createGroup, addGroupMember, removeGroupMember,
    makeGroupAdmin, leaveGroup, deleteMessages, acceptRequest, declineRequest, createInvite, createHomeInvite,
    inviteInfo, sendHome, acceptInvite, deleteChat, deleteContact, wipe, clearLocal, setActiveChat]);
}

export type Messenger = ReturnType<typeof useMessenger>;
