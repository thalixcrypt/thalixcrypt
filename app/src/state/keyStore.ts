// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Ablage der Verschlüsselungs-Schlüssel (MLS-Vorrat, Einzelchat-Zustände) – seit 28.10. verschlüsselt in MMKV
// statt als große Tresor-Einträge (Grund: sealedKv.ts). Alte Tresor-Einträge werden beim ersten Lesen umgezogen.
// Im Home-Assistant-Bot ersetzt durch src/shims/keyStore.ts.
import {Platform} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {makeSealedKv} from './sealedKv';
import {loadSecureStrict, saveSecure, removeSecure} from './secureStore';

const kv = makeSealedKv(createMMKV({id: 'cipher.keys'}), {
  load: async () => (await loadSecureStrict<{k: string}>('cipher.keyskey'))?.k ?? null,
  save: k => saveSecure('cipher.keyskey', {k}),
  remove: () => removeSecure('cipher.keyskey'),
});

// null = gibt es nicht · wirft = gerade nicht lesbar
export async function loadKey<T>(name: string): Promise<T | null> {
  const v = await kv.get<T>(name);
  if (v !== null) {
    return v;
  }
  let old: T | null;
  try {
    old = await loadSecureStrict<T>(name); // Stand vor dem 28.10. im Tresor?
  } catch (e) {
    // Android: der Tresor hängt nicht an der Bildschirmsperre – ein Lesefehler heißt, der alte Eintrag ist kaputt
    // (genau der Fehlerfall vom 28.10.). Dann neu anfangen statt für immer zu hängen. iPhone: evtl. nur gesperrt.
    if (Platform.OS !== 'android') {
      throw e;
    }
    old = null;
  }
  if (old === null) {
    return null;
  }
  await kv.set(name, old); // erst sicher umgezogen …
  await removeSecure(name); // … dann alten Eintrag weg
  return old;
}

// wirft, wenn nicht sicher gespeichert
export const saveKey = (name: string, value: unknown) => kv.set(name, value);

export async function removeKey(name: string) {
  await kv.remove(name);
  await removeSecure(name);
}

export const clearKeys = () => kv.clear();
