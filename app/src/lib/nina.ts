// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {getMessaging, subscribeToTopic, unsubscribeFromTopic} from '@react-native-firebase/messaging';
import plzData from '../data/ninaPlz.json';
import {SERVER_URL} from '../state/serverApi';
import {isOwnServer} from './serverChoice';
import {getLang, onLangChange} from './i18n';

// Amtliche Warnungen (NINA) für alle – auch ohne Home Assistant (20.12., Entwurf docs/entwuerfe/nina-fuer-alle-2.png).
// Die Postleitzahl bleibt auf dem Handy: hier wird sie in den Landkreis umgerechnet (Tabelle aus GeoNames, CC BY 4.0,
// tools/nina-plz.py). Das Handy meldet sich bei Google für „nina_<kreis>_<art>_<sprache>“ an; unser Server schickt jede
// neue Warnung an das Thema des Kreises, ohne zu wissen, wer dahinter steckt. Die Liste aller gültigen Warnungen
// (GET /api/nina, für alle gleich) holt die App beim Öffnen = Nachhol-Weg, falls eine Benachrichtigung fehlt.

export type NinaCat = 'g' | 'h' | 'w'; // Gefahr und Notfall · Hochwasser · Unwetter (DWD)
export type NinaPlace = {plz: string; k: string};
export type NinaPrefs = {on: boolean; places: NinaPlace[]; cats: Record<NinaCat, boolean>};
export type NinaWarn = {
  id: string;
  v: number;
  h: string; // Überschrift
  p: string; // Quelle (MOWAS, DWD, LHP …)
  c: NinaCat;
  sev: string;
  mt: string; // Alert | Update | Cancel (= Entwarnung)
  sent: number;
  exp: number;
  k: string[]; // betroffene Kreise
  d?: string; // Text
  i?: string; // was zu tun ist
};

export const NINA_MAX_PLACES = 3;
const DEFAULT_CATS: Record<NinaCat, boolean> = {g: true, h: true, w: false};
const MAIN = 'https://thalixcrypt.de';

const store = createMMKV({id: 'cipher.ui'});
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// ---------------------------------------------------------------- Postleitzahl → Kreis
const KREISE = plzData.k as Record<string, string>;
let plzMap: Map<string, {k: string; ort?: string}[]> | null = null;
function table() {
  if (!plzMap) {
    plzMap = new Map();
    for (const [k, list] of Object.entries(plzData.g as Record<string, string>)) {
      for (const p of list.split(',')) {
        plzMap.set(p, [{k}]);
      }
    }
    for (const [p, s] of Object.entries(plzData.m as Record<string, string>)) {
      plzMap.set(
        p,
        s.split('|').map(x => {
          const [k, ort] = x.split(':');
          return {k, ort};
        }),
      );
    }
  }
  return plzMap;
}
// Kreise zu einer Postleitzahl: meist einer, an Kreisgrenzen mehrere (dann mit Ort zum Auswählen)
export function kreiseOfPlz(plz: string): {k: string; name: string; ort?: string}[] {
  return (table().get(plz) ?? []).map(x => ({...x, name: KREISE[x.k] ?? x.k}));
}
export const kreisName = (k: string) => KREISE[k] ?? k;

// ---------------------------------------------------------------- Einstellungen
function readPrefs(): NinaPrefs {
  try {
    const p = JSON.parse(store.getString('nina') ?? '{}') as Partial<NinaPrefs>;
    return {on: p.on === true, places: Array.isArray(p.places) ? p.places.slice(0, NINA_MAX_PLACES) : [], cats: {...DEFAULT_CATS, ...(p.cats ?? {})}};
  } catch {
    return {on: false, places: [], cats: {...DEFAULT_CATS}};
  }
}
let prefs = readPrefs();
export const ninaPrefs = () => prefs;
export function setNinaPrefs(p: NinaPrefs) {
  prefs = {...p, places: p.places.slice(0, NINA_MAX_PLACES)};
  store.set('nina', JSON.stringify(prefs));
  emit();
  syncTopics();
  refreshNina(true);
}
export function useNinaPrefs(): NinaPrefs {
  return useSyncExternalStore(subscribe, ninaPrefs);
}

// Einmalige Frage oben in den Chats: 'yes' | 'no' | '' (noch nicht gefragt)
export const ninaAsked = () => store.getString('ninaAsked') ?? '';
export function setNinaAsked(v: 'yes' | 'no') {
  store.set('ninaAsked', v);
  emit();
}
export function useNinaAsked(): string {
  return useSyncExternalStore(subscribe, ninaAsked);
}

