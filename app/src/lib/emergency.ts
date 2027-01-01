// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {useSyncExternalStore} from 'react';
import {createMMKV} from 'react-native-mmkv';
import {deviceRegion} from './i18n';

// Notrufnummern (30.12., Hinweis aus der Home-Assistant-Gruppe: Österreich hat 133 für die Polizei). Vorschlag nach dem Land
// des Handys, beide Nummern frei änderbar (Einstellungen → Notrufnummern). Liegt nur auf diesem Handy.
export type EmNumbers = {police: string; call: string};

const EM_LAND: Record<string, [string, string, string]> = {
  DE: ['110', '112', 'Deutschland'],
  AT: ['133', '112', 'Österreich'],
  CH: ['117', '112', 'Schweiz'],
  LI: ['117', '112', 'Liechtenstein'],
  US: ['911', '911', 'USA'],
  CA: ['911', '911', 'Kanada'],
  GB: ['999', '999', 'Großbritannien'],
  AU: ['000', '000', 'Australien'],
  NZ: ['111', '111', 'Neuseeland'],
};
// Prüfung 0.160: viele stellen ihr Handy auf „English (US)“ und wohnen in Europa → dort nie 911 vorschlagen
export const emRegion = (region: string, zone: string) => ((region === 'US' || region === 'CA') && zone.startsWith('Europe/') ? '' : region);
export const emHere = () => {
  let zone = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {}
  return emRegion(deviceRegion(), zone);
};
export function emDefaults(region: string): EmNumbers & {land: string | null} {
  const e = EM_LAND[region];
  return e ? {police: e[0], call: e[1], land: e[2]} : {police: '112', call: '112', land: null};
}
// nur Ziffern und ein + am Anfang (Sicherheit: nie Steuerzeichen wie * oder # an die Telefon-App geben)
export function emClean(s: string): string {
  const d = s.replace(/[^\d+]/g, '');
  return ((d.startsWith('+') ? '+' : '') + d.replace(/\+/g, '')).slice(0, 18);
}
export const emValid = (s: string) => /^\+?\d{2,17}$/.test(s);

const ui = createMMKV({id: 'cipher.ui'});
const listeners = new Set<() => void>();
let cache: EmNumbers | null = null;
export function emNumbers(): EmNumbers {
  if (!cache) {
    const d = emDefaults(emHere());
    const p = ui.getString('emPolice') ?? '';
    const c = ui.getString('emCall') ?? '';
    cache = {police: emValid(p) ? p : d.police, call: emValid(c) ? c : d.call};
  }
  return cache;
}
// gleich wie der Vorschlag → nicht festhalten, dann passt er sich einem anderen Land weiter an
export function setEmNumbers(n: EmNumbers) {
  const d = emDefaults(emHere());
  const put = (key: string, v: string, std: string) => (emValid(v) && v !== std ? ui.set(key, v) : ui.remove(key));
  put('emPolice', n.police, d.police);
  put('emCall', n.call, d.call);
  cache = null;
  listeners.forEach(l => l());
}
export function useEmNumbers(): EmNumbers {
  return useSyncExternalStore(l => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, emNumbers);
}
