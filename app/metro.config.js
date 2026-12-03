// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

// Verschlüsselung (0.18): ts-mls lädt für andere Verschlüsselungsarten optionale Bausteine nach
// ("import(...)"), die wir nicht brauchen und nicht installiert haben (wir nutzen nur X-Wing).
// Außerdem fragt @hpke nach dem Node-Baustein "crypto", den es auf dem Handy nicht gibt –
// dafür ist src/crypto/subtleShim.ts da. Diese Namen werden hier als "leer" aufgelöst.
const EMPTY = new Set([
  'crypto',
  '@hpke/chacha20poly1305',
  '@hpke/dhkem-x448',
  '@hpke/ml-kem',
  '@noble/post-quantum/ml-dsa.js',
]);

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  resolver: {
    resolveRequest: (context, moduleName, platform) => {
      if (EMPTY.has(moduleName)) {
        return { type: 'empty' };
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
