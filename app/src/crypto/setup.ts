// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Muss als ALLERERSTES geladen werden (index.js): echter Zufall + Krypto-Grundbausteine für die Verschlüsselung.
import 'react-native-get-random-values'; // crypto.getRandomValues aus dem Zufallsgenerator des Handys
import {installSubtleShim} from './subtleShim';
import {installTextDecoder} from './textDecoder';

installSubtleShim();
installTextDecoder(); // Hermes hat keinen TextDecoder
