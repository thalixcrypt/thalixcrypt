// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Schlüssel der Familienmitglieder prüfen (31.12., Sicherheitsprüfung 0.160): Bis dahin wies sich nur der Besitzer beim Zuhause aus.
// Ein übernommener Server hätte beim Einladen einen eigenen Schlüssel unterschieben und die Alarmanlage ausschalten können.
//
// Der Besitzer gibt jedem Mitglied ein Geheimnis, das der Server nie sieht – im Familien-Link hinter „#“, bei Einladungen aus den
// Kontakten Ende-zu-Ende im Chat (fam-sec) – und dem Zuhause dasselbe (ha-fam-set). Mitglied und Zuhause beweisen sich damit
// gegenseitig ihre Schlüssel (haPair.ts, Art 'f'). Bis dahin bekommt ein neues Mitglied nur Meldungen (lim), außer der Besitzer
// gibt es ohne Prüfung frei. Wer schon vorher dabei war, behält seine Rechte und wird still nachgeprüft.
// Nachhol-Weg: jede Familienliste des Zuhauses (ha-fam) zeigt, wer noch fehlt → hier wird entschieden, was erneut rausmuss.
import {sha256} from '@noble/hashes/sha2.js';
import {toHex} from '../crypto/b64';
import type {FamSet, FamView} from './haFamily';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};

export const FAM_SECRET = /^[0-9a-f]{32}$/;
// Kennung eines Geheimnisses (zum Vergleichen, verrät es nicht: 128 Bit Zufall)
export const secretTag = (s: string) => toHex(sha256(new TextEncoder().encode('thalixcrypt-fam:' + s))).slice(0, 12);

// beim Besitzer: je Mitglied ein Geheimnis. link = kam über den Familien-Link (nie zusätzlich über den Chat schicken)
export type FamSecs = Record<string, {s: string; at: number; link?: true; told?: number}>;
const AGAIN = 6 * 3600e3;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function ownerSteps(
  view: FamView,
  secs: FamSecs,
  isContact: (u: string) => boolean,
  busy: (u: string) => boolean, // eigene Änderung noch unterwegs → erst die
  fresh: () => string,
  now: number,
): {secs: FamSecs; home: FamSet[]; member: {u: string; s: string}[]} {
  const next: FamSecs = {};
  const home: FamSet[] = [];
  const member: {u: string; s: string}[] = [];
  if (!view.sk) {
    return {secs, home, member}; // älteres Add-on kann das nicht
  }
  for (const [u, x] of Object.entries(secs)) {
    if (!view.list.some(m => m.u === u) && now - x.at < 864e5) {
      next[u] = x; // Einladung noch unterwegs
    }
  }
  for (const m of view.list) {
    if (m.chk || m.st === 'no') {
      continue; // fertig bzw. abgelehnt → Geheimnis vergessen
    }
    let x = has(secs, m.u) ? secs[m.u] : undefined;
    if (!x) {
      if (!isContact(m.u)) {
        continue;
      }
      x = {s: fresh(), at: now};
    }
    if (!busy(m.u)) {
      const lost = m.w !== secretTag(x.s); // Zuhause hat es (noch) nicht → dem Mitglied fehlt es vermutlich auch
      if (lost) {
        home.push({u: m.u, r: m.r, s: x.s, only: true}); // nie von selbst neu einladen
      }
      if (!x.link && isContact(m.u) && now - (x.told ?? 0) > (lost ? 5 * 60e3 : AGAIN)) {
        x = {...x, told: now};
        member.push({u: m.u, s: x.s});
      }
    }
    next[m.u] = x;
  }
  return {secs: next, home, member};
}

// beim Mitglied: Geheimnisse je Besitzer (höchstens 5, 30 Tage). Eines aus dem Link wird nicht durch eines aus dem Chat ersetzt,
// sondern steht daneben (chat): Hat der Besitzer sein Handy gewechselt, kennt das Zuhause nur noch das neue.
export type MySecs = Record<string, {s: string; at: number; link?: true; chat?: string}>;
export function keepSecret(list: MySecs, owner: string, s: string, link: boolean, now: number): MySecs {
  const o = owner.toLowerCase();
  const live = Object.entries(list).filter(([, x]) => now - x.at < 30 * 864e5);
  const old = live.find(([k]) => k === o)?.[1];
  if (!FAM_SECRET.test(s)) {
    return Object.fromEntries(live);
  }
  const mine = old?.link && !link ? {...old, chat: s} : {s, at: now, ...(link ? {link: true as const} : {})};
  // Links zuletzt = bleiben, wenn es zu viele werden (eine Flut aus Chats verdrängt sie nicht)
  const all = [...live.filter(([k]) => k !== o), [o, mine] as [string, MySecs[string]]];
  return Object.fromEntries([...all.filter(([, x]) => !x.link), ...all.filter(([, x]) => x.link)].slice(-5));
}
// Womit soll ich mich bei diesem Zuhause ausweisen? null = nichts zu tun
// sure = das beweist auch mir, dass es das richtige Zuhause ist (grünes Schild). Wer sein Besitzer ist, sagt nämlich das noch
// ungeprüfte Zuhause selbst: Ein Geheimnis aus dem Chat zählt deshalb nur, wenn der Name des Zuhauses zu diesem Besitzer gehört,
// und nie, wenn ich von ihm eines aus einem Link habe (Prüfung 01.01.2027).
export function memberSecret(view: FamView | null, me: string, list: MySecs, bot: string): {s: string; sure: boolean} | null {
  const mine = view?.list.find(m => m.u === me.toLowerCase());
  if (!view?.sk || !mine || mine.chk || view.owner === me.toLowerCase() || !has(list, view.owner)) {
    return null;
  }
  const x = list[view.owner];
  const fits = (s?: string) => !!s && (!mine.w || mine.w === secretTag(s)); // w = welches Geheimnis das Zuhause kennt
  if (fits(x.s)) {
    return {s: x.s, sure: !!x.link || ownHome(bot, view.owner)};
  }
  return x.chat && fits(x.chat) ? {s: x.chat, sure: false} : null;
}
// Zuhause-Namen vergibt der Server beim Verbinden aus dem Namen des Besitzers: <besitzer>_zuhause bzw. _home
export function ownHome(bot: string, owner: string): boolean {
  const m = /^(.+)_(?:zuhause|home)\d{0,2}$/i.exec(bot);
  return !!m && !!owner && m[1].toLowerCase() === owner.slice(0, 20).toLowerCase();
}
