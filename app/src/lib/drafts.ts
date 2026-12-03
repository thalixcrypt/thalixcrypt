// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Angefangene, nicht gesendete Nachrichten pro Chat (27.10., User: „Chat verlassen → Geschriebenes weg“).
// Nur im Arbeitsspeicher – nichts landet unverschlüsselt auf der Platte. Kill-Switch/3× PIN/Abmelden leeren sie.
import {useSyncExternalStore} from 'react';

const drafts = new Map<string, string>();
// Chatliste zeigt den Entwurf gelb unter dem Chat (User 30.10.) → Zeilen hören mit
const listeners = new Set<() => void>();
const changed = () => listeners.forEach(f => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const useDraft = (chatId: string) => useSyncExternalStore(subscribe, () => getDraft(chatId));

export const getDraft = (chatId: string) => drafts.get(chatId) ?? '';

export function saveDraft(chatId: string, text: string) {
  if (text === getDraft(chatId) || (!text.trim() && !drafts.has(chatId))) {
    return;
  }
  if (text.trim()) {
    drafts.set(chatId, text);
  } else {
    drafts.delete(chatId);
  }
  changed();
}

export function clearDrafts() {
  drafts.clear();
  changed();
}
