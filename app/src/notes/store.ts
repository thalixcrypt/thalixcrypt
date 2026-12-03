// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Ablage für Notizen + Passwörter (0.24): eigene verschlüsselte MMKV-Datei mit eigenem Schlüssel im Tresor.
// Getrennt von den Chats → Kill-Switch und Abmelden (Chats löschen) lassen sie unberührt (User-Entscheidung 12.10.).
// Gleiche bewährte Technik wie die Chat-Ablage (chatStore.ts: AES-256-GCM, verschleierte Namen, Sicherheitsnetz).
import {createMMKV} from 'react-native-mmkv';
import {makeChatStore} from '../state/chatStore';
import {loadSecureStrict, saveSecure, removeSecure} from '../state/secureStore';

const KEY_SERVICE = 'cipher.noteskey';

export const notesDb = makeChatStore(createMMKV({id: 'cipher.notes'}), {
  load: async () => (await loadSecureStrict<{k: string}>(KEY_SERVICE))?.k ?? null, // wirft bei Lesefehler (22.10.)
  save: k => saveSecure(KEY_SERVICE, {k}),
  remove: () => removeSecure(KEY_SERVICE),
});

// pro Konto getrennt (meldet sich auf dem Handy jemand anderes an, sieht er diese Daten nicht)
export const notesNs = (owner: string) => 'n_' + owner.trim().toLowerCase();
export const pwNs = (owner: string) => 'p_' + owner.trim().toLowerCase();
