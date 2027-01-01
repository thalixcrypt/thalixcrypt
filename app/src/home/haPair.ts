// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zuhause verbinden mit geprüftem Schlüssel (31.12., Entwurf docs/entwuerfe/zuhause-schluessel.png „Passt“).
// Gemeinsam für App und Add-on. Ziel: Beim ersten Verbinden kann sich niemand dazwischensetzen, auch nicht der Server.
//
// Das Zuhause erzeugt ein Geheimnis, das der Server nie sieht:
//   k 'l' = steckt im Link hinter „#“ (128 Bit, wird vom Browser nicht an den Server geschickt)
//   k 'c' = 4 zusätzliche Zeichen am Ende des Codes zum Abtippen
//   k 'f' = Familienmitglied: 128 Bit vom Besitzer (Familien-Link bzw. Chat, siehe homeFamKey.ts)
//   k 'r' = 6 Zeichen, die Home Assistant beim späteren „Verbindung prüfen“ anzeigt
// Mit einem passwortgeschützten Schlüsseltausch (Prinzip CPace über ristretto255) beweisen sich beide Seiten, dass sie
// dasselbe Geheimnis kennen UND dieselben beiden Ausweis-Schlüssel sehen. Wer dazwischensitzt, hat andere Schlüssel und kann
// ein kurzes Geheimnis auch nicht in Ruhe durchprobieren: pro Versuch genau einmal raten, nach MAX_TRIES gibt es ein neues.
//
// Ablauf (ha-pair, alles in der Ende-zu-Ende-Verbindung):
//   App → {a:'hi'}            „ich kann prüfen“ (stellt die Verbindung her, stoppt die Übergangsregel für ältere Apps)
//   App → {a:'ask'}           bitte einen Prüf-Code in Home Assistant anzeigen (nur k 'r')      Zuhause → {a:'shown'}
//   App → {a:'y1', k, y}      Zuhause → {a:'y2', k, y, m}   m = Beweis des Zuhauses
//   App → {a:'fin', k, m}     Zuhause → {a:'ok', k}         m = Beweis der App
//   Zuhause → {a:'no', why}   abgelehnt bzw. {a:'need'} = „bitte erst prüfen“
// Nachhol-Weg: die App wiederholt ihren letzten Schritt alle paar Sekunden, das Zuhause antwortet auf Wiederholungen gleich.
import {ristretto255, ristretto255_hasher} from '@noble/curves/ed25519.js';
import {sha256, sha512} from '@noble/hashes/sha2.js';
import {hmac} from '@noble/hashes/hmac.js';
import {toHex} from '../crypto/b64';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const crypto: {getRandomValues<T extends Uint8Array>(a: T): T};

export type PairKind = 'l' | 'c' | 'r' | 'f';
export type PairMsg =
  | {a: 'hi' | 'ask' | 'shown' | 'need'}
  | {a: 'y1'; k: PairKind; y: string}
  | {a: 'y2'; k: PairKind; y: string; m: string}
  | {a: 'fin'; k: PairKind; m: string}
  | {a: 'ok'; k: PairKind}
  | {a: 'no'; k?: PairKind; why: 'many' | 'none' | 'bad'};
// home/owner = Usernamen, hk/ok = Ausweis-Schlüssel (Ed25519) von Zuhause und Besitzer, wie DIESE Seite sie sieht
export type PairCtx = {home: string; owner: string; hk: Uint8Array; ok: Uint8Array};

export const MAX_TRIES = 5;
export const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // wie der Verbinden-Code: ohne 0/O/1/I
export const cleanCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[01IO]/g, '');
export const LINK_SECRET = /^[0-9a-f]{32}$/;

const enc = (s: string) => new TextEncoder().encode(s);
const HEX64 = /^[0-9a-f]{64}$/;
const isK = (k: unknown): k is PairKind => k === 'l' || k === 'c' || k === 'r' || k === 'f';

export function validPairMsg(x: any): PairMsg | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  const hex = (v: unknown): v is string => typeof v === 'string' && HEX64.test(v);
  switch (x.a) {
    case 'hi':
    case 'ask':
    case 'shown':
    case 'need':
      return {a: x.a};
    case 'y1':
      return isK(x.k) && hex(x.y) ? {a: 'y1', k: x.k, y: x.y} : null;
    case 'y2':
      return isK(x.k) && hex(x.y) && hex(x.m) ? {a: 'y2', k: x.k, y: x.y, m: x.m} : null;
    case 'fin':
      return isK(x.k) && hex(x.m) ? {a: 'fin', k: x.k, m: x.m} : null;
    case 'ok':
      return isK(x.k) ? {a: 'ok', k: x.k} : null;
    case 'no':
      return x.why === 'many' || x.why === 'none' || x.why === 'bad' ? {a: 'no', ...(isK(x.k) ? {k: x.k} : {}), why: x.why} : null;
    default:
      return null;
  }
}

export function randomCode(n: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => CODE_ABC[b % 32]).join(''); // 256 = 8 × 32, keine Verzerrung
}
export const randomLinkSecret = () => toHex(crypto.getRandomValues(new Uint8Array(16)));

