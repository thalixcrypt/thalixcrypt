// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Durchsage nach Hause (23.11., User: Entwurf docs/entwuerfe/zuhause-durchsage.png „passt“) – gemeinsam für App und Add-on.
// Unterwegs eine Sprachnachricht aufnehmen (max. 30 s), sie läuft zu Hause mit Gong über die Internetradios –
// 3-mal hintereinander (5 s Pause nach jeder Runde), bis jemand bestätigt: Standby am Radio, Ereignis „thalixcrypt_heard“ (z. B. Orb-Taste 2)
// oder eine Nachricht eines Familienmitglieds an den Rufer (merkt die App des Rufers und schickt ha-say-stop mit by).
//
// Ablauf: App verschlüsselt die Aufnahme wie ein Foto (sealPhoto), lädt sie ins Fotofach (nur für den Bot, 1 Std.) und
// schickt ha-say {id, b, k}. Der Bot holt sie ab, spielt sie und meldet jeden Schritt mit ha-say-st.
// Nachhol-Weg: App fragt mit ha-say-req bei jedem Öffnen der Zuhause-Seite und alle 15 s, solange eine Durchsage läuft;
// ha-say ohne Antwort schickt die App nach 20 s erneut (der Bot erkennt die Kennung wieder).

export const SAY_MAX_MS = 30_000;
export const SAY_ROUNDS = 3;
// Pause zwischen zwei Runden, gerechnet ab dem ENDE der Durchsage (23.11., User: kurze Nachricht = nicht erst die
// volle Minute warten) – kurz, damit am Radio noch Standby gedrückt werden kann
export const SAY_PAUSE_MS = 5_000;

// off = spielt nicht mit (in „Radios verwalten“ abgeschaltet), sb = steht gerade auf Standby (24.11.)
export type SayRadio = {id: string; n: string; off?: boolean; sb?: boolean};
// run = läuft, heard = bestätigt, none = niemand hat reagiert, stop = vom Rufer gestoppt, err = ging nicht
export type SayState = 'run' | 'heard' | 'none' | 'stop' | 'err';
// how: radio = Standby am Radio, orb = Knopf in Home Assistant, msg = Nachricht an den Rufer
export type SayStatus = {id: string; st: SayState; round: number; of: number; next?: number; at: number; radios: string[]; by?: string; how?: 'radio' | 'orb' | 'msg'; err?: string; who?: string[]};
export type SayView = {radios: SayRadio[]; s?: SayStatus};
export type SayReq = {id: string; b: string; k: string; ms: number; r?: string[]};

const ID = /^[A-Za-z0-9_-]{8,40}$/;
const NAME = /^[a-z0-9_.]{3,30}$/;
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const STATES: SayState[] = ['run', 'heard', 'none', 'stop', 'err'];

export function validSayReq(x: any): SayReq | null {
  if (!x || !ID.test(String(x.id)) || !/^[A-Za-z0-9_-]{10,64}$/.test(String(x.b)) || !/^[A-Za-z0-9+/=]{40,48}$/.test(String(x.k))) {
    return null;
  }
  const ms = Number(x.ms);
  if (!isFinite(ms) || ms < 300 || ms > SAY_MAX_MS + 2000) {
    return null;
  }
  const r = Array.isArray(x.r) ? x.r.filter((v: unknown) => typeof v === 'string' && v.length <= 40).slice(0, 8) : undefined;
  return {id: x.id, b: x.b, k: x.k, ms: Math.round(ms), ...(r && r.length ? {r} : {})};
}

export function validSayView(x: any): SayView | null {
  if (!x || !Array.isArray(x.radios)) {
    return null;
  }
  const radios = x.radios
    .filter((r: any) => r && typeof r.id === 'string' && typeof r.n === 'string')
    .slice(0, 8)
    .map((r: any) => ({id: str(r.id, 40), n: str(r.n, 40), ...(r.off === true ? {off: true} : {}), ...(r.sb === true ? {sb: true} : {})}));
  const s = x.s;
  if (!s || !ID.test(String(s.id)) || !STATES.includes(s.st)) {
    return {radios};
  }
  const how = s.how === 'radio' || s.how === 'orb' || s.how === 'msg' ? s.how : undefined;
  return {
    radios,
    s: {
      id: s.id, st: s.st, round: Math.max(0, Math.min(9, Number(s.round) || 0)), of: Math.max(1, Math.min(9, Number(s.of) || SAY_ROUNDS)),
      ...(typeof s.next === 'number' ? {next: s.next} : {}), at: typeof s.at === 'number' ? s.at : 0,
      radios: Array.isArray(s.radios) ? s.radios.filter((v: unknown) => typeof v === 'string').slice(0, 8).map((v: string) => v.slice(0, 40)) : [],
      ...(typeof s.by === 'string' ? {by: s.by.slice(0, 40)} : {}), ...(how ? {how} : {}), ...(typeof s.err === 'string' ? {err: s.err.slice(0, 120)} : {}),
      ...(Array.isArray(s.who) ? {who: s.who.filter((v: unknown) => typeof v === 'string' && NAME.test(v)).slice(0, 25)} : {}),
    },
  };
}

// Nachts (22–7 Uhr) leiser (User 23.11.: „passt“ zum Vorschlag „nachts ja, aber leiser“)
export const sayVolume = (hour: number) => (hour >= 22 || hour < 7 ? 0.3 : 0.55);

// Radio verwalten (24.11.): an/aus für Durchsage + Alarm-Töne, umbenennen (Name wird im Radio gespeichert), neu suchen
export type RadioSet = {ip: string; on?: boolean; n?: string; find?: boolean};
export function validRadioSet(x: any): RadioSet | null {
  if (!x || typeof x.ip !== 'string' || !/^[0-9a-f.:]{3,40}$/i.test(x.ip)) {
    return null;
  }
  const n = typeof x.n === 'string' ? x.n.replace(/[\u0000-\u001f<>&]/g, '').trim().slice(0, 32) : '';
  return {ip: x.ip, ...(typeof x.on === 'boolean' ? {on: x.on} : {}), ...(n ? {n} : {}), ...(x.find === true ? {find: true} : {})};
}
