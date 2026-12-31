// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Bereich „Home Assistant“ im Zuhause (User 11.12., Entwurf docs/entwuerfe/zuhause-ha-bereich.png „Passt“, gebaut 21.12.):
// alle offenen Updates aus Home Assistant (update.*), sortiert nach Wichtigkeit; jedes lässt sich mit „Sicherung vorher“
// jetzt oder zu einer Uhrzeit einplanen. Den Zeitplan führt das Zuhause-Add-on aus (läuft auch, wenn alle Handys aus sind).
// Gemeinsam für App und Add-on. Nachrichten: ha-upd-req (App fragt bei jedem Öffnen = Nachhol-Weg), ha-upd (Stand),
// ha-upd-set (einplanen/abbrechen; App schickt erneut, solange der Stand die Änderung nicht zeigt, max. 3×).

// sec = Home Assistant meldet eine Sicherheitslücke · core = Home Assistant, Betriebssystem, Supervisor · addon · dev = Geräte
export type UpdCat = 'sec' | 'core' | 'addon' | 'dev';
export const UPD_ORDER: UpdCat[] = ['sec', 'core', 'addon', 'dev'];
// inst = Home Assistant kann es selbst installieren (sonst Anleitung); run = läuft gerade; help = eigene Anleitung (Pi-hole)
// bat = Gerät mit Batterie (schläft, Update nur „jetzt“ mit Tastendruck, User 23.12.); pct = Fortschritt in % während des Updates
export type UpdItem = {id: string; n: string; iv: string; lv: string; c: UpdCat; inst: boolean; run?: boolean; help?: 'pihole'; bat?: true; pct?: number};
// Geplantes Update: at = Zeitpunkt (ms), bk = Sicherung vorher, by = wer es eingeplant hat, run = läuft gerade
export type UpdPlan = {id: string; n: string; lv: string; at: number; bk: boolean; by: string; run?: boolean};
// Ergebnis eines Updates (die letzten 10)
// bat = Gerät hat geschlafen (App zeigt „Nochmal“)
export type UpdRes = {id: string; n: string; to: string; ok: boolean; at: number; m?: string; bat?: true};
// wake = Add-on wartet auf einen Tastendruck am Batterie-Gerät: bis wann, wievielter Versuch
export type UpdWake = {id: string; n: string; till: number; k: number};
// Punkt 6 (24.12., Entwurf docs/entwuerfe/ha-spruenge.png): Meldungen von Home Assistant selbst (Reparatur-Hinweise) und Geräte, die die App noch nicht zeigt
export type UpdIssue = {id: string; d: string; n: string; s: 'crit' | 'err' | 'warn'};
export type UpdUns = {id: string; n: string; k: string};
export type UpdView = {at: number; items: UpdItem[]; plans: UpdPlan[]; last: UpdRes[]; wake?: UpdWake; iss?: UpdIssue[]; uns?: UpdUns[]};
export const UPD_WAKE_MS = 5 * 60e3; // so lange versucht das Add-on, das schlafende Gerät zu erreichen
export const UPD_WAKE_EVERY = 15e3;
// App → Add-on: at 0 = jetzt; del = Planung abbrechen
export type UpdSet = {id: string; at: number; bk: boolean; del?: true};

export const UPD_MAX_AHEAD = 14 * 864e5; // höchstens 14 Tage im Voraus
export const UPD_NIGHT = {h: 3, m: 30}; // „Heute Nacht“

const ID = /^update\.[a-z0-9_]{1,100}$/;
const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

export function validUpdSet(x: any): UpdSet | null {
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !ID.test(x.id) || typeof x.at !== 'number' || !Number.isFinite(x.at) || x.at < 0) {
    return null;
  }
  return {id: x.id, at: Math.round(x.at), bk: x.bk !== false, ...(x.del === true ? {del: true as const} : {})};
}

export function validUpdView(x: any): UpdView | null {
  if (!x || typeof x !== 'object' || !Array.isArray(x.items)) {
    return null;
  }
  const items: UpdItem[] = x.items
    .filter((i: any) => i && typeof i.id === 'string' && ID.test(i.id))
    .slice(0, 80)
    .map((i: any) => ({
      id: i.id,
      n: str(i.n, 60) || i.id,
      iv: str(i.iv, 40),
      lv: str(i.lv, 40),
      c: UPD_ORDER.includes(i.c) ? i.c : 'dev',
      inst: i.inst === true,
      ...(i.run === true ? {run: true} : {}),
      ...(i.help === 'pihole' ? {help: 'pihole' as const} : {}),
      ...(i.bat === true ? {bat: true as const} : {}),
      ...(typeof i.pct === 'number' && Number.isFinite(i.pct) ? {pct: Math.max(0, Math.min(100, Math.round(i.pct)))} : {}),
    }));
  const plans: UpdPlan[] = (Array.isArray(x.plans) ? x.plans : [])
    .filter((p: any) => p && typeof p.id === 'string' && ID.test(p.id))
    .slice(0, 80)
    .map((p: any) => ({id: p.id, n: str(p.n, 60) || p.id, lv: str(p.lv, 40), at: num(p.at), bk: p.bk !== false, by: str(p.by, 40), ...(p.run === true ? {run: true} : {})}));
  const last: UpdRes[] = (Array.isArray(x.last) ? x.last : [])
    .filter((r: any) => r && typeof r.id === 'string' && ID.test(r.id))
    .slice(0, 10)
    .map((r: any) => ({id: r.id, n: str(r.n, 60) || r.id, to: str(r.to, 40), ok: r.ok === true, at: num(r.at), ...(typeof r.m === 'string' ? {m: r.m.slice(0, 200)} : {}), ...(r.bat === true ? {bat: true as const} : {})}));
  const w = x.wake;
  const wake: UpdWake | null = w && typeof w.id === 'string' && ID.test(w.id) ? {id: w.id, n: str(w.n, 60) || w.id, till: num(w.till), k: Math.max(1, Math.round(num(w.k)))} : null;
  const iss: UpdIssue[] = (Array.isArray(x.iss) ? x.iss : [])
    .filter((i: any) => i && typeof i.id === 'string' && typeof i.d === 'string' && /^[a-z0-9_]{1,60}$/.test(i.d))
    .slice(0, 30)
    .map((i: any) => ({id: i.id.slice(0, 120), d: i.d, n: str(i.n, 160) || i.id.slice(0, 120), s: i.s === 'crit' || i.s === 'err' ? i.s : 'warn'}));
  const uns: UpdUns[] = (Array.isArray(x.uns) ? x.uns : [])
    .filter((u: any) => u && typeof u.id === 'string' && /^[a-z_]{2,30}\.[a-z0-9_]{1,80}$/.test(u.id) && typeof u.k === 'string' && UNSUP_DOM.includes(u.k))
    .slice(0, 40)
    .map((u: any) => ({id: u.id, n: str(u.n, 60) || u.id, k: u.k}));
  return {at: num(x.at), items, plans, last, ...(wake ? {wake} : {}), ...(Array.isArray(x.iss) ? {iss} : {}), ...(Array.isArray(x.uns) ? {uns} : {})};
}

