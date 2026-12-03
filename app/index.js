// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
/**
 * @format
 */

import './src/crypto/setup'; // zuerst: Zufall + Krypto-Grundbausteine (Verschlüsselung, 0.18)
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { initPushBackground } from './src/lib/push';

initPushBackground(); // Benachrichtigungen im Hintergrund (0.12)

AppRegistry.registerComponent(appName, () => App);
