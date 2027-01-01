// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Baut den Bot zu EINER Datei (thalixcrypt/bot.js) – auf dem Raspberry Pi braucht es dann nur Node, kein npm install.
// node build.mjs   (esbuild über npx)
import {build} from 'esbuild';
import path from 'node:path';
import fs from 'node:fs';
const here = path.dirname(new URL(import.meta.url).pathname);
const shim = name => ({
  name: 'shim-' + name,
  setup(b) {
    b.onResolve({filter: new RegExp(`/state/${name}$`)}, () => ({path: path.join(here, 'src/shims', name + '.ts')}));
  },
});
// Versionsnummer aus thalixcrypt/config.yaml (02.11.: stand im Bot noch auf 1.3.0, obwohl 1.4.1 lief)
const version = fs.readFileSync(path.join(here, 'thalixcrypt/config.yaml'), 'utf8').match(/^version: "([^"]+)"/m)[1];
await build({
  define: {__BOT_VERSION__: JSON.stringify(version)},
  entryPoints: [path.join(here, 'src/main.ts')],
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  outfile: path.join(here, 'thalixcrypt/bot.js'),
  plugins: [shim('serverApi'), shim('secureStore'), shim('keyStore')],
  external: ['bufferutil', 'utf-8-validate', 'react-native', 'react-native-*'],
  nodePaths: [path.join(here, '../app/node_modules')],
  legalComments: 'none',
  logLevel: 'warning',
});
console.log('gebaut: thalixcrypt/bot.js');
fs.copyFileSync(path.join(here, 'thalixcrypt/bot.js'), path.join(here, 'hermes/thalixcrypt/bot.js')); // gleicher Bot für das Hermes-Plugin
fs.copyFileSync(path.join(here, 'thalixcrypt/bot.js'), path.join(here, 'openclaw/thalixcrypt/bot.cjs')); // und für das OpenClaw-Plugin (Paket ist ESM → .cjs)
fs.copyFileSync(path.join(here, 'thalixcrypt/bot.js'), path.join(here, 'docker/bot.js')); // Home Assistant im Docker-Container (30.12.)
fs.cpSync(path.join(here, 'thalixcrypt/sounds'), path.join(here, 'docker/sounds'), {recursive: true});
// OpenClaw-Plugin: fertige Pakete brauchen JavaScript (dist/), das SDK bleibt extern (stellt OpenClaw bereit)
for (const entry of ['index', 'setup-entry']) {
  await build({
    entryPoints: [path.join(here, `openclaw/thalixcrypt/${entry}.ts`)],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    external: ['openclaw', 'openclaw/*'],
    outfile: path.join(here, `openclaw/thalixcrypt/dist/${entry}.js`),
    logLevel: 'warning',
  });
}
console.log('gebaut: openclaw/thalixcrypt/dist');
// Add-on „thalixcrypt Server“ (30.11.): Server-Dateien kopieren + Einrichtungsseite bauen
{
  const app = path.join(here, 'thalixcrypt-server/app');
  fs.mkdirSync(path.join(app, 'legal'), {recursive: true});
  for (const f of ['server.js', 'push.js', 'voip.js', 'relay.js', 'visitstats.js', 'signupnote.js', 'nina.js', 'nina-kreise.json']) {
    fs.copyFileSync(path.join(here, '../server', f), path.join(app, f));
  }
  fs.copyFileSync(path.join(here, '../server/legal/rechtliches.json'), path.join(app, 'legal/rechtliches.json'));
  await build({
    entryPoints: [path.join(here, 'src-server/setup.ts')],
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'cjs',
    outfile: path.join(app, 'setup.js'),
    legalComments: 'none',
    logLevel: 'warning',
  });
  console.log('gebaut: thalixcrypt-server/app');
}
