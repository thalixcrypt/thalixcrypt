// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Ende-zu-Ende-Verschlüsselung mit MLS (RFC 9420), Verfahren X-Wing = X25519 + ML-KEM-768 (Quantenschutz).
// Schritt 1b (0.18): Schlüssel-Vorrat dieses Handys.
//  - Jedes Schlüssel-Paket hat einen öffentlichen Teil (geht zum Server) und einen geheimen Teil
//    (bleibt NUR im Tresor dieses Handys).
//  - Wer einen verschlüsselten Chat mit mir startet, holt sich beim Server eines meiner öffentlichen Pakete.
//    Kommt dann seine "Willkommen"-Nachricht, finde ich über die Paket-Kennung (ref) den passenden geheimen Teil.
//  - Ein Reserve-Paket (lastResort) bleibt immer beim Server, falls der Vorrat leer ist.
//  - 0.19: Alle Pakete tragen denselben festen Ausweis-Schlüssel (identity, Ed25519) dieses Handys.
//    Dadurch bleibt die Sicherheitsnummer gleich, auch wenn Gruppen neu gegründet werden. Ein neuer Ausweis
//    entsteht nur bei Neuinstallation / neuem Konto auf dem Handy – dann sehen die Kontakte die Warnung.

import * as mls from 'ts-mls';
import {makeKeyPackageRef} from 'ts-mls/keyPackage.js';
import {call} from '../state/serverApi';
import {removeSecure} from '../state/secureStore';
import {loadKey, saveKey, removeKey, clearKeys} from '../state/keyStore';
import {fromB64, toB64, toHex} from './b64';

import {suite} from './suite';
export {SUITE, suite} from './suite';
const STORE = 'cipher.mls';
const BATCH = 10; // so viele Pakete auf einmal hochladen
const REFILL_BELOW = 4; // nachfüllen, wenn beim Server weniger liegen
const KEEP_LOCAL = 60; // so viele (evtl. schon vergebene) geheime Teile aufheben
const RESORT_DAYS = 7; // Reserve-Paket so oft erneuern (Sicherheitsprüfung 18.11.: vorher nie – alte Willkommen blieben ewig gültig)

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};


type StoredPackage = {ref: string; pub: string; init: string; hpke: string; sig: string; created: number};
type Identity = {sign: string; pub: string};
// v2 (28.10.): Vorrat liegt in der geprüften Ablage (keyStore) und wurde danach einmal komplett neu hochgeladen
export type MlsStore = {owner: string; packages: StoredPackage[]; lastResort: StoredPackage | null; identity?: Identity; v2?: boolean};

const empty = (owner: string): MlsStore => ({owner, packages: [], lastResort: null});

// wirft, wenn der Vorrat gerade nicht lesbar ist – NIE als „leer“ behandeln (sonst neuer Ausweis, 28.10.)
export async function loadStore(owner: string): Promise<MlsStore> {
  const s = await loadKey<MlsStore>(STORE);
  return s && s.owner.toLowerCase() === owner.toLowerCase() ? s : empty(owner);
}
const saveStore = (s: MlsStore) => saveKey(STORE, s); // wirft, wenn nicht sicher gespeichert
// Abmelden: alle Schlüssel weg (auch alte Tresor-Einträge von vor dem 28.10.)
export async function clearStore() {
  await clearKeys();
  await removeSecure(STORE);
}

// öffentlichen Teil fürs Netz verpacken
export const encodePackage = (kp: mls.KeyPackage) =>
  toB64(mls.encodeMlsMessage({keyPackage: kp, wireformat: 'mls_key_package', version: 'mls10'}));

export function decodePackage(b64: string): mls.KeyPackage {
  const m = mls.decodeMlsMessage(fromB64(b64), 0)?.[0];
  if (!m || m.wireformat !== 'mls_key_package') {
    throw new Error('kein Schlüssel-Paket');
  }
  return m.keyPackage;
}

const pause = () => new Promise<void>(r => setTimeout(() => r(), 30)); // Oberfläche zwischendurch atmen lassen

const keyPair = (id: Identity) => ({signKey: fromB64(id.sign), publicKey: fromB64(id.pub)});

export async function newIdentity(): Promise<Identity> {
  const k = await (await suite()).signature.keygen();
  return {sign: toB64(k.signKey), pub: toB64(k.publicKey)};
}

// Schlüssel-Paket mit dem festen Ausweis-Schlüssel
export async function packageWith(username: string, id: Identity) {
  const cs = await suite();
  return mls.generateKeyPackageWithKey(
    {credentialType: 'basic', identity: new TextEncoder().encode(username.toLowerCase())},
    mls.defaultCapabilities(),
    mls.defaultLifetime,
    [],
    keyPair(id),
    cs,
  );
}

// Eigenes Paket zum Gründen einer Gruppe (session.ts). Wird nicht hochgeladen.
export async function ownGroupPackage(username: string) {
  const s = await loadStore(username);
  if (!s.identity) {
    throw new Error('noch kein Ausweis-Schlüssel'); // ensureKeyPackages legt ihn beim Start an
  }
  return packageWith(username, s.identity);
}

async function newPackage(username: string, id: Identity): Promise<StoredPackage> {
  const cs = await suite();
  const r = await packageWith(username, id);
  return {
    ref: toHex(await makeKeyPackageRef(r.publicPackage, cs.hash)),
    pub: encodePackage(r.publicPackage),
    init: toB64(r.privatePackage.initPrivateKey),
    hpke: toB64(r.privatePackage.hpkePrivateKey),
    sig: toB64(r.privatePackage.signaturePrivateKey),
    created: Date.now(),
  };
}

