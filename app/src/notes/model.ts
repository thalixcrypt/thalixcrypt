// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Notizen + Passwort-Tresor (0.24, User-Entscheidungen 12.10.)
// - Gibt es nur EINMAL, egal ob aus dem offenen oder dem Geheimen Bereich geöffnet.
// - Liegen verschlüsselt NUR auf dem Handy (eigene Ablage, siehe store.ts). Kill-Switch löscht sie NICHT.
// - Notizen können mit Kontakten geteilt werden: jede Änderung geht Ende-zu-Ende verschlüsselt an die anderen.
//   Gemeinsames Bearbeiten ohne Server-Logik: jeder schickt den ganzen Stand, beide Handys führen zusammen (merge).
//   Regel: pro Feld / pro Listen-Eintrag gewinnt die neuere Änderung; gelöschte Einträge bleiben als "del" stehen,
//   damit sie nicht wieder auftauchen. Notiz löschen = für alle löschen.
// - Passwörter verlassen das Handy nie (nur in der Sicherungsdatei, mit Passwort verschlüsselt).
// Test: node --import ./test/ts-resolve.mjs test/notes.test.mjs

// o (08.11.) = Platz in der Liste, wenn nur der Text geändert wurde (sonst zählt u) – Bearbeiten lässt den Eintrag an seiner Stelle
export type NoteItem = {id: string; text: string; done: boolean; u: number; o?: number; del?: boolean};
export type Note = {
  id: string;
  kind: 'text' | 'list';
  title: string;
  tTitle: number; // Zeitpunkt der letzten Änderung des Titels
  text: string;
  tText: number;
  items: NoteItem[];
  shared: string[]; // alle Beteiligten (Usernamen, inkl. Ersteller); leer = nur für mich
  created: number;
  updated: number; // neueste Änderung irgendwo in der Notiz (für Sortierung/Anzeige)
  by?: string; // wer zuletzt geändert hat
  bText?: string; // (nur auf diesem Handy) letzter gemeinsamer Stand des Textes – Grundlage für das Zusammenführen (0.51)
};
export type PwEntry = {id: string; title: string; user: string; password: string; url: string; note: string; updated: number};

export const LIMITS = {title: 120, text: 20000, items: 300, itemText: 300, shared: 20};

// Listen (User 21.10.): höchstens 20 erledigte Einträge – kommt einer dazu, fällt der am längsten erledigte weg.
// „Weg“ = als gelöscht markiert (del), damit geteilte Listen das bei allen übernehmen.
export const MAX_DONE = 20;
export function trimDone(items: NoteItem[], now: number, max = MAX_DONE): NoteItem[] {
  const done = items.filter(i => i.done && !i.del).sort((x, y) => x.u - y.u);
  if (done.length <= max) {
    return items;
  }
  const drop = new Set(done.slice(0, done.length - max).map(i => i.id));
  return items.map(i => (drop.has(i.id) ? {...i, del: true, u: now} : i));
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const lc = (s: string) => s.trim().toLowerCase();

// Notiz aus fremder Quelle (Nachricht vom Kontakt, Sicherungsdatei) prüfen und zurechtstutzen
export function cleanNote(raw: unknown): Note | null {
  const n = raw as Partial<Note> | null;
  if (!n || typeof n !== 'object' || typeof n.id !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(n.id)) {
    return null;
  }
  const items = (Array.isArray(n.items) ? n.items : [])
    .slice(0, LIMITS.items * 2)
    .filter(i => i && typeof i.id === 'string' && i.id.length <= 40)
    .map(i => ({id: i.id, text: str(i.text, LIMITS.itemText), done: i.done === true, u: num(i.u), ...(num(i.o) ? {o: num(i.o)} : {}), ...(i.del ? {del: true} : {})}));
  const shared = [...new Set((Array.isArray(n.shared) ? n.shared : []).filter(s => typeof s === 'string' && /^[A-Za-z0-9_.]{3,20}$/.test(s)))].slice(
    0,
    LIMITS.shared,
  );
  return {
    id: n.id,
    kind: n.kind === 'list' ? 'list' : 'text',
    title: str(n.title, LIMITS.title),
    tTitle: num(n.tTitle),
    text: str(n.text, LIMITS.text),
    tText: num(n.tText),
    items,
    shared,
    created: num(n.created),
    updated: num(n.updated),
    ...(typeof n.by === 'string' ? {by: n.by.slice(0, 20)} : {}),
  };
}

// ---------- Freitext gemeinsam bearbeiten (0.51): zeilenweises Zusammenführen mit gemeinsamem Ausgangsstand.
// Ändern zwei Leute verschiedene Zeilen, bleiben beide Änderungen. Ändern beide DIESELBE Zeile verschieden,
// bleiben beide Fassungen untereinander stehen (nichts geht verloren). Ergebnis ist auf beiden Handys gleich.
function lcsPairs(x: string[], y: string[]): Array<[number, number]> {
  const n = x.length;
  const m = y.length;
  if (n * m > 4_000_000) {
    return []; // riesig → kein Abgleich (dann gewinnt einfach eine Fassung)
  }
  const w = m + 1;
  const len = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    }
  }
  const out: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push([i, j]);
      i++;
      j++;
    } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}
