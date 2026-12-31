// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Geräte direkt in der App einrichten (User 23.12., Entwürfe docs/entwuerfe/geraet-koppeln.png + geraet-anmelden.png „Passt“).
// Gemeinsam für App und Add-on.
// 1) Funk-Geräte (Zigbee über ZHA) koppeln: ha-zb {r: ZbReq} App → Bot, ha-zb-st {v: ZbView} Bot → App.
//    Nachhol-Weg: Die App fragt beim Öffnen und alle paar Sekunden, solange die Seite offen ist ({a:'req'}).
// 2) Geräte mit Anmeldung (FRITZ!Box, Tapo, Pi-hole …): ha-flow {r: FlowReq} App → Bot, ha-flow-st {v: FlowView} Bot → App.
//    Das Formular kommt von Home Assistant selbst (Einrichtungs-Schritte einer Integration), die App zeichnet die Felder nach.
//    Nachhol-Weg: Die App fragt mit {a:'req'}, solange das Fenster offen ist; ein Schritt ohne Antwort zeigt „Nochmal“.
//    Passwörter gehen nur verschlüsselt an das Add-on und von dort an Home Assistant – nie ins Protokoll, nie gespeichert.

// Art eines Funk-Geräts. Bei Kontakten (opening) wählt der Nutzer Tür/Fenster/Garage, alles andere erkennt das Add-on.
export type ZbKind = 'door' | 'window' | 'garage' | 'opening' | 'motion' | 'water' | 'smoke' | 'button' | 'plug' | 'light' | 'temp' | 'other';
export const ZB_KINDS: ZbKind[] = ['door', 'window', 'garage', 'opening', 'motion', 'water', 'smoke', 'button', 'plug', 'light', 'temp', 'other'];
// Was der Nutzer bei einem Kontakt wählen darf (opening = „Sonstiges“)
export const ZB_OPENING: ZbKind[] = ['door', 'window', 'garage', 'opening'];
// test = Entität, an der die App beim Test sieht, ob es ankommt; hit = wann das Gerät zuletzt etwas gemeldet hat
// set = Name/Raum schon gespeichert; ent = Kontakt-Entität (für „Eingangstür“ der Alarmanlage)
export type ZbDev = {id: string; n: string; model: string; maker?: string; kind: ZbKind; bat?: number; area?: string; hit?: number; set?: true; ent?: string; at: number};
export type ZbArea = {id: string; n: string};
// on = Kopplung läuft (bis till); err nozha = Home Assistant hat kein Zigbee (ZHA)
// left = Sekunden, die die Kopplung noch läuft (Uhren von Handy und Home Assistant gehen nie genau gleich – deshalb keine Uhrzeit)
export type ZbView = {on: boolean; till: number; left?: number; devs: ZbDev[]; areas: ZbArea[]; err?: 'nozha'};
export type ZbReq =
  | {a: 'req' | 'start' | 'stop'}
  | {a: 'set'; id: string; n: string; area?: string; newArea?: string; k?: ZbKind};
export const ZB_PAIR_S = 180; // so lange nimmt Home Assistant neue Geräte an

const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
const DEV_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export function validZbReq(x: any): ZbReq | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  if (x.a === 'req' || x.a === 'start' || x.a === 'stop') {
    return {a: x.a};
  }
  if (x.a === 'set' && typeof x.id === 'string' && DEV_ID.test(x.id) && typeof x.n === 'string' && x.n.trim()) {
    return {
      a: 'set', id: x.id, n: x.n.trim().slice(0, 40),
      ...(typeof x.area === 'string' && DEV_ID.test(x.area) ? {area: x.area} : {}),
      ...(typeof x.newArea === 'string' && x.newArea.trim() ? {newArea: x.newArea.trim().slice(0, 30)} : {}),
      ...(ZB_OPENING.includes(x.k) ? {k: x.k} : {}),
    };
  }
  return null;
}

