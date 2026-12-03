// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Ersatz für den Handy-Tresor (Keychain) im Home-Assistant-Bot: JSON-Dateien im privaten Add-on-Ordner /data/store
// (nur das Add-on kann ihn lesen; Home Assistant sichert ihn mit seinen Backups mit).
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(process.env.THX_DATA || '/data', 'store');
const file = (service: string) => path.join(DIR, service.replace(/[^A-Za-z0-9._-]/g, '_') + '.json');

export async function loadSecure<T>(service: string): Promise<T | null> {
  try {
    return JSON.parse(fs.readFileSync(file(service), 'utf8')) as T;
  } catch {
    return null;
  }
}
export const loadSecureStrict = loadSecure;

export async function saveSecure(service: string, value: unknown): Promise<boolean> {
  fs.mkdirSync(DIR, {recursive: true, mode: 0o700});
  const f = file(service);
  fs.writeFileSync(f + '.tmp', JSON.stringify(value), {mode: 0o600});
  fs.renameSync(f + '.tmp', f); // erst ganz schreiben, dann tauschen – kein halber Stand bei Stromausfall
  return true;
}

export async function removeSecure(service: string): Promise<boolean> {
  try {
    fs.unlinkSync(file(service));
  } catch {}
  return true;
}
