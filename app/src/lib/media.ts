// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {t, getLang} from './i18n';
import {SERVER_URL} from '../state/serverApi';
import {withExternal} from './externalDialog';

// Sprachnachrichten, Dateien und Videos (0.51) – Handy-Teil: android/…/com/cipher/media/MediaModule.kt
// Verschlüsselt wird wie bei Fotos (src/lib/photo.ts: sealPhoto/openPhoto): eigener Schlüssel pro Anhang.

// Bis 4 MB: data (Base64, wie bisher – ältere Apps können es öffnen). Größer (0.56): big + key, die Datei liegt dann
// schon verschlüsselt unter dem übergebenen Namen in files/media (siehe SealedFile.kt).
export type PickedFile =
  | {status: 'ok'; data?: string; big?: boolean; key?: string; name: string; mime: string; size: number; ms?: number; width?: number; height?: number; thumb?: string}
  | {status: 'cancel' | 'toolarge' | 'unavailable'};

type Native = {
  recordStart(): Promise<boolean>;
  recordStop(): Promise<{data: string; ms: number} | null>;
  recordCancel(): Promise<boolean>;
  recordPause(): Promise<number>;
  recordResume(): Promise<boolean>;
  recordPreview(): Promise<{data: string; ms: number} | null>;
  seek(ms: number): Promise<boolean>;
  recordLevel(): Promise<number>;
  play(data: string, id: string): Promise<number>;
  pause(): Promise<boolean>;
  stopPlay(): Promise<boolean>;
  playStatus(): Promise<{id: string | null; pos: number; dur: number; playing: boolean}>;
  pickFile(name: string): Promise<PickedFile>;
  pickVideo(name: string): Promise<PickedFile>;
  pickVideos(names: string[]): Promise<{status: 'ok'; jobs: string[]} | {status: 'cancel'}>;
  videoJob(name: string): Promise<VideoJobState>;
  videoJobEnd(name: string): void;
  saveFile(data: string, name: string, mime: string): Promise<boolean>;
  playVideo(data: string, canSave: boolean, mime: string): Promise<boolean>;
  uploadBig(name: string, url: string, token: string): Promise<{status: number; body?: string}>;
  downloadBig(name: string, url: string, token: string, key: string): Promise<number>;
  transferProgress(name: string): Promise<number>;
  copyMedia(from: string, to: string): Promise<boolean>;
  playVideoFile(name: string, key: string, canSave: boolean, mime: string): Promise<boolean>;
  saveBigFile(name: string, key: string, title: string, mime: string): Promise<boolean>;
};
const native = (): Native | undefined => (Platform.OS === 'android' || Platform.OS === 'ios' ? (NativeModules.Media as Native | undefined) : undefined); // iPhone seit 19.10.

export const MAX_FILE_BYTES = 4_400_000; // bis hier wie bisher (ältere Apps können es öffnen)
export const BIG_FILE_BYTES = 1024 * 1024 * 1024; // große Dateien (0.56; 0.124: 500 statt 100 MB; 20.12.: 1 GB)
export const AUTO_DOWNLOAD_BYTES = 20 * 1024 * 1024; // größere erst nach Antippen laden (mobile Daten)

export async function micAllowed(): Promise<boolean> {
  if (Platform.OS === 'ios') {
    return true; // iPhone: die Aufnahme fragt selbst nach der Erlaubnis (MediaModule.swift)
  }
  if (Platform.OS !== 'android') {
    return false;
  }
  const p = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  if (await PermissionsAndroid.check(p)) {
    return true;
  }
  return (await withExternal(() => PermissionsAndroid.request(p))) === PermissionsAndroid.RESULTS.GRANTED;
}

export const recorder = {
  start: () => native()?.recordStart().catch(() => false) ?? Promise.resolve(false),
  stop: () => native()?.recordStop().catch(() => null) ?? Promise.resolve(null),
  cancel: () => native()?.recordCancel().catch(() => false) ?? Promise.resolve(false),
  level: () => native()?.recordLevel().catch(() => 0) ?? Promise.resolve(0),
  // Anhalten (12.11.): pause → Länge bisher (ms), resume → weiter aufnehmen, preview → bisher Aufgenommenes zum Anhören
  pause: () => native()?.recordPause().catch(() => -1) ?? Promise.resolve(-1),
  resume: () => native()?.recordResume().catch(() => false) ?? Promise.resolve(false),
  preview: () => native()?.recordPreview().catch(() => null) ?? Promise.resolve(null),
};

export const audio = {
  play: (data: string, id: string) => native()?.play(data, id).catch(() => -1) ?? Promise.resolve(-1),
  pause: () => native()?.pause().catch(() => false) ?? Promise.resolve(false),
  stop: () => native()?.stopPlay().catch(() => false) ?? Promise.resolve(false),
  status: () => native()?.playStatus().catch(() => null) ?? Promise.resolve(null),
  seek: (ms: number) => native()?.seek(ms).catch(() => false) ?? Promise.resolve(false),
};

