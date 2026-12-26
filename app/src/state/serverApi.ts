// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {NativeModules, Platform} from 'react-native';
import {MAIN_SERVER, serverChoice} from '../lib/serverChoice';
import {noteUpdateRequired} from '../lib/updateGate';
import {APP_BUILD} from './appVersion';

// Verbindung zum Server ("Briefträger").
//  - Handy-Version (fertig gebaute APK): der Server https://thalixcrypt.de (oder ein selbst gewählter eigener Server).
//    Alles läuft über https.
//  - Simulator-Version (__DEV__): der Mac (Android-Simulator: 10.0.2.2, iPhone-Simulator: localhost) – dort läuft
//    entweder der Weiterleiter oder zum Testen ein eigener Server.
//  - iPhone-Simulator mit fertiger Version (22.10.): eigener Test-Server auf dem Mac (Port 8788, eigene Test-Daten,
//    tools/test-server.sh) – damit lässt sich die iPhone-App ohne echte Konten durchtesten. Echte iPhones: nie.
const IOS_SIMULATOR = Platform.OS === 'ios' && !!(NativeModules.Photo as {isSimulator?: boolean} | undefined)?.isSimulator;
//  - Eigener Server (30.11.): gewählt auf der Anmelde-Seite bzw. Einstellungen → Server, gilt ab dem nächsten Start (auch im Simulator).
export const SERVER_URL = serverChoice()?.u ?? (__DEV__
  ? Platform.OS === 'android'
    ? 'http://10.0.2.2:8787'
    : 'http://localhost:8787'
  : IOS_SIMULATOR
    ? 'http://localhost:8788'
    : MAIN_SERVER);

const TIMEOUT_MS = 6000;

// detail (0.80): warum es nicht ging – 'timeout' (keine Antwort), 'abgebrochen' (Leitung bewusst neu aufgebaut) oder die Meldung des Handys
export type Result<T> = {ok: true; data: T} | {ok: false; error: string; status?: number; detail?: string};

// Lange Abhol-Leitungen (Warten auf neue Nachrichten). Kommt die App aus dem Hintergrund zurück, sind sie
// oft schon tot (Android kappt die Verbindung) → abbrechen und sofort neu verbinden statt bis 35 s zu warten.
const longPolls = new Set<AbortController>();
// Wann der Server zuletzt überhaupt geantwortet hat (0.80, für die Anzeige „Warum offline?“)
let lastAnswer = 0;
export const lastServerAnswer = () => lastAnswer;
export function abortLongPolls() {
  longPolls.forEach(c => c.abort());
  longPolls.clear();
}

export async function call<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
  timeoutMs = TIMEOUT_MS,
  longPoll = false,
): Promise<Result<T>> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  if (longPoll) {
    longPolls.add(controller);
  }
  try {
    const res = await fetch(SERVER_URL + path, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-App-Build': String(APP_BUILD), // 0.140: Pflicht-Update (Server 0.38.3) + Versions-Statistik
        ...(token ? {Authorization: `Bearer ${token}`} : {}),
        ...(init.headers || {}),
      },
    });
    lastAnswer = Date.now();
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 426 && body.error === 'update_required') {
        noteUpdateRequired(body.min);
      }
      return {ok: false, error: body.error || 'server_error', status: res.status};
    }
    return {ok: true, data: body as T};
  } catch (e) {
    const detail = timedOut ? 'timeout' : controller.signal.aborted ? 'abgebrochen' : String((e as Error)?.message || e).slice(0, 120);
    return {ok: false, error: 'offline', detail}; // Server nicht erreichbar
  } finally {
    clearTimeout(timer);
    longPolls.delete(controller);
  }
}

export type NameCheck = 'free' | 'taken' | 'invalid' | 'offline';

export async function checkUsername(name: string): Promise<NameCheck> {
  const r = await call<{available: boolean; reason?: string}>(`/api/username/${encodeURIComponent(name)}`);
  if (!r.ok) {
    return 'offline';
  }
  if (r.data.available) {
    return 'free';
  }
  return r.data.reason === 'invalid' ? 'invalid' : 'taken';
}

export async function registerAccount(data: {
  username: string;
  password: string;
  recoveryPhrase: string; // seit 12.10. Pflicht, keine E-Mail mehr
}) {
  return call<{token: string; username: string}>('/api/register', {method: 'POST', body: JSON.stringify(data)});
}

export async function login(username: string, password: string) {
  return call<{token: string; username: string}>('/api/login', {
    method: 'POST',
    body: JSON.stringify({username, password}),
  });
}

export async function getMe(token: string) {
  return call<{username: string; created: string; hasRecovery?: boolean}>('/api/me', {}, token); // hasRecovery ab Server 0.7.2
}

export async function recoverAccount(username: string, recoveryPhrase: string, newPassword: string) {
  return call<{token: string; username: string}>('/api/recover', {
    method: 'POST',
    body: JSON.stringify({username, recoveryPhrase, newPassword}),
  });
}

export async function logoutAccount(token: string) {
  return call<{ok: boolean}>('/api/logout', {method: 'POST'}, token);
}

