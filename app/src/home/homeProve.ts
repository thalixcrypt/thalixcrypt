// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// App-Seite von „Zuhause verbinden mit geprüftem Schlüssel“ (31.12., Ablauf in haPair.ts): schickt die Schritte, wiederholt sie,
// bis das Zuhause antwortet (Nachhol-Weg), und merkt sich eine angefangene Prüfung über einen Neustart hinweg.
import {createMMKV} from 'react-native-mmkv';
import {useSyncExternalStore} from 'react';
import {toHex} from '../crypto/b64';
import {appProver, LINK_SECRET, type PairCtx, type PairKind, type PairMsg} from './haPair';

type Deps = {
  send(bot: string, m: PairMsg): Promise<boolean>;
  keys(bot: string): Promise<{mine: Uint8Array; theirs: Uint8Array} | null>;
  me(): string;
  verified(bot: string, key: Uint8Array): Promise<boolean>; // genau dieser Schlüssel ist geprüft → grünes Schild; false = es gilt inzwischen ein anderer
  accept(bot: string): Promise<void>; // Schlüsselwechsel hinnehmen – nur solange ungeprüft (bis dahin nimmt die App ohnehin nichts an)
  ready(bot: string): void; // geprüft → jetzt den Stand holen (was vorher kam, wurde verworfen)
};
// run = läuft, ok = geprüft, bad = Geheimnis oder Schlüssel passt nicht, many = zu viele Versuche/kein gültiger Code,
// ask = Code in Home Assistant angefordert, shown = er steht dort
export type ProveState = {bot: string; k: PairKind; st: 'run' | 'ok' | 'bad' | 'many' | 'ask' | 'shown'} | null;

const store = createMMKV({id: 'cipher.ui'});
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
let deps: Deps | null = null;
let state: ProveState = null;
// Zuhause, das sich noch nicht ausgewiesen hat (bleibt über Neustarts gemerkt): von ihm nimmt die App nichts an, bis die Prüfung klappt
let need: string | null = store.getString('homeUnproved') ?? null;
const setNeed = (bot: string | null) => {
  need = bot;
  if (bot) {
    store.set('homeUnproved', bot);
  } else {
    store.remove('homeUnproved');
  }
};
let timer: ReturnType<typeof setTimeout> | null = null;
let job: {bot: string; k: PairKind; secret: string; prover?: ReturnType<typeof appProver>; hk?: Uint8Array; fin?: PairMsg; till: number; unsure?: boolean} | null = null;
const listeners = new Set<() => void>();
const set = (s: ProveState) => {
  state = s;
  listeners.forEach(l => l());
};
const sub = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useProve = () => useSyncExternalStore(sub, () => state);
export const useNeedCheck = () => useSyncExternalStore(sub, () => need);

export function initProve(d: Deps) {
  deps = d;
  if (job) {
    return;
  }
  try {
    const x = JSON.parse(store.getString('homeProve') ?? 'null');
    if (x && typeof x.bot === 'string' && typeof x.s === 'string' && Date.now() - x.at < 864e5) {
      startProve(x.bot, x.k, x.s);
    }
  } catch {}
}
export function forgetProve() {
  if (timer) {
    clearTimeout(timer);
  }
  timer = null;
  job = null;
  setNeed(null);
  store.remove('homeProve');
  set(null);
}
// Solange die Prüfung mit diesem Zuhause läuft oder gescheitert ist, nimmt die App von ihm nichts anderes an.
// j.fin = der Schlüssel des Zuhauses ist schon geprüft (und festgehalten), nur die Bestätigung steht noch aus.
export const provePending = (from: string) => !!need && same(need, from) && !(job?.fin && same(job.bot, from));
// Verbunden ohne Geheimnis (nur 6 Zeichen, Link ohne „#…“): erst mit einem Code aus Home Assistant prüfen, vorher gilt nichts
export function requireCheck(bot: string) {
  setNeed(bot);
  listeners.forEach(l => l());
}
// Bewusst ohne Prüfung weiter (älteres Add-on, Nutzer hat die Warnung bestätigt)
export function skipCheck(bot: string) {
  forgetProve();
  deps?.ready(bot);
}
// Zuhause neu eingerichtet = neuer Schlüssel: solange nichts geprüft ist, annehmen und dann prüfen
const settle = async (bot: string) => {
  if (need && same(need, bot)) {
    await deps?.accept(bot);
  }
};

