// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules, Platform} from 'react-native';
import {withExternal} from './externalDialog';

// QR-Code scannen (0.21) – eigene Handy-Technik ohne Google-Dienste (android/…/com/cipher/qr).
// ok = Text gelesen · cancel = abgebrochen · denied = Kamera nicht erlaubt · unavailable = gibt es (noch) nicht
export type ScanResult = {status: 'ok'; text: string} | {status: 'cancel' | 'denied' | 'unavailable'};

export async function scanQr(): Promise<ScanResult> {
  const m = NativeModules.QrScanner as {scan(): Promise<ScanResult>} | undefined;
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !m) {
    return {status: 'unavailable'}; // iPhone seit 19.10. (ios/cipher/Native/QrScannerModule.swift)
  }
  try {
    return await withExternal(() => m.scan());
  } catch {
    return {status: 'unavailable'};
  }
}

export const SCAN_TEXTS = {
  denied: 'Ohne Kamera-Erlaubnis geht das Scannen nicht. Du kannst sie in den Handy-Einstellungen bei thalixcrypt einschalten.',
  unavailable: 'Scannen geht auf diesem Gerät gerade nicht.',
};