export async function findUser(name: string, token: string) {
  return call<{exists: boolean; username?: string}>(`/api/users/${encodeURIComponent(name)}`, {}, token);
}

// --- App-Updates (Testphase: neueste Version liegt auf dem cipher-Server) ---
// build/version/notes = die allen angekündigte Version; latest = die neueste (ab Server 0.17.0, für 3× „pt“)
export type LatestApp = {build: number; version: string; notes: string; size: number; latest?: {build: number; version: string; notes: string}};

export async function getLatestApp() {
  return call<LatestApp>('/api/app/latest');
}

export const DOWNLOAD_URL = SERVER_URL + '/download/cipher.apk';

// --- Welche Server-Version läuft? (ab 0.3.0 kann er Nachrichten zustellen)
export async function getHealth() {
  return call<{ok: boolean; version: string}>('/api/health');
}

// --- Nutzer-Zähler: Anzahl aller Konten (ab Server 0.7.1, ohne Anmeldung, keine Namen)
export async function getUserCount() {
  return call<{users: number; humans?: number}>('/api/stats/users'); // humans ab Server 0.38.5
}

// --- Rettungsschlüssel nachträglich festlegen (ab Server 0.7.2, Konten ohne 12 Wörter)
export async function setRecovery(token: string, password: string, recoveryPhrase: string) {
  return call<{ok: boolean}>('/api/recovery', {method: 'PUT', body: JSON.stringify({password, recoveryPhrase})}, token);
}

// --- Konto endgültig löschen (braucht das Passwort). Server entfernt Konto, Kontakte, Gruppen-Mitgliedschaften, Schlüssel.
export async function deleteAccount(token: string, password: string) {
  return call<{ok: boolean}>('/api/me', {method: 'DELETE', body: JSON.stringify({password})}, token);
}

// --- Fotofach (ab Server 0.8.0): verschlüsselte Fotos hochladen / abholen / als abgeholt melden
export async function uploadBlob(token: string, data: string, to: string[], ttl?: number) {
  return call<{id: string}>('/api/blobs', {method: 'POST', body: JSON.stringify({data, to, ttl})}, token, 60000);
}
export async function fetchBlob(token: string, id: string) {
  return call<{data: string}>('/api/blobs/' + id, {}, token, 60000);
}
export async function blobDone(token: string, id: string) {
  return call<{ok: boolean}>(`/api/blobs/${id}/done`, {method: 'POST'}, token);
}
export async function deleteBlob(token: string, id: string) {
  return call<{ok: boolean}>('/api/blobs/' + id, {method: 'DELETE'}, token);
}

// --- Passwort ändern (ab Server 0.18.0): auf dem angemeldeten Handy, die App verlangt vorher die PIN
// ab Server 0.34.0 Pflicht: altes Passwort ODER die 12 Wörter
export async function changePassword(token: string, newPassword: string, proof: {oldPassword: string} | {recoveryPhrase: string}) {
  return call<{ok: boolean}>('/api/password', {method: 'PUT', body: JSON.stringify({newPassword, ...proof})}, token, 20000);
}

// --- Problem melden (ab Server 0.16.0): Text + auf Wunsch App-/Android-Version und Handy-Modell
export async function sendFeedback(token: string, text: string, info?: Record<string, string>) {
  return call<{ok: boolean}>('/api/feedback', {method: 'POST', body: JSON.stringify({text, ...(info ? {info} : {})})}, token, 15000);
}
// --- Nutzer melden (ab Server 0.37.0, App-Store-Regel 1.2): Grund + nur auf Wunsch die letzten 5 Nachrichten des Gemeldeten
export type ReportReason = 'spam' | 'abuse' | 'content' | 'other';
export async function reportUser(token: string, r: {user: string; reason: ReportReason; group?: boolean; blocked?: boolean; msgs?: {at: number; text: string}[]}) {
  return call<{ok: boolean}>('/api/report', {method: 'POST', body: JSON.stringify(r)}, token, 15000);
}
// --- Bestehenden Kontakt blockieren (ab Server 0.16.0)
export async function blockUser(token: string, name: string) {
  return call<{ok: boolean}>('/api/blocks', {method: 'POST', body: JSON.stringify({name})}, token);
}

// --- Zahl am App-Symbol (ab Server 0.27.0): nur die Anzahl ungelesener Nachrichten, damit der Weckruf sie mitbringt
export async function putBadge(token: string, n: number) {
  return call<{ok: boolean}>('/api/badge', {method: 'PUT', body: JSON.stringify({n})}, token);
}

// --- Stummschalten (ab Server 0.20.0): ganze Liste {username | 'g:<gid>': bis (ms)} – der Server lässt dafür die Nachrichten-Weckrufe weg
export async function putMutes(token: string, mutes: Record<string, number>) {
  return call<{ok: boolean}>('/api/mutes', {method: 'PUT', body: JSON.stringify({mutes})}, token);
}

// --- Anrufe (ab Server 0.10.0): Zugangsdaten für den Vermittlungs-Server (gelten einige Stunden)
export type IceServer = {urls: string[]; username?: string; credential?: string};
export async function getTurn(token: string) {
  return call<{iceServers: IceServer[]}>('/api/turn', {}, token);
}