// ---------- Punkt 6: was die App nicht selbst kann
// Gerätearten, die die App (noch) nicht zeigt – je Gerät eine Zeile, Link in Home Assistant
export const UNSUP_DOM = ['camera', 'vacuum', 'lawn_mower', 'fan', 'humidifier', 'water_heater', 'valve'];
type St = {entity_id: string; state?: string; attributes?: {friendly_name?: string}};
type RegE = {entity_id: string; device_id?: string | null; hidden_by?: string | null; disabled_by?: string | null; entity_category?: string | null};
export function unsupList(states: St[], reg: RegE[]): UpdUns[] {
  const r = new Map(reg.map(e => [e.entity_id, e]));
  const seen = new Set<string>();
  const out: UpdUns[] = [];
  for (const s of states) {
    const k = s.entity_id.split('.')[0];
    const e = r.get(s.entity_id);
    if (!UNSUP_DOM.includes(k) || !e || e.hidden_by || e.disabled_by || e.entity_category) {
      continue;
    }
    const key = e.device_id || s.entity_id;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({id: s.entity_id, n: String(s.attributes?.friendly_name || s.entity_id).slice(0, 60), k});
  }
  return out.slice(0, 40);
}
// Reparatur-Hinweise von Home Assistant → kurze Liste; Titel aus den Übersetzungen von Home Assistant (tr = Schlüssel → Text)
type Issue = {domain?: string; issue_id?: string; severity?: string; translation_key?: string; translation_placeholders?: Record<string, unknown> | null; ignored?: boolean};
export function issueList(issues: Issue[], tr: (k: string) => string | undefined, skipAlerts = false): UpdIssue[] {
  const out: UpdIssue[] = [];
  for (const i of issues) {
    const d = String(i.domain || '');
    if (!d || !i.issue_id || i.ignored || (skipAlerts && d === 'homeassistant_alerts')) {
      continue;
    }
    let n = tr(`component.${d}.issues.${i.translation_key || i.issue_id}.title`) || '';
    for (const [k, v] of Object.entries(i.translation_placeholders || {})) {
      n = n.split('{' + k + '}').join(String(v));
    }
    out.push({id: String(i.issue_id).slice(0, 120), d, n: (n || `${d}: ${i.issue_id}`).replace(/\s+/g, ' ').trim().slice(0, 160), s: i.severity === 'critical' ? 'crit' : i.severity === 'error' ? 'err' : 'warn'});
  }
  const rank = {crit: 0, err: 1, warn: 2};
  return out.sort((a, b) => rank[a.s] - rank[b.s]).slice(0, 30);
}

// Kategorie aus Entität + Plattform (Add-on): Home Assistant selbst kommt über die Plattform „hassio“
export function updCat(id: string, platform: string | undefined, sec: boolean): UpdCat {
  if (platform === 'hassio') {
    if (/^update\.home_assistant_(core|operating_system|supervisor)_update$/.test(id)) {
      return sec && id === 'update.home_assistant_core_update' ? 'sec' : 'core';
    }
    return 'addon';
  }
  return 'dev';
}

// Reihenfolge beim Ausführen: Geräte und Add-ons zuerst, Home Assistant danach, Betriebssystem zuletzt (startet den Rechner neu)
export function updRunOrder(id: string, c: UpdCat): number {
  if (id === 'update.home_assistant_operating_system_update') {
    return 4;
  }
  if (id === 'update.home_assistant_supervisor_update') {
    return 3;
  }
  return c === 'core' || c === 'sec' ? 2 : c === 'addon' ? 1 : 0;
}

// Nächstes „Heute Nacht 3:30“ (ist es schon nach 3:30, dann morgen früh)
export function nextNight(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(UPD_NIGHT.h, UPD_NIGHT.m, 0, 0);
  if (d.getTime() <= now) {
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}

// Kennung für die Zahl am Haus (neue Version = wieder neu)
export const updKey = (i: UpdItem) => `ha:${i.id}:${i.lv}`;