// ---------------------------------------------------------------- Abo bei Google
function wantedTopics(): string[] {
  if (!prefs.on) {
    return [];
  }
  const lang = getLang();
  const out = new Set<string>();
  for (const pl of prefs.places) {
    for (const c of Object.keys(prefs.cats) as NinaCat[]) {
      if (prefs.cats[c]) {
        out.add(`nina_${pl.k}_${c}_${lang}`);
      }
    }
  }
  return [...out];
}
let syncing = false;
let again = false;
// Gleicht die abonnierten Themen ab (gemerkt in ninaSubs). Schlägt etwas fehl (offline), beim nächsten Start nochmal.
export async function syncTopics() {
  if (syncing) {
    again = true;
    return;
  }
  syncing = true;
  try {
    let m;
    try {
      m = getMessaging();
    } catch {
      return; // ohne Google-Dienste keine Benachrichtigungen – die Karte in der App kommt trotzdem
    }
    const have = new Set<string>(JSON.parse(store.getString('ninaSubs') ?? '[]') as string[]);
    const want = new Set(wantedTopics());
    for (const t of want) {
      if (!have.has(t)) {
        await subscribeToTopic(m, t);
        have.add(t);
        store.set('ninaSubs', JSON.stringify([...have]));
      }
    }
    for (const t of [...have]) {
      if (!want.has(t)) {
        await unsubscribeFromTopic(m, t);
        have.delete(t);
        store.set('ninaSubs', JSON.stringify([...have]));
      }
    }
  } catch {
    // offline – nächster Versuch beim nächsten Start/Wechsel
  } finally {
    syncing = false;
    if (again) {
      again = false;
      syncTopics();
    }
  }
}

// ---------------------------------------------------------------- Warnungsliste
const str = (x: unknown, max: number) => typeof x === 'string' && x.length <= max;
function validNinaWarn(x: unknown): x is NinaWarn {
  const w = x as NinaWarn;
  return (
    !!w && typeof w === 'object' && str(w.id, 200) && str(w.h, 400) && str(w.p, 40) && ['g', 'h', 'w'].includes(w.c) && str(w.sev, 40) && str(w.mt, 40) &&
    Number.isFinite(w.sent) && Number.isFinite(w.exp) && Array.isArray(w.k) && w.k.length <= 500 && w.k.every(k => str(k, 12)) &&
    (w.d === undefined || str(w.d, 4000)) && (w.i === undefined || str(w.i, 4000))
  );
}
let warns: NinaWarn[] = [];
let fetchedAt = 0;
let loading = false;
const read = new Set<string>(JSON.parse(store.getString('ninaRead') ?? '[]') as string[]);
const readKey = (w: NinaWarn) => `${w.id}|${w.mt === 'Cancel' ? 'c' : 'a'}`;

// Eigener Server: die Liste kommt trotzdem von thalixcrypt.de (öffentliche Daten, für alle gleich)
const listUrl = () => `${isOwnServer() ? MAIN : SERVER_URL}/api/nina`;
export async function refreshNina(force = false) {
  if (!prefs.on || !prefs.places.length || loading || (!force && Date.now() - fetchedAt < 5 * 60e3)) {
    return;
  }
  loading = true;
  try {
    const res = await fetch(listUrl(), {headers: {Accept: 'application/json'}});
    const body = (await res.json()) as {w?: unknown[]};
    if (res.ok && Array.isArray(body.w)) {
      warns = body.w.filter(validNinaWarn).slice(0, 300); // Prüfung 25.12.: kaputte Einträge ließen die Chatliste hängen
      fetchedAt = Date.now();
      emit();
    }
  } catch {
    // offline → beim nächsten Öffnen
  } finally {
    loading = false;
  }
}

// Gültige Warnungen für meine Kreise und Arten, die noch nicht als gelesen markiert sind
let shownCache: {src: NinaWarn[]; p: NinaPrefs; n: number; out: NinaWarn[]} | null = null;
function shown(): NinaWarn[] {
  if (shownCache && shownCache.src === warns && shownCache.p === prefs && shownCache.n === read.size) {
    return shownCache.out;
  }
  const mine = new Set(prefs.places.map(p => p.k));
  const now = Date.now();
  const out = !prefs.on
    ? []
    : warns.filter(w => prefs.cats[w.c] && w.k.some(k => mine.has(k)) && (!w.exp || w.exp > now) && !read.has(readKey(w)));
  shownCache = {src: warns, p: prefs, n: read.size, out};
  return out;
}
export function useNinaWarns(): NinaWarn[] {
  return useSyncExternalStore(subscribe, shown);
}
export function markNinaRead(w: NinaWarn) {
  read.add(readKey(w));
  store.set('ninaRead', JSON.stringify([...read].slice(-60)));
  emit();
}
// welcher meiner Kreise betroffen ist (für die Überschrift „… · Musterkreis“)
export function myKreisOf(w: NinaWarn): string {
  const k = prefs.places.map(p => p.k).find(x => w.k.includes(x));
  return k ? kreisName(k) : '';
}

// Beim Start: Abo abgleichen, Liste holen; bei Rückkehr in die App und bei Sprachwechsel erneut
let started = false;
export function startNina() {
  if (started) {
    return;
  }
  started = true;
  syncTopics();
  refreshNina(true);
  AppState.addEventListener('change', s => s === 'active' && refreshNina());
  onLangChange(() => syncTopics());
}
