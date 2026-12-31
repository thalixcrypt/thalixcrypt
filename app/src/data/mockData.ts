// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import type {HomeAlarm} from '../home/haRules';
// Datentypen für Chats und Nachrichten. Die erfundenen Beispiel-Chats aus den Entwürfen wurden am 26.10. entfernt (User).

export type Quote = {id?: string; from: string; text: string; photo?: boolean};

// SOS-Notruf (26.10.): Standort (fehlt, wenn keiner ermittelt werden konnte) bzw. end = Entwarnung
export type SosInfo = {lat?: number; lon?: number; acc?: number; end?: boolean};

export type Message = {
  id: string;
  text: string; // Text; bei Datei = Dateiname, bei Sprachnachricht = Dauer
  fromMe: boolean;
  time: string;
  kind?: 'text' | 'file' | 'photo' | 'voice' | 'info'; // ohne Angabe = normaler Text; info = Hinweiszeile (z.B. Timer geändert)
  fileInfo?: string; // z.B. "1,2 MB"
  read?: boolean; // zwei Haekchen bei eigenen Nachrichten
  ts?: number; // Zeitpunkt (ms) – bei echten Nachrichten; Grundlage fuer das Loeschen nach 4 Wochen
  status?: 'sending' | 'sent' | 'failed'; // nur eigene echte Nachrichten
  fail?: string; // warum nicht zugestellt (0.81): 'upload' oder „Code Fehler“ vom Server
  from?: string; // Gruppen: wer hat geschrieben (bei fremden Nachrichten)
  readBy?: string[]; // Gruppen: wer hat meine Nachricht gelesen
  edited?: boolean; // bearbeitet (0.16)
  fwd?: boolean; // weitergeleitet (0.16)
  reactions?: Record<string, string>; // Username → Emoji, eine Reaktion pro Person (0.16)
  e2e?: boolean; // kam Ende-zu-Ende-verschlüsselt an (0.18)
  ttl?: number; // verschwindet ts + ttl (ms); ohne = 4 Wochen (0.30)
  call?: {out: boolean; secs?: number; missed?: boolean}; // Hinweiszeile zu einem Anruf → Anrufliste (0.34)
  // Foto (0.30): id = Fotofach beim Server, k = Schlüssel (nur hier + in der E2E-Nachricht), ok = abgeholt, failed = nicht mehr da
  // Antwort/Zitat (0.40): id = Nachricht im selben Chat (fehlt bei Zitaten aus einem anderen Chat), from = echter Username
  reply?: Quote;
  sos?: SosInfo; // SOS-Notruf (26.10.): Standort bzw. Entwarnung
  hal?: HomeAlarm; // Notfall-Meldung vom Zuhause-Bot (03.11.): Karte mit „Ich kümmere mich“ / „Fehlalarm“
  photo?: {id?: string; k: string; w: number; h: number; c?: string; ok?: boolean; failed?: boolean} & MediaExtra; // c = Bildunterschrift (0.32)
};

// Anhänge außer Fotos (0.51): laufen intern durch dieselben Wege wie Fotos (verschlüsselt, Fotofach)
export type MediaExtra = {
  m?: 'voice' | 'file' | 'video'; // ohne = Foto
  d?: number; // Dauer in ms (Sprache, Video)
  n?: string; // Dateiname
  mt?: string; // Dateiart (MIME)
  sz?: number; // Größe in Bytes
  th?: string; // Video: kleines Vorschaubild (JPEG Base64)
  big?: boolean; // große Datei (0.56): in Stücken verschlüsselt, roh im Fotofach (Kennung mit 32 Zeichen)
  want?: boolean; // große Datei: Empfänger hat „Laden“ angetippt (nur lokal)
};

export type Chat = {
  id: string;
  username: string; // angezeigter Name
  initials: string;
  avatarBg: string; // Hintergrund des Profilbild-Kaestchens
  avatarFg: string; // Farbe der Initialen
  verified?: boolean; // Sicherheitsnummer bestaetigt (gruenes Haekchen)
  disappearing?: boolean; // verschwindende Nachrichten aktiv (Stoppuhr) – echte Chats: ttl kürzer als 4 Wochen
  ttl?: number; // eingestellte Zeit für neue Nachrichten (ms), ohne = 4 Wochen (0.30)
  ttlAt?: number; // wann diese Zeit eingestellt wurde – die neuere Einstellung gewinnt (0.48)
  isGroup?: boolean;
  warning?: boolean; // letzte Nachricht ist ein Sicherheitshinweis (orange)
  lastMessage: string;
  time: string;
  unread: number;
  messages: Message[];
  // --- nur bei ECHTEN Chats (ab Version 0.8) ---
  partner?: string; // Username des Gegenuebers
  area?: 'open' | 'secret'; // in welchem Bereich der Chat liegt (weiss nur dieses Handy, nie der Server)
  pending?: boolean; // eigene Anfrage, noch nicht angenommen
  // --- Aussehen (0.37), nur auf diesem Handy ---
  bubble?: string; // Farbe meiner Sprechblasen in diesem Chat
  bg?: string; // Hintergrund dieses Chats
  ttlAck?: number; // Hinweis „Nachrichten verschwinden nach …“ für diese Zeit mit OK ausgeblendet (0.42)
  plainBubbles?: boolean; // Gruppe: Mitglieder NICHT in Kontaktfarbe (0.41)
  noRead?: boolean; // keine Lesebestätigungen an diesen Chat/diese Gruppe senden (User 25.12.) – nur hier, das Gegenüber merkt nichts
  wiped?: {at: number; why: 'kill' | 'pin'}; // Gegenüber hat Totenkopf gedrückt / 3× falsche PIN (0.96) – drei Totenköpfe, bis man sie antippt
  handle?: string; // echter Username, wenn ein Spitzname angezeigt wird (wird beim Anzeigen ergänzt)
  nameColor?: string; // Kontaktfarbe (wird beim Anzeigen ergänzt)
  avatarPat?: number; // Muster zur Kontaktfarbe (0.75)
  avatarFile?: string; // Profilbild des Kontakts: Datei + Schlüssel (wird beim Anzeigen ergänzt)
  avatarKey?: string;
  lastTs?: number; // fuer die Sortierung
  // --- nur bei echten GRUPPEN (ab 0.15) ---
  groupId?: string; // Gruppennummer beim Server
  mutedUntil?: number; // stummgeschaltet bis (ms, 0.79) – nur Anzeige, gesetzt in AppState
  members?: string[]; // alle Mitglieder (inkl. mir)
  admins?: string[];
  named?: boolean; // Gruppe: Name bekannt (selbst erstellt oder vom Admin bekommen) – sonst wird nachgefragt (0.47)
  hidden?: boolean; // Chat gelöscht, Kontakt bleibt (06.12.): leer und nicht in der Chatliste, bis eine neue Nachricht kommt
};

// Steht der Chat in der Chatliste? Gelöschte Chats (hidden) erst wieder, wenn eine neue Nachricht da ist (06.12.)
export const inChatList = (c: Chat) => !c.hidden || c.messages.length > 0;
