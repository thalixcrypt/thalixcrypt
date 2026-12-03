// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Geheimer Bereich offen/zu (17.11.) – hält das Hauptgeheimnis M nur, solange der Bereich offen ist.
// Logik der Schlüssel: src/crypto/secretKey.ts. Die Chat-Ablage hängt sich mit onSecretChange an
// (öffnen = geheime Chats laden + Eingeworfenes einsortieren, schließen = speichern + aus dem Speicher werfen).
import {createSecret, masterFits, openSecret, rewrapSecret, type LockKind, type SecretRec} from '../crypto/secretKey';
import {loadSecureStrict, removeSecure, saveSecure} from './secureStore';

const REC = 'cipher.secretvault';

let rec: SecretRec | null = null;
let broken = false; // Eintrag da, aber gerade nicht lesbar → Bereich bleibt zu (nichts überschreiben)
let master: Uint8Array | null = null;
let readyP: Promise<void> | null = null;
let chain: Promise<unknown> = Promise.resolve(); // Öffnen/Schließen nacheinander

type Listener = (open: boolean, m: Uint8Array) => Promise<void> | void;
const listeners = new Set<Listener>();
const uiListeners = new Set<() => void>();

export function onSecretChange(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function onSecretUi(fn: () => void) {
  uiListeners.add(fn);
  return () => {
    uiListeners.delete(fn);
  };
}
const tellUi = () => uiListeners.forEach(f => f());

export function secretReady(): Promise<void> {
  if (!readyP) {
    readyP = loadSecureStrict<SecretRec>(REC)
      .then(r => {
        rec = r && r.v === 1 ? r : null;
      })
      .catch(() => {
        broken = true;
      });
  }
  return readyP;
}

// Gibt es den eigenen Schlüssel schon? (sonst: alte Ablage, geheime Chats liegen noch beim offenen Schlüssel)
export const hasSecretVault = () => !!rec || broken;
export const secretBroken = () => broken;
export const secretKind = (): LockKind => rec?.kind ?? 'pin4';
export const secretUnlocked = () => !!master;
export const secretMaster = () => master;
export const secretPub = () => rec?.pub ?? null;

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

async function store(r: SecretRec) {
  await saveSecure(REC, r);
  const back = await loadSecureStrict<SecretRec>(REC);
  if (!back || back.wrap !== r.wrap) {
    throw new Error('Schlüssel des Geheimen Bereichs konnte nicht gespeichert werden');
  }
  rec = r;
  broken = false;
}

async function becomeOpen(m: Uint8Array) {
  master = m;
  for (const l of listeners) {
    await l(true, m);
  }
  tellUi();
}

// Erste PIN (Einführung) oder Umzug von der alten PIN-Prüfung – öffnet den Bereich gleich
export function setupSecret(secret: string, kind: LockKind): Promise<void> {
  return serial(async () => {
    const {rec: r, master: m} = await createSecret(secret, kind);
    await store(r);
    await becomeOpen(m);
  });
}

// true = richtige PIN/Passwort, Bereich jetzt offen
export function unlockSecret(secret: string): Promise<boolean> {
  return serial(async () => {
    if (!rec) {
      return false;
    }
    if (master) {
      return !!(await openSecret(rec, secret));
    }
    const m = await openSecret(rec, secret);
    if (!m) {
      return false;
    }
    await becomeOpen(m);
    return true;
  });
}

// Face ID / Fingerabdruck liefern M direkt
export function unlockWithMaster(m: Uint8Array): Promise<boolean> {
  return serial(async () => {
    if (!rec || !masterFits(rec, m)) {
      return false;
    }
    if (!master) {
      await becomeOpen(m);
    }
    return true;
  });
}

export function lockSecret(): Promise<void> {
  return serial(async () => {
    if (!master) {
      return;
    }
    const m = master;
    for (const l of listeners) {
      await Promise.resolve(l(false, m)).catch(() => {});
    }
    master = null;
    tellUi();
  });
}

// PIN/Art ändern – nur bei offenem Bereich
export function changeSecret(secret: string, kind: LockKind): Promise<void> {
  return serial(async () => {
    if (!rec || !master) {
      throw new Error('Geheimer Bereich ist zu');
    }
    await store(await rewrapSecret(rec, master, secret, kind));
    tellUi();
  });
}

// Abmelden: alles weg
export function removeSecretVault(): Promise<void> {
  return serial(async () => {
    master = null;
    rec = null;
    broken = false;
    await removeSecure(REC);
    tellUi();
  });
}
