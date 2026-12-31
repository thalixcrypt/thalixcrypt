// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zeitpläne und Tasten-Regeln (User 24.12., Entwurf docs/entwuerfe/regeln.png „Passt so“). Gemeinsam für App und Add-on.
// Das Add-on macht aus jeder Regel eine echte Automation in Home Assistant („thalixcrypt: …“) – läuft dann auch ohne Internet und ohne Handy.
// ha-auto {r: AutoReq} App → Bot, ha-auto-st {v: AutoView} Bot → App (nicht gespeichert).
// Nachhol-Weg: Die App fragt beim Öffnen und alle paar Sekunden mit {a:'req'}, solange eine Regel-Seite offen ist;
// eine Änderung schickt sie erneut, bis der Stand sie zeigt (u = Änderungszeit der App), höchstens 3×.

// Zeitpunkt: feste Uhrzeit oder Sonnenauf-/-untergang mit Versatz in Minuten
export type AutoTime = {k: 't'; t: string} | {k: 'set' | 'rise'; o: number};
// d = Wochentage 0 = Montag … 6 = Sonntag; off fehlt = nur einschalten; away = nur wenn niemand zu Hause ist (Urlaubs-Licht)
export type Sched = {id: string; ent: string; n: string; d: number[]; on: AutoTime; off?: AutoTime; away?: true; en: boolean; u: number};
// Was eine Taste tut: Gerät umschalten, Alarmanlage (on fehlt = umschalten), alle Lichter aus
export type BtnAct = {k: 'toggle'; ent: string; n: string} | {k: 'arm'; on?: boolean} | {k: 'alloff'};
// type/sub = Auslöser von Home Assistant (z. B. remote_button_short_press / button_2)
export type BtnRule = {id: string; dev: string; dn: string; type: string; sub: string; act: BtnAct; en: boolean; u: number};
// Auslöser einer Taste, wie Home Assistant sie kennt
export type BtnTrig = {type: string; sub: string};
// learn: Anlernen läuft (left Sekunden); got = gedrücktes Gerät mit seinen Auslösern, guess = vermutlich gedrückte Taste
export type AutoLearn = {left: number; got?: {dev: string; dn: string; trig: BtnTrig[]; guess?: BtnTrig}};
// ha = Automationen, die jemand direkt in Home Assistant gebaut hat (Punkt 6, 24.12.): nur an/aus, bearbeiten bleibt in Home Assistant
export type HaAuto = {id: string; n: string; on: boolean; last?: number};
export type AutoView = {sch: Sched[]; btn: BtnRule[]; learn?: AutoLearn; err?: string; ha?: HaAuto[]; at: number};
export type AutoReq =
  | {a: 'haon'; id: string; on: boolean}
  | {a: 'req' | 'learn' | 'stop'}
  | {a: 'sch'; s: Sched}
  | {a: 'btn'; b: BtnRule}
  | {a: 'del'; id: string}
  | {a: 'en'; id: string; en: boolean};

export const AUTO_LEARN_S = 60;
export const AUTO_MAX = 40; // Regeln höchstens
const ID = /^[a-z0-9]{6,20}$/;
const ENT = /^(light|switch|input_boolean|fan)\.[a-z0-9_]{1,80}$/;
const DEV = /^[a-zA-Z0-9_-]{1,64}$/;
const TRIG = /^[a-z0-9_]{1,50}$/;
// 31.12. (Prüfung 0.158): RegExp.test wandelt Listen in Text um – darum erst prüfen, ob es wirklich Text ist
const is = (re: RegExp, x: unknown): x is string => typeof x === 'string' && re.test(x);
// Home Assistant wertet {{ … }} in Ereignis-Daten als Vorlage aus → Namen ohne { } %
const plain = (s: string) => s.replace(/[{}%]/g, '').trim();
const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');

export function validTime(x: any): AutoTime | null {
  if (x?.k === 't' && typeof x.t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.t)) {
    return {k: 't', t: x.t};
  }
  if ((x?.k === 'set' || x?.k === 'rise') && typeof x.o === 'number' && Number.isFinite(x.o) && Math.abs(x.o) <= 180) {
    return {k: x.k, o: Math.round(x.o)};
  }
  return null;
}

export function validSched(x: any): Sched | null {
  const on = validTime(x?.on);
  const d = Array.isArray(x?.d) ? [...new Set(x.d.filter((n: any) => Number.isInteger(n) && n >= 0 && n <= 6) as number[])].sort() : [];
  if (!x || !is(ID, x.id) || !is(ENT, x.ent) || !on || !d.length) {
    return null;
  }
  const off = x.off ? validTime(x.off) : null;
  return {id: x.id, ent: x.ent, n: str(x.n, 40), d, on, ...(off ? {off} : {}), ...(x.away === true ? {away: true as const} : {}), en: x.en !== false, u: typeof x.u === 'number' ? x.u : 0};
}

