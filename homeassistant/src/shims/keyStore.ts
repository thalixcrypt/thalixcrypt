// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Ersatz für die Schlüssel-Ablage der App (cipher/src/state/keyStore.ts, 28.10.) im Bot: dieselben JSON-Dateien wie
// der Tresor-Ersatz (secureStore.ts) – Dateien werden ganz geschrieben und getauscht, Schreibfehler werfen.
import {loadSecure, saveSecure, removeSecure} from './secureStore';
import fs from 'node:fs';
import path from 'node:path';

export const loadKey = <T>(name: string) => loadSecure<T>(name);
export async function saveKey(name: string, value: unknown) {
  await saveSecure(name, value);
}
export async function removeKey(name: string) {
  await removeSecure(name);
}
// nur die Schlüssel-Dateien (cipher.mls…), nicht die Anmeldung
export async function clearKeys() {
  const dir = path.join(process.env.THX_DATA || '/data', 'store');
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    if (f.startsWith('cipher.mls')) {
      fs.rmSync(path.join(dir, f), {force: true});
    }
  }
}
