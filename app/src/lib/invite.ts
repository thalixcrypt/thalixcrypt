// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {Share} from 'react-native';
import {SLOGAN} from './brand';
import {t} from './i18n';
import {scanQr, SCAN_TEXTS} from './qrScan';
import {inviteSecret, isHomeLink, parseInvite} from '../messaging/transport';

// Freunde finden (0.72, User 21.10.: „Kontakte suchen muss für neue User einfacher zu finden sein“).
// Gemeinsam genutzt von der Karte in der leeren Chatliste und der Seite „Kontakt hinzufügen“.
// Die Texte an andere bleiben deutsch (wie alle Nachrichten an andere).

type Area = 'open' | 'secret';

// Einladungslink erzeugen und über das Teilen-Menü verschicken. false = Server nicht erreichbar.
export async function shareInviteLink(createInvite: (area: Area) => Promise<string | null>, area: Area): Promise<boolean> {
  const url = await createInvite(area);
  if (!url) {
    return false;
  }
  try {
    await Share.share({
      message: `Hey! Lass uns auf thalixcrypt schreiben – privat und verschlüsselt, ohne Telefonnummer. Tipp auf den Link (gilt einmal, 7 Tage):\n${url}\n\nthalixcrypt – ${t(SLOGAN)}`,
    });
  } catch {
    // abgebrochen
  }
  return true;
}

// Eigenen Username weitergeben (z. B. in eine WhatsApp-Gruppe) – der andere schickt dann eine Anfrage
export async function shareMyName(username: string) {
  try {
    await Share.share({
      message: `Schreib mir auf thalixcrypt – privat und verschlüsselt, ohne Telefonnummer. Mein Username: @${username}\nhttps://thalixcrypt.de`,
    });
  } catch {
    // abgebrochen
  }
}

// QR-Code eines Freundes scannen → Einladungs-Kennung oder Fehlertext (null = abgebrochen)
export async function scanInviteCode(): Promise<{token: string; home?: boolean; s?: string} | {error: string} | null> {
  const r = await scanQr();
  if (r.status === 'ok') {
    const token = parseInvite(r.text);
    return token ? {token, home: isHomeLink(r.text), s: inviteSecret(r.text)} : {error: t('Das ist kein thalixcrypt-Einladungscode.')};
  }
  return r.status === 'cancel' ? null : {error: SCAN_TEXTS[r.status]};
}