function validAct(x: any): BtnAct | null {
  if (x?.k === 'toggle' && is(ENT, x.ent)) {
    return {k: 'toggle', ent: x.ent, n: str(x.n, 40)};
  }
  if (x?.k === 'arm') {
    return {k: 'arm', ...(typeof x.on === 'boolean' ? {on: x.on} : {})};
  }
  if (x?.k === 'alloff') {
    return {k: 'alloff'};
  }
  return null;
}

export function validBtn(x: any): BtnRule | null {
  const act = validAct(x?.act);
  if (!x || !is(ID, x.id) || !is(DEV, x.dev) || !is(TRIG, x.type) || !is(TRIG, x.sub) || !act) {
    return null;
  }
  return {id: x.id, dev: x.dev, dn: str(x.dn, 40), type: x.type, sub: x.sub, act, en: x.en !== false, u: typeof x.u === 'number' ? x.u : 0};
}

const validTrig = (t: any): BtnTrig | null => (t && is(TRIG, t.type) && is(TRIG, t.sub) ? {type: t.type, sub: t.sub} : null);

export function validAutoReq(x: any): AutoReq | null {
  if (x?.a === 'req' || x?.a === 'learn' || x?.a === 'stop') {
    return {a: x.a};
  }
  if (x?.a === 'sch') {
    const s = validSched(x.s);
    return s ? {a: 'sch', s} : null;
  }
  if (x?.a === 'btn') {
    const b = validBtn(x.b);
    return b ? {a: 'btn', b} : null;
  }
  if (x?.a === 'haon' && typeof x.id === 'string' && /^automation\.[a-z0-9_]{1,120}$/.test(x.id)) {
    return {a: 'haon', id: x.id, on: x.on === true};
  }
  if ((x?.a === 'del' || x?.a === 'en') && typeof x.id === 'string' && ID.test(x.id)) {
    return x.a === 'del' ? {a: 'del', id: x.id} : {a: 'en', id: x.id, en: x.en === true};
  }
  return null;
}

export function validAutoView(x: any): AutoView | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  const sch = (Array.isArray(x.sch) ? x.sch : []).map(validSched).filter(Boolean).slice(0, AUTO_MAX) as Sched[];
  const btn = (Array.isArray(x.btn) ? x.btn : []).map(validBtn).filter(Boolean).slice(0, AUTO_MAX) as BtnRule[];
  let learn: AutoLearn | undefined;
  if (x.learn && typeof x.learn.left === 'number') {
    const g = x.learn.got;
    const got = g && is(DEV, g.dev) && Array.isArray(g.trig)
      ? {dev: g.dev, dn: str(g.dn, 40), trig: (g.trig.map(validTrig).filter(Boolean) as BtnTrig[]).slice(0, 40), ...(validTrig(g.guess) ? {guess: validTrig(g.guess)!} : {})}
      : undefined;
    learn = {left: Math.max(0, Math.min(600, Math.round(x.learn.left))), ...(got ? {got} : {})};
  }
  const ha: HaAuto[] = (Array.isArray(x.ha) ? x.ha : [])
    .filter((a: any) => a && typeof a.id === 'string' && /^automation\.[a-z0-9_]{1,120}$/.test(a.id))
    .slice(0, 100)
    .map((a: any) => ({id: a.id, n: str(a.n, 80) || a.id, on: a.on === true, ...(typeof a.last === 'number' && a.last > 0 ? {last: a.last} : {})}));
  return {sch, btn, ...(learn ? {learn} : {}), ...(Array.isArray(x.ha) ? {ha} : {}), ...(typeof x.err === 'string' ? {err: x.err.slice(0, 120)} : {}), at: typeof x.at === 'number' ? x.at : 0};
}

// ---------- Übersetzung in eine Automation von Home Assistant (nur im Add-on genutzt, hier zum Testen)
const WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const hms = (o: number) => {
  const a = Math.abs(o);
  return (o < 0 ? '-' : '') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0') + ':00';
};
function trigOf(t: AutoTime, id: string): any {
  return t.k === 't'
    ? {trigger: 'time', at: t.t + ':00', id}
    : {trigger: 'sun', event: t.k === 'set' ? 'sunset' : 'sunrise', ...(t.o ? {offset: hms(t.o)} : {}), id};
}
export const autoId = (id: string) => 'thalixcrypt_' + id;
export const domainOf = (ent: string) => ent.split('.')[0];

