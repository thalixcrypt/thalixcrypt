// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {NativeModules} from 'react-native';
import {saveOptik, type Optik} from '../theme/colors';

// Optik wechseln (0.78): Wahl speichern, dann lädt die App ihre Oberfläche neu (Anmeldung, Chats usw. bleiben).
export function switchOptik(o: Optik) {
  saveOptik(o);
  (NativeModules.Photo as {reloadApp?: () => void} | undefined)?.reloadApp?.();
}
