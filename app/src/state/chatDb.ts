// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Die echte Chat-Ablage auf dem Handy: MMKV + Schlüssel im Tresor (Logik in chatStore.ts).
import {createMMKV} from 'react-native-mmkv';
import {makeChatStore} from './chatStore';
import {loadSecureStrict, saveSecure, removeSecure} from './secureStore';

const KEY_SERVICE = 'cipher.dbkey';

const store = makeChatStore(createMMKV({id: 'cipher.db'}), {
  load: async () => (await loadSecureStrict<{k: string}>(KEY_SERVICE))?.k ?? null, // wirft bei Lesefehler (22.10.)
  save: k => saveSecure(KEY_SERVICE, {k}),
  remove: () => removeSecure(KEY_SERVICE),
});

export const loadChats = store.load;
export const saveChats = store.save;
export const clearChats = store.clear;
