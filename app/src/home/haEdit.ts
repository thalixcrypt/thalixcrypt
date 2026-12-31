// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Namen, Räume und „neu verbinden“ direkt in der App (User 24.12., Entwurf docs/entwuerfe/namen-raeume.png „Passt“).
// Gemeinsam für App und Add-on. ha-edit {r: EditReq} App → Bot, ha-edit-st {v: EditView} Bot → App (nicht gespeichert).
// Ändern darf nur der Verwalter; lesen (Raum-Reihenfolge) die ganze Familie.
// Nachhol-Weg: Die App fragt beim Öffnen von Zuhause und alle paar Sekunden, solange Räume/Name-Fenster offen sind ({a:'req'});
// eine Änderung schickt sie erneut, bis der Stand sie zeigt (höchstens 3×).

// c = Anzahl Geräte in der App
export type EditRoom = {id: string; n: string; c: number};
// Gerät antwortet nicht: id = Entität in der App, src = Anbindung in Home Assistant, re = Home Assistant will neues Passwort
// (dann startet die App die Anmeldung mit dem Schlüssel „re:<entry>“ wie bei „Gerät hinzufügen“)
export type DownItem = {id: string; n: string; since: number; src: string; entry?: string; re?: true};
// fix = Ergebnis von „Neu verbinden“ (busy = läuft noch)
export type EditFix = {id: string; n?: string; st: 'busy' | 'ok' | 'down'; at: number};
// rooms in der gewählten Reihenfolge; mute = Geräte, die nicht gemeldet werden; noroom = Geräte ohne Raum
export type EditView = {rooms: EditRoom[]; down: DownItem[]; mute: string[]; noroom: {id: string; n: string}[]; fix?: EditFix; err?: string; nozha?: true; out?: string; outs?: {id: string; n: string; t?: number}[]; at: number};
// out = Wahl für den Außenfühler, outs = Thermometer zur Auswahl
// nozha = kein Zigbee in Home Assistant (Punkt 6: „Gerät hinzufügen“ sagt, dass ein Stick fehlt)
export type EditReq =
  | {a: 'req'}
  | {a: 'name'; id: string; n: string; area?: string; newArea?: string; mute?: boolean}
  | {a: 'room'; op: 'add'; n: string}
  | {a: 'room'; op: 'ren'; id: string; n: string}
  | {a: 'room'; op: 'del'; id: string}
  | {a: 'order'; ids: string[]}
  | {a: 'fix'; id: string}
  | {a: 'mute'; ids: string[]; on: boolean}
  | {a: 'out'; id: string}; // Außenfühler (24.12.): 'auto' | 'none' | Temperatur-Entität

export const DOWN_MS = 30 * 60e3; // so lange still, bis die App meldet
const ENT = /^[a-z_]{2,30}\.[a-z0-9_]{1,80}$/;
const AREA = /^[a-zA-Z0-9_-]{1,64}$/;
const str = (x: unknown, n: number) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

export function validEditReq(x: any): EditReq | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  if (x.a === 'req') {
    return {a: 'req'};
  }
  if (x.a === 'name' && typeof x.id === 'string' && ENT.test(x.id) && str(x.n, 40)) {
    return {
      a: 'name', id: x.id, n: str(x.n, 40),
      ...(typeof x.area === 'string' && AREA.test(x.area) ? {area: x.area} : {}),
      ...(str(x.newArea, 30) ? {newArea: str(x.newArea, 30)} : {}),
      ...(typeof x.mute === 'boolean' ? {mute: x.mute} : {}),
    };
  }
  if (x.a === 'room') {
    if (x.op === 'add' && str(x.n, 30)) {
      return {a: 'room', op: 'add', n: str(x.n, 30)};
    }
    if (x.op === 'ren' && typeof x.id === 'string' && AREA.test(x.id) && str(x.n, 30)) {
      return {a: 'room', op: 'ren', id: x.id, n: str(x.n, 30)};
    }
    if (x.op === 'del' && typeof x.id === 'string' && AREA.test(x.id)) {
      return {a: 'room', op: 'del', id: x.id};
    }
    return null;
  }
  if (x.a === 'order' && Array.isArray(x.ids)) {
    return {a: 'order', ids: x.ids.filter((i: any) => typeof i === 'string' && AREA.test(i)).slice(0, 60)};
  }
  if (x.a === 'fix' && typeof x.id === 'string' && ENT.test(x.id)) {
    return {a: 'fix', id: x.id};
  }
  if (x.a === 'out' && typeof x.id === 'string' && (x.id === 'auto' || x.id === 'none' || ENT.test(x.id))) {
    return {a: 'out', id: x.id};
  }
  if (x.a === 'mute' && Array.isArray(x.ids) && typeof x.on === 'boolean') {
    return {a: 'mute', ids: x.ids.filter((i: any) => typeof i === 'string' && ENT.test(i)).slice(0, 60), on: x.on};
  }
  return null;
}