export function validZbView(x: any): ZbView | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  const devs: ZbDev[] = (Array.isArray(x.devs) ? x.devs : [])
    .filter((d: any) => d && typeof d.id === 'string' && DEV_ID.test(d.id))
    .slice(0, 20)
    .map((d: any) => ({
      id: d.id, n: str(d.n, 40) || str(d.model, 40) || '?', model: str(d.model, 50), kind: ZB_KINDS.includes(d.kind) ? d.kind : 'other', at: num(d.at),
      ...(typeof d.maker === 'string' ? {maker: d.maker.slice(0, 40)} : {}),
      ...(typeof d.bat === 'number' && Number.isFinite(d.bat) ? {bat: Math.max(0, Math.min(100, Math.round(d.bat)))} : {}),
      ...(typeof d.area === 'string' && DEV_ID.test(d.area) ? {area: d.area} : {}),
      ...(typeof d.hit === 'number' ? {hit: num(d.hit)} : {}),
      ...(d.set === true ? {set: true as const} : {}),
      ...(typeof d.ent === 'string' && /^binary_sensor\.[a-z0-9_]{1,80}$/.test(d.ent) ? {ent: d.ent} : {}),
    }));
  const areas: ZbArea[] = (Array.isArray(x.areas) ? x.areas : [])
    .filter((a: any) => a && typeof a.id === 'string' && DEV_ID.test(a.id) && typeof a.n === 'string')
    .slice(0, 40)
    .map((a: any) => ({id: a.id, n: a.n.slice(0, 30)}));
  return {on: x.on === true, till: num(x.till), devs, areas, ...(typeof x.left === 'number' ? {left: Math.max(0, Math.min(600, Math.round(x.left)))} : {}), ...(x.err === 'nozha' ? {err: 'nozha' as const} : {})};
}

// Art aus den Entitäten eines neuen Geräts (Geräte-Register von Home Assistant). ent = Kontakt-Entität für die Alarmanlage.
type RegEnt = {entity_id: string; device_class?: string | null; original_device_class?: string | null};
export function zbKindOf(ents: RegEnt[]): {kind: ZbKind; ent?: string} {
  const dc = (e: RegEnt) => e.device_class || e.original_device_class || '';
  const bin = ents.filter(e => e.entity_id.startsWith('binary_sensor.'));
  const open = bin.find(e => ['door', 'window', 'garage_door', 'opening'].includes(dc(e)));
  if (open) {
    const c = dc(open);
    return {kind: c === 'garage_door' ? 'garage' : c === 'door' || c === 'window' ? c : 'opening', ent: open.entity_id};
  }
  const pick = (cls: string[]) => bin.find(e => cls.includes(dc(e)));
  if (pick(['motion', 'occupancy', 'presence'])) {
    return {kind: 'motion', ent: pick(['motion', 'occupancy', 'presence'])!.entity_id};
  }
  if (pick(['moisture'])) {
    return {kind: 'water', ent: pick(['moisture'])!.entity_id};
  }
  if (pick(['smoke', 'gas', 'carbon_monoxide'])) {
    return {kind: 'smoke', ent: pick(['smoke', 'gas', 'carbon_monoxide'])!.entity_id};
  }
  if (ents.some(e => e.entity_id.startsWith('light.'))) {
    return {kind: 'light'};
  }
  if (ents.some(e => e.entity_id.startsWith('switch.'))) {
    return {kind: 'plug'};
  }
  if (ents.some(e => e.entity_id.startsWith('sensor.') && ['temperature', 'humidity'].includes(dc(e)))) {
    return {kind: 'temp'};
  }
  // Knöpfe (z. B. SONOFF Orb) haben in ZHA keine Schalt-Entität, nur Batterie/Funkstärke/Firmware/„Identify“ – die Tasten kommen als zha_event
  const extra = ents.filter(e => !(e.entity_id.startsWith('update.') || e.entity_id.startsWith('button.') || ['battery', 'signal_strength', 'voltage'].includes(dc(e)) || /_(rssi|lqi|battery)/.test(e.entity_id)));
  if (ents.some(e => e.entity_id.startsWith('event.')) || (ents.length > 0 && extra.length === 0)) {
    return {kind: 'button'};
  }
  return {kind: 'other'};
}
// Home Assistant speichert die gewählte Art als device_class der Kontakt-Entität
export const ZB_DEVICE_CLASS: Partial<Record<ZbKind, string>> = {door: 'door', window: 'window', garage: 'garage_door', opening: 'opening'};

// ---------- Geräte mit Anmeldung
// t: str = Text, pw = Passwort (verdeckt), num = Zahl, bool = Schalter, sel = Auswahl. sec = Feld liegt in einem Abschnitt
// (Home Assistant erwartet es dann verschachtelt). l = Beschriftung (übersetzt von Home Assistant), d = Hilfetext darunter.
export type FlowField = {n: string; l: string; t: 'str' | 'pw' | 'num' | 'bool' | 'sel'; req?: true; def?: string | number | boolean; opts?: {v: string; l: string}[]; sec?: string; d?: string};
// Ein Schritt der Einrichtung. done: ok = fertig eingebunden (m = Name), abort = abgebrochen (m = Grund).
// ext = geht nur in Home Assistant (Hersteller-Anmeldung) → App öffnet den Link; Add-on meldet „ok“, sobald das Gerät da ist.
// busy = Add-on wartet gerade auf Home Assistant. menu = Auswahl statt Formular (fields hat dann ein sel-Feld „next_step_id“).
// q = Zähler der Schritte: die App wartet nach dem Abschicken, bis q größer ist (statt Uhrzeiten zu vergleichen)
export type FlowView = {key: string; q?: number; title: string; step?: string; desc?: string; fields: FlowField[]; err?: string; busy?: true; menu?: true; done?: 'ok' | 'abort'; m?: string; ext?: string; img?: string; d?: string; new?: {id: string; n: string}[]; at: number};
// d = Integration (für passende Schritte beim Sprung), new = neue Geräte nach dem Einrichten (für „Name & Raum“, Punkt 6)
export type FlowVal = string | number | boolean;
export type FlowReq = {a: 'start' | 'req' | 'stop'; key: string; l?: 'de' | 'en' | 'uk'} | {a: 'step'; key: string; data: Record<string, FlowVal>; l?: 'de' | 'en' | 'uk'};

