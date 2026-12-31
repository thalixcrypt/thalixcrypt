// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Überwachung intern (User 14.12., Entwurf docs/entwuerfe/zuhause-ueberwachung.png): Das Zuhause-Add-on prüft jede Minute
// Internet, WLAN (Funknetze der FRITZ!Box) und die ausgewählten Geräte im Heimnetz. Erst nach 3 Fehlversuchen hintereinander
// gilt etwas als weg → Meldung (Regel 'mon'); kommt es zurück, Entwarnung mit Dauer.
// Gemeinsam für App und Add-on. Nachrichten: ha-mon-req (App fragt bei jedem Öffnen = Nachhol-Weg), ha-mon (Stand),
// ha-mon-set (Auswahl ändern; App schickt erneut, solange der Stand die Änderung nicht zeigt, max. 3×).

export const MON_EVERY_MS = 60e3; // alle 60 s prüfen (User 14.12.)
export const MON_FAILS = 3; // so viele Fehlversuche hintereinander = weg
export const MON_SLOW_MS = 500; // Antwort langsamer als das = „langsam“ (orange); WLAN-Geräte im Stromsparmodus brauchen oft 60–350 ms

export type MonSt = 'ok' | 'slow' | 'down' | 'unk'; // unk = noch nicht geprüft bzw. ohne Adresse
// g 'wlan' = Funknetz-Teil (FRITZ!Box-WLAN oder Mesh-Würfel), sonst Gerät
// z = Funk-Gerät (Zigbee, 25.12.): keine Adresse, bat = Batterie %, seen = zuletzt gemeldet, t = letzter Messwert (Außenfühler)
export type MonDev = {id: string; n: string; ip?: string; w: boolean; g?: 'wlan'; z?: 1; bat?: number; seen?: number; t?: number; st: MonSt; ms?: number; since?: number; f?: number};
export type MonView = {
  v: number; // Fassung der Einstellungen
  at: number; // letzte Prüfung
  inet: boolean; // Internet überwachen
  wlan: boolean; // WLAN überwachen
  loud: boolean; // true = orange Karte mit Ton (Stufe 2), false = leise in der Liste (Stufe 3)
  net?: {st: MonSt; since?: number; dn?: number; up?: number; hb: string; outs: number[][]}; // hb = 48 Halbstunden 0 ok, 1 Ausfall, 2 keine Daten
  bands?: {n: string; on: boolean}[]; // Funknetze der FRITZ!Box
  devs: MonDev[]; // alle bekannten Geräte, w = überwacht
};
export type MonSet = {v: number; inet?: boolean; wlan?: boolean; loud?: boolean; w?: string[]}; // v = Fassung, auf der die Änderung beruht

const ID = /^[a-z_]+\.[a-z0-9_]{1,80}$/;
const st = (x: unknown): MonSt => (x === 'ok' || x === 'slow' || x === 'down' ? x : 'unk');
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);

export function validMonSet(x: any): MonSet | null {
  if (!x || typeof x !== 'object' || !Number.isInteger(x.v) || x.v < 0) {
    return null;
  }
  const w = Array.isArray(x.w) ? [...new Set((x.w as unknown[]).filter((y): y is string => typeof y === 'string' && ID.test(y)))].slice(0, 150) : undefined;
  return {
    v: x.v,
    ...(typeof x.inet === 'boolean' ? {inet: x.inet} : {}),
    ...(typeof x.wlan === 'boolean' ? {wlan: x.wlan} : {}),
    ...(typeof x.loud === 'boolean' ? {loud: x.loud} : {}),
    ...(w ? {w} : {}),
  };
}

export function validMonView(x: any): MonView | null {
  if (!x || typeof x !== 'object' || !Number.isInteger(x.v) || !Array.isArray(x.devs)) {
    return null;
  }
  const devs: MonDev[] = x.devs
    .filter((d: any) => d && typeof d.id === 'string' && ID.test(d.id) && typeof d.n === 'string')
    .slice(0, 150)
    .map((d: any) => ({
      id: d.id,
      n: d.n.slice(0, 40),
      ...(typeof d.ip === 'string' && /^[0-9a-f.:]{3,45}$/i.test(d.ip) ? {ip: d.ip} : {}),
      w: d.w === true,
      ...(d.g === 'wlan' ? {g: 'wlan' as const} : {}),
      ...(d.z === 1 ? {z: 1 as const} : {}),
      ...(num(d.bat) !== undefined && d.bat >= 0 && d.bat <= 100 ? {bat: Math.round(d.bat)} : {}),
      ...(num(d.seen) ? {seen: d.seen} : {}),
      ...(num(d.t) !== undefined ? {t: d.t} : {}),
      st: st(d.st),
      ...(num(d.ms) !== undefined ? {ms: Math.round(d.ms)} : {}),
      ...(num(d.since) ? {since: d.since} : {}),
      ...(num(d.f) ? {f: d.f} : {}),
    }));
  const n = x.net;
  const net =
    n && typeof n === 'object' && typeof n.hb === 'string'
      ? {
          st: st(n.st),
          ...(num(n.since) ? {since: n.since} : {}),
          ...(num(n.dn) !== undefined ? {dn: n.dn} : {}),
          ...(num(n.up) !== undefined ? {up: n.up} : {}),
          hb: n.hb.replace(/[^012]/g, '').slice(0, 48),
          outs: Array.isArray(n.outs) ? n.outs.filter((o: any) => Array.isArray(o) && o.length === 2 && o.every((y: any) => typeof y === 'number')).slice(-20) : [],
        }
      : undefined;
  const bands = Array.isArray(x.bands) ? x.bands.filter((b: any) => b && typeof b.n === 'string').slice(0, 6).map((b: any) => ({n: b.n.slice(0, 30), on: b.on === true})) : undefined;
  return {v: x.v, at: num(x.at) ?? 0, inet: x.inet !== false, wlan: x.wlan !== false, loud: x.loud !== false, ...(net ? {net} : {}), ...(bands ? {bands} : {}), devs};
}

// Eine Prüfung eines Geräts auswerten (Add-on): f = Fehlversuche hintereinander. Rückgabe change = jetzt weg bzw. wieder da
export type MonTrack = {st: MonSt; f: number; since?: number; ms?: number};
export function monStep(prev: MonTrack | undefined, ms: number | null, now: number): {t: MonTrack; change?: 'down' | 'up'; was?: number} {
  const p = prev ?? {st: 'unk', f: 0};
  if (ms === null) {
    const f = p.f + 1;
    if (f >= MON_FAILS && p.st !== 'down') {
      return {t: {st: 'down', f, since: now}, change: 'down'};
    }
    return {t: {...p, f}};
  }
  const s: MonSt = ms > MON_SLOW_MS ? 'slow' : 'ok';
  if (p.st === 'down') {
    return {t: {st: s, f: 0, since: now, ms}, change: 'up', was: p.since};
  }
  return {t: {st: s, f: 0, since: p.st === 'unk' ? now : p.since, ms}};
}

// Welche Geräte ohne eigene Auswahl überwacht werden: alles, was im Haus immer an sein sollte
export const MON_DEFAULT = /nova|tenda|pi-?hole|raspberry|raspi|kenwood|broadlink/i; // 1.23.1: „mesh“/„nas“ waren zu ungenau
export const isMesh = (n: string) => /nova|tenda|deco|orbi|eero|repeater/i.test(n);

// Dauer als kurzer Text (für Meldungen)
export function monDur(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60e3));
  return min < 120 ? `${min} ${min === 1 ? 'Minute' : 'Minuten'}` : `${Math.round(min / 60)} Stunden`;
}
