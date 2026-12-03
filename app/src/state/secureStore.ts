// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import * as Keychain from 'react-native-keychain';
import {Platform} from 'react-native';

// Dauerhaftes Speichern im geschützten Tresor des Handys
// (Android: Keystore, verschlüsselt mit AES-GCM · iPhone: Schlüsselbund).
// Nur auf diesem Gerät lesbar, nicht in Sicherungen, andere Apps kommen nicht heran.

// iPhone (21.10., User + Testerin „ohne Grund ausgeloggt“): mit WHEN_UNLOCKED war der Schlüsselbund bei gesperrtem
// Handy nicht lesbar. Weckt eine Benachrichtigung die App im Hintergrund, fand sie keine Anmeldung und hielt sich für
// abgemeldet. Jetzt AFTER_FIRST_UNLOCK (lesbar ab dem ersten Entsperren nach dem Einschalten – üblich für Messenger),
// weiterhin nur auf diesem Gerät, nicht in Sicherungen. Alte Einträge werden beim ersten Lesen umgestellt (migrate).
const opts = (service: string) => ({
  service,
  accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
});
const migrated = new Set<string>();

async function put(service: string, value: object) {
  try {
    await Keychain.setGenericPassword('cipher', JSON.stringify(value), opts(service));
  } catch {
    // Speichern fehlgeschlagen – App läuft trotzdem weiter (nur ohne Merken)
  }
}

async function get<T>(service: string): Promise<T | null> {
  try {
    const r = await Keychain.getGenericPassword({service});
    if (r && Platform.OS === 'ios' && !migrated.has(service)) {
      migrated.add(service);
      await Keychain.setGenericPassword('cipher', r.password, opts(service)).catch(() => {});
    }
    return r ? (JSON.parse(r.password) as T) : null;
  } catch {
    return null;
  }
}

async function remove(service: string) {
  try {
    await Keychain.resetGenericPassword({service});
  } catch {
    // nichts zu tun
  }
}

// --- Anmeldung (Username + Anmelde-Ausweis vom Server)
export type StoredSession = {username: string; token: string};
const SESSION = 'cipher.session';
export const saveSession = (s: StoredSession) => put(SESSION, s);
export const loadSession = () => get<StoredSession>(SESSION);
export const clearSession = () => remove(SESSION);

// --- PIN des Geheimen Bereichs + verbleibende Versuche
// (Versuche werden mitgespeichert, damit ein Neustart der App sie NICHT zurücksetzt)
// Ab 0.21 nur noch als Prüfwert (check, src/crypto/pinHash.ts); "pin" gibt es nur noch in alten Einträgen.
export type StoredPin = {pin?: string; check?: {hash: string; salt: string}; attemptsLeft: number};
const PIN = 'cipher.pin';
export const savePin = (p: StoredPin) => put(PIN, p);
export const loadPin = () => get<StoredPin>(PIN);
// streng (0.131): Lesefehler wirft – dann darf die App die PIN weder durch eine Ersatz-PIN ersetzen noch überschreiben
export const loadPinStrict = () => loadSecureStrict<StoredPin>(PIN);

// --- Einstellungen (z.B. Beispiel-Chats anzeigen)
export type StoredPrefs = {showDemo?: boolean; lang?: 'auto' | 'de' | 'en' | 'uk'}; // showDemo: alt (Beispiel-Chats bis 0.87), wird nicht mehr gelesen // lang: Sprache der App (0.51)
const PREFS = 'cipher.prefs';
export const savePrefs = (p: StoredPrefs) => put(PREFS, p);
export const loadPrefs = () => get<StoredPrefs>(PREFS);

// --- allgemein (z.B. Schlüssel der Ende-zu-Ende-Verschlüsselung, 0.18)
export const saveSecure = (service: string, value: object) => put(service, value);
export const loadSecure = <T,>(service: string) => get<T>(service);
// Streng (22.10.): null NUR, wenn es den Eintrag sicher nicht gibt; ein Lesefehler wirft (z. B. Handy gesperrt).
// Für Datenschlüssel: „fehlt sicher“ heißt, die alten Daten sind nicht mehr zu entschlüsseln.
export async function loadSecureStrict<T>(service: string): Promise<T | null> {
  const r = await Keychain.getGenericPassword({service});
  if (!r) {
    return null;
  }
  if (Platform.OS === 'ios' && !migrated.has(service)) {
    migrated.add(service);
    await Keychain.setGenericPassword('cipher', r.password, opts(service)).catch(() => {});
  }
  return JSON.parse(r.password) as T;
}
export const removeSecure = (service: string) => remove(service);
