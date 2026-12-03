// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zuhause – Benachrichtigungen (03.11., User-Entwurf docs/entwuerfe/zuhause-meldungen.png) + Alarmanlage (zuhause-alarmknopf.png).
// Gemeinsam für App und Add-on: Pro Vorfall (k) wer die Meldung bekommt (u) und ob es ein Notfall ist (e = laut wie SOS,
// auch bei Stummschaltung, wiederholt sich alle 2 Min. bis jemand „Ich kümmere mich“ tippt, höchstens 10 Min.).
// Die Regeln liegen im Add-on (funktioniert auch, wenn alle Handys zu sind). Ändern darf sie nur der Verwalter
// (erster Eintrag in allowed_users); die anderen dürfen sich nur bei normalen Meldungen selbst an- oder abmelden.

export type RuleKind = 'alarm' | 'water' | 'smoke' | 'door_night' | 'window_open' | 'battery' | 'net' | 'pihole';
export type HaRule = {
  k: RuleKind;
  u: string[]; // Usernamen (klein)
  e: boolean; // Notfall
  from?: number; // door_night: Minuten ab Mitternacht
  till?: number;
  ids?: string[]; // door_night: welche Türen (leer = alle)
  min?: number; // window_open: nach wie vielen Minuten
};
// Was die App vom Bot bekommt
export type HaRulesView = {v: number; rules: HaRule[]; people: string[]; admin: string; has?: RuleKind[]}; // has = für diese Vorfälle gibt es passende Geräte
// Alarmanlage des Add-ons (Nachtmodus: Türen + Fenster, keine Bewegungsmelder)
export type HaArm = {on: boolean; at: number; by: string};
// Notfall-Meldung in einer Chat-Nachricht des Bots (Feld „hal“): r = Wiederholung, done = jemand kümmert sich / Fehlalarm
// k 'alarm' = Einbruch bei scharfer Alarmanlage; done.off = durch Ausschalten der Anlage erledigt (User 18.11.: „Alarm deaktiviert“/„Alarm pausiert“)
// lv 2 = Gefahr (Wasser, Rauch): orange Karte statt Vollbild, normaler Ton (19.11.); to = an wen der Notfall ging (für „Auch an: …“)
export type HomeAlarm = {id: string; n: string; at: number; r?: number; k?: 'alarm'; lv?: 2; to?: string[]; done?: {by: string; how: 'me' | 'false'; off?: boolean; keep?: boolean}};
// Meldestufen (User 17.11./19.11., Entwurf docs/entwuerfe/zuhause-meldestufen.png): 1 = Einbruch-Alarm (Vollbild, laut, auch bei
// stumm), 2 = Gefahr im Haus (orange Karte, normaler Ton), 3 = Hinweis (kein Ton, nur Zahl an der Glocke auf der Zuhause-Seite)
export type Level = 1 | 2 | 3;
// Eintrag in der Liste „Meldungen“ (Glocke): k 'arm' = Alarmanlage ein/aus durch jemand anderen
export type HomeNote = {id: string; k: RuleKind | 'arm'; lv: Level; n: string; d?: string; at: number; done?: {by: string; how: 'me' | 'false'; off?: boolean; keep?: boolean}};

export const RULE_ORDER: RuleKind[] = ['alarm', 'water', 'smoke', 'door_night', 'window_open', 'battery', 'net', 'pihole'];
export const RULE_INFO: Record<RuleKind, {icon: string; n: string; e: boolean}> = {
  alarm: {icon: '🚨', n: 'Alarmanlage ausgelöst', e: true},
  water: {icon: '💧', n: 'Wasserschaden', e: true},
  smoke: {icon: '🔥', n: 'Rauchmelder', e: true},
  door_night: {icon: '🚪', n: 'Tür nachts geöffnet', e: true},
  window_open: {icon: '🪟', n: 'Fenster lange offen', e: false},
  battery: {icon: '🔋', n: 'Batterie fast leer', e: false},
  net: {icon: '🌐', n: 'Internet weg', e: false},
  pihole: {icon: '🛡️', n: 'Pi-hole · Updates', e: false},
};

export const RULE_LEVEL: Record<RuleKind, Level> = {alarm: 1, door_night: 1, water: 2, smoke: 2, window_open: 3, battery: 3, net: 3, pihole: 3};
// Nur Hinweise, nie Notfall (User 19.11.: „Fenster länger offen darf nicht als Alarm ankommen, nur als Hinweis“)
export const HINT_ONLY: RuleKind[] = RULE_ORDER.filter(k => RULE_LEVEL[k] === 3);

const lc = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
const minOk = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 1440;

export function defaultRules(people: string[], admin: string): HaRule[] {
  return RULE_ORDER.map(k => ({
    k,
    // Technik-Meldungen (Internet, Pi-hole, Updates, Batterien) erst mal nur an den Verwalter
    u: k === 'net' || k === 'pihole' || k === 'battery' ? [admin] : [...people],
    e: RULE_INFO[k].e,
    ...(k === 'door_night' ? {from: 22 * 60, till: 6 * 60, ids: []} : {}),
    ...(k === 'window_open' ? {min: 15} : {}),
  }));
}

