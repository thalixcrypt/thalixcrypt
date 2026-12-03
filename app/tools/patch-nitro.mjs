// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// iPhone (20.10.): react-native-nitro-modules 0.35.9 kennt nur die alte Anmeldung `installJSIBindingsWithRuntime:`.
// React Native 0.87 ruft aber nur noch `installJSIBindingsWithRuntime:callInvoker:` auf → MMKV (Chat-/Notiz-Speicher)
// startete auf dem iPhone nicht. Dieser Patch ergänzt die neue Variante (so wie Nitro 0.37 es selbst macht).
// Betrifft nur iOS, Android bleibt unverändert. Läuft automatisch nach `npm install` (postinstall).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FILE = path.join(ROOT, 'node_modules/react-native-nitro-modules/ios/turbomodule/NativeNitroModules+NewArch.mm');
const MARK = '// cipher-patch: callInvoker';

if (!fs.existsSync(FILE)) {
  console.log('patch-nitro: Datei nicht gefunden – übersprungen');
  process.exit(0);
}
let s = fs.readFileSync(FILE, 'utf8');
if (s.includes(MARK) || s.includes('installJSIBindingsWithRuntime:(jsi::Runtime&)runtime callInvoker:')) {
  console.log('patch-nitro: schon vorhanden');
  process.exit(0);
}
const anchor = '- (void)installJSIBindingsWithRuntime:(jsi::Runtime&)runtime {';
if (!s.includes(anchor)) {
  console.error('patch-nitro: Stelle nicht gefunden – Nitro-Version geändert? Bitte prüfen.');
  process.exit(1);
}
s = s.replace(
  anchor,
  `${MARK}
- (void)installJSIBindingsWithRuntime:(jsi::Runtime&)runtime callInvoker:(const std::shared_ptr<react::CallInvoker>&)callInvoker {
  if (callInvoker != nullptr) {
    _callInvoker = callInvoker;
  }
  [self installJSIBindingsWithRuntime:runtime];
}

${anchor}`,
);
fs.writeFileSync(FILE, s);
console.log('patch-nitro: ergänzt');
