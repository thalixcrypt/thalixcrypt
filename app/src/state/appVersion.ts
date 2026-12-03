// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Versionsnummer dieser App. Bei jeder neuen Test-Version um 1 erhoehen –
// muss zu android/app/build.gradle (versionCode / versionName) und zu
// server/updates/latest.json passen.
export const APP_BUILD = 140;
// Zusatz nur in der 32-Bit-Fassung für den User (tools/build-32bit.sh setzt ihn beim Bauen kurz, z. B. ' · 32bit001')
export const APP_EXTRA = '';
export const APP_VERSION = `0.${APP_BUILD}${APP_EXTRA}`;
