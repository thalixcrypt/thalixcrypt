// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {useSyncExternalStore} from 'react';
import {createNavigationContainerRef} from '@react-navigation/native';
import type {RootStackParamList} from './types';

// Eine Navigation für die ganze App (27.10.): die Glas-Leiste unten liegt als oberste Ebene über allen Seiten
// und braucht dafür Zugriff von außerhalb der Seiten – plus die gerade sichtbare Seite.
export const navRef = createNavigationContainerRef<RootStackParamList>();

export type CurrentRoute = {name: keyof RootStackParamList; params?: Record<string, unknown>} | null;
let current: CurrentRoute = null;
const subs = new Set<() => void>();
export function updateCurrentRoute() {
  const r = navRef.isReady() ? navRef.getCurrentRoute() : undefined;
  const next = r ? {name: r.name as keyof RootStackParamList, params: r.params as Record<string, unknown> | undefined} : null;
  if (next?.name !== current?.name || next?.params !== current?.params) {
    current = next;
    subs.forEach(f => f());
  }
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export const useCurrentRoute = () => useSyncExternalStore(subscribe, () => current);

// Etwas liegt bildschirmfüllend über der Seite (z.B. Kill-Switch-Countdown) → Leiste ausblenden
let hiddenBy = 0;
const hideSubs = new Set<() => void>();
export function setNavHidden(on: boolean) {
  hiddenBy = Math.max(0, hiddenBy + (on ? 1 : -1));
  hideSubs.forEach(f => f());
}
const subscribeHidden = (f: () => void) => {
  hideSubs.add(f);
  return () => {
    hideSubs.delete(f);
  };
};
export const useNavHidden = () => useSyncExternalStore(subscribeHidden, () => hiddenBy > 0);
