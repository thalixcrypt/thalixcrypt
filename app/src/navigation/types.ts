// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import type {MediaExtra} from '../data/mockData';
import type { Chat, Quote } from '../data/mockData';

// Foto weiterleiten (0.32): src = Nachrichten-Kennung der verschlüsselten Datei, k = Schlüssel, c = Bildunterschrift
export type FwdPhoto = {src: string; k: string; w: number; h: number; c?: string} & MediaExtra; // Anhänge (0.51) über m, d, n, mt, sz, th

// Legt fest, welche Bildschirme es gibt und welche Infos beim Wechsel mitgegeben werden.
export type RootStackParamList = {
  Onboarding: { helpOnly?: boolean } | undefined; // helpOnly = Einfuehrung erneut ansehen (Profil)
  Chats: {tab?: boolean} | undefined;
  Focus: undefined; // Schwerpunkt wählen nach der Einführung (17.11.)
  // forwardText: nach richtiger PIN in geheime Chats weiterleiten (0.16)
  // openChatId: nach richtiger PIN direkt in diesen geheimen Chat (Benachrichtigung angetippt, 0.17)
  // next = 'Notes': PIN schützt die Notizen (gleiche PIN wie Geheimer Bereich, abschaltbar, 0.24)
  Pin: {forwardText?: string; forwardPhoto?: FwdPhoto; forwardPhotos?: FwdPhoto[]; forwardQuote?: Quote; openChatId?: string; next?: 'Notes'; share?: import('../lib/share').Shared} | undefined; // share: nach PIN in geheimen Chat teilen (31.10.)
  SecretArea: {tab?: boolean} | undefined; // tab: nach der PIN ohne Einblenden (17.12.)
  Conversation: { chat: Chat; secret?: boolean; quote?: Quote; share?: string; shareText?: string }; // shareText: im Teilen-Fenster geänderter Text (11.11.) // share = Kennung von etwas, das eine andere App geteilt hat (0.81)
  Share: {share: import('../lib/share').Shared; secret?: boolean}; // Teilen an thalixcrypt: Chat wählen (0.81) // secret = aus dem Geheimen Bereich geoeffnet (lila); quote = Zitat aus anderem Chat (0.40)
  SecurityNumber: { chat: Chat; secret?: boolean };
  EncryptionInfo: undefined; // Erklaerseite "Verschluesselung"
  Profile: {tab?: boolean; avatar?: boolean} | undefined; // avatar: aus dem Menü „Profil & Profilbild“ → Bild-Auswahl gleich öffnen // Profil-Seite (Profil-Symbol unten rechts)
  NewChat: {secret?: boolean; focus?: 'username'}; // "+" → Username, Einladungslink, QR-Code
  Requests: undefined; // Kontaktanfragen annehmen / ablehnen
  InviteQr: {secret?: boolean}; // eigener Einladungs-QR-Code
  Invite: {token: string; home?: boolean; s?: string}; // jemand hat einen Einladungslink geöffnet
  NewGroup: {secret?: boolean}; // Gruppe erstellen (0.15)
  GroupInfo: {chatId: string; secret?: boolean}; // Mitglieder, Admins, austreten (0.15)
  Forward: {text: string; secret?: boolean; photo?: FwdPhoto; photos?: FwdPhoto[]; quote?: Quote; fromChat?: string}; // photos: mehrere Fotos (01.11.) // weiterleiten (0.16), Foto (0.32), in anderem Chat zitieren (0.40)
  // Notizen + Passwort-Tresor (0.24) – gibt es nur einmal, egal aus welchem Bereich
  HomeLink: undefined; // Familie mit einem Link ins Zuhause (31.12.)
  HomeFamily: undefined; // Familie ins Zuhause einladen (18.11.)
  HomeCheck: {pair?: boolean} | undefined; // Schlüssel des Zuhauses mit einem Code aus Home Assistant prüfen (31.12.)
  HomePair: {code?: string; s?: string} | undefined; // s = Geheimnis aus dem Link (31.12.)
  // // Home Assistant verbinden per Tipp/Code (18.11.)
  Home: {tab?: boolean; start?: number} | undefined; // Zuhause / Home Assistant (01.11.); start = auf die Startseite (Notfall, 03.11.)
  Notes: {tab?: boolean} | undefined; // tab: über die Leiste unten geöffnet (neue Aufteilung) → ohne Schiebe-Animation, mit Leiste
  NoteEdit: {id: string; share?: boolean};
  VaultLock: {change?: boolean; next?: 'Vault' | 'Backup'; tab?: boolean} | undefined; // Tresor-Passwort festlegen / eingeben / ändern, Fingerabdruck (0.43)
  Vault: {tab?: boolean} | undefined;
  VaultEdit: {id?: string};
  Backup: {ownVault?: boolean} | undefined; // Sicherung erstellen / einspielen (ownVault: Tresor dafür geöffnet → beim Verlassen schließen)
  Legal: {kind: 'nutzung' | 'datenschutz' | 'impressum'}; // Datenschutzerklärung + Impressum (12.10.)
  Recovery: undefined; // Rettungsschlüssel nachträglich festlegen (12.10.)
  DeleteAccount: undefined; // Konto endgültig löschen (12.10.)
  ServerSwitch: {pre?: import('../lib/serverChoice').ServerChoice} | undefined; // Einstellungen → Server (eigener Server, 30.11.)
  Feedback: undefined; // Problem melden (0.57)
  Licenses: undefined; // Open-Source-Lizenzen (0.59)
  Nina: undefined; // NINA-Warnungen für alle: Postleitzahl, Arten (20.12.)
  Emergency: undefined; // Notrufnummern selbst eintragen (30.12.)
  SosSetup: undefined; // Notfall-Kontakte für den SOS-Knopf (26.10.)
  ChangePassword: undefined; // Passwort ändern (0.64)
  SecretLock: undefined; // Sperre des Geheimen Bereichs: Art + neue PIN (17.11.)
  AvatarCrop: {data: string; w: number; h: number; contact?: string; group?: string}; // contact (0.84): Bild nur für diesen Kontakt, bleibt auf meinem Handy // Profilbild zuschneiden (0.41)
  Contacts: {secret?: boolean; tab?: boolean} | undefined; // Kontakt-Übersicht (Leiste unten, 0.34)
  Calls: {secret?: boolean; tab?: boolean} | undefined; // Anrufliste (Leiste unten, 0.34)
};
