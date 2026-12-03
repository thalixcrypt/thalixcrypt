// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// @-Erwähnen in Gruppen (User 04.11., Entwurf docs/entwuerfe/erwaehnen.png). In der Nachricht steht immer der echte
// Username („@probe_partner“) – Spitznamen sind bei jedem anders. Angezeigt wird der eigene Spitzname des Lesers.
// Keine neue Nachrichtenart: ältere Apps sehen einfach „@probe_partner“. Kein extra Klingeln (stumm bleibt stumm).

export type Member = {user: string; nick: string};

const MENTION = /@([A-Za-z0-9_.]{3,20})/g; // Username-Regel des Servers: [A-Za-z0-9_.]{3,20}

// Text in Stücke: normale Teile und Erwähnungen von Gruppenmitgliedern (Punkt am Ende gehört zum Satz)
export function splitMentions(text: string, isMember: (user: string) => boolean): {t: string; user?: string}[] {
  const out: {t: string; user?: string}[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    const user = m[1].replace(/\.+$/, '');
    if (user.length < 3 || !isMember(user)) {
      continue;
    }
    const start = m.index ?? 0;
    if (start > last) {
      out.push({t: text.slice(last, start)});
    }
    out.push({t: '@' + user, user});
    last = start + 1 + user.length;
  }
  if (last < text.length) {
    out.push({t: text.slice(last)});
  }
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// längere Namen zuerst, damit „@Max Mustermann“ nicht als „@Max“ erkannt wird
const byLen = (ms: Member[]) => ms.filter(m => m.nick && m.nick !== m.user).sort((a, b) => b.nick.length - a.nick.length);

// vor dem Senden: „@Lena“ (Spitzname) → „@probe_partner“
export function toWire(text: string, members: Member[]): string {
  let s = text;
  for (const m of byLen(members)) {
    s = s.replace(new RegExp('@' + esc(m.nick) + '(?![\\p{L}\\p{N}_])', 'gu'), '@' + m.user);
  }
  return s;
}

// zum Bearbeiten: „@probe_partner“ → „@Lena“
export function toDisplay(text: string, members: Member[]): string {
  const map = new Map(members.map(m => [m.user.toLowerCase(), m.nick || m.user]));
  return splitMentions(text, u => map.has(u.toLowerCase()))
    .map(p => (p.user ? '@' + map.get(p.user.toLowerCase()) : p.t))
    .join('');
}

// Wird gerade ein Name nach „@“ getippt? → Anfang des „@“ und bisher Getipptes
export function mentionQuery(text: string, cursor: number): {start: number; q: string} | null {
  const before = text.slice(0, cursor);
  const m = /(^|\s)@([^\s@]{0,20})$/.exec(before);
  return m ? {start: before.length - m[2].length - 1, q: m[2]} : null;
}

export function filterMembers(members: Member[], q: string): Member[] {
  const k = q.toLowerCase();
  const hit = (m: Member) => m.nick.toLowerCase().startsWith(k) || m.user.toLowerCase().startsWith(k);
  const near = (m: Member) => m.nick.toLowerCase().includes(k) || m.user.toLowerCase().includes(k);
  return [...members.filter(hit), ...members.filter(m => !hit(m) && near(m))].slice(0, 6);
}
