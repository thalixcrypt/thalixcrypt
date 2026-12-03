// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {createMMKV} from 'react-native-mmkv';
import {NativeModules, Platform} from 'react-native';
import {t} from './i18n';
import {gcm} from '@noble/ciphers/aes.js';
import {toB64, fromB64} from '../crypto/b64';
import {withExternal} from './externalDialog';

// Fotos (0.30, User 12.10.): Galerie + Kamera, verkleinert (~1600 px), ohne Metadaten (macht die Handy-Technik,
// android/…/com/cipher/photo). Jedes Foto bekommt einen EIGENEN Zufallsschlüssel (AES-256-GCM).
// Server (Fotofach) und Handy-Speicher sehen nur den verschlüsselten Datensalat; der Schlüssel steht nur in der
// Ende-zu-Ende-Nachricht (bzw. im verschlüsselten Chat-Speicher).

export type PickResult = {status: 'ok'; data: string; width: number; height: number} | {status: 'cancel' | 'denied' | 'unavailable'};

type Native = {
  pick(maxSide: number): Promise<PickResult>;
  pickMany?(maxSide: number, max: number): Promise<{status: string; items?: Array<{data: string; width: number; height: number}>}>;
  capture(maxSide: number): Promise<PickResult>;
  clipboardHasImage(): Promise<boolean>;
  clipboardStamp?(): Promise<string>;
  clipboardMeta?(): Promise<{age: number; own: boolean; sig?: string}>;
  clipboardImage(maxSide: number): Promise<PickResult>;
  copyImage?(data: string): Promise<boolean>;
  waitPaste?(tag: number, maxSide: number): Promise<PickResult>;
  stopPaste?(): void;
  saveToGallery(data: string): Promise<boolean>;
  crop(data: string, x: number, y: number, size: number, out: number): Promise<string>;
  writeMedia(name: string, data: string): Promise<boolean>;
  readMedia(name: string): Promise<string | null>;
  deleteMedia(name: string): Promise<boolean>;
  listMedia(): Promise<string[]>;
  wipeMedia(): Promise<boolean>;
};
const native = (): Native | undefined => (Platform.OS === 'android' || Platform.OS === 'ios' ? (NativeModules.Photo as Native | undefined) : undefined); // iPhone seit 19.10. (ios/cipher/Native/PhotoModule.swift)