export function schedAutomation(s: Sched): any {
  const dom = domainOf(s.ent);
  const turn = (on: boolean) => ({action: (dom === 'light' || dom === 'fan' ? dom : dom === 'input_boolean' ? 'input_boolean' : 'switch') + (on ? '.turn_on' : '.turn_off'), target: {entity_id: s.ent}});
  const days = s.d.length === 7 ? [] : [{condition: 'time', weekday: s.d.map(n => WD[n])}];
  const onSteps = s.away ? [{condition: 'numeric_state', entity_id: 'zone.home', below: 1}, turn(true)] : [turn(true)];
  return {
    id: autoId(s.id),
    alias: 'thalixcrypt: ' + (s.n || s.ent) + ' – Zeitplan',
    description: 'Angelegt in der thalixcrypt-App. Änderungen bitte dort machen, sonst werden sie überschrieben.',
    triggers: [trigOf(s.on, 'on'), ...(s.off ? [trigOf(s.off, 'off')] : [])],
    conditions: days,
    actions: [{choose: [
      {conditions: [{condition: 'trigger', id: 'on'}], sequence: onSteps},
      ...(s.off ? [{conditions: [{condition: 'trigger', id: 'off'}], sequence: [turn(false)]}] : []),
    ]}],
    mode: 'single',
  };
}

// lights = Lampen und Licht-Schalter für „Alle Lichter aus“
export function btnAutomation(b: BtnRule, lights: string[] = []): any {
  const action = b.act.k === 'toggle'
    ? [{action: 'homeassistant.toggle', target: {entity_id: b.act.ent}}]
    : b.act.k === 'arm'
      ? [{event: 'thalixcrypt_arm', event_data: {by: plain(b.dn) || 'Taste', ...(typeof b.act.on === 'boolean' ? {on: b.act.on} : {})}}]
      // 25.12. (Sicherheitsprüfung): ohne bekannte Lampen NICHT homeassistant.turn_off „all“ (schaltete jedes Gerät im Haus aus), nur Lampen
      : lights.length ? [{action: 'homeassistant.turn_off', target: {entity_id: lights}}] : [{action: 'light.turn_off', target: {entity_id: 'all'}}];
  return {
    id: autoId(b.id),
    alias: 'thalixcrypt: ' + (b.dn || 'Taste') + ' – ' + btnLabel({type: b.type, sub: b.sub}),
    description: 'Angelegt in der thalixcrypt-App. Änderungen bitte dort machen, sonst werden sie überschrieben.',
    triggers: [{trigger: 'device', domain: 'zha', device_id: b.dev, type: b.type, subtype: b.sub}],
    conditions: [],
    actions: action,
    mode: 'single',
  };
}

// „Taste 2 · kurz“ (deutsch; die App übersetzt die Teile selbst)
const PRESS: Record<string, string> = {
  remote_button_short_press: 'kurz', remote_button_double_press: 'doppelt', remote_button_triple_press: 'dreifach',
  remote_button_long_press: 'lang', remote_button_long_release: 'lang losgelassen', remote_button_quadruple_press: '4×',
};
export function btnParts(t: BtnTrig): {btn: string; n?: number; press: string} {
  const m = t.sub.match(/^button_?(\d+)$/);
  const press = PRESS[t.type] ?? t.type.replace(/^remote_button_/, '').replace(/_/g, ' ');
  return m ? {btn: 'Taste', n: Number(m[1]), press} : {btn: t.sub.replace(/_/g, ' '), press};
}
export function btnLabel(t: BtnTrig): string {
  const p = btnParts(t);
  return (p.n ? p.btn + ' ' + p.n : p.btn) + ' · ' + p.press;
}

// Welche Taste wurde vermutlich gedrückt? Aus dem zha_event (command, endpoint_id, args) und den Auslösern des Geräts.
export function guessTrig(ev: {command?: string; endpoint_id?: number; args?: any}, trig: BtnTrig[]): BtnTrig | undefined {
  const c = String(ev.command || '').toLowerCase();
  const kind = /double/.test(c) ? 'double' : /triple/.test(c) ? 'triple' : /long|hold/.test(c) ? 'long' : /single|toggle|short|press|click/.test(c) ? 'short' : '';
  const num = String(c.match(/button_?(\d)/)?.[1] ?? ev.endpoint_id ?? '');
  const hits = trig.filter(t => (!kind || t.type === 'remote_button_' + kind + '_press') && (!num || t.sub === 'button_' + num || t.sub === 'button' + num));
  return hits.length === 1 ? hits[0] : undefined;
}

// Automationen aus Home Assistant für die App: ohne unsere eigenen (thalixcrypt_…), sortiert nach Name
export function haAutos(states: {entity_id: string; state?: string; attributes?: {id?: string; friendly_name?: string; last_triggered?: string | null}}[]): HaAuto[] {
  return states
    .filter(s => /^automation\.[a-z0-9_]{1,120}$/.test(s.entity_id) && !String(s.attributes?.id || '').startsWith('thalixcrypt_') && s.state !== 'unavailable')
    .map(s => {
      const last = Date.parse(String(s.attributes?.last_triggered || ''));
      return {id: s.entity_id, n: String(s.attributes?.friendly_name || s.entity_id).slice(0, 80), on: s.state === 'on', ...(last > 0 ? {last} : {})};
    })
    .sort((a, b) => a.n.localeCompare(b.n))
    .slice(0, 100);
}