const KEY = /^[a-zA-Z0-9:._-]{1,80}$/;
const FIELD = /^[a-zA-Z0-9_]{1,60}$/;
const lang = (x: any) => (x === 'de' || x === 'en' || x === 'uk' ? {l: x as 'de' | 'en' | 'uk'} : {});

export function validFlowReq(x: any): FlowReq | null {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !KEY.test(x.key)) {
    return null;
  }
  if (x.a === 'start' || x.a === 'req' || x.a === 'stop') {
    return {a: x.a, key: x.key, ...lang(x.l)};
  }
  if (x.a === 'step' && x.data && typeof x.data === 'object') {
    const data: Record<string, FlowVal> = {};
    for (const [k, v] of Object.entries(x.data).slice(0, 30)) {
      const ok = /^([a-zA-Z0-9_]{1,60}\.)?[a-zA-Z0-9_]{1,60}$/.test(k);
      if (ok && (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) {
        data[k] = typeof v === 'string' ? v.slice(0, 500) : v;
      }
    }
    return {a: 'step', key: x.key, data, ...lang(x.l)};
  }
  return null;
}

export function validFlowView(x: any): FlowView | null {
  if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !KEY.test(x.key)) {
    return null;
  }
  const fields: FlowField[] = (Array.isArray(x.fields) ? x.fields : [])
    .filter((f: any) => f && typeof f.n === 'string' && FIELD.test(f.n) && ['str', 'pw', 'num', 'bool', 'sel'].includes(f.t))
    .slice(0, 20)
    .map((f: any) => ({
      n: f.n, l: str(f.l, 80) || f.n, t: f.t,
      ...(f.req === true ? {req: true as const} : {}),
      ...(['string', 'number', 'boolean'].includes(typeof f.def) && f.t !== 'pw' ? {def: typeof f.def === 'string' ? f.def.slice(0, 200) : f.def} : {}),
      ...(Array.isArray(f.opts) ? {opts: f.opts.filter((o: any) => o && typeof o.v === 'string').slice(0, 50).map((o: any) => ({v: o.v.slice(0, 100), l: str(o.l, 80) || o.v.slice(0, 80)}))} : {}),
      ...(typeof f.sec === 'string' && FIELD.test(f.sec) ? {sec: f.sec} : {}),
      ...(typeof f.d === 'string' ? {d: f.d.slice(0, 300)} : {}),
    }));
  // nur kleine eingebettete Bilder (QR-Codes von Herstellern), keine Adressen
  const img = typeof x.img === 'string' && /^data:image\/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(x.img) && x.img.length < 60000 ? x.img : undefined;
  return {
    key: x.key, title: str(x.title, 60) || '?', fields, at: num(x.at), q: Math.max(0, Math.round(num(x.q))),
    ...(typeof x.step === 'string' ? {step: x.step.slice(0, 60)} : {}),
    ...(typeof x.desc === 'string' ? {desc: x.desc.slice(0, 1200)} : {}),
    ...(typeof x.err === 'string' ? {err: x.err.slice(0, 300)} : {}),
    ...(x.busy === true ? {busy: true as const} : {}),
    ...(x.menu === true ? {menu: true as const} : {}),
    ...(x.done === 'ok' || x.done === 'abort' ? {done: x.done} : {}),
    ...(typeof x.m === 'string' ? {m: x.m.slice(0, 300)} : {}),
    ...(typeof x.ext === 'string' && /^https:\/\/my\.home-assistant\.io\/redirect\/[a-z_]+\/\?domain=[a-z0-9_]{1,60}$/.test(x.ext) ? {ext: x.ext} : {}),
    ...(img ? {img} : {}),
    ...(typeof x.d === 'string' && /^[a-z0-9_]{1,60}$/.test(x.d) ? {d: x.d} : {}),
    ...(Array.isArray(x.new) ? {new: x.new.filter((e: any) => e && typeof e.id === 'string' && /^[a-z_]{2,30}\.[a-z0-9_]{1,80}$/.test(e.id)).slice(0, 30).map((e: any) => ({id: e.id, n: str(e.n, 60) || e.id}))} : {}),
  };
}

