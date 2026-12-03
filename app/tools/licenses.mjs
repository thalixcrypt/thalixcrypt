// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Open-Source-Lizenzen (0.59): erzeugt src/legal/licenses.json für die Seite „Open-Source-Lizenzen“ in der App.
//   node tools/licenses.mjs
// Nimmt alle Bausteine, die in der App stecken (dependencies aus package.json mit ihren Unter-Bausteinen;
// bei react-native und Firebase nur das Paket selbst, deren Bau-Werkzeuge landen nicht in der App),
// dazu die Android-Bibliotheken von Hand. Pro Baustein: Name, Version, Lizenz, Copyright-Zeilen.
// Jede Lizenzart steht einmal im vollen Wortlaut (die Lizenzen verlangen Copyright-Hinweis + Lizenztext).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const NM = path.join(ROOT, 'node_modules');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const LEAF = new Set(['react-native', '@react-native-firebase/app', '@react-native-firebase/messaging', '@react-native/new-app-screen']);

const found = new Map();
function walk(name) {
  if (found.has(name)) {
    return;
  }
  let j;
  try {
    j = JSON.parse(fs.readFileSync(path.join(NM, name, 'package.json'), 'utf8'));
  } catch {
    return;
  }
  if (name === '@react-native/new-app-screen') {
    return; // Vorlage, wird in der App nicht benutzt
  }
  const license = String(j.license || (j.licenses || []).map(x => x.type).join(' OR ') || 'siehe Paket');
  found.set(name, {name, version: j.version, license, copyright: copyrightOf(name, j)});
  if (!LEAF.has(name)) {
    Object.keys(j.dependencies || {}).forEach(walk);
  }
}

function copyrightOf(name, j) {
  const dir = path.join(NM, name);
  const file = fs.readdirSync(dir).find(f => /^(licen[sc]e|copying)(\.(md|txt))?$/i.test(f));
  if (file) {
    const lines = fs
      .readFileSync(path.join(dir, file), 'utf8')
      .split('\n')
      .map(l => l.trim())
      .filter(l => /^(copyright|\(c\)|©)/i.test(l) && !/copyright (owner|holder|notice|license)/i.test(l));
    if (lines.length) {
      return [...new Set(lines)].slice(0, 4);
    }
  }
  const a = typeof j.author === 'string' ? j.author : j.author?.name;
  return a ? [`Copyright (c) ${a.replace(/\s*<.*?>|\s*\(.*?\)/g, '')}`] : [];
}

Object.keys(pkg.dependencies).forEach(walk);

const NATIVE = [
  ['Hermes JavaScript Engine', 'MIT', 'Copyright (c) Meta Platforms, Inc. and affiliates.'],
  ['Yoga, Fresco, SoLoader', 'MIT', 'Copyright (c) Meta Platforms, Inc. and affiliates.'],
  ['fbjni, Folly', 'Apache-2.0', 'Copyright (c) Meta Platforms, Inc. and affiliates.'],
  ['AndroidX, CameraX', 'Apache-2.0', 'Copyright (C) The Android Open Source Project'],
  ['Firebase Android SDK (Benachrichtigungen)', 'Apache-2.0', 'Copyright Google LLC'],
  ['ZXing (QR-Codes lesen)', 'Apache-2.0', 'Copyright (C) ZXing authors'],
  ['BlurView (Glas-Leiste, Android)', 'Apache-2.0', 'Copyright (C) 2016 Dmitry Saviuk'],
  ['WebRTC (Anrufe)', 'BSD-3-Clause', 'Copyright (c) The WebRTC project authors. All rights reserved.'],
  ['MMKV (Speicher)', 'BSD-3-Clause', 'Copyright (C) 2018 THL A29 Limited, a Tencent company. All rights reserved.'],
  ['OkHttp, Okio', 'Apache-2.0', 'Copyright (C) Square, Inc.'],
  ['Kotlin Standard Library', 'Apache-2.0', 'Copyright JetBrains s.r.o. and Kotlin Programming Language contributors.'],
  ['Boost', 'BSL-1.0', 'Copyright the Boost authors'],
  ['double-conversion, glog', 'BSD-3-Clause', 'Copyright Google Inc.'],
  ['{fmt}', 'MIT', 'Copyright (c) Victor Zverovich and {fmt} contributors'],
].map(([name, license, c]) => ({name, version: '', license, copyright: [c]}));

const items = [...found.values()].sort((a, b) => a.name.localeCompare(b.name)).concat(NATIVE);

// Volltexte: aus einem Paket mit der jeweiligen Lizenz (ohne Copyright-Zeilen), Apache aus react-native-webrtc o. ä.
// Volltexte, die in keinem App-Baustein vollständig liegen: aus anderen Paketen im Ordner (gleicher Lizenztext)
const FALLBACK = {'Apache-2.0': 'baseline-browser-mapping/LICENSE.txt', ISC: 'anymatch/LICENSE'};
function textOf(spdx) {
  const cands = [...found.values()].filter(it => it.license === spdx).map(it => it.name);
  if (FALLBACK[spdx]) {
    cands.push(FALLBACK[spdx]);
  }
  for (const name of cands) {
    const it = {name};
    const full = path.join(NM, it.name);
    const isFile = fs.existsSync(full) && fs.statSync(full).isFile();
    const dir = isFile ? path.dirname(full) : full;
    const file = isFile ? path.basename(full) : fs.readdirSync(dir).find(f => /^licen[sc]e(\.(md|txt))?$/i.test(f));
    if (!file) {
      continue;
    }
    const t = fs.readFileSync(path.join(dir, file), 'utf8');
    if (spdx === 'Apache-2.0' && !/TERMS AND CONDITIONS/.test(t)) {
      continue; // nur ein Hinweis statt Volltext
    }
    return t
      .split('\n')
      .filter(l => !/^\s*(copyright|\(c\)|©)/i.test(l.trim()))
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return null;
}
const BSL =
  'Boost Software License - Version 1.0 - August 17th, 2003\n\nPermission is hereby granted, free of charge, to any person or organization obtaining a copy of the software and accompanying documentation covered by this license (the "Software") to use, reproduce, display, distribute, execute, and transmit the Software, and to prepare derivative works of the Software, and to permit third-parties to whom the Software is furnished to do so, all subject to the following:\n\nThe copyright notices in the Software and this entire statement, including the above license grant, this restriction and the following disclaimer, must be included in all copies of the Software, in whole or in part, and all derivative works of the Software, unless such copies or derivative works are solely in the form of machine-executable object code generated by a source language processor.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. IN NO EVENT SHALL THE COPYRIGHT HOLDERS OR ANYONE DISTRIBUTING THE SOFTWARE BE LIABLE FOR ANY DAMAGES OR OTHER LIABILITY, WHETHER IN CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';

const kinds = [...new Set(items.flatMap(i => i.license.replace(/[()]/g, '').split(/\s+OR\s+/)))].sort();
const texts = {};
for (const k of kinds) {
  texts[k] = k === 'BSL-1.0' ? BSL : textOf(k);
}
const missing = kinds.filter(k => !texts[k]);
fs.writeFileSync(path.join(ROOT, 'src/legal/licenses.json'), JSON.stringify({items, texts}));
console.log(`${items.length} Bausteine, Lizenzarten: ${kinds.join(', ')}`);
if (missing.length) {
  console.log('Ohne Volltext:', missing.join(', '));
}
console.log(`Größe: ${Math.round(fs.statSync(path.join(ROOT, 'src/legal/licenses.json')).size / 1024)} KB`);
