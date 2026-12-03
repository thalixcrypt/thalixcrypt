// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules} from 'react-native';
import {externalOpen, withExternal} from './externalDialog';

// Sicherungsdatei über das Android-Fenster "Speichern unter" / "Datei öffnen" (android/…/com/cipher/files)
type Native = {save(name: string, text: string): Promise<boolean | null>; open(): Promise<string | null>};
const m = NativeModules.BackupFile as Native | undefined;

// Während das Android-Fenster "Speichern unter"/"Öffnen" offen ist, gilt die App als "im Hintergrund".
// Der Tresor soll sich dann NICHT sperren (sonst verschwindet die Sicherungs-Seite).
export const fileDialogOpen = externalOpen;
const withDialog = withExternal;

// true = gespeichert, null = abgebrochen
export async function saveTextFile(name: string, text: string): Promise<boolean | null> {
  if (!m) {
    throw new Error('Speichern geht auf diesem Gerät nicht');
  }
  const mod = m;
  return withDialog(() => mod.save(name, text));
}

// Inhalt der gewählten Datei, null = abgebrochen
export async function openTextFile(): Promise<string | null> {
  if (!m) {
    throw new Error('Öffnen geht auf diesem Gerät nicht');
  }
  const mod = m;
  return withDialog(() => mod.open());
}