export function startProve(bot: string, k: PairKind, secret: string, unsure = false) {
  if (timer) {
    clearTimeout(timer);
  }
  job = {bot, k, secret, till: Date.now() + (k === 'f' ? 2 : 15) * 60e3, unsure};
  if (k === 'l' || k === 'c') {
    setNeed(bot);
  }
  if (k === 'l') {
    store.set('homeProve', JSON.stringify({bot, k, s: secret, at: Date.now()}));
  }
  set({bot, k, st: 'run'});
  tick().catch(() => {});
}
async function tick() {
  const j = job;
  if (!j || !deps) {
    return;
  }
  if (Date.now() > j.till) {
    finish('many');
    return;
  }
  timer = setTimeout(() => tick().catch(() => {}), Date.now() > j.till - 14 * 60e3 ? 2500 : 6000); // erste Minute zügig
  if (j.fin) {
    await deps.send(j.bot, j.fin);
    return;
  }
  await settle(j.bot);
  const f = await deps.keys(j.bot).catch(() => null);
  if (job !== j || j.fin) {
    return;
  }
  if (!f) {
    await deps.send(j.bot, {a: 'hi'}); // stellt die Verbindung her (klappt erst, wenn das Zuhause Kontakt ist)
    return;
  }
  if (!j.prover || !j.hk || toHex(j.hk) !== toHex(f.theirs)) {
    const c: PairCtx = {home: j.bot, owner: deps.me(), hk: f.theirs, ok: f.mine};
    j.prover = appProver(j.k, j.secret, c);
    j.hk = f.theirs;
    await deps.send(j.bot, {a: 'hi'});
  }
  await deps.send(j.bot, j.prover.first);
}
function finish(st: 'ok' | 'bad' | 'many') {
  const j = job;
  if (timer) {
    clearTimeout(timer);
  }
  timer = null;
  job = null;
  store.remove('homeProve');
  if (st === 'ok' && need && j && same(need, j.bot)) {
    setNeed(null);
  }
  if (j) {
    set({bot: j.bot, k: j.k, st});
    if (st === 'ok') {
      deps?.ready(j.bot);
    }
  }
}

// Familienmitglied weist sich aus (homeFamKey.ts): läuft still im Hintergrund, sperrt nichts. Klappt es nicht, versucht es die
// nächste Familienliste erneut; die Rechte hält das Zuhause zurück.
let famTry = 0;
export function proveMember(bot: string, secret: string, sure: boolean) {
  if (job || state?.st === 'ask' || state?.st === 'shown' || Date.now() - famTry < 60e3) {
    return;
  }
  famTry = Date.now();
  startProve(bot, 'f', secret, !sure);
}

let askTimer: ReturnType<typeof setTimeout> | null = null;
export function askCheckCode(bot: string) {
  set({bot, k: 'r', st: 'ask'});
  if (timer) {
    clearTimeout(timer);
  }
  timer = null;
  job = null;
  store.remove('homeProve');
  const go = (left: number) => {
    if (askTimer) {
      clearTimeout(askTimer);
    }
    if (!deps || state?.st !== 'ask' || left <= 0) {
      return;
    }
    settle(bot).then(() => deps?.send(bot, {a: 'ask'})).catch(() => {});
    askTimer = setTimeout(() => go(left - 1), 5000);
  };
  go(20);
}

export async function pairMsgIn(from: string, m: PairMsg) {
  if (m.a === 'need') {
    if (!job && !(need && same(need, from))) {
      setNeed(from);
      listeners.forEach(l => l());
    }
    return;
  }
  if (m.a === 'shown') {
    if (state?.st === 'ask' && same(state.bot, from)) {
      set({...state, st: 'shown'});
    }
    return;
  }
  const j = job;
  if (!j || !deps || !same(j.bot, from)) {
    return;
  }
  if (m.a === 'y2' && m.k === j.k && j.prover && j.hk && !j.fin) {
    const fin = j.prover.check(m);
    if (!fin) {
      finish('bad');
      return;
    }
    // Prüfung 0.160: nur der Schlüssel, für den der Beweis gilt, bekommt den Haken – und zwar sofort. Danach fällt jeder
    // Wechsel als „Schlüssel geändert“ auf. Hat der Server ihn schon getauscht, beginnt die Prüfung von vorn.
    const hk = j.hk;
    // unsure (homeFamKey.memberSecret): ich weise mich nur aus, das Zuhause bekommt davon kein grünes Schild
    if (!j.unsure && !(await deps.verified(j.bot, hk))) {
      if (job === j) {
        j.prover = undefined;
      }
      return;
    }
    if (job !== j || j.fin) {
      return;
    }
    j.fin = fin;
    await deps.send(j.bot, fin);
    return;
  }
  // „ok“ bzw. „kenne ich nicht mehr“ (dort neu gestartet, „ok“ ging verloren) schließen nur ab. Vertrauen kommt allein aus dem
  // Beweis oben: gilt inzwischen ein anderer Schlüssel, ist die Prüfung nicht bestanden. Wartet das Zuhause doch noch: „need“.
  if (j.fin && j.hk && ((m.a === 'ok' && m.k === j.k) || (m.a === 'no' && m.why === 'none' && (!m.k || m.k === j.k)))) {
    const good = j.unsure || (await deps.verified(j.bot, j.hk));
    if (job === j) {
      finish(good ? 'ok' : 'bad');
    }
    return;
  }
  if (m.a === 'no' && (!m.k || m.k === j.k)) {
    finish(m.why === 'bad' ? 'bad' : 'many');
  }
}

// https://thalixcrypt.de/z/<code>[?lang=en]#<geheimnis> bzw. thalixcrypt://zuhause/<code>#<geheimnis>
export function pairLinkSecret(url: string): string | undefined {
  const s = /#([0-9a-f]{32})$/i.exec(url)?.[1]?.toLowerCase();
  return s && LINK_SECRET.test(s) ? s : undefined;
}