export function validEditView(x: any): EditView | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  const rooms: EditRoom[] = (Array.isArray(x.rooms) ? x.rooms : [])
    .filter((r: any) => r && typeof r.id === 'string' && AREA.test(r.id) && typeof r.n === 'string')
    .slice(0, 60)
    .map((r: any) => ({id: r.id, n: str(r.n, 30), c: Math.max(0, Math.round(num(r.c)))}));
  const down: DownItem[] = (Array.isArray(x.down) ? x.down : [])
    .filter((d: any) => d && typeof d.id === 'string' && ENT.test(d.id))
    .slice(0, 30)
    .map((d: any) => ({
      id: d.id, n: str(d.n, 40) || d.id, since: num(d.since), src: str(d.src, 40),
      ...(typeof d.entry === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(d.entry) ? {entry: d.entry} : {}),
      ...(d.re === true ? {re: true as const} : {}),
    }));
  const ents = (a: any) => (Array.isArray(a) ? a.filter((i: any) => typeof i === 'string' && ENT.test(i)).slice(0, 100) : []);
  const noroom = (Array.isArray(x.noroom) ? x.noroom : [])
    .filter((d: any) => d && typeof d.id === 'string' && ENT.test(d.id))
    .slice(0, 60)
    .map((d: any) => ({id: d.id, n: str(d.n, 40) || d.id}));
  const f = x.fix;
  const fix = f && typeof f.id === 'string' && ENT.test(f.id) && ['busy', 'ok', 'down'].includes(f.st) ? {id: f.id, st: f.st, at: num(f.at), ...(str(f.n, 40) ? {n: str(f.n, 40)} : {})} : undefined;
  return {rooms, down, mute: ents(x.mute), noroom, at: num(x.at), ...(fix ? {fix} : {}), ...(typeof x.err === 'string' ? {err: x.err.slice(0, 200)} : {}), ...(x.nozha === true ? {nozha: true as const} : {}),
    ...(typeof x.out === 'string' && (x.out === 'auto' || x.out === 'none' || ENT.test(x.out)) ? {out: x.out} : {}),
    ...(Array.isArray(x.outs) ? {outs: x.outs.filter((o: any) => o && typeof o.id === 'string' && ENT.test(o.id)).slice(0, 40).map((o: any) => ({id: o.id, n: str(o.n, 40) || o.id, ...(typeof o.t === 'number' && Number.isFinite(o.t) ? {t: o.t} : {})}))} : {}),
  };
}

// Raum-Reihenfolge: gemerkte Reihenfolge zuerst, neue Räume alphabetisch dahinter
export function orderRooms<T extends {id: string; n: string}>(list: T[], order: string[]): T[] {
  const pos = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? 1e6 : i;
  };
  return [...list].sort((a, b) => pos(a.id) - pos(b.id) || a.n.localeCompare(b.n));
}

// Welche Geräte gelten als „antwortet nicht“: Entität seit mindestens DOWN_MS unavailable, je Gerät nur eine Zeile.
type St = {entity_id: string; state: string; last_changed?: string; attributes?: {friendly_name?: string}};
type Ent = {entity_id: string; device_id?: string | null; config_entry_id?: string | null};
export function findDown(shown: {id: string; n: string}[], states: Map<string, St>, ents: Ent[], now: number): {id: string; n: string; since: number; entry?: string; dev?: string}[] {
  const reg = new Map(ents.map(e => [e.entity_id, e]));
  const seen = new Set<string>();
  const out: {id: string; n: string; since: number; entry?: string; dev?: string}[] = [];
  for (const i of shown) {
    const s = states.get(i.id);
    if (!s || s.state !== 'unavailable') {
      continue;
    }
    const since = Date.parse(s.last_changed || '') || now;
    if (now - since < DOWN_MS) {
      continue;
    }
    const e = reg.get(i.id);
    const key = e?.device_id || i.id;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({id: i.id, n: i.n, since, ...(e?.config_entry_id ? {entry: e.config_entry_id} : {}), ...(e?.device_id ? {dev: e.device_id} : {})});
  }
  return out.sort((a, b) => a.since - b.since);
}

// Geräte, die die App zeigen würde, wenn sie antworten (ausgefallene stehen nicht im Stand der App)
const DOWN_DOM = new Set(['media_player', 'switch', 'light', 'climate', 'cover', 'lock', 'fan']);
const DOWN_BIN = new Set(['door', 'window', 'garage_door', 'opening', 'motion', 'occupancy', 'presence', 'moisture', 'smoke', 'gas', 'carbon_monoxide']);
type RegE = Ent & {hidden_by?: string | null; disabled_by?: string | null; entity_category?: string | null; device_class?: string | null; original_device_class?: string | null};
export function downCandidates(states: Map<string, St & {attributes?: {friendly_name?: string; device_class?: string}}>, ents: RegE[]): {id: string; n: string}[] {
  const reg = new Map(ents.map(e => [e.entity_id, e]));
  const out: {id: string; n: string}[] = [];
  for (const s of states.values()) {
    const e = reg.get(s.entity_id);
    if (!e || e.hidden_by || e.disabled_by || e.entity_category) {
      continue;
    }
    const dom = s.entity_id.split('.')[0];
    const dc = e.device_class || e.original_device_class || s.attributes?.device_class || '';
    if (DOWN_DOM.has(dom) || (dom === 'binary_sensor' && DOWN_BIN.has(dc))) {
      out.push({id: s.entity_id, n: String(s.attributes?.friendly_name || s.entity_id).slice(0, 40)});
    }
  }
  return out;
}