// jedes Feld mit Länge davor → keine zwei verschiedenen Eingaben ergeben denselben Text
function pack(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + 4 + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set([p.length >>> 24, (p.length >>> 16) & 255, (p.length >>> 8) & 255, p.length & 255], o);
    out.set(p, o + 4);
    o += 4 + p.length;
  }
  return out;
}
const same = (a: string, b: string) => {
  let d = a.length ^ b.length;
  for (let i = 0; i < a.length && i < b.length; i++) {
    d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return d === 0;
};

const Point = ristretto255.Point;
type Pt = InstanceType<typeof Point>;
function generator(secret: string, k: PairKind, c: PairCtx): Pt {
  const msg = pack(enc(k), enc(secret), enc(c.home.toLowerCase()), enc(c.owner.toLowerCase()), c.hk, c.ok);
  return ristretto255_hasher.hashToCurve(msg, {DST: 'thalixcrypt-pair-v1'}) as Pt;
}
function randomScalar(): bigint {
  for (;;) {
    const n = BigInt('0x' + toHex(crypto.getRandomValues(new Uint8Array(64)))) % Point.Fn.ORDER;
    if (n !== 0n) {
      return n;
    }
  }
}
// gemeinsamer Schlüssel → je ein Beweis pro Seite (null = ungültiger oder neutraler Punkt)
function proofs(x: bigint, other: string, y1: string, y2: string): {home: string; app: string} | null {
  let p: Pt;
  try {
    p = Point.fromHex(other) as Pt;
  } catch {
    return null;
  }
  if (p.equals(Point.ZERO)) {
    return null;
  }
  const isk = sha512(pack(enc('thalixcrypt-pair-key'), p.multiply(x).toBytes(), enc(y1), enc(y2)));
  return {home: toHex(hmac(sha256, isk, enc('home'))), app: toHex(hmac(sha256, isk, enc('app')))};
}

// ---------- App
export function appProver(k: PairKind, secret: string, c: PairCtx) {
  const x = randomScalar();
  const y1 = generator(secret, k, c).multiply(x).toHex();
  return {
    first: {a: 'y1', k, y: y1} as PairMsg,
    // Antwort des Zuhauses prüfen: Beweis stimmt → eigener Beweis zum Verschicken, sonst null
    check(m: Extract<PairMsg, {a: 'y2'}>): PairMsg | null {
      const p = m.k === k ? proofs(x, m.y, y1, m.y) : null;
      return p && same(p.home, m.m) ? {a: 'fin', k, m: p.app} : null;
    },
  };
}

// ---------- Zuhause: ein Prüfer je Nutzer. secret(k) = aktuelles Geheimnis oder null
export function homeProver(secret: (k: PairKind) => string | null) {
  const runs = new Map<PairKind, {y1: string; answer: PairMsg; want: string; key: Uint8Array}>();
  const proven = new Map<PairKind, Uint8Array>(); // Schlüssel des Besitzers, der die Prüfung bestanden hat
  const tries = new Map<PairKind, number>();
  const done = new Map<PairKind, string>(); // zuletzt angenommener Beweis → Wiederholung bekommt wieder „ok“
  return {
    y1(m: Extract<PairMsg, {a: 'y1'}>, c: PairCtx): PairMsg {
      const old = runs.get(m.k);
      if (old && old.y1 === m.y) {
        return old.answer; // Wiederholung der App
      }
      const s = secret(m.k);
      if (!s) {
        return {a: 'no', k: m.k, why: 'none'};
      }
      const n = (tries.get(m.k) ?? 0) + 1;
      tries.set(m.k, n);
      // nur kurze Geheimnisse lassen sich raten; bei 128 Bit würde die Grenze nur ehrliche Neustarts der App aussperren
      if (n > MAX_TRIES && m.k !== 'l' && m.k !== 'f') {
        return {a: 'no', k: m.k, why: 'many'};
      }
      const x = randomScalar();
      const y2 = generator(s, m.k, c).multiply(x).toHex();
      const p = proofs(x, m.y, m.y, y2);
      if (!p) {
        return {a: 'no', k: m.k, why: 'bad'};
      }
      const answer: PairMsg = {a: 'y2', k: m.k, y: y2, m: p.home};
      runs.set(m.k, {y1: m.y, answer, want: p.app, key: c.ok});
      return answer;
    },
    fin(m: Extract<PairMsg, {a: 'fin'}>): PairMsg {
      if (done.get(m.k) === m.m) {
        return {a: 'ok', k: m.k};
      }
      const r = runs.get(m.k);
      if (!r || !same(r.want, m.m)) {
        return {a: 'no', k: m.k, why: r ? 'bad' : 'none'};
      }
      runs.delete(m.k);
      tries.delete(m.k);
      done.set(m.k, m.m);
      proven.set(m.k, r.key);
      return {a: 'ok', k: m.k};
    },
    // genau dieser Schlüssel darf danach als geprüft gelten (nicht „der gerade aktuelle“)
    provenKey: (k: PairKind) => proven.get(k),
    tries: (k: PairKind) => tries.get(k) ?? 0,
    reset(k: PairKind) {
      runs.delete(k);
      tries.delete(k);
    },
  };
}
