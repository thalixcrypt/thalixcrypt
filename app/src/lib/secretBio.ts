// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {Platform} from 'react-native';
import * as Keychain from 'react-native-keychain';
import {t} from './i18n';
import {fromB64, toB64} from '../crypto/b64';

// Geheimen Bereich mit Face ID / Fingerabdruck öffnen (26.10., Tester). Im Sicherheitschip liegt seit 17.11. der Schlüssel
// des Geheimen Bereichs (vorher nur ein Merker „1“), lesbar ausschließlich mit den Gesichtern/Fingern des Handys. Die PIN bleibt der Hauptschlüssel:
// klappt Face ID nicht, kommt die PIN-Abfrage – mit den bekannten 3 Versuchen. Face ID-Fehlschläge zählen nicht.
const service = (user: string) => 'cipher.secretbio.' + user.toLowerCase();

// Funktion statt Konstante: die App-Sprache steht beim Laden der Datei noch nicht fest
export const bioName = () => (Platform.OS === 'ios' ? 'Face ID' : t('Fingerabdruck'));

export async function bioAvailable(): Promise<boolean> {
  return !!(await Keychain.getSupportedBiometryType().catch(() => null));
}

export async function hasSecretBio(user: string): Promise<boolean> {
  return !!user && (await Keychain.hasGenericPassword({service: service(user)}).catch(() => false));
}

export async function enableSecretBio(user: string, master: Uint8Array | null): Promise<boolean> {
  try {
    await Keychain.setGenericPassword('secret', master ? toB64(master) : '1', {
      service: service(user),
      accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      storage: Keychain.STORAGE_TYPE.AES_GCM,
    });
    return true;
  } catch {
    return false;
  }
}

export async function disableSecretBio(user: string) {
  await Keychain.resetGenericPassword({service: service(user)}).catch(() => {});
}

// erkannt → Schlüssel (bzw. 'legacy' = alter Merker ohne Schlüssel, 17.11.); null = abgebrochen / nicht erkannt → PIN
export async function unlockSecretBio(user: string): Promise<Uint8Array | 'legacy' | null> {
  try {
    const r = await Keychain.getGenericPassword({
      service: service(user),
      authenticationPrompt: {title: t('Geheimen Bereich öffnen'), cancel: t('PIN eingeben')},
    });
    if (!r) {
      return null;
    }
    return r.password === '1' ? 'legacy' : fromB64(r.password);
  } catch {
    return null;
  }
}