const same = (p: string[], q: string[]) => p.length === q.length && p.every((v, i) => v === q[i]);

// base = gemeinsamer Ausgangsstand, a/b = die beiden Fassungen; aFirst: bei Konflikt steht a zuerst
export function merge3(base: string, a: string, b: string, aFirst: boolean): string {
  if (a === b) {
    return a;
  }
  if (a === base) {
    return b;
  }
  if (b === base) {
    return a;
  }
  const o = base.split('\n');
  const x = a.split('\n');
  const y = b.split('\n');
  const ma = new Map(lcsPairs(o, x));
  const mb = new Map(lcsPairs(o, y));
  const out: string[] = [];
  const chunk = (oc: string[], ac: string[], bc: string[]) => {
    if (same(ac, oc)) {
      out.push(...bc);
    } else if (same(bc, oc) || same(ac, bc)) {
      out.push(...ac);
    } else {
      const [first, second] = aFirst ? [ac, bc] : [bc, ac];
      out.push(...first, ...second.filter(l => !first.includes(l) || l === ''));
    }
  };
  let io = 0;
  let ia = 0;
  let ib = 0;
  for (let i = 0; i < o.length; i++) {
    const ja = ma.get(i);
    const jb = mb.get(i);
    if (ja === undefined || jb === undefined || ja < ia || jb < ib) {
      continue;
    }
    chunk(o.slice(io, i), x.slice(ia, ja), y.slice(ib, jb));
    out.push(o[i]);
    io = i + 1;
    ia = ja + 1;
    ib = jb + 1;
  }
  chunk(o.slice(io), x.slice(ia), y.slice(ib));
  return out.join('\n').slice(0, LIMITS.text);
}

// Zwei Stände derselben Notiz zusammenführen (Reihenfolge egal → beide Handys kommen zum selben Ergebnis)
export function mergeNote(a: Note, b: Note): Note {
  const title = b.tTitle > a.tTitle || (b.tTitle === a.tTitle && b.title > a.title) ? b : a;
  const winner = b.tText > a.tText || (b.tText === a.tText && b.text > a.text) ? b : a;
  // gemeinsamer Ausgangsstand bekannt → beide Fassungen zeilenweise zusammenführen (0.51), sonst gewinnt die neuere
  const base = a.bText ?? b.bText;
  const textValue = base !== undefined && a.text !== b.text ? merge3(base, a.text, b.text, winner === a) : winner.text;
  const text = {text: textValue, tText: Math.max(a.tText, b.tText)};
  const byId = new Map<string, NoteItem>();
  const order: string[] = [];
  for (const it of [...a.items, ...b.items]) {
    const cur = byId.get(it.id);
    if (!cur) {
      order.push(it.id);
      byId.set(it.id, it);
    } else if (it.u > cur.u || (it.u === cur.u && JSON.stringify(it) > JSON.stringify(cur))) {
      byId.set(it.id, it);
    }
  }
  const newer = b.updated > a.updated ? b : a;
  const sharedMap = new Map<string, string>();
  for (const s of [...a.shared, ...b.shared]) {
    sharedMap.set(lc(s), sharedMap.get(lc(s)) ?? s);
  }
  return {
    id: a.id,
    kind: newer.kind,
    title: title.title,
    tTitle: title.tTitle,
    text: text.text,
    tText: text.tText,
    bText: text.text, // neuer gemeinsamer Stand
    items: order.map(id => byId.get(id) as NoteItem).slice(-LIMITS.items),
    shared: [...sharedMap.values()].slice(0, LIMITS.shared),
    created: Math.min(a.created || b.created, b.created || a.created),
    updated: Math.max(a.updated, b.updated),
    ...(newer.by ? {by: newer.by} : {}),
  };
}