// Formular-Beschreibung von Home Assistant (voluptuous_serialize bzw. Selektoren) → Felder für die App.
// null = mindestens ein Feld kann die App nicht zeigen (Datei, Karte …) → Einrichtung in Home Assistant (ext).
// tr: Übersetzung (Schlüssel z. B. „data.host“ oder „sections.advanced.data.port“ relativ zum Schritt)
type Schema = {name: string; type?: string; required?: boolean; default?: unknown; options?: unknown; selector?: any; schema?: Schema[]; description?: {suggested_value?: unknown}};
export function flowFields(schema: Schema[], tr: (k: string) => string | undefined, sec?: string): FlowField[] | null {
  const out: FlowField[] = [];
  for (const s of schema || []) {
    if (!s || typeof s.name !== 'string' || !FIELD.test(s.name)) {
      return null;
    }
    if (s.type === 'expandable' && Array.isArray(s.schema)) {
      const inner = flowFields(s.schema, k => tr(`sections.${s.name}.${k}`), s.name);
      if (!inner) {
        return null;
      }
      out.push(...inner);
      continue;
    }
    if (s.type === 'constant') {
      continue;
    }
    const l = tr(`data.${s.name}`) || s.name.replace(/_/g, ' ');
    const d = tr(`data_description.${s.name}`);
    const suggested = s.description?.suggested_value;
    const dv = s.default !== undefined ? s.default : suggested;
    const def = typeof dv === 'string' || typeof dv === 'number' || typeof dv === 'boolean' ? dv : undefined;
    const pwName = /password|passwort|api_key|token|secret/i.test(s.name);
    const f = (t: FlowField['t'], extra: Partial<FlowField> = {}): FlowField => ({
      n: s.name, l, t, ...(s.required ? {req: true as const} : {}), ...(def !== undefined && t !== 'pw' ? {def} : {}), ...(sec ? {sec} : {}), ...(d ? {d} : {}), ...extra,
    });
    const sel = s.selector && typeof s.selector === 'object' ? Object.keys(s.selector)[0] : '';
    const opt = (list: unknown): FlowField['opts'] | null => {
      const arr = Array.isArray(list) ? list : list && typeof list === 'object' ? Object.entries(list as object).map(([v, lab]) => ({value: v, label: lab})) : null;
      if (!arr) {
        return null;
      }
      return arr.slice(0, 50).map((o: any) => (Array.isArray(o) ? {v: String(o[0]), l: String(o[1])} : typeof o === 'object' ? {v: String(o.value), l: String(o.label ?? o.value)} : {v: String(o), l: String(o)}));
    };
    if (sel === 'text' || (!sel && s.type === 'string')) {
      out.push(f(pwName || s.selector?.text?.type === 'password' ? 'pw' : 'str'));
    } else if (sel === 'number' || (!sel && (s.type === 'integer' || s.type === 'float'))) {
      out.push(f('num'));
    } else if (sel === 'boolean' || (!sel && s.type === 'boolean')) {
      out.push(f('bool'));
    } else if ((sel === 'select' && !s.selector.select?.multiple) || (!sel && s.type === 'select')) {
      const o = opt(sel ? s.selector.select?.options : s.options);
      if (!o) {
        return null;
      }
      out.push(f('sel', {opts: o.map(x => ({...x, l: tr(`options.${x.v}`) || x.l}))}));
    } else {
      return null; // Datei, Standort, mehrfach-Auswahl … → in Home Assistant einrichten
    }
  }
  return out;
}

// Eingaben der App wieder in die Form bringen, die Home Assistant erwartet (Abschnitte verschachtelt)
export function flowData(fields: FlowField[], data: Record<string, FlowVal>): Record<string, unknown> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    const k = f.sec ? `${f.sec}.${f.n}` : f.n;
    let v = data[k];
    if (v === undefined || v === '') {
      continue;
    }
    if (f.t === 'num' && typeof v === 'string') {
      v = Number(v.replace(',', '.'));
      if (!Number.isFinite(v)) {
        continue;
      }
    }
    if (f.sec) {
      out[f.sec] = {...(out[f.sec] ?? {}), [f.n]: v};
    } else {
      out[f.n] = v;
    }
  }
  return out;
}

// Platzhalter {name} im Hilfetext ersetzen, Markdown grob entfernen (die App zeigt reinen Text)
export function flowText(s: string | undefined, ph: Record<string, unknown> | undefined): string | undefined {
  if (!s) {
    return undefined;
  }
  const r = s
    .replace(/\{(\w+)\}/g, (m, k) => (ph && ph[k] !== undefined && !String(ph[k]).startsWith('data:') ? String(ph[k]) : m))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return r || undefined;
}
