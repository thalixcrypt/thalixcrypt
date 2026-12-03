// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';

// Passwort kopieren als "sensibel" (Android zeigt keine Vorschau des Inhalts) und nach 30 s wieder löschen.
// Eigene Handy-Technik: android/…/com/cipher/files/SecureClipboardModule.kt
const m = NativeModules.SecureClipboard as {copySecret(t: string): Promise<boolean>; clearIf(t: string): Promise<boolean>} | undefined;

let timer: ReturnType<typeof setTimeout> | null = null;

export async function copySecret(text: string, clearAfterMs = 30000) {
  if (m) {
    await m.copySecret(text);
  } else {
    Clipboard.setString(text);
  }
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(async () => {
    if (m) {
      await m.clearIf(text).catch(() => false);
    } else if ((await Clipboard.getString().catch(() => '')) === text) {
      Clipboard.setString('');
    }
  }, clearAfterMs);
}