// Für eine ankommende Willkommen-Nachricht: passendes eigenes Paket (öffentlich + geheim) suchen
export function findPackage(s: MlsStore, refHex: string) {
  const p = [...s.packages, ...(s.lastResort ? [s.lastResort] : [])].find(x => x.ref === refHex);
  if (!p) {
    return null;
  }
  return {
    publicPackage: decodePackage(p.pub),
    privatePackage: {initPrivateKey: fromB64(p.init), hpkePrivateKey: fromB64(p.hpke), signaturePrivateKey: fromB64(p.sig)},
    lastResort: p === s.lastResort,
  };
}

// Benutztes Paket wegwerfen (das Reserve-Paket bleibt)
export async function forgetPackage(owner: string, refHex: string) {
  const s = await loadStore(owner);
  s.packages = s.packages.filter(p => p.ref !== refHex);
  await saveStore(s);
}

let busy = false;
// Vorrat prüfen und bei Bedarf auffüllen. Gibt zurück, wie viele Pakete beim Server liegen.
// onNewIdentity: gerade erst einen Ausweis-Schlüssel angelegt (Update von 0.18) → alte Einzelchat-Gruppen
// (mit Zufalls-Schlüsseln) verwerfen; sie werden mit dem Ausweis neu aufgebaut.
// onError: Speichern/Lesen der Schlüssel ging schief (28.10.) – die App meldet das ohne Inhalt an den Server.
export async function ensureKeyPackages(
  token: string,
  username: string,
  onNewIdentity?: () => Promise<void>,
  onError?: (e: unknown) => void,
): Promise<number | null> {
  if (busy) {
    return null;
  }
  busy = true;
  try {
    const st = await call<{count: number; lastResort: boolean}>('/api/keypackages', {}, token);
    if (!st.ok) {
      return null;
    }
    const s = await loadStore(username);
    if (!s.identity) {
      s.identity = await newIdentity();
      s.lastResort = null; // altes Reserve-Paket hat keinen Ausweis → ersetzen
      await saveStore(s); // ERST sichern (alte geheime Teile bleiben für unterwegs befindliche Willkommen)
      await onNewIdentity?.();
    }
    // v2: einmal ALLES neu hochladen – beim Server könnten Pakete liegen, deren geheimen Teil dieses Handy nie
    // speichern konnte (Fehler bis 28.10.). Das Hochladen ersetzt die komplette Liste beim Server.
    const stale = !!s.lastResort && Date.now() - s.lastResort.created > RESORT_DAYS * 86400000;
    if (st.data.count >= REFILL_BELOW && st.data.lastResort && s.lastResort && s.v2 && !stale) {
      return st.data.count;
    }
    if (stale && s.lastResort) {
      // altes Reserve-Paket wird ein normales Einmal-Paket: unterwegs befindliche Willkommen gehen noch,
      // danach wird es nach Gebrauch vergessen bzw. fällt hinten aus der Liste
      s.packages = [...s.packages, s.lastResort];
      s.lastResort = null;
    }
    if (!s.lastResort) {
      s.lastResort = await newPackage(username, s.identity);
      await pause();
    }
    const fresh: StoredPackage[] = [];
    for (let i = 0; i < BATCH; i++) {
      fresh.push(await newPackage(username, s.identity));
      await pause();
    }
    // erst lokal sichern (sonst könnte jemand ein Paket holen, dessen geheimen Teil wir verloren haben)
    s.packages = [...s.packages, ...fresh].slice(-KEEP_LOCAL);
    await saveStore(s);
    const up = await call<{count: number}>(
      '/api/keypackages',
      {method: 'PUT', body: JSON.stringify({packages: fresh.map(p => p.pub), lastResort: s.lastResort.pub})},
      token,
    );
    if (!up.ok) {
      return null;
    }
    if (!s.v2) {
      s.v2 = true;
      await saveStore(s);
    }
    return up.data.count;
  } catch (e) {
    onError?.(e);
    return null;
  } finally {
    busy = false;
  }
}

// --- Zustand der verschlüsselten Einzelchats: ein Tresor-Eintrag pro Kontakt (klein halten, oft gespeichert)
const IDX = 'cipher.mls.idx';
const peerService = (owner: string, peer: string) => `cipher.mls.p.${owner.toLowerCase()}.${peer.toLowerCase()}`;

// wirft, wenn gerade nicht lesbar (dann wird nichts gesendet/geöffnet, später neuer Versuch)
export async function loadPeerState<T>(owner: string, peer: string): Promise<T | null> {
  return loadKey<T>(peerService(owner, peer));
}

export async function savePeerState(owner: string, peer: string, st: object) {
  const svc = peerService(owner, peer);
  const idx = (await loadKey<{services: string[]}>(IDX)) ?? {services: []};
  if (!idx.services.includes(svc)) {
    idx.services.push(svc);
    await saveKey(IDX, idx);
  }
  await saveKey(svc, st); // wirft, wenn nicht sicher gespeichert → Nachricht geht nicht raus (session.ts: ERST speichern)
}

// Abmelden / Konto weg: alle Einzelchat-Schlüssel löschen
export async function clearPeerStates() {
  const idx = await loadKey<{services: string[]}>(IDX).catch(() => null);
  for (const s of idx?.services ?? []) {
    await removeKey(s);
  }
  await removeKey(IDX);
}
