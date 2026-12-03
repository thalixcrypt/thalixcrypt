// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Familie ins Zuhause einladen (18.11., User: Entwurf docs/entwuerfe/zuhause-familie.png „passt“) – gemeinsam für App und Add-on.
// Der Besitzer (Verwalter) lädt Personen ein: „fam“ = Familie (sieht und steuert alles, auch die Alarmanlage),
// „msg“ = Nur Meldungen (bekommt Alarm + Hinweise, steuert nichts). Eingeladene sehen nichts, bis sie die Kontaktanfrage
// des Zuhauses annehmen (st 'inv' → 'ok'); lehnen sie ab, steht dort 'no'. Entfernte Personen merkt sich das Add-on in `gone`.

export type FamRole = 'fam' | 'msg';
export type FamState = 'inv' | 'ok' | 'no';
export type FamMember = {u: string; r: FamRole; st: FamState; at: number};
// Ansicht für die App: der Besitzer bekommt die ganze Liste, alle anderen nur sich selbst
export type FamView = {v: number; owner: string; list: FamMember[]};
// Datei im Add-on (members.json): req = wann die Kontaktanfrage rausging (nur bei 'inv')
export type FamFile = {v: number; m: Record<string, {r: FamRole; st: FamState; at: number; req?: number}>; gone: string[]};
export type FamSet = {u: string; r?: FamRole; del?: true};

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
      list.push({u, r, st, at: typeof m.at === 'number' ? m.at : 0});
    }
  }
  return {v: x.v, owner: lc(x.owner).slice(0, 30), list};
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
  return r ? {u, r} : null;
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
    return {v: f.v + 1, m, gone: [...new Set([...f.gone, op.u])].slice(-50)};
  }
  const r = op.r as FamRole;
  if (cur && cur.r === r && cur.st !== 'no') {
    return null;
  }
  if (!cur && Object.keys(f.m).length >= MAX_FAMILY) {
    return null;
  }
  // neu (oder nach Ablehnen erneut eingeladen) → wartet; schon dabei → nur die Art ändern
  const next = cur && cur.st === 'ok' ? {...cur, r} : {r, st: 'inv' as FamState, at: now};
  return {v: f.v + 1, m: {...f.m, [op.u]: next}, gone: f.gone.filter(g => g !== op.u)};
}

// Ansicht für `to`: Besitzer sieht alle, andere nur sich selbst
export function famView(f: FamFile, owner: string, to: string): FamView {
  const all = Object.entries(f.m).map(([u, x]) => ({u, r: x.r, st: x.st, at: x.at}));
  return {v: f.v, owner, list: lc(to) === lc(owner) ? all : all.filter(m => m.u === lc(to))};
}

// Wer darf was? (ok = angenommen; Besitzer und alte Einträge aus dem Formular gelten als Familie)
export const famCanControl = (f: FamFile, u: string) => f.m[lc(u)]?.r !== 'msg';