// Darf "from" diese Notiz ändern/löschen? Nur Beteiligte einer geteilten Notiz, in der auch ich stehe.
export function mayTouch(note: Note, from: string, me: string) {
  const s = note.shared.map(lc);
  return s.includes(lc(from)) && s.includes(lc(me));
}

// Sortier-Zeit eines Eintrags (siehe NoteItem.o)
export const itemOrder = (i: NoteItem) => i.o || i.u;
export const visibleItems = (n: Note) => n.items.filter(i => !i.del);
export const progress = (n: Note) => {
  const v = visibleItems(n);
  return {done: v.filter(i => i.done).length, total: v.length};
};

export function cleanPw(raw: unknown): PwEntry | null {
  const p = raw as Partial<PwEntry> | null;
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(p.id)) {
    return null;
  }
  return {
    id: p.id,
    title: str(p.title, 120),
    user: str(p.user, 200),
    password: str(p.password, 500),
    url: str(p.url, 500),
    note: str(p.note, 2000),
    updated: num(p.updated),
  };
}

// Passwort-Vorschlag: 20 Zeichen aus gut lesbaren Zeichen (echter Zufall des Handys)
export function generatePassword(len = 20) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!#$%&*+-=?@_';
  const rnd = (globalThis as unknown as {crypto: {getRandomValues(a: Uint32Array): Uint32Array}}).crypto.getRandomValues(new Uint32Array(len));
  // nur Werte unterhalb eines Vielfachen der Alphabet-Länge nehmen → gleich verteilt
  const limit = Math.floor(0x100000000 / abc.length) * abc.length;
  let out = '';
  for (let i = 0; i < len; i++) {
    let v = rnd[i];
    while (v >= limit) {
      v = (globalThis as unknown as {crypto: {getRandomValues(a: Uint32Array): Uint32Array}}).crypto.getRandomValues(new Uint32Array(1))[0];
    }
    out += abc[v % abc.length];
  }
  return out;
}

export const newId = () => {
  const b = (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(15));
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  return Array.from(b, x => abc[x & 63]).join('');
};

// Anheften + eigene Reihenfolge (0.95, User 29.10., Entwurf docs/entwuerfe/notizen-anheften.png) – gilt nur auf diesem Handy.
// order leer = wie bisher: zuletzt geändert zuerst. Sonst feste Reihenfolge; Notizen, die noch nicht drin sind (neu), kommen oben hin.
export function orderNotes(notes: Note[], pinned: string[] = [], order: string[] = []): {pinned: Note[]; rest: Note[]} {
  const pos = new Map(order.map((id, i) => [id, i]));
  const sorted = [...notes].sort((a, b) => {
    const pa = pos.get(a.id);
    const pb = pos.get(b.id);
    if (pa === undefined || pb === undefined) {
      return pa === pb ? b.updated - a.updated : pa === undefined ? -1 : 1;
    }
    return pa - pb;
  });
  const pin = new Set(pinned);
  return {pinned: sorted.filter(n => pin.has(n.id)), rest: sorted.filter(n => !pin.has(n.id))};
}
