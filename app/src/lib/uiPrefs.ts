// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {useSyncExternalStore} from 'react';
import {createMMKV} from 'react-native-mmkv';
import {applyCoverAll} from './screenGuard';

// Kleine Oberflächen-Einstellungen in derselben nicht geheimen Ablage wie die Optik (theme/colors.ts).
const uiStore = createMMKV({id: 'cipher.ui'});

// Tastatur nach dem Senden (26.10., User): Standard „offen lassen“, unter Einstellungen auf „schließen“ umstellbar.
export type KbAfterSend = 'keep' | 'close';
export function kbAfterSend(): KbAfterSend {
  return uiStore.getString('kbAfterSend') === 'close' ? 'close' : 'keep';
}
export function setKbAfterSend(v: KbAfterSend) {
  uiStore.set('kbAfterSend', v);
}

// Leiste „Kopiertes Bild senden“ (06.12., Nutzer: Samsung legt jeden Screenshot in die Zwischenablage → Leiste kam
// immer wieder). Standard AUS, unter Einstellungen → Chats einschaltbar. Einfügen über + / Textfeld geht immer.
export function clipOfferOn(): boolean {
  return uiStore.getBoolean('clipOffer') === true;
}
export function setClipOfferOn(v: boolean) {
  uiStore.set('clipOffer', v);
}

// Einkaufsliste: erledigte Einträge eingeklappt (24.12., User) – pro Liste, nur auf diesem Handy
export function doneShut(noteId: string): boolean {
  return uiStore.getBoolean('doneShut:' + noteId) === true;
}
export function setDoneShut(noteId: string, v: boolean) {
  if (v) {
    uiStore.set('doneShut:' + noteId, true);
  } else {
    uiStore.remove('doneShut:' + noteId);
  }
}

// Vorschau beim App-Wechsel verdecken (0.132): Standard aus, Geheimer Bereich ist unabhängig davon immer verdeckt
export function coverAll(): boolean {
  return uiStore.getBoolean('coverAll') === true;
}
export function setCoverAll(v: boolean) {
  uiStore.set('coverAll', v);
  applyCoverAll(v);
}

// Nutzungsbedingungen geändert (24.11., Punkt 10 der Bedingungen): gemerkt wird der zuletzt gesehene „Stand“.
// Neue Konten bekommen den aktuellen Stand beim Anlegen (sie stimmen dort zu), bestehende sehen den Hinweis einmal.
export function termsSeen(): string {
  return uiStore.getString('termsSeen') ?? '';
}
export function setTermsSeen(stand: string) {
  uiStore.set('termsSeen', stand);
  termsSubs.forEach(f => f());
}
const termsSubs = new Set<() => void>();
export function useTermsSeen(): string {
  return useSyncExternalStore(
    f => {
      termsSubs.add(f);
      return () => termsSubs.delete(f);
    },
    termsSeen,
  );
}

// Aufteilung: seit 31.10. gibt es nur noch die neue (User: „klassisch gibt es nicht mehr“) – alter Wert 'layout' wird ignoriert.

// Face ID / Fingerabdruck für den Geheimen Bereich: nach der PIN einmal anbieten
export function secretBioAsked(user: string): boolean {
  return uiStore.getBoolean('secretBioAsked.' + user.toLowerCase()) === true;
}
export function setSecretBioAsked(user: string, v: boolean) {
  uiStore.set('secretBioAsked.' + user.toLowerCase(), v);
}

