// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Familie ins Zuhause einladen (18.11., User: Entwurf docs/entwuerfe/zuhause-familie.png „passt“) – gemeinsam für App und Add-on.
// Der Besitzer (Verwalter) lädt Personen ein: „fam“ = Familie (sieht und steuert alles, auch die Alarmanlage),
// „msg“ = Nur Meldungen (bekommt Alarm + Hinweise, steuert nichts). Eingeladene sehen nichts, bis sie die Kontaktanfrage
// des Zuhauses annehmen (st 'inv' → 'ok'); lehnen sie ab, steht dort 'no'. Entfernte Personen merkt sich das Add-on in `gone`.

export type FamRole = 'fam' | 'msg';
export type FamState = 'inv' | 'ok' | 'no';
// chk = Schlüssel geprüft, lim = bis dahin nur Meldungen, w = Kennung des Geheimnisses, das beim Zuhause liegt (nur für Besitzer und das Mitglied selbst)
export type FamMember = {u: string; r: FamRole; st: FamState; at: number; chk?: true; lim?: true; w?: string};
// Ansicht für die App: der Besitzer bekommt die ganze Liste, alle anderen nur sich selbst
export type FamView = {v: number; owner: string; list: FamMember[]; sk?: 1}; // sk = das Zuhause kann Schlüssel der Familie prüfen (1.28.0)
// Datei im Add-on (members.json): sk = die App des Besitzers verteilt Geheimnisse → Neue ohne Geheimnis nur mit Meldungen; req = wann die Kontaktanfrage rausging (nur bei 'inv')
export type FamFile = {v: number; m: Record<string, {r: FamRole; st: FamState; at: number; req?: number; s?: string; chk?: true; lim?: true}>; gone: string[]; sk?: true};
// s = Geheimnis für die Prüfung (homeFamKey.ts), only = nur für schon Eingeladene (niemanden neu einladen), free = der Besitzer gibt ohne Prüfung frei
export type FamSet = {u: string; r?: FamRole; del?: true; s?: string; free?: true; only?: true};

export const MAX_FAMILY = 20;
const NAME = /^[a-z0-9_.]{3,30}$/;
const lc = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
const role = (x: unknown): FamRole | null => (x === 'fam' || x === 'msg' ? x : null);
const fst = (x: unknown): FamState | null => (x === 'inv' || x === 'ok' || x === 'no' ? x : null);

export function validFamView(x: any): FamView | null {
  if (!x || typeof x !== 'object' || typeof x.v !== 'number' || typeof x.owner !== 'string' || !Array.isArray(x.list)) {
    return null;
  }
  const list: FamMember[] = [];
  for (const m of x.list.slice(0, MAX_FAMILY + 5)) {
    const u = typeof m?.u === 'string' ? lc(m.u) : '';
    const r = role(m?.r);
    const st = fst(m?.st);
    if (NAME.test(u) && r && st) {
      const w = typeof m.w === 'string' && /^[0-9a-f]{12}$/.test(m.w) ? m.w : '';
      list.push({u, r, st, at: typeof m.at === 'number' ? m.at : 0, ...(m.chk === true ? {chk: true as const} : {}), ...(m.lim === true ? {lim: true as const} : {}), ...(w ? {w} : {})});
    }
  }
  return {v: x.v, owner: lc(x.owner).slice(0, 30), list, ...(x.sk === 1 ? {sk: 1 as const} : {})};
}

export function validFamSet(x: any): FamSet | null {
  const u = typeof x?.u === 'string' ? lc(x.u) : '';
  if (!NAME.test(u)) {
    return null;
  }
  if (x.del === true) {
    return {u, del: true};
  }
  const r = role(x.r);
  return r ? {u, r, ...(typeof x.s === 'string' && /^[0-9a-f]{32}$/.test(x.s) ? {s: x.s} : {}), ...(x.free === true ? {free: true as const} : {}), ...(x.only === true ? {only: true as const} : {})} : null;
}