const rng = (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto;
const random = (n: number) => rng.getRandomValues(new Uint8Array(n));

// Mehrere Fotos aus der Galerie (0.82, User 23.10.: „es kann nur 1 Foto ausgewählt werden“) – höchstens 10
export async function pickPhotos(max = 10, maxSide = 1600): Promise<{status: 'ok'; items: Array<{data: string; width: number; height: number}>} | {status: 'cancel' | 'unavailable'}> {
  const m = native();
  if (!m?.pickMany) {
    const one = await pickPhoto(false, maxSide); // ältere native Teile: wie bisher ein Foto
    return one.status === 'ok' ? {status: 'ok', items: [{data: one.data, width: one.width, height: one.height}]} : {status: one.status === 'cancel' ? 'cancel' : 'unavailable'};
  }
  try {
    const r = await withExternal(() => m.pickMany!(maxSide, max));
    return r.status === 'ok' && r.items?.length ? {status: 'ok', items: r.items} : {status: 'cancel'};
  } catch {
    return {status: 'unavailable'};
  }
}

// maxSide: längste Seite in Pixeln (Fotos 1600, Profilbild 320)
export async function pickPhoto(camera: boolean, maxSide = 1600): Promise<PickResult> {
  const m = native();
  if (!m) {
    return {status: 'unavailable'};
  }
  try {
    return await withExternal(() => (camera ? m.capture(maxSide) : m.pick(maxSide)));
  } catch {
    return {status: 'unavailable'};
  }
}

// Bild aus der Zwischenablage (0.74): erst nur prüfen, ob eins da ist (für den Menüpunkt), dann auf Knopfdruck holen
// Leiste „Kopiertes Bild senden“ (0.82, User 23.10.: kam für dasselbe Bild immer wieder): nur zeigen, wenn das kopierte
// Bild noch nicht weggeklickt oder gesendet wurde. Gemerkt wird nur die Kennung des Kopiervorgangs, nie das Bild.
const clipStore = createMMKV({id: 'cipher.ui'});
const CLIP_OFFER_MS = 3 * 60 * 1000; // „Bild aus Zwischenablage“ im +-Menü bleibt immer da
export async function clipboardNewImage(): Promise<boolean> {
  try {
    const m = native();
    // 24.11. (Nutzer, Galaxy S10+): weggeklicktes/gesendetes Bild bleibt gesperrt, solange dasselbe Merkmal (ohne
    // Zeitstempel) in der Zwischenablage liegt – erst wenn etwas anderes kopiert wird (z. B. Text), gilt wieder alles wie
    // unten. Leeres Merkmal = Android lässt gerade nicht hineinsehen (kurz nach dem Zurückwechseln) → Sperre bleibt.
    // Preis: wer direkt danach ein neues Bild gleicher Art kopiert, bekommt keine Leiste (+-Menü geht weiter).
    const meta = await m?.clipboardMeta?.().catch(() => null);
    const block = clipStore.getString('clipBlock');
    if (block && meta?.sig && meta.sig !== block) {
      clipStore.remove('clipBlock');
    }
    if (!(await m?.clipboardHasImage())) {
      return false;
    }
    if (block && meta?.sig === block) {
      return false;
    }
    // 16.11. (User, Android: Leiste kam bei jedem Öffnen): Alter laut System statt „seit die App es bemerkt hat“ –
    // manche Handys melden bei jedem Start einen neuen Kopiervorgang. Eigene kopierte Bilder nie anbieten.
    if (meta?.own || (meta && meta.age >= 0 && meta.age > CLIP_OFFER_MS)) {
      return false;
    }
    const stamp = (await m?.clipboardStamp?.()) ?? '';
    if (!stamp) {
      return true;
    }
    if ((clipStore.getString('clipDone') ?? '').split('|').includes(stamp)) {
      return false;
    }
    // nur kurz nach dem Kopieren anbieten (27.10., iPhone: Leiste stand den ganzen Tag in jedem Chat):
    // Zeitpunkt, zu dem die App dieses Kopieren zum ersten Mal bemerkt hat, danach CLIP_OFFER_MS lang
    const [seenStamp, seenAt] = (clipStore.getString('clipSeen') ?? '').split('|');
    if (seenStamp !== stamp) {
      clipStore.set('clipSeen', `${stamp}|${Date.now()}`);
      return true;
    }
    return Date.now() - Number(seenAt || 0) < CLIP_OFFER_MS;
  } catch {
    return false;
  }
}
// Kennung jetzt (vor dem Einsetzen merken, siehe clipboardHandled)
export async function clipboardStampNow(): Promise<string> {
  try {
    return (await native()?.clipboardStamp?.()) ?? '';
  } catch {
    return '';
  }
}
// 04.11. (User, iPhone): Bild aus der Fotos-App liegt erst „versprochen“ in der Zwischenablage – beim Auslesen schreibt
// iOS es richtig hinein, die Kennung (changeCount) springt weiter → Leiste kam danach in jedem Chat wieder.
// Darum alle Kennungen dieses Bildes merken: vor dem Einsetzen (before), danach und beim Senden (erneuter Aufruf).
export async function clipboardHandled(before?: string) {
  try {
    const now = await clipboardStampNow();
    const done = (clipStore.getString('clipDone') ?? '').split('|').filter(Boolean);
    const add = [before, now].filter((x): x is string => !!x && !done.includes(x));
    if (add.length) {
      clipStore.set('clipDone', [...done, ...add].slice(-4).join('|'));
    }
    const sig = (await native()?.clipboardMeta?.().catch(() => null))?.sig;
    if (sig) {
      clipStore.set('clipBlock', sig);
    }
  } catch {}
}

export async function clipboardHasImage(): Promise<boolean> {
  try {
    return !!(await native()?.clipboardHasImage());
  } catch {
    return false;
  }
}
// Bild direkt ins Textfeld einfügen (27.10., User: „+ → Bild aus Zwischenablage“ unnötig): wartet, bis im Feld mit
// dieser Kennung ein Bild eingefügt wird (lange drücken → Einsetzen). Nur EIN Wartender gleichzeitig; danach neu warten.
export async function waitPastedImage(tag: number, maxSide = 1600): Promise<PickResult> {
  const m = native();
  if (!m?.waitPaste) {
    return {status: 'unavailable'};
  }
  try {
    return await m.waitPaste(tag, maxSide);
  } catch {
    return {status: 'cancel'};
  }
}
export function stopPastedImage() {
  try {
    native()?.stopPaste?.();
  } catch {}
}

export async function pastePhoto(maxSide = 1600): Promise<PickResult> {
  const m = native();
  if (!m) {
    return {status: 'unavailable'};
  }
  try {
    return await m.clipboardImage(maxSide);
  } catch {
    return {status: 'cancel'};
  }
}

// JPEG (Base64) → {sealed: iv‖Datensalat als Base64, key: Base64}
export function sealPhoto(jpegB64: string): {sealed: string; key: string} {
  const key = random(32);
  const iv = random(12);
  const ct = gcm(key, iv).encrypt(fromB64(jpegB64));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv);
  all.set(ct, 12);
  return {sealed: toB64(all), key: toB64(key)};
}

