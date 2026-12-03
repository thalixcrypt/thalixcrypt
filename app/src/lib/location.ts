// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {t} from './i18n';
import {withExternal} from './externalDialog';

// Standort für den SOS-Notruf (26.10.): einmal lesen, nichts speichern, nichts im Hintergrund.
export type Fix = {lat: number; lon: number; acc: number; ts: number};
type Mod = {current: (timeoutMs: number) => Promise<Fix>};
const mod = NativeModules.Location as Mod | undefined;

export async function locationAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true; // iPhone fragt beim ersten Abruf selbst
  }
  const p = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  if (await PermissionsAndroid.check(p)) {
    return true;
  }
  return (await withExternal(() => PermissionsAndroid.request(p))) === PermissionsAndroid.RESULTS.GRANTED;
}

// null = kein Standort (abgelehnt, aus oder nicht gefunden) – der Notruf geht trotzdem raus
export async function currentFix(timeoutMs = 8000): Promise<Fix | null> {
  if (!mod || !(await locationAllowed().catch(() => false))) {
    return null;
  }
  try {
    const f = await mod.current(timeoutMs);
    return Number.isFinite(f.lat) && Number.isFinite(f.lon) ? f : null;
  } catch {
    return null;
  }
}

// Link für Menschen ohne neue App und für „Karte öffnen“ (OpenStreetMap, kein Google)
export const mapLink = (lat: number, lon: number) =>
  `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=17/${lat.toFixed(6)}/${lon.toFixed(6)}`;
// Karten-App des Handys
export const nativeMapLink = (lat: number, lon: number, label: string) =>
  Platform.OS === 'ios'
    ? `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(label)}`
    : `geo:${lat},${lon}?q=${lat},${lon}(${encodeURIComponent(label)})`;

export const accText = (acc: number) => (acc > 0 ? t('auf ca. {m} m genau', {m: Math.max(5, Math.round(acc / 5) * 5)}) : '');
