// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {NativeModules, Platform} from 'react-native';

// Woher kommt die App? (27.10.) Google-Play-Fassung (de.thalixcrypt.app) bekommt Updates nur über Google Play –
// Google erlaubt keine Aktualisierung an Play vorbei. Die Webseiten-Fassung (com.cipher) lädt wie bisher von thalixcrypt.de.
export const IS_PLAY = Platform.OS === 'android' && (NativeModules.Photo as {store?: string} | undefined)?.store === 'play';
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=de.thalixcrypt.app';
