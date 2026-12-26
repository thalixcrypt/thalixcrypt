// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {type MonSet, type MonView} from './haMon';
import {useSyncExternalStore} from 'react';
import {createMMKV} from 'react-native-mmkv';
import type {HaNetDev, HaState, ScanResult} from './haModel';
import type {HaRulesView, HomeAlarm, HomeNote} from './haRules';
import type {RcView} from './haRemote';
import type {FamSet, FamView} from './haFamily';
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
  rules: HaRulesView | null; rulesAt: number; rc: RcView | null; alarm: HomeAlarm | null; done: Record<string, AlarmDone>; acked: Record<string, 'me' | 'false'>;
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
  mon: MonView | null; // Überwachung intern (14.12.), nur im Speicher
  monPending: MonSet | null; // eigene Änderung, die der Bot noch nicht bestätigt hat (Nachhol-Weg)
  // Updates (01.12.): Kennungen der offenen Updates (MMKV homeUpd) und die schon auf der Netzwerk-Seite gesehenen (homeUpdSeen)
  upd: string[]; updSeen: string[];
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
// höchstens die letzten 50 Einträge behalten
const keep50 = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).slice(-50));
let home: Home = {
  bot: store.getString('homeBot') ?? null, st: null, got: 0, hidden: readHidden(), scan: null, scanAt: 0, people: readPeople(), net: null, netAt: 0,
  rules: null, rulesAt: 0, rc: null, alarm: null, done: readObj<AlarmDone>('homeAlarmDone'), acked: readObj<'me' | 'false'>('homeAlarmAck'),
  offer: null, keyChanged: null, fam: null, famPending: [], welcome: null, gone: null,
  notes: null, notesSeen: store.getNumber('homeNotesSeen') ?? 0,
  say: null, sayOut: null, err: null, mon: null, monPending: null,
  upd: readList('homeUpd'), updSeen: readList('homeUpdSeen'), warnRead: readList('homeWarnRead'),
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
    const upd = updKeys(st);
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
// 01.12. (Android-Test): nach Abmelden/Neu-Anmelden blieb das alte (gelöschte) Zuhause gemerkt → Seite zeigte nur
// „antwortet nicht“, „Verbinden“ war nicht mehr erreichbar. Vergessen beim Abmelden und wenn es kein Kontakt mehr ist.
export const homeBotAge = () => Date.now() - (store.getNumber('homeBotAt') ?? 0);
export function forgetHomeBot() {
  store.remove('homeBot');
  store.remove('homeBotAt');
  store.remove('homeExpect');
  store.remove('homeUpd');
  store.remove('homeUpdSeen');
  home = {...home, bot: null, st: null, got: 0, offer: null, fam: null, famPending: [], rules: null, rc: null, net: null, say: null, err: null, mon: null, monPending: null, notes: null, upd: [], updSeen: []};
  emit();
}
// Einladung eines Zuhauses angenommen (Kontaktanfrage von <name>_zuhause): sein erster Stand macht es zu meinem Zuhause
export function expectHome(bot: string) {
  store.set('homeExpect', bot.toLowerCase());
}
// Familie (18.11.): Liste nur vom gewählten Bot. Erledigte wartende Änderungen fallen weg.
const famDone = (f: FamView, op: FamSet) => (op.del ? !f.list.some(m => m.u === op.u) : f.list.some(m => m.u === op.u && m.r === op.r && m.st !== 'no'));
export function setHomeFam(from: string, f: FamView) {
  if (from !== home.bot) {
    return;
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
// Notfall-Nachricht vom Bot. Rückgabe: Bestätigung, die noch einmal geschickt werden soll (Wiederholung kam trotzdem an)
export function homeAlarmIn(from: string, a: HomeAlarm): 'me' | 'false' | null {
  if (from !== home.bot) {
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