// Kennung für eine neue Nachricht mit großer Datei (gleiches Format wie rid() in useMessenger)
export function newMediaId(): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  const r = (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(20));
  return Array.from(r, b => abc[b & 63]).join('');
}

// name = künftige Nachrichten-Kennung (für große Dateien)
async function pick(fn: 'pickFile' | 'pickVideo', name: string): Promise<PickedFile> {
  const m = native();
  if (!m) {
    return {status: 'unavailable'};
  }
  try {
    return await withExternal(() => m[fn](name));
  } catch {
    return {status: 'unavailable'};
  }
}
export const pickFile = (name: string) => pick('pickFile', name);
export const pickVideo = (name: string) => pick('pickVideo', name);

// Mehrere Videos (0.124): Auswahl kommt sofort zurück, vorbereitet wird danach im Handy (lib/videoQueue.ts fragt den Stand ab).
// wait = wartet · load = aus iCloud holen · prep = verkleinern/verschlüsseln · done (result) · fail · toolarge · gone (unbekannt)
export type VideoJobState = {stage: 'wait' | 'load' | 'prep' | 'done' | 'fail' | 'toolarge' | 'gone'; pct: number; thumb?: string; result?: PickedFile};
export const MAX_VIDEOS = 10;
export async function pickVideos(): Promise<string[] | 'unavailable' | null> {
  const m = native();
  if (!m?.pickVideos) {
    return 'unavailable';
  }
  try {
    const r = await withExternal(() => m.pickVideos(Array.from({length: MAX_VIDEOS}, newMediaId)));
    return r.status === 'ok' && r.jobs.length ? r.jobs : null;
  } catch {
    return 'unavailable';
  }
}
export const videoJob = {
  get: (name: string) => native()?.videoJob(name).catch(() => null) ?? Promise.resolve(null),
  end: (name: string) => native()?.videoJobEnd(name),
};

// ---------- große Dateien (0.56): alles läuft in Android direkt aus der verschlüsselten Datei
export const big = {
  // → Kennung im Fotofach, 'fail' (abgelehnt), null (kein Netz/später)
  async upload(name: string, token: string, to: string[], ttl?: number): Promise<string | 'fail' | 'later' | null> {
    const m = native();
    if (!m) {
      return 'fail';
    }
    const q = `to=${encodeURIComponent(to.join(','))}${ttl ? `&ttl=${ttl}` : ''}`;
    const r = await m.uploadBig(name, `${SERVER_URL}/api/blobs/raw?${q}`, token).catch(() => ({status: 0}) as {status: number; body?: string});
    if (r.status === 201) {
      try {
        return String(JSON.parse(r.body || '{}').id || '') || null;
      } catch {
        return null;
      }
    }
    if (r.status === -2) {
      return 'later';
    }
    return r.status >= 400 && r.status < 500 && r.status !== 429 ? 'fail' : null;
  },
  // → 200 = da und geprüft, 404/403 = weg, -1 = kaputt, 0 = kein Netz
  download: (name: string, id: string, token: string, key: string) =>
    native()?.downloadBig(name, `${SERVER_URL}/api/blobs/${id}/raw`, token, key).catch(() => 0) ?? Promise.resolve(-1),
  progress: (name: string) => native()?.transferProgress(name).catch(() => -1) ?? Promise.resolve(-1),
  copy: (from: string, to: string) => native()?.copyMedia(from, to).catch(() => false) ?? Promise.resolve(false),
  play: (name: string, key: string, canSave: boolean, mime: string) =>
    withExternal(() => native()?.playVideoFile(name, key, canSave, mime).catch(() => false) ?? Promise.resolve(false)),
  save: (name: string, key: string, title: string, mime: string) =>
    withExternal(() => native()?.saveBigFile(name, key, title, mime).catch(() => false) ?? Promise.resolve(false)),
};

export async function saveFile(data: string, name: string, mime: string): Promise<boolean> {
  try {
    return !!(await withExternal(async () => native()?.saveFile(data, name, mime)));
  } catch {
    return false;
  }
}

// canSave: „Speichern“ im Player anbieten (nicht im Geheimen Bereich, 0.54)
export async function playVideo(data: string, canSave = false, mime = 'video/mp4'): Promise<boolean> {
  try {
    return !!(await withExternal(async () => native()?.playVideo(data, canSave, mime)));
  } catch {
    return false;
  }
}

// 0:07, 1:23
export function clockOf(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// 12 KB, 3,4 MB
export function sizeOf(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const mb = (bytes / 1024 / 1024).toFixed(1);
  return `${getLang() === 'en' ? mb : mb.replace('.', ',')} MB`;
}

export const MEDIA_TEXTS = {
  get toolarge() {
    return t('Die Datei ist zu groß – höchstens 1 GB.');
  },
  get unavailable() {
    return t('Das geht auf diesem Gerät gerade nicht.');
  },
  get mic() {
    return t('Ohne Mikrofon-Erlaubnis gehen keine Sprachnachrichten. Du kannst sie in den Handy-Einstellungen bei thalixcrypt einschalten.');
  },
};