// Gegenstück; wirft, wenn Schlüssel falsch oder Daten verändert (GCM prüft das)
export function openPhoto(sealedB64: string, keyB64: string): string {
  const all = fromB64(sealedB64);
  return toB64(gcm(fromB64(keyB64), all.subarray(0, 12)).decrypt(all.subarray(12)));
}

// --- verschlüsselte Fotos auf dem Handy (privater App-Ordner), Name = Nachrichten-Kennung
export const media = {
  write: (name: string, sealed: string) => native()?.writeMedia(name, sealed) ?? Promise.resolve(false),
  read: (name: string) => native()?.readMedia(name).catch(() => null) ?? Promise.resolve(null),
  remove: (name: string) => {
    shown.delete(name);
    return native()?.deleteMedia(name).catch(() => false) ?? Promise.resolve(false);
  },
  list: () => native()?.listMedia().catch(() => [] as string[]) ?? Promise.resolve([] as string[]),
  wipe: () => {
    shown.clear();
    return native()?.wipeMedia().catch(() => false) ?? Promise.resolve(false);
  },
};

// Bild in die Zwischenablage (0.81): JPEG ohne Metadaten
export async function copyImage(jpegB64: string): Promise<boolean> {
  try {
    return !!(await native()?.copyImage?.(jpegB64));
  } catch {
    return false;
  }
}

export async function saveToGallery(jpegB64: string): Promise<boolean> {
  try {
    return !!(await withExternal(async () => native()?.saveToGallery(jpegB64))); // Erlaubnis-Fenster sperrt den Geheimen Bereich nicht
  } catch {
    return false;
  }
}

// Entschlüsselte Fotos fürs Anzeigen kurz im Arbeitsspeicher behalten (höchstens 12, nie auf die Platte)
const shown = new Map<string, string>();
export async function photoUri(name: string, key: string): Promise<string | null> {
  const hit = shown.get(name);
  if (hit) {
    shown.delete(name);
    shown.set(name, hit); // zuletzt benutzt nach hinten
    return hit;
  }
  const sealed = await media.read(name);
  if (!sealed) {
    return null;
  }
  try {
    const uri = 'data:image/jpeg;base64,' + openPhoto(sealed, key);
    shown.set(name, uri);
    while (shown.size > 12) {
      shown.delete(shown.keys().next().value as string);
    }
    return uri;
  } catch {
    return null;
  }
}
export const forgetShown = () => shown.clear();

export const PHOTO_TEXTS = {
  get denied() {
    return t('Ohne Kamera-Erlaubnis geht das Aufnehmen nicht. Du kannst sie in den Handy-Einstellungen bei thalixcrypt einschalten.');
  },
  get unavailable() {
    return t('Fotos gehen auf diesem Gerät gerade nicht.');
  },
};

// Quadratischen Ausschnitt eines JPEG (Base64) herausschneiden und auf out×out verkleinern (Profilbild, 0.41)
export async function cropPhoto(jpegB64: string, x: number, y: number, size: number, out: number): Promise<string | null> {
  try {
    return (await native()?.crop(jpegB64, x, y, size, out)) ?? null;
  } catch {
    return null;
  }
}