// Notizen / Passwort-Tresor aus der Ansicht nehmen (26.10., User – z. B. später ohne „Plus“). Nur ausgeblendet:
// gespeicherte Notizen/Passwörter bleiben, geteilte Notizen kommen weiter an. Neue Aufteilung: ist mindestens einer
// ausgeblendet, wandert das Zahnrad (Einstellungen) vom Kopf in die untere Leiste.
// 01.11. (User, Entwurf docs/entwuerfe/zuhause-leiste.png): Zuhause (Home Assistant, Standard AUS) als 6. Knopf rechts in der
// Leiste; Kill-Switch (Totenkopf) und SOS oben ausblendbar („es gibt Leute, die sich daran stören“) – 3× falsche PIN löscht weiter.
export type Areas = {notes: boolean; vault: boolean; home: boolean; kill: boolean; sos: boolean};
const AREA_KEY: Record<keyof Areas, [string, boolean]> = {
  notes: ['hideNotes', true],
  vault: ['hideVault', true],
  home: ['showHome', false],
  kill: ['hideKill', true],
  sos: ['hideSos', true],
}; // [MMKV-Schlüssel, Schlüssel bedeutet „ausgeblendet“]
const readArea = (k: keyof Areas) => {
  const [key, inverted] = AREA_KEY[k];
  const v = uiStore.getBoolean(key) === true;
  return inverted ? !v : v;
};
let areas: Areas = {notes: readArea('notes'), vault: readArea('vault'), home: readArea('home'), kill: readArea('kill'), sos: readArea('sos')};
const areaListeners = new Set<() => void>();
export function getAreas(): Areas {
  return areas;
}
export function setAreaShown(which: keyof Areas, shown: boolean) {
  const [key, inverted] = AREA_KEY[which];
  uiStore.set(key, inverted ? !shown : shown);
  areas = {...areas, [which]: shown};
  areaListeners.forEach(l => l());
}
export function useAreas(): Areas {
  return useSyncExternalStore(
    l => {
      areaListeners.add(l);
      return () => areaListeners.delete(l);
    },
    getAreas,
  );
}

// Schwerpunkt (17.11., User, Entwurf docs/entwuerfe/profil-start.png): eine App, drei Profile. Setzt nur die Schalter oben
// passend (nichts wird gelöscht) und bestimmt Start + Leiste: „Mein Zuhause“ startet auf Zuhause, Leiste Zuhause · Chats · +.
// Ohne gespeicherte Wahl (alle, die schon dabei sind) bleibt alles wie bisher.
export type Focus = 'home' | 'chat' | 'all';
const FOCUS_AREAS: Record<Focus, Areas> = {
  home: {home: true, notes: false, vault: false, kill: false, sos: false},
  chat: {home: false, notes: true, vault: true, kill: true, sos: true},
  all: {home: true, notes: true, vault: true, kill: true, sos: true},
};
export function getFocus(): Focus | null {
  const v = uiStore.getString('focus');
  return v === 'home' || v === 'chat' || v === 'all' ? v : null;
}
export function applyFocus(f: Focus) {
  uiStore.set('focus', f);
  (Object.keys(FOCUS_AREAS[f]) as Array<keyof Areas>).forEach(k => setAreaShown(k, FOCUS_AREAS[f][k]));
}
// „Nur Zuhause“ (18.11., User, Entwurf docs/entwuerfe/zuhause-konto.png): keine PIN in der Einführung – der Geheime Bereich
// bekommt seine PIN beim ersten Öffnen. Merker = Konto, für das die PIN noch aussteht (nur dann darf PinScreen eine NEUE
// PIN festlegen; fehlt er, bleibt eine fehlende/unlesbare PIN wie bisher „zu“).
export function pinLaterFor(): string {
  return uiStore.getString('pinLater') ?? '';
}
export function setPinLaterFor(user: string | null) {
  if (user) {
    uiStore.set('pinLater', user.toLowerCase());
  } else {
    uiStore.remove('pinLater');
  }
}
// welches Profil passt zu den Schaltern? null = „Eigene Auswahl“
export function focusOf(a: Areas): Focus | null {
  const fits = (f: Focus) => (Object.keys(FOCUS_AREAS[f]) as Array<keyof Areas>).every(k => FOCUS_AREAS[f][k] === a[k]);
  return fits('home') ? 'home' : fits('chat') ? 'chat' : fits('all') ? 'all' : null;
}
// startet die App auf Zuhause?
export const homeFirst = (a: Areas) => getFocus() === 'home' && a.home;
