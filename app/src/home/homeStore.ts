// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {forgetProve} from './homeProve';
import {type MonSet, type MonView} from './haMon';
import {updKey, type UpdSet, type UpdView} from './haUpd';
import type {FlowView, ZbView} from './haSetup';
import type {AutoView} from './haAuto';
import type {EditView} from './haEdit';
import {useSyncExternalStore} from 'react';
import {createMMKV} from 'react-native-mmkv';
import type {HaNetDev, HaState, ScanResult} from './haModel';
import type {HaRulesView, HomeAlarm, HomeNote, RuleKind, SndRes} from './haRules';
import type {RcView} from './haRemote';
import type {FamRole, FamSet, FamView} from './haFamily';
import {keepSecret, memberSecret, ownerSteps, type FamSecs, type MySecs} from './homeFamKey';
import {randomLinkSecret} from './haPair';
import {fromOwner, linksJoined, type HomeJoin, type HomeLinks} from './homeLinks';
import type {SayReq, SayView} from './haSay';
import {setAreaShown} from '../lib/uiPrefs';

// Zuhause (01.11.): letzter Stand vom Home-Assistant-Bot – nur im Arbeitsspeicher (wird bei jedem Öffnen neu geholt).
// Gemerkt (nicht geheime Ablage) wird nur, welcher Kontakt der Bot ist.
const store = createMMKV({id: 'cipher.ui'});
// hidden (User 02.11.: „Onkyo Zone 2 … es muss die Möglichkeit des Entfernens in der App geben“): nur in dieser App ausgeblendet
// people (02.11.): Handys für „Zu Hause“ mit eigenem Kurznamen – nur in dieser App gespeichert; net = Geräteliste der FRITZ!Box
export type HomePerson = {id: string; n: string};
// rules = Benachrichtigungen (03.11., nur im Speicher, bei jedem Öffnen neu geholt); alarm = offener Notfall fürs Vollbild;
// done = erledigte Notfälle (wer kümmert sich / Fehlalarm), acked = von mir bestätigte – beides klein in MMKV gemerkt
export type AlarmDone = {by: string; how: 'me' | 'false'; off?: boolean; keep?: boolean}; // keep = „Nur Meldungen“ kümmert sich, Sirene läuft weiter (19.11.)
type Home = {
  bot: string | null; st: HaState | null; got: number; hidden: string[]; scan: ScanResult | null; scanAt: number; people: HomePerson[]; net: HaNetDev[] | null; netAt: number;
  rules: HaRulesView | null; rulesAt: number; rc: RcView | null; alarm: HomeAlarm | null; steps: 'on' | 'off' | null; stepAlarm: boolean; done: Record<string, AlarmDone>; acked: Record<string, 'me' | 'false'>;
  offer: string | null; // Kontakt, der sich als Zuhause meldet (wird erst nach eigener Auswahl der Bot)
  keyChanged: string | null; // Schlüssel dieses Kontakts hat sich geändert → Stand/Alarm werden nicht angenommen
  // Familie (18.11.): Liste vom Bot (nur Speicher), wartende Änderungen des Besitzers (bis die Liste passt), Hinweise
  fam: FamView | null; famPending: FamSet[]; welcome: string | null; gone: string | null;
  // Meldungen (19.11.): Liste vom Bot (nur Speicher, bei jedem Öffnen neu geholt), notesSeen = bis wann ich sie angesehen habe (MMKV)
  notes: HomeNote[] | null; notesSeen: number;
  // Durchsage (23.11.): Radios + Stand vom Bot (nur Speicher); sayOut = gerade verschickt, noch ohne Antwort (wird erneut geschickt)
  say: SayView | null; sayOut: SayReq | null;
  // Fehlerhinweis vom Bot (24.11.): ha = Home Assistant nicht erreichbar (bis zum nächsten Stand), cmd/deny = Befehl ging nicht (20 s)
  err: HomeErr | null;
  snd: {k: RuleKind; at: number; res?: SndRes} | null; // Probealarm (25.12.): gerade angestoßen bzw. Antwort vom Bot (nur Speicher)
  mon: MonView | null; // Überwachung intern (14.12.), nur im Speicher
  monPending: MonSet | null; // eigene Änderung, die der Bot noch nicht bestätigt hat (Nachhol-Weg)
  // Updates aus Home Assistant (21.12., Bereich „Home Assistant“): Stand nur im Speicher; updOut = eigene Planungen, die der Stand noch nicht zeigt
  updv: UpdView | null; updOut: UpdSet[];
  // Geräte einrichten (23.12.): Kopplung und Einrichtung mit Anmeldung, nur im Speicher; zbAt/flowAt = wann zuletzt gekommen
  zb: ZbView | null; zbAt: number; flow: FlowView | null; flowAt: number;
  // Zeitpläne + Tasten-Regeln (24.12.), nur im Speicher
  auto: AutoView | null; autoAt: number;
  edit: EditView | null; editAt: number;
  // Updates (01.12.): Kennungen der offenen Updates (MMKV homeUpd) und die schon auf der Netzwerk-Seite gesehenen (homeUpdSeen)
  upd: string[]; updSeen: string[];
  joins: HomeJoin[]; // über meinen Familien-Link gekommen, warten auf mein Ja (31.12., MMKV homeJoins)
  warnRead: string[]; // amtliche Warnungen, bei denen „Gelesen“ getippt wurde (06.12., MMKV homeWarnRead)
};
export type HomeErrKind = 'ha' | 'cmd' | 'deny';
export type HomeErr = {e: HomeErrKind; n?: string; m?: string; at: number};
const readHidden = (): string[] => {
  try {
    const v = JSON.parse(store.getString('homeHidden') ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
const readPeople = (): HomePerson[] => {
  try {
    const v = JSON.parse(store.getString('homePeople') ?? '[]');
    return Array.isArray(v) ? v.filter(x => x && typeof x.id === 'string' && typeof x.n === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
};
const readSteps = (): 'on' | 'off' | null => {
  const v = store.getString('homeSteps');
  return v === 'on' || v === 'off' ? v : null;
};
const readObj = <T,>(k: string): Record<string, T> => {
  try {
    const v = JSON.parse(store.getString(k) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
};
const readList = (k: string): string[] => {
  try {
    const v = JSON.parse(store.getString(k) ?? '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 10) : [];
  } catch {
    return [];
  }
};
// Updates im Zuhause (01.12., Entwurf docs/entwuerfe/zuhause-update-hinweis.png): je Gerät eine Kennung mit Version.
// Gemerkt (MMKV homeUpd), damit die Zahl am Haus auch nach dem Neustart steht; weg, sobald die Netzwerk-Seite offen war (homeUpdSeen).
export const updKeys = (st: HaState | null): string[] =>
  (st?.items ?? []).flatMap(i => (i.k === 'pihole' && i.upd ? [`ph:${(i.uv ?? []).join(',') || i.upd}`] : i.k === 'update' && i.st === 'on' ? [`fb:${i.v ?? ''}`] : []));
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
function readJson<T>(k: string, def: T): T {
  try {
    const v = JSON.parse(store.getString(k) ?? '');
    return v && Array.isArray(v) === Array.isArray(def) ? (v as T) : def;
  } catch {
    return def;
  }
}
// höchstens die letzten 50 Einträge behalten
const keep50 = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).slice(-50));
let home: Home = {
  bot: store.getString('homeBot') ?? null, st: null, got: 0, hidden: readHidden(), scan: null, scanAt: 0, people: readPeople(), net: null, netAt: 0,
  rules: null, rulesAt: 0, rc: null, alarm: null, steps: readSteps(), stepAlarm: store.getBoolean('homeStepAlarm') ?? false, done: readObj<AlarmDone>('homeAlarmDone'), acked: readObj<'me' | 'false'>('homeAlarmAck'),
  offer: null, keyChanged: null, fam: null, famPending: [], welcome: null, gone: null,
  notes: null, notesSeen: store.getNumber('homeNotesSeen') ?? 0,
  say: null, sayOut: null, err: null, snd: null, mon: null, monPending: null, updv: null, updOut: [], zb: null, zbAt: 0, flow: null, flowAt: 0, auto: null, autoAt: 0, edit: null, editAt: 0,
  upd: readList('homeUpd'), updSeen: readList('homeUpdSeen'), warnRead: readList('homeWarnRead'),
  joins: readJson<HomeJoin[]>('homeJoins', []),
};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

// Stand nur vom gewählten Bot. Meldet sich ein anderer Kontakt als Zuhause, wird er nur angeboten (Sicherheitsprüfung 18.11.:
// vorher wurde der erste Kontakt mit Stand automatisch der Bot – ein beliebiger Kontakt hätte so Befehle und das
// Alarm-Vollbild übernehmen können). Ist der alte Bot kein Kontakt mehr, wird er vergessen und neu gewählt.
export function setHomeState(from: string, st: HaState, botIsContact: (bot: string) => boolean) {
  const same = (a: string | null) => !!a && a.toLowerCase() === from.toLowerCase();
  const expect = store.getString('homeExpect');
  if (same(home.bot)) {
    const upd = home.updv ? home.upd : updKeys(st); // mit Bereich „Home Assistant“ kommen die Kennungen aus dessen Liste
    if (!sameList(upd, home.upd)) {
      store.set('homeUpd', JSON.stringify(upd));
    }
    home = {...home, st, got: Date.now(), keyChanged: same(home.keyChanged) ? null : home.keyChanged, err: home.err?.e === 'ha' ? null : home.err, upd};
  } else if (same(expect ?? null) && !(home.bot && botIsContact(home.bot))) {
    // Einladung in dieses Zuhause habe ich selbst angenommen (18.11.) → wird ohne weitere Frage mein Zuhause
    store.remove('homeExpect');
    store.set('homeBot', from);
    setAreaShown('home', true);
    home = {...home, bot: from, st, got: Date.now(), offer: null, welcome: from, gone: null, fam: null};
  } else if (home.bot && botIsContact(home.bot)) {
    if (same(expect ?? null) && home.offer !== from) {
      home = {...home, offer: from}; // schon ein anderes Zuhause → anbieten wie bisher
      emit();
    }
    return;
  } else {
    if (home.bot) {
      store.remove('homeBot');
    }
    home = {...home, bot: null, st: null, got: 0, offer: from};
  }
  emit();
}
export function setHomeBot(bot: string, welcome = false) {
  store.set('homeBot', bot);
  store.set('homeBotAt', Date.now());
  store.remove('homeExpect');
  home = {...home, bot, st: null, got: 0, offer: null, fam: null, famPending: [], gone: null, welcome: welcome ? bot : null, rules: null, rc: null, net: null};
  emit();
}
export const currentHomeBot = () => home.bot;
export const currentHomeFam = () => home.fam;
// 01.12. (Android-Test): nach Abmelden/Neu-Anmelden blieb das alte (gelöschte) Zuhause gemerkt → Seite zeigte nur
// „antwortet nicht“, „Verbinden“ war nicht mehr erreichbar. Vergessen beim Abmelden und wenn es kein Kontakt mehr ist.
export const homeBotAge = () => Date.now() - (store.getNumber('homeBotAt') ?? 0);
export function forgetHomeBot() {
  forgetProve();
  store.remove('homeBot');
  store.remove('homeBotAt');
  store.remove('homeExpect');
  store.remove('homeUpd');
  store.remove('homeUpdSeen');
  store.remove('homeLinks');
  store.remove('homeJoins');
  store.remove('homeOwner');
  store.remove('homeFamSecs');
  store.remove('homeMySecs');
  home = {...home, joins: [], bot: null, st: null, got: 0, offer: null, fam: null, famPending: [], rules: null, rc: null, net: null, say: null, err: null, mon: null, monPending: null, updv: null, updOut: [], zb: null, zbAt: 0, flow: null, flowAt: 0, auto: null, autoAt: 0, edit: null, editAt: 0, notes: null, upd: [], updSeen: []};
  emit();
}
// Einladung eines Zuhauses angenommen (Kontaktanfrage von <name>_zuhause): sein erster Stand macht es zu meinem Zuhause
export function expectHome(bot: string) {
  store.set('homeExpect', bot.toLowerCase());
}
// Familie (18.11.): Liste nur vom gewählten Bot. Erledigte wartende Änderungen fallen weg.
const famDone = (f: FamView, op: FamSet) => (op.del ? !f.list.some(m => m.u === op.u) : f.list.some(m => m.u === op.u && m.r === op.r && m.st !== 'no' && !(op.free && m.lim)));
export function setHomeFam(from: string, f: FamView) {
  if (from !== home.bot || (home.fam && f.v < home.fam.v)) {
    return; // ältere Liste kam verspätet an
  }
  home = {...home, fam: f, famPending: home.famPending.filter(op => !famDone(f, op))};
  emit();
}
// Besitzer ändert etwas: sofort in der Liste zeigen, merken bis der Bot es bestätigt (Senden macht die Seite)
export function famChange(op: FamSet) {
  home = {...home, famPending: [...home.famPending.filter(p => p.u !== op.u), op]};
  emit();
}
export const famPending = () => home.famPending;
// ---- Schlüssel der Familie (31.12.), Logik in homeFamKey.ts
const famSecs = () => readJson<FamSecs>('homeFamSecs', {});
export const famSecret = randomLinkSecret;
export function noteFamSecret(u: string, s: string, link?: boolean) {
  store.set('homeFamSecs', JSON.stringify({...famSecs(), [u]: {s, at: Date.now(), ...(link ? {link: true} : {})}}));
}
// Einladung (neu oder erneut): immer mit eigenem Geheimnis, sonst hätte die Person ohne Prüfung volle Rechte
export function famInvite(u: string, r: FamRole, linkSecret?: string): FamSet {
  const s = linkSecret ?? (home.fam?.sk ? famSecret() : undefined);
  if (s) {
    noteFamSecret(u, s, !!linkSecret);
  }
  return {u, r, ...(s ? {s} : {})};
}
// Besitzer, nach jeder Familienliste: was muss (noch einmal) an Zuhause bzw. Mitglied?
export function famKeySteps(isContact: (u: string) => boolean) {
  if (!home.fam) {
    return null;
  }
  const r = ownerSteps(home.fam, famSecs(), isContact, u => home.famPending.some(p => p.u === u), famSecret, Date.now());
  store.set('homeFamSecs', JSON.stringify(r.secs));
  return r;
}
export function famNotTold(u: string) {
  const l = famSecs();
  if (l[u]) {
    store.set('homeFamSecs', JSON.stringify({...l, [u]: {...l[u], told: 0}})); // ging nicht raus → beim nächsten Mal wieder
  }
}
// Mitglied: Geheimnis vom Besitzer (Link oder Chat) aufheben, bis mein Schlüssel beim Zuhause geprüft ist
export function noteMySecret(owner: string, s: string, link: boolean) {
  store.set('homeMySecs', JSON.stringify(keepSecret(readJson<MySecs>('homeMySecs', {}), owner, s, link, Date.now())));
}
export function mySecret(me: string) {
  const l = readJson<MySecs>('homeMySecs', {});
  const o = home.fam?.owner ?? '';
  if (l[o] && home.fam?.list.find(m => m.u === me.toLowerCase())?.chk) {
    delete l[o];
    store.set('homeMySecs', JSON.stringify(l)); // geprüft → vergessen
  }
  return memberSecret(home.fam, me, l, home.bot ?? '');
}
// ---- Familie mit einem Link (31.12.), Logik in homeLinks.ts
export function noteHomeLink(id: string, r: FamRole, s?: string) {
  store.set('homeLinks', JSON.stringify({...readJson<HomeLinks>('homeLinks', {}), [id]: {r, at: Date.now(), ...(s ? {s} : {})}}));
}
// bei jedem Abgleich der Kontakte: Ist jemand über einen meiner Familien-Links gekommen?
export function checkHomeLinks(contacts: {username: string; viaInvite?: string}[], known: (u: string) => boolean) {
  const links = readJson<HomeLinks>('homeLinks', {});
  if (!Object.keys(links).length && !home.joins.length) {
    return;
  }
  const r = linksJoined(links, home.joins, contacts, known, Date.now());
  if (r) {
    store.set('homeLinks', JSON.stringify(r.links));
    setJoins(r.joins);
  }
}
function setJoins(joins: HomeJoin[]) {
  store.set('homeJoins', JSON.stringify(joins));
  home = {...home, joins};
  emit();
}
export const dropJoin = (u: string) => setJoins(home.joins.filter(j => j.u !== u));
// Eingeladener: über den Link von owner gekommen → die Kontaktanfrage seines Zuhauses wird ohne weitere Frage angenommen
export const noteHomeOwner = (owner: string) => store.set('homeOwner', JSON.stringify({o: owner, at: Date.now()}));
const homeOwner = () => {
  const o = readJson<{o?: string; at?: number}>('homeOwner', {});
  return o.o && o.at ? {o: o.o, at: o.at} : null;
};
export const waitsForHome = () => !!homeOwner() && Date.now() - (homeOwner()?.at ?? 0) < 7 * 86400e3;
export const isExpectedHome = (bot: string) => fromOwner(bot, homeOwner(), Date.now());
export const clearHomeOwner = () => store.remove('homeOwner');
// Ich wurde aus dem Zuhause entfernt → vergessen, Hinweis zeigen
export function homeGone(from: string) {
  if (!home.bot || from.toLowerCase() !== home.bot.toLowerCase()) {
    return;
  }
  store.remove('homeBot');
  home = {...home, bot: null, st: null, got: 0, fam: null, famPending: [], rules: null, rc: null, net: null, gone: from};
  emit();
}
export function clearHomeNotice() {
  home = {...home, welcome: null, gone: null};
  emit();
}
// 02.12. (Android-Test): Zuhause neu verbunden (z. B. Add-on neu installiert = neue Schlüssel, gleicher Name) → die Warnung
// „Schlüssel geändert“ blockierte das Verbinden, es hing bei „Geräte werden geladen“. Wer gerade selbst auf „Verbinden“ getippt
// hat, nimmt den neuen Schlüssel dieses Zuhauses an – so sicher wie beim allerersten Verbinden. Nur im Speicher, 15 Minuten.
// 0.140 (Sicherheitsprüfung 03.12.): nur noch 5 Minuten und nur EIN Schlüsselwechsel – danach wieder Warnung (usePaired)
let paired: {name: string; at: number; used?: boolean} | null = null;
export function notePaired(name: string) {
  paired = {name: name.toLowerCase(), at: Date.now()};
}
export const justPaired = (from: string) => !!paired && !paired.used && paired.name === from.toLowerCase() && Date.now() - paired.at < 5 * 60000;
export function usePaired() {
  if (paired) {
    paired.used = true;
  }
}
export function setHomeKeyChanged(from: string) {
  if (home.keyChanged !== from) {
    home = {...home, keyChanged: from};
    emit();
  }
}
export function clearHomeKeyChanged(from: string) {
  if (home.keyChanged && home.keyChanged.toLowerCase() === from.toLowerCase()) {
    home = {...home, keyChanged: null};
    emit();
  }
}
export function setHomeScan(from: string, scan: ScanResult | null) {
  if (scan && from !== home.bot) {
    return;
  }
  home = {...home, scan, scanAt: Date.now()};
  emit();
}
export function setHomeHidden(id: string, hide: boolean) {
  const hidden = hide ? [...new Set([...home.hidden, id])] : home.hidden.filter(x => x !== id);
  store.set('homeHidden', JSON.stringify(hidden));
  home = {...home, hidden};
  emit();
}
export function setHomeNet(from: string, net: HaNetDev[]) {
  if (from !== home.bot) {
    return;
  }
  home = {...home, net, netAt: Date.now()};
  emit();
}
export function setHomePeople(people: HomePerson[]) {
  store.set('homePeople', JSON.stringify(people.slice(0, 12)));
  home = {...home, people: people.slice(0, 12)};
  emit();
}
export const homePeopleIds = () => home.people.map(p => p.id);
export function setHomeRules(from: string, rules: HaRulesView) {
  if (from !== home.bot) {
    return;
  }
  home = {...home, rules, rulesAt: Date.now()};
  emit();
}
// Fernbedienung (03.11.): welche Tasten gehen – nur im Speicher, bei jedem Öffnen neu geholt
export function setHomeRc(from: string, rc: RcView) {
  if (from !== home.bot) {
    return;
  }
  home = {...home, rc};
  emit();
}
// „Deine ersten Schritte“ (29.12.): null = noch nicht entschieden. Wer schon Familie im Zuhause hat, sieht die Karte nie.
export function setFirstSteps(v: 'on' | 'off') {
  if (home.steps !== v) {
    store.set('homeSteps', v);
    home = {...home, steps: v};
    emit();
  }
}
export function firstStepsView(h: Home, owner: boolean, notif: string): {notif: boolean | null; alarm: boolean; family: boolean; done: number; total: number} | null {
  if (!owner || !h.bot || !h.fam || h.steps === 'off') {
    return null;
  }
  const family = h.fam.list.some(m => m.u !== h.fam!.owner && m.st !== 'no');
  if (h.steps === null && family) {
    return null;
  }
  const n = notif === 'none' || notif === 'unknown' ? null : notif === 'ok'; // eigener Server ohne Weckruf bzw. ohne Google-Dienste: diesen Schritt gibt es nicht
  const all = [true, ...(n === null ? [] : [n]), h.stepAlarm, family];
  return {notif: n, alarm: h.stepAlarm, family, done: all.filter(Boolean).length, total: all.length};
}
// Probealarm NUR auf diesem Handy: kein Funkspruch ans Zuhause, keine Meldung an andere. Ein echter Notfall ersetzt ihn sofort.
export const DEMO_ALARM = 'demo-local';
export const DEMO_MS = 10000;
export function startAlarmDemo() {
  if (home.alarm) {
    return; // ein echter Alarm hat Vorrang
  }
  home = {...home, alarm: {id: DEMO_ALARM, n: '', at: Date.now(), k: 'alarm'}};
  emit();
}
export function endAlarmDemo() {
  store.set('homeStepAlarm', true);
  home = {...home, stepAlarm: true, alarm: home.alarm?.id === DEMO_ALARM ? null : home.alarm};
  emit();
}
// Notfall-Nachricht vom Bot. Rückgabe: Bestätigung, die noch einmal geschickt werden soll (Wiederholung kam trotzdem an)
export function homeAlarmIn(from: string, a: HomeAlarm): 'me' | 'false' | null {
  if (from !== home.bot || a.id === DEMO_ALARM) {
    return null; // nur der Zuhause-Bot darf das Vollbild öffnen
  }
  if (a.done) {
    const done = keep50({...home.done, [a.id]: a.done});
    store.set('homeAlarmDone', JSON.stringify(done));
    // keep: jemand mit „Nur Meldungen“ kümmert sich, die Sirene läuft – das Vollbild bleibt offen, damit die Familie sie stoppen kann
    const alarm = home.alarm?.id === a.id ? (a.done.keep && !home.acked[a.id] ? {...home.alarm, done: a.done} : null) : home.alarm;
    home = {...home, done, alarm};
    emit();
    return null;
  }
  if (home.done[a.id] && !home.done[a.id].keep) {
    return null;
  }
  if (a.k === 'entry' && (a.till ?? 0) < Date.now()) {
    return null; // Zeit zum Ausschalten schon vorbei – dann kommt (oder kam) der echte Alarm
  }
  if (home.acked[a.id]) {
    return home.acked[a.id];
  }
  if (Date.now() - a.at < 30 * 60e3 && home.alarm?.id !== a.id) {
    home = {...home, alarm: a}; // nur frische Notfälle (nicht beim späten Nachladen alter Nachrichten)
    emit();
  }
  return null;
}
// Ich habe auf „Ich kümmere mich“ / „Fehlalarm“ getippt (Senden macht die Seite)
export function ackHomeAlarm(id: string, how: 'me' | 'false', me: string) {
  const acked = keep50({...home.acked, [id]: how});
  const done = keep50({...home.done, [id]: home.done[id] ?? {by: me, how}});
  store.set('homeAlarmAck', JSON.stringify(acked));
  store.set('homeAlarmDone', JSON.stringify(done));
  home = {...home, acked, done, alarm: home.alarm?.id === id ? null : home.alarm};
  emit();
}
// Meldungen-Liste vom Bot (19.11.), nur vom gewählten Zuhause
export function setHomeNotes(from: string, notes: HomeNote[]) {
  if (from !== home.bot) {
    return;
  }
  home = {...home, notes: [...notes].sort((a, b) => b.at - a.at)};
  emit();
}
// Durchsage (23.11.): Stand nur vom gewählten Zuhause. Kennt der Bot meine verschickte Durchsage, ist sie angekommen.
export function setHomeSay(from: string, v: SayView) {
  if (from !== home.bot) {
    return;
  }
  home = {...home, say: v, sayOut: home.sayOut && v.s?.id === home.sayOut.id ? null : home.sayOut};
  emit();
}
// Probealarm (25.12.)
export function setHomeSndOut(k: RuleKind) {
  home = {...home, snd: {k, at: Date.now()}};
  emit();
}
export function setHomeSndRes(from: string, r: SndRes) {
  if (!home.bot || from.toLowerCase() !== home.bot.toLowerCase() || home.snd?.k !== r.k) {
    return;
  }
  home = {...home, snd: {...home.snd, res: r}};
  emit();
}
// Fehlerhinweis vom Bot (24.11.), nur vom gewählten Zuhause
export function setHomeErr(from: string, e: HomeErrKind, n?: string, m?: string) {
  if (!home.bot || from.toLowerCase() !== home.bot.toLowerCase()) {
    return;
  }
  home = {...home, err: {e, ...(n ? {n} : {}), ...(m ? {m} : {}), at: Date.now()}};
  emit();
}
export function clearHomeErr() {
  home = {...home, err: null};
  emit();
}
export function sayOutgoing(r: SayReq | null) {
  home = {...home, sayOut: r, ...(r ? {say: {radios: home.say?.radios ?? [], s: {id: r.id, st: 'run' as const, round: 0, of: 3, at: Date.now(), radios: []}}} : {})};
  emit();
}
export const sayPendingOut = () => home.sayOut;
// Nachricht/Anruf von `from` angekommen: läuft gerade meine Durchsage und gehört er zur Familie → gilt als gehört
export function sayHeardBy(from: string): {bot: string; id: string} | null {
  const s = home.say?.s;
  const u = from.toLowerCase();
  return home.bot && s && s.st === 'run' && s.who?.includes(u) && u !== home.bot.toLowerCase() ? {bot: home.bot, id: s.id} : null;
}
// Zahl am Haus und an der Netzwerk-Kugel: Updates, die ich noch nicht auf der Netzwerk-Seite gesehen habe
export const unseenUpd = (h: Home) => (h.bot ? h.upd.filter(k => !h.updSeen.includes(k)).length : 0);
export function markUpdSeen() {
  if (sameList(home.upd, home.updSeen)) {
    return;
  }
  store.set('homeUpdSeen', JSON.stringify(home.upd));
  home = {...home, updSeen: home.upd};
  emit();
}
export function markNotesSeen() {
  const at = Math.max(Date.now(), ...(home.notes ?? []).map(x => x.at));
  store.set('homeNotesSeen', at);
  home = {...home, notesSeen: at};
  emit();
}
// Amtliche Warnungen (06.12., Entwurf docs/entwuerfe/zuhause-wetterwarnung.png Bild 2): blaue Karte oben auf Zuhause,
// solange sie gilt (ohne Ende: einen Tag) und niemand „Gelesen“ getippt hat
export const activeWarns = (h: Home, now = Date.now()) => {
  const seen = new Set<string>(); // dieselbe Warnung nur einmal (ältere Add-ons legen sie nach einem Neustart evtl. doppelt an)
  return (h.notes ?? []).filter(x => {
    const key = `${x.k}|${x.n}|${x.wx?.from ?? ''}`;
    if (!x.wx || h.warnRead.includes(x.id) || seen.has(key) || !(x.wx.till ? x.wx.till > now : now - x.at < 86400e3)) {
      return false;
    }
    seen.add(key);
    return true;
  });
};
export function markWarnRead(id: string) {
  const warnRead = [...home.warnRead.filter(x => x !== id), id].slice(-10);
  store.set('homeWarnRead', JSON.stringify(warnRead));
  home = {...home, warnRead};
  emit();
}
// Zahl an der Glocke: neue Meldungen seit dem letzten Ansehen
export const unseenNotes = (h: Home) => (h.notes ?? []).filter(x => x.at > h.notesSeen).length;
export function closeHomeAlarm() {
  home = {...home, alarm: null};
  emit();
}
export function useHome(): Home {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => home,
  );
}

// Überwachung intern (14.12.): Stand nur vom gewählten Zuhause. Zeigt er meine Änderung, ist sie angekommen.
const monHas = (v: MonView, p: MonSet) =>
  (p.inet === undefined || v.inet === p.inet) && (p.wlan === undefined || v.wlan === p.wlan) && (p.loud === undefined || v.loud === p.loud) &&
  (!p.w || (p.w.every(id => v.devs.find(d => d.id === id)?.w) && v.devs.filter(d => d.w).every(d => p.w!.includes(d.id))));
let monTries = 0;
export function setHomeMon(from: string, v: MonView) {
  if (!home.bot || from.toLowerCase() !== home.bot.toLowerCase()) {
    return;
  }
  const done = !home.monPending || monHas(v, home.monPending) || monTries >= 3;
  home = {...home, mon: v, monPending: done ? null : home.monPending};
  emit();
}
// eigene Änderung merken + sofort anzeigen; gibt zurück, was geschickt werden soll
export function monChange(ch: Omit<MonSet, 'v'>): MonSet | null {
  const m = home.mon;
  if (!m) {
    return null;
  }
  const s: MonSet = {...(home.monPending ?? {}), ...ch, v: m.v};
  const w = s.w;
  home = {...home, monPending: s, mon: {...m, ...(ch.inet !== undefined ? {inet: ch.inet} : {}), ...(ch.wlan !== undefined ? {wlan: ch.wlan} : {}), ...(ch.loud !== undefined ? {loud: ch.loud} : {}), devs: w ? m.devs.map(d => ({...d, w: w.includes(d.id)})) : m.devs}};
  monTries = 0;
  emit();
  return s;
}
// noch nicht bestätigte Änderung erneut schicken (beim Öffnen und wenn ein Stand ohne sie kommt)
export function monResend(): MonSet | null {
  if (!home.monPending || monTries >= 3) {
    return null;
  }
  monTries++;
  return home.monPending;
}

// Updates – Bereich „Home Assistant“ (21.12.): Stand nur vom gewählten Zuhause. Zeigt er eine eigene Planung, ist sie angekommen.
const updHas = (v: UpdView, p: UpdSet) => {
  const pl = v.plans.find(x => x.id === p.id);
  if (p.del) {
    return !pl;
  }
  return !!pl || !v.items.some(i => i.id === p.id) || v.items.some(i => i.id === p.id && i.run) || v.last.some(r => r.id === p.id && r.at > Date.now() - 600e3);
};
let updTries = 0;
export function setHomeUpdView(from: string, v: UpdView) {
  if (!home.bot || from.toLowerCase() !== home.bot.toLowerCase()) {
    return;
  }
  const updOut = updTries >= 3 ? [] : home.updOut.filter(p => !updHas(v, p));
  const upd = v.items.map(updKey).slice(0, 10);
  if (!sameList(upd, home.upd)) {
    store.set('homeUpd', JSON.stringify(upd));
  }
  home = {...home, updv: v, updOut, upd};
  emit();
}
// eigene Planung merken + sofort anzeigen; gibt zurück, was geschickt werden soll
export function updChange(p: UpdSet, me: string): UpdSet {
  const v = home.updv;
  if (v) {
    const item = v.items.find(i => i.id === p.id);
    const plans = v.plans.filter(x => x.id !== p.id);
    if (!p.del && item) {
      plans.push({id: p.id, n: item.n, lv: item.lv, at: p.at || Date.now(), bk: p.bk, by: me, ...(p.at ? {} : {run: true})});
    }
    home = {...home, updv: {...v, plans}};
  }
  home = {...home, updOut: [...home.updOut.filter(x => x.id !== p.id), p]};
  updTries = 0;
  emit();
  return p;
}
// noch nicht bestätigte Planungen erneut schicken (beim Öffnen); „jetzt“ nicht wiederholen, wenn schon älter als 5 Min.
export function updResend(): UpdSet[] {
  if (!home.updOut.length || updTries >= 3) {
    return [];
  }
  updTries++;
  return home.updOut;
}

// Geräte einrichten (23.12.): Stand nur vom gewählten Zuhause
const fromBot = (from: string) => !!home.bot && from.toLowerCase() === home.bot.toLowerCase();
export function setHomeZb(from: string, v: ZbView) {
  if (fromBot(from)) {
    home = {...home, zb: v, zbAt: Date.now()};
    emit();
  }
}
export function setHomeFlow(from: string, v: FlowView) {
  if (fromBot(from)) {
    home = {...home, flow: v, flowAt: Date.now()};
    emit();
  }
}
export function setHomeEdit(from: string, v: EditView) {
  if (fromBot(from)) {
    home = {...home, edit: v, editAt: Date.now()};
    emit();
  }
}
export function setHomeAuto(from: string, v: AutoView) {
  if (fromBot(from)) {
    home = {...home, auto: v, autoAt: Date.now()};
    emit();
  }
}
export function clearHomeFlow() {
  home = {...home, flow: null, flowAt: 0};
  emit();
}