// Eingehende Regeln säubern: nur bekannte Arten, nur Personen aus people, jede Art genau einmal (fehlende = Standard)
export function validRules(x: unknown, people: string[], admin: string): HaRule[] {
  const list = Array.isArray(x) ? x : [];
  const def = defaultRules(people, admin);
  return def.map(d => {
    const r: any = list.find((y: any) => y && y.k === d.k);
    if (!r) {
      return d;
    }
    const u: string[] = Array.isArray(r.u) ? [...new Set((r.u as unknown[]).filter((y): y is string => typeof y === 'string').map(lc))].filter(y => people.includes(y)) : d.u;
    return {
      k: d.k,
      u,
      e: RULE_LEVEL[d.k] < 3, // seit den Meldestufen (19.11.) fest: Stufe 1+2 = Notfall, 3 = Hinweis
      ...(d.k === 'door_night' ? {from: minOk(r.from) ? r.from : d.from, till: minOk(r.till) ? r.till : d.till, ids: Array.isArray(r.ids) ? r.ids.filter((s: unknown) => typeof s === 'string').slice(0, 30).map((s: string) => s.slice(0, 100)) : []} : {}),
      ...(d.k === 'window_open' ? {min: typeof r.min === 'number' && r.min >= 1 && r.min <= 240 ? Math.round(r.min) : d.min} : {}),
    };
  });
}

// Nicht-Verwalter: von seinen Änderungen zählt nur, ob er selbst bei normalen Meldungen dabei ist
export function applyChange(old: HaRule[], next: HaRule[], who: string, admin: string): HaRule[] {
  if (who === admin) {
    return next;
  }
  return old.map(o => {
    const n = next.find(x => x.k === o.k);
    if (!n || o.e) {
      return o;
    }
    const want = n.u.includes(who);
    const u = o.u.filter(x => x !== who);
    return {...o, u: want ? [...u, who] : u};
  });
}

// Liegt die Minute m (ab Mitternacht) im Zeitraum from–till (auch über Mitternacht, z. B. 22:00–06:00)?
export function inWindow(m: number, from: number, till: number): boolean {
  return from <= till ? m >= from && m < till : m >= from || m < till;
}

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// ---------- App: was vom Bot kommt prüfen
export function validRulesView(x: any): HaRulesView | null {
  if (!x || typeof x !== 'object' || !Array.isArray(x.people) || typeof x.admin !== 'string') {
    return null;
  }
  const people = x.people.filter((s: unknown) => typeof s === 'string').slice(0, 20).map(lc);
  const admin = lc(x.admin);
  const has = Array.isArray(x.has) ? RULE_ORDER.filter(k => x.has.includes(k)) : undefined;
  return {v: typeof x.v === 'number' ? x.v : 0, rules: validRules(x.rules, people, admin), people, admin, ...(has ? {has} : {})};
}
export function validHomeAlarm(x: any): HomeAlarm | undefined {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || typeof x.n !== 'string' || typeof x.at !== 'number') {
    return undefined;
  }
  const d = x.done;
  return {
    id: x.id.slice(0, 40), n: x.n.slice(0, 80), at: x.at,
    ...(typeof x.r === 'number' && x.r > 0 && x.r < 20 ? {r: Math.round(x.r)} : {}),
    ...(x.k === 'alarm' ? {k: 'alarm' as const} : {}),
    ...(x.lv === 2 ? {lv: 2 as const} : {}),
    ...(Array.isArray(x.to) ? {to: x.to.filter((u: unknown) => typeof u === 'string').slice(0, 25).map((u: string) => lc(u).slice(0, 30))} : {}),
    // by ohne Kleinschreibung: kann auch „Orb“ sein (Taster in HA), Usernamen kommen ohnehin klein
    ...(d && typeof d.by === 'string' && (d.how === 'me' || d.how === 'false') ? {done: {by: d.by.slice(0, 30), how: d.how, ...(d.off === true ? {off: true} : {}), ...(d.keep === true ? {keep: true} : {})}} : {}),
  };
}

const NOTE_KINDS: HomeNote['k'][] = [...RULE_ORDER, 'arm'];
export function validHomeNotes(x: any): HomeNote[] | null {
  if (!Array.isArray(x)) {
    return null;
  }
  const out: HomeNote[] = [];
  for (const y of x.slice(0, 60)) {
    if (!y || typeof y.id !== 'string' || typeof y.n !== 'string' || typeof y.at !== 'number' || !NOTE_KINDS.includes(y.k) || ![1, 2, 3].includes(y.lv)) {
      continue;
    }
    const d = y.done;
    out.push({
      id: y.id.slice(0, 40), k: y.k, lv: y.lv, n: y.n.slice(0, 120), at: y.at,
      ...(typeof y.d === 'string' && y.d ? {d: y.d.slice(0, 200)} : {}),
      ...(d && typeof d.by === 'string' && (d.how === 'me' || d.how === 'false') ? {done: {by: d.by.slice(0, 30), how: d.how, ...(d.off === true ? {off: true} : {}), ...(d.keep === true ? {keep: true} : {})}} : {}),
    });
  }
  return out;
}
