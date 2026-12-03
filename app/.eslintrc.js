// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      // Verschlüsselung, QR-Code und Prüfsummen rechnen absichtlich mit Bits
      files: ['src/crypto/**', 'src/lib/qr.ts', 'src/lib/nameColor.ts', 'src/screens/SecurityNumberScreen.tsx', 'src/messaging/useMessenger.ts'],
      rules: {'no-bitwise': 'off'},
    },
  ],
};
