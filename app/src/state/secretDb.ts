// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Ablage der geheimen Chats (17.11.): eigene MMKV-Datei, Schlüssel nur bei offenem Bereich (secretArea.ts).
// - Chats: wie die offene Ablage (chatStore.ts), aber mit dem Ablage-Schlüssel aus dem Hauptgeheimnis.
// - Einwurf (Bereich zu): versiegelte Einträge „p:<zufall>“ (secretKey.sealTo) – nur einwerfen, lesen erst nach PIN.
import {createMMKV} from 'react-native-mmkv';
import {makeChatStore} from './chatStore';
import {openDrop, sealTo, storeKey} from '../crypto/secretKey';
import {toB64} from '../crypto/b64';

const db = createMMKV({id: 'cipher.sdb'});

export function secretChatStore(master: Uint8Array) {
  const k = toB64(storeKey(master));
  return makeChatStore(db, {load: async () => k, save: async () => {}, remove: async () => {}});
}

export function dropSecret(pub: string, key: string, value: unknown) {
  db.set('p:' + key, sealTo(pub, value));
}

// alle Einwürfe lesen (Reihenfolge nach Schlüssel = Zeit + Zähler)
export function readDrops<T>(master: Uint8Array): Array<{key: string; value: T}> {
  return db
    .getAllKeys()
    .filter(k => k.startsWith('p:'))
    .sort()
    .map(k => ({key: k.slice(2), value: openDrop<T>(master, db.getString(k))}))
    .filter((x): x is {key: string; value: T} => x.value !== null);
}

export function removeDrops(keys: string[]) {
  keys.forEach(k => db.remove('p:' + k));
  if (keys.length) {
    db.trim();
  }
}

// 3× falsche PIN / Kill-Switch / Abmelden: alle geheimen Nachrichten weg (geht auch bei geschlossenem Bereich)
export function wipeSecretDb() {
  db.clearAll();
  db.trim();
}