// Änderung durch `by` anwenden. Nur der Besitzer darf; sich selbst und Zuhause-Konten kann man nicht einladen.
// Rückgabe null = nichts geändert (nicht erlaubt oder schon so).
export function applyFamSet(f: FamFile, op: FamSet, by: string, owner: string, now: number): FamFile | null {
  if (!owner || lc(by) !== lc(owner) || op.u === lc(owner) || /_(zuhause|home)\d{0,2}$/.test(op.u)) {
    return null;
  }
  const cur = f.m[op.u];
  if (op.del) {
    if (!cur) {
      return null;
    }
    const m = {...f.m};
    delete m[op.u];
    return {...f, v: f.v + 1, m, gone: [...new Set([...f.gone, op.u])].slice(-50)};
  }
  if (op.only && (!cur || cur.st === 'no')) {
    return null; // inzwischen entfernt oder abgelehnt
  }
  const r = op.r as FamRole;
  const sk = f.sk || op.s ? {sk: true as const} : {};
  const s = op.s && !(cur?.chk && cur.st === 'ok') && op.s !== cur?.s ? op.s : undefined; // neues Geheimnis (geprüfte brauchen keins)
  const free = !!op.free && !!cur?.lim;
  if (cur && cur.r === r && cur.st !== 'no') {
    if (!s && !free) {
      return null;
    }
    // Wer schon dabei ist, behält seine Rechte (nur nachprüfen); eine offene Einladung wartet ab jetzt auf die Prüfung
    const {lim, ...rest} = cur;
    const keep = !free && (lim || (!!s && cur.st === 'inv'));
    return {...f, ...sk, v: f.v + 1, m: {...f.m, [op.u]: {...rest, ...(s ? {s} : {}), ...(keep ? {lim: true as const} : {})}}};
  }
  if (!cur && Object.keys(f.m).length >= MAX_FAMILY) {
    return null;
  }
  // neu (oder nach Ablehnen erneut eingeladen) → wartet; schon dabei → nur die Art ändern
  const sec = op.s ?? (cur && cur.st !== 'no' ? cur.s : undefined);
  const next = cur && cur.st === 'ok' ? {...cur, r, ...(s ? {s} : {})} : {r, st: 'inv' as FamState, at: now, ...(sec ? {s: sec} : {}), ...(sec || f.sk ? {lim: true as const} : {})};
  if (free) {
    delete next.lim;
  }
  return {...f, ...sk, v: f.v + 1, m: {...f.m, [op.u]: next}, gone: f.gone.filter(g => g !== op.u)};
}

// Ansicht für `to`: Besitzer sieht alle, andere nur sich selbst
// tag = Kennung eines Geheimnisses (secretTag); damit weiß die App auch, dass dieses Zuhause prüfen kann
export function famView(f: FamFile, owner: string, to: string, tag?: (s: string) => string): FamView {
  const boss = lc(to) === lc(owner);
  const all: FamMember[] = Object.entries(f.m).map(([u, x]) => ({
    u,
    r: x.lim && !boss ? 'msg' : x.r, // die App des Mitglieds zeigt nur, was gerade wirklich geht
    st: x.st,
    at: x.at,
    ...(x.chk ? {chk: true as const} : {}),
    ...(x.lim ? {lim: true as const} : {}),
    ...(x.s && tag && (boss || lc(u) === lc(to)) ? {w: tag(x.s)} : {}),
  }));
  return {v: f.v, owner, list: boss ? all : all.filter(m => m.u === lc(to)), ...(tag ? {sk: 1 as const} : {})};
}

// Wer darf was? (ok = angenommen; Besitzer und alte Einträge aus dem Formular gelten als Familie)
export const famCanControl = (f: FamFile, u: string) => f.m[lc(u)]?.r !== 'msg' && !f.m[lc(u)]?.lim;
// Schlüssel geprüft → volle Rechte, Geheimnis vergessen
export function famProven(f: FamFile, u: string): FamFile | null {
  const x = f.m[lc(u)];
  if (!x) {
    return null;
  }
  const next = {...x, chk: true as const};
  delete next.s;
  delete next.lim;
  return {...f, v: f.v + 1, m: {...f.m, [lc(u)]: next}};
}
