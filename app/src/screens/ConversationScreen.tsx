// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {getDraft, saveDraft} from '../lib/drafts';
import {isSupport} from '../lib/support';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  Pressable,
  StyleSheet,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Modal,
  Share,
  AppState as RNAppState,
  findNodeHandle,
  BackHandler,
  Vibration,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Defs, RadialGradient, Stop, Rect, Path, Circle} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors, monoFont, isMono, isGlass} from '../theme/colors';
import ThemeBg from '../components/ThemeBg';
import type {Message, Quote} from '../data/mockData';
import SecretBanner from '../components/SecretBanner';
import {useAppState} from '../state/AppState';
import {askConfirm} from '../components/ConfirmSheet';
import {askReport, reportMsgs} from '../components/ReportSheet';
import {askMute, muteKeyOf, mutedUntil, muteText} from '../lib/mute';
import {askContactPic} from '../lib/contactPic';
import {askContactRequest} from '../lib/contactRequest';
import {TTL_OPTIONS, TTL_DEFAULT, ttlLabel} from '../messaging/envelope';
import {PhotoBubble, PhotoViewer, PhotoSendSheet, type ViewerPhoto, type SendPhoto} from '../components/PhotoBubble';
import {pickPhoto, pickPhotos, pastePhoto, waitPastedImage, stopPastedImage, clipboardNewImage, clipboardHandled, clipboardStampNow, copyImage, photoUri, saveToGallery, PHOTO_TEXTS} from '../lib/photo';
import {MediaBody} from '../components/MediaBody';
import {kbAfterSend, clipOfferOn} from '../lib/uiPrefs';
import {chatIdOf} from '../messaging/useMessenger';
import {accText, mapLink, nativeMapLink} from '../lib/location';
import LinkText, {MentionLook} from '../components/LinkText';
import {Member, mentionQuery, filterMembers, toWire, toDisplay} from '../lib/mentions';
import {VoiceRecorderBar} from '../components/VoiceRecorderBar';
import QuickReplies from '../components/QuickReplies';
import {pickFile, pickVideos, newMediaId, MEDIA_TEXTS, micAllowed, recorder, MAX_VIDEOS, audio, type PickedFile} from '../lib/media';
import {addVideos, cancelVideo, usePrepVideos} from '../lib/videoQueue';
import {VideoPrepBubble} from '../components/VideoPrepBubble';
import {getShare, clearShare, shareImage, shareFile, isImage, isVideo} from '../lib/share';
import {startCall} from '../calls/callManager';
import Avatar from '../components/Avatar';
import {PersonSheet, ChatLookSheet} from '../components/LookSheets';
import {SwipeToReply, QuoteBox, ReplyBar} from '../components/Reply';
import {nameColor} from '../lib/nameColor';
import Clipboard from '@react-native-clipboard/clipboard';
import TextPickSheet from '../components/TextPickSheet';
import {dayLabel, sameDay} from '../lib/time';
import {
  ChevronLeftIcon,
  PhoneIcon,
  LockLineIcon,
  WarningIcon,
  PlusIcon,
  MicIcon,
  SendIcon,
  FileIcon,
  EyeIcon,
  PlayIcon,
  DoubleCheckIcon,
  TimerIcon,
  CheckIcon,
  BellOffIcon} from '../components/icons';
import {t} from '../lib/i18n';
import {shownText} from '../lib/shownText';
import PatternFill from '../components/PatternFill';
import {HomeAlarmCard} from '../components/HomeAlarm';
import {useHome} from '../home/homeStore';

type Props = NativeStackScreenProps<RootStackParamList, 'Conversation'>;

// Unterhaltung – nach der abgenommenen Vorlage (30.09.).
// Offener Bereich = Neongruen, aus dem Geheimen Bereich geoeffnet = Lila + Warnstreifen.
// Schild oben rechts (abgenommen 02.10.): gruen = sauber verbunden, grau = noch nicht geprueft,
// orange = Schluessel geaendert. Tippen oeffnet "Verbindung pruefen" (Pruef-Link, QR-Code).
// SIMULATION bis es Server + echte Verschluesselung gibt: Nach dem Verschicken des Links
// wird das Schild nach ein paar Sekunden gruen, als haette das Gegenueber ihn geoeffnet.

type VerifyState = 'verified' | 'unverified' | 'changed';

// Schild-Symbole fuer die drei Zustaende
function ShieldShape({state, color, size = 24}: {state: VerifyState; color: string; size?: number}) {
  const d = 'M12 3l7 3v5.2c0 4.4-2.9 8.2-7 9.8-4.1-1.6-7-5.4-7-9.8V6z';
  if (state === 'verified') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d={d} fill={INK} />
        <Path d="M9 12l2 2 4-4" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={d} stroke={color} strokeWidth={2} strokeLinejoin="round" />
      {state === 'changed' && (
        <>
          <Path d="M12 8.5v4.5" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
          <Circle cx={12} cy={16} r={1.2} fill={color} />
        </>
      )}
    </Svg>
  );
}

function LinkIcon({color}: {color: string}) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path
        d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}
function QrIcon({color}: {color: string}) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M14 14h2v2h-2zM18 18h2v2h-2z" stroke={color} strokeWidth={2} />
    </Svg>
  );
}
function ScanIcon({color}: {color: string}) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8V5.5A1.5 1.5 0 015.5 4H8M16 4h2.5A1.5 1.5 0 0120 5.5V8M20 16v2.5a1.5 1.5 0 01-1.5 1.5H16M8 20H5.5A1.5 1.5 0 014 18.5V16M4 12h16"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

const BUBBLE_THEIRS = colors.bubbleTheirs;
const INK = colors.onNeon; // Schrift auf der Akzentfarbe (Bunt: dunkel auf Neon/Lila; Hell: weiß auf Schwarz; Dunkel: schwarz auf Weiß)
const INK_SOFT = isMono && colors.onNeon === '#FFFFFF' ? 'rgba(255,255,255,0.65)' : 'rgba(14,14,12,0.6)';
const INK_SOFT2 = isMono && colors.onNeon === '#FFFFFF' ? 'rgba(255,255,255,0.75)' : 'rgba(14,14,12,0.7)';

// feste "Wellenform" fuer Sprachnachrichten (nur Optik)
const WAVE = [6, 10, 16, 9, 20, 26, 14, 22, 30, 18, 12, 24, 28, 16, 10, 20, 14, 8, 18, 12, 22, 10, 16, 8, 12, 6, 10, 6];
const WAVE_PLAYED = 12;

// Reaktionen (0.16): sechs zum schnellen Antippen, "+" für alle anderen
const QUICK = ['👍', '❤️', '😂', '😳', '😢', '🙏']; // 26.10. (Tester): 😳 statt 😮
const MORE = [
  '👍', '👎', '❤️', '🔥', '😂', '🤣', '😊', '😍', '🥰', '😘', '😎', '🤔',
  '😮', '😱', '😢', '😭', '😡', '🙏', '👏', '🙌', '💪', '🎉', '✅', '❌',
  '👀', '🤝', '💯', '⭐', '🌹', '☕', '🍰', '🐶',
];
// erstes Emoji aus Tastatur-Eingabe (auch zusammengesetzte wie 👨‍👩‍👧)
function firstEmoji(t: string) {
  const m = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/u.exec(t);
  return m ? m[0] : '';
}
const ICON_EDIT = 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4';
const ICON_FWD = 'M14 5l7 7-7 7M21 12H10a6 6 0 00-6 6';
const ICON_RETRY = 'M4 12a8 8 0 0 1 14-5.3M20 4v5h-5M20 12a8 8 0 0 1-14 5.3M4 20v-5h5';
const ICON_COPY = 'M9 9h10v11H9zM5 15V4h10';
const ICON_REPLY = 'M10 5L3 12l7 7M3 12h11a6 6 0 016 6';
const ICON_QUOTE = 'M5 7h5v5c0 3-2 5-5 5M14 7h5v5c0 3-2 5-5 5';
const ICON_TRASH = 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13';
const ICON_SAVE = 'M12 4v11M7 10l5 5 5-5M5 20h14';
const ICON_SELECT = 'M4 4h7v7H4zM13 13h7v7h-7zM14.5 6.5l2 2 3.5-3.5';
const ICON_FLAG = 'M5 21V4M5 4h11l-2 4 2 4H5';
const ICON_READ = 'M2 12.5l4 4L14.5 8M10 16l.5.5L22 8';
// Haken (0.62, User-Wahl Variante B docs/entwuerfe/haken-farben.png): dunkle Kapsel, gelesen = Neongrün,
// Gruppe: alle gelesen = Türkis. Gesendet = grauer einzelner Haken.
// Glas-Optik (0.78): grau/weiß – „gelesen“ an der Helligkeit erkennbar
const TICK_SENT = colors.tickSent;
const TICK_READ = colors.tickRead;
const TICK_ALL = colors.tickAll;

// Grund einer nicht zugestellten Nachricht in Worten (0.81)
function failText(fail?: string) {
  const code = Number((fail ?? '').split(' ')[0]);
  if (fail === 'upload') {
    return t('Foto/Datei ließ sich nicht hochladen.');
  }
  if (code === 423 || (fail ?? '').includes('key_changed')) {
    return t('Der Schlüssel dieses Kontakts hat sich geändert (z. B. neues Handy). Erst oben auf das Schild tippen und ihn prüfen oder „Hinweis ausblenden“, dann erneut senden.');
  }
  if (code === 409 || (fail ?? '').includes('downgrade')) {
    return t('Für dieses Gegenüber gab es gerade keine Schlüssel – ohne Verschlüsselung schickt thalixcrypt nichts.');
  }
  if (code === 403) {
    return t('Der Server führt euch gerade nicht als Kontakte.');
  }
  if (code === 429) {
    return t('Zu viele Nachrichten in kurzer Zeit – kurz warten.');
  }
  return fail ? t('Der Server hat abgelehnt ({why}).', {why: fail}) : t('Grund unbekannt (ältere Version).');
}

function MenuRow({label, d, color, danger, onPress}: {label: string; d: string; color: string; danger?: boolean; onPress: () => void}) {
  return (
    <Pressable onPress={onPress} style={({pressed}) => [menuStyles.row, pressed && {opacity: 0.7}]}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path d={d} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={[menuStyles.label, danger && {color}]}>{label}</Text>
    </Pressable>
  );
}
const menuStyles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border},
  label: {color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginLeft: 14},
});

export default function ConversationScreen({route, navigation}: Props) {
  const {chat, secret, quote: quoteIn, share: shareIn, shareText} = route.params;
  const insets = useSafeAreaInsets();
  // 26.10. (Tester: „Lücke über der Tastatur zu groß“): bei offener Tastatur liegt sie schon über dem Home-Balken –
  // den unteren Sicherheitsabstand dann nicht noch einmal unter die Eingabezeile setzen.
  const [kbOpen, setKbOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const bottomInset = kbOpen ? 0 : insets.bottom;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const prepVideos = usePrepVideos(chat.id); // Videos in Vorbereitung (0.124)
  const {openChats, secretChats, messenger, username} = useAppState();
  // aktueller Stand des Chats (z.B. nach dem Pruefen gruen, neue Nachrichten)
  const found = [...openChats, ...secretChats].find(c => c.id === chat.id);
  const live = found ?? chat;
  const {bot: homeBot} = useHome();
  // ECHTER Chat (ab 0.8) = hat einen Partner oder ist eine echte Gruppe (0.15); sonst Beispiel-Chat
  const isReal = !!chat.partner || !!chat.groupId;
  const isRealGroup = !!chat.groupId;
  const amAdmin = (live.admins ?? []).some(a => a.toLowerCase() === username.toLowerCase());
  // Gelesen-Liste einer eigenen Gruppen-Nachricht (Tipp auf die Haken)
  const [readSheet, setReadSheet] = useState<Message | null>(null);
  // Ist dieser Einzelchat schon Ende-zu-Ende-verschlüsselt? (0.18) – nach jeder neuen Nachricht neu prüfen
  const [e2eOn, setE2eOn] = useState(false);
  const partnerName = chat.partner;
  const groupId = chat.groupId;
  const msgCount = live.messages.length;
  const memberCount = (live.members ?? []).length;
  useEffect(() => {
    let alive = true;
    if (partnerName) {
      messenger.e2eStatus(partnerName).then(v => alive && setE2eOn(v));
    } else if (groupId) {
      // Gruppen (0.19): verschlüsselt, sobald zu allen anderen Mitgliedern eine sichere Verbindung besteht
      messenger.groupE2E(groupId).then(v => alive && setE2eOn(v));
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerName, groupId, msgCount, memberCount]);
  // Langes Tippen (0.16): Menü mit Reaktionen, Bearbeiten, Weiterleiten, Kopieren, Löschen
  const [menuFor, setMenuFor] = useState<Message | null>(null);
  // Mehrere Fotos auswählen (01.11., User, Entwurf docs/entwuerfe/fotos-mehrfach.png): langes Drücken auf ein Foto,
  // weitere antippen, „Alle Fotos“, dann weiterleiten. NUR im offenen Bereich – im Geheimen Bereich bleibt das Menü.
  const [sel, setSel] = useState<string[] | null>(null);
  useEffect(() => {
    if (!sel) {
      return;
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSel(null); // Android-Zurück beendet erst die Auswahl
      return true;
    });
    return () => sub.remove();
  }, [sel]);
  const [emojiFor, setEmojiFor] = useState<Message | null>(null); // "+" = alle Emojis
  const [reactSheet, setReactSheet] = useState<Message | null>(null); // wer hat wie reagiert
  const [editing, setEditing] = useState<Message | null>(null);
  const inputRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const ended = isReal && !found; // vom anderen geloescht (fuer beide) oder abgelehnt
  const pending = isReal && !!live.pending;

  // Solange dieser Chat offen ist: neue Nachrichten gelten als gelesen (→ zwei Haekchen beim anderen)
  useEffect(() => {
    if (!isReal) {
      return;
    }
    messenger.setActiveChat(chat.id);
    return () => messenger.setActiveChat(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.id, isReal]);
  const verifyState: VerifyState = live.warning ? 'changed' : live.verified ? 'verified' : 'unverified';
  const firstName = live.username.split(' ')[0];
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [viewer, setViewer] = useState<{photos: ViewerPhoto[]; at: number} | null>(null); // Foto groß ansehen (0.30; 07.11. mehrere zum Wischen)
  // Antworten & Zitieren (0.40): worauf sich die nächste Nachricht bezieht (Zitat aus einem anderen Chat kommt über route.params)
  const [replyTo, setReplyTo] = useState<Quote | null>(quoteIn ?? null);
  const [flashId, setFlashId] = useState<string | null>(null); // kurz hervorheben nach Tipp aufs Zitat
  // „Auch senden an“ (11.11.): andere echte Chats/Gruppen aus demselben Bereich; im Geheimen Bereich (13.11.)
  // zusätzlich die offenen Chats (alsoOpen) – umgekehrt nie, offen taucht Geheimes nicht auf
  const alsoTargets = React.useMemo(
    () => (secret ? secretChats : openChats).filter(c => (c.partner || c.groupId) && !c.pending && c.id !== chat.id),
    [secret, secretChats, openChats, chat.id],
  );
  const alsoOpen = React.useMemo(
    () => (secret ? openChats.filter(c => (c.partner || c.groupId) && !c.pending) : []),
    [secret, openChats],
  );
  const [pendingPhoto, setPendingPhoto] = useState<{items: SendPhoto[]; clip?: boolean} | null>(null); // Vorschau vor dem Senden (11.11.: auch mehrere)

  const showToast = (text: string) => {
    setToast(text);
    setTimeout(() => setToast(t => (t === text ? '' : t)), 3500);
  };

  const sendCheckLink = async () => {
    setSheetOpen(false);
    if (isReal && partnerName) {
      // ECHTER Prüf-Link (0.19): enthält den Prüfwert über beide Schlüssel. Öffnet das Gegenüber ihn und
      // errechnet denselben Wert, hat niemand (auch nicht der Server) andere Schlüssel untergeschoben.
      const link = await messenger.checkLink(partnerName).catch(() => null);
      if (!link) {
        showToast(t('Noch nicht verschlüsselt – schreib {name} zuerst eine Nachricht.', {name: firstName}));
        return;
      }
      try {
        const res = await Share.share({
          message:
            `Hi ${firstName}, lass uns kurz prüfen, dass niemand bei uns mitlesen kann 🔒\n` +
            `Tipp auf den Link – oder kopiere diese Nachricht und tippe in thalixcrypt in unserem Chat auf das Schild → „Prüf-Link einfügen“:\n${link}`,
        });
        if (res.action === Share.sharedAction) {
          showToast(t('Link verschickt. Sobald {name} ihn öffnet, wird das Schild bei euch beiden grün.', {name: firstName}));
        }
      } catch {
        // Teilen abgebrochen
      }
      return;
    }
  };

  // Prüf-Link vom Gegenüber: Nachricht kopiert → hier einfügen (Links in SMS/WhatsApp sind oft nicht antippbar)
  const pasteCheckLink = async () => {
    setSheetOpen(false);
    const r = await messenger.applyCheck(await Clipboard.getString()).catch(() => ({result: 'error' as const, partner: undefined}));
    const who = r.partner && partnerName && r.partner.toLowerCase() === partnerName.toLowerCase() ? firstName : `@${r.partner}`;
    const texts: Record<string, string> = {
      ok: t('Verbindung mit {name} geprüft – alles sauber!', {name: who}),
      mismatch: t('Achtung: Die Codes stimmen nicht überein! Vergleicht die Sicherheitsnummer persönlich.'),
      nokeys: t('Mit {name} ist noch keine Verschlüsselung aktiv – schreibt euch zuerst eine Nachricht.', {name: who}),
      own: t('Das ist dein eigener Prüf-Link – {name} muss ihn öffnen.', {name: firstName}),
      unknown: t('Kein Chat mit {name} gefunden.', {name: who}),
      error: t('In der Zwischenablage ist kein Prüf-Link. Kopiere zuerst die ganze Nachricht.'),
    };
    showToast(texts[r.result]);
  };

  const showQr = () => {
    setSheetOpen(false);
    navigation.navigate('SecurityNumber', {chat: live, secret});
  };

  const scanQr = () => {
    setSheetOpen(false);
    showToast(t('Scannen mit der Kamera kommt in einem späteren Schritt.'));
  };
  const listRef = React.useRef<FlatList>(null);
  const [swiping, setSwiping] = useState(false); // Wischen zum Antworten: Liste hält still (iPhone)
  // Pfeil nach unten, sobald man zu älteren Nachrichten hochgescrollt hat (User-Wunsch 11.10.)
  const [showDown, setShowDown] = useState(false);
  const [demoMessages, setMessages] = useState<Message[]>(chat.messages);
  const messages = isReal ? live.messages : demoMessages;
  // Einstieg bei der ersten ungelesenen Nachricht (User 08.12., Entwurf docs/entwuerfe/ungelesen-einstieg.png):
  // beim Öffnen gemerkt, bevor der Chat als gelesen gilt; Linie „n neue Nachrichten“ darüber
  const [firstNew] = useState(() => {
    const n = live.unread || 0;
    const incoming = live.messages.filter(m => !m.fromMe && (m.kind ?? 'text') !== 'info');
    return n > 0 && incoming.length ? {id: incoming[Math.max(0, incoming.length - n)].id, n: Math.min(n, incoming.length)} : null;
  });
  const [newBelow, setNewBelow] = useState(0); // Zahl am Pfeil: neue Nachrichten unterhalb der sichtbaren
  // angefangene Nachricht bleibt beim Verlassen des Chats erhalten (27.10.) – nicht während des Bearbeitens
  const [draft, setDraft] = useState(() => getDraft(chat.id));
  useEffect(() => {
    if (!editing) {
      saveDraft(chat.id, draft);
    }
  }, [chat.id, draft, editing]);

  // Foto groß öffnen (07.11., User): alle Fotos direkt davor/danach gehören dazu – bis eine andere Nachricht
  // (Text, Sprachnachricht, Datei …) dazwischen kommt; Hinweiszeilen zählen nicht. Wischen = nächstes Foto.
  const openPhoto = (id: string) => {
    const isPic = (m: Message) => (m.kind ?? 'text') === 'photo' && !!m.photo && !m.photo.m;
    const usable = (m: Message) => isPic(m) && (m.fromMe || !!m.photo!.ok) && !m.photo!.failed;
    const i = messages.findIndex(m => m.id === id);
    if (i < 0) {
      return;
    }
    let a = i;
    let b = i;
    for (let j = i - 1; j >= 0 && (isPic(messages[j]) || messages[j].kind === 'info'); j--) {
      a = j;
    }
    for (let j = i + 1; j < messages.length && (isPic(messages[j]) || messages[j].kind === 'info'); j++) {
      b = j;
    }
    const run = messages.slice(a, b + 1).filter(m => usable(m) || m.id === id);
    setViewer({photos: run.map(m => ({id: m.id, k: m.photo!.k})), at: Math.max(0, run.findIndex(m => m.id === id))});
  };

  // Sprachnachricht hört auf, sobald man den Chat verlässt (07.11., User: lief weiter)
  useEffect(() => {
    const off = navigation.addListener('blur', () => {
      audio.stop();
    });
    return () => {
      off();
      audio.stop();
    };
  }, [navigation]);

  // Tages-Trenner ("HEUTE", "GESTERN", …) bei echten Chats
  const items = useMemo(
    () =>
      messages.map((m, i) => {
        const prev = messages[i - 1];
        const showDay = isReal && m.ts !== undefined && (!prev || prev.ts === undefined || !sameDay(prev.ts, m.ts));
        return {...m, dayHeader: showDay && m.ts !== undefined ? dayLabel(m.ts) : undefined};
      }).reverse(), // umgedrehte Liste: neueste zuerst = ganz unten
    [messages, isReal],
  );

  // erste ungelesene Nachricht beim Öffnen oben zeigen – nur wenn es mehr als ein paar sind (sonst bleibt alles unten)
  const firstNewIdx = firstNew ? items.findIndex(m => m.id === firstNew.id) : -1;
  const firstNewIdxRef = useRef(firstNewIdx);
  firstNewIdxRef.current = firstNewIdx;
  const jumpedRef = useRef(false);
  useEffect(() => {
    if (jumpedRef.current || !firstNew || firstNewIdx < 0) {
      return;
    }
    jumpedRef.current = true;
    if (firstNew.n <= 3) {
      return;
    }
    setNewBelow(firstNewIdx + 1);
    const tm = setTimeout(() => listRef.current?.scrollToIndex({index: firstNewIdx, viewPosition: 1, animated: false}), 80);
    return () => clearTimeout(tm);
  }, [firstNew, firstNewIdx]);
  const onViewable = useRef(({viewableItems}: {viewableItems: Array<{index?: number | null}>}) => {
    const idx = firstNewIdxRef.current;
    if (idx < 0) {
      return;
    }
    const min = Math.min(...viewableItems.map(v => v.index ?? Infinity));
    if (min !== Infinity) {
      setNewBelow(b => Math.min(b, min, idx + 1)); // Zahl sinkt beim Lesen, steigt nicht wieder
    }
  }).current;

  // @-Erwähnen in Gruppen (04.11.): Liste über dem Eingabefeld, gesendet wird der echte Username
  const mentionMembers = useMemo<Member[]>(
    () =>
      isRealGroup
        ? (live.members ?? []).filter(u => u.toLowerCase() !== username.toLowerCase()).map(u => ({user: u, nick: messenger.people[u.toLowerCase()]?.nick?.trim() || u}))
        : [],
    [isRealGroup, live.members, username, messenger.people],
  );
  const [cursor, setCursor] = useState(0);
  const mq = mentionMembers.length ? mentionQuery(draft, cursor) : null;
  const mentionList = mq ? filterMembers(mentionMembers, mq.q) : [];
  const pickMention = (m: Member) => {
    if (!mq) {
      return;
    }
    const ins = '@' + m.nick + ' ';
    const pos = mq.start + ins.length;
    setDraft(draft.slice(0, mq.start) + ins + draft.slice(cursor));
    setCursor(pos);
    setTimeout(() => inputRef.current?.setSelection?.(pos, pos), 50);
  };
  const mentionLook = useMemo<MentionLook | undefined>(() => {
    if (!isRealGroup) {
      return undefined;
    }
    const all = new Map((live.members ?? []).map(u => [u.toLowerCase(), u]));
    const me = username.toLowerCase();
    return {
      name: u => {
        const k = u.toLowerCase();
        return k === me ? username : all.has(k) ? messenger.people[k]?.nick?.trim() || all.get(k)! : null;
      },
      isMe: u => u.toLowerCase() === me,
      style: styles.mention,
      meStyle: [styles.mentionMe, {backgroundColor: accent}],
    };
  }, [isRealGroup, live.members, username, messenger.people, accent]);

  const send = () => {
    if (!draft.trim()) {
      return;
    }
    const out = mentionMembers.length ? toWire(draft, mentionMembers) : draft;
    if (editing) {
      messenger.editMessage(chat.id, editing.id, out);
      setEditing(null);
      setDraft(getDraft(chat.id)); // angefangene Nachricht von vor dem Bearbeiten zurück
      if (kbAfterSend() === 'close') {
        Keyboard.dismiss();
      }
      return;
    }
    listRef.current?.scrollToOffset({offset: 0, animated: true}); // nach dem Senden ganz nach unten
    // Tastatur bleibt offen (26.10.); wer sie lieber schließt, stellt das unter Einstellungen um
    if (kbAfterSend() === 'close') {
      Keyboard.dismiss();
    }
    if (isReal) {
      messenger.sendText(chat.id, out, false, replyTo ?? undefined);
      setReplyTo(null);
      setDraft('');
      return;
    }
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setMessages(prev => [...prev, {id: `local-${Date.now()}`, text: draft.trim(), fromMe: true, time}]);
    setDraft('');
  };

  // Schnellantwort (31.10.): geht sofort raus, Zitat-Leiste wird mitgenommen
  const sendQuick = (text: string) => {
    listRef.current?.scrollToOffset({offset: 0, animated: true});
    messenger.sendText(chat.id, text, false, replyTo ?? undefined);
    setReplyTo(null);
  };

  // Verschwindende Nachrichten (0.30): 1 Std · 1 Tag · 1 Woche · 4 Wochen, gilt für alle im Chat
  const openTimer = () => {
    const current = live.ttl ?? TTL_DEFAULT;
    if (isRealGroup && !amAdmin) {
      askConfirm({
        title: t('Verschwindende Nachrichten'),
        text: t('Nachrichten in dieser Gruppe verschwinden nach {time}. Nur Admins können das ändern.', {time: t(ttlLabel(current))}),
        actions: [{label: t('OK'), style: 'cancel'}],
      });
      return;
    }
    askConfirm({
      title: t('Verschwindende Nachrichten'),
      text: isRealGroup ? t('Neue Nachrichten verschwinden nach der gewählten Zeit – bei allen in der Gruppe.') : t('Neue Nachrichten verschwinden nach der gewählten Zeit – bei euch beiden.'),
      actions: [
        ...TTL_OPTIONS.map(ms => ({
          label: (ms === current ? '✓ ' : '') + t(ttlLabel(ms)) + (ms === TTL_DEFAULT ? ' ' + t('(Standard)') : ''),
          onPress: () => messenger.setTimer(chat.id, ms),
        })),
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  };

  // Lesebestätigungen pro Chat/Gruppe (User 25.12., Entwurf docs/entwuerfe/lesebestaetigung.png): nur ich sende keine
  // grünen Haken mehr – das Gegenüber bzw. die Gruppe erfährt davon nichts (keine Nachricht, kein Hinweis)
  const openReadReceipts = () => {
    const on = !live.noRead;
    askConfirm({
      title: t('Lesebestätigungen'),
      text: isRealGroup
        ? t('Gilt nur für diese Gruppe und nur für dich. Aus: Die anderen sehen bei dir nie „gelesen“. Niemand in der Gruppe merkt, dass du es abgeschaltet hast.')
        : t('Gilt nur für diesen Chat. Aus: {name} sieht bei deinen gelesenen Nachrichten nur ✓ (zugestellt), nie ✓✓. {name} merkt nicht, dass du es abgeschaltet hast.', {name: live.username}),
      actions: [
        {label: (on ? '✓ ' : '') + t('An – ich sende Lesebestätigungen'), onPress: () => messenger.setChatLook(chat.id, {noRead: false})},
        {label: (!on ? '✓ ' : '') + t('Aus – keine Lesebestätigungen'), onPress: () => messenger.setChatLook(chat.id, {noRead: true})},
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  };

  // "+" (0.30): Foto aus der Galerie oder direkt aufnehmen – verkleinert, ohne Aufnahmeort, Ende-zu-Ende
  // Sprachnachricht (0.51): Tipp aufs Mikrofon startet die Aufnahme, die Eingabezeile wird zur Aufnahme-Leiste
  // 28.10.: zusätzlich gedrückt halten = aufnehmen, loslassen = senden, nach links wischen = verwerfen ('hold')
  const [recording, setRecording] = useState<false | 'tap' | 'hold'>(false);
  const holdCtl = useRef<((cmd: boolean | 'lock') => void) | null>(null);
  const micDown = useRef<{x: number; y: number; down: boolean}>({x: 0, y: 0, down: false});
  const recSince = useRef(0); // Beginn der Aufnahme (Zeit läuft nach dem Sperren weiter)
  const recLocked = useRef(false); // 12.11.: beim Halten nach oben gewischt → Aufnahme läuft ohne Finger weiter
  const startVoice = async (mode: 'tap' | 'hold' = 'tap') => {
    if (!isReal || pending || ended) {
      showToast(isReal ? t('Sprachnachrichten gehen erst, wenn ihr verbunden seid.') : t('Sprachnachrichten gehen nur in echten Chats.'));
      return;
    }
    if (!(await micAllowed())) {
      showToast(MEDIA_TEXTS.mic);
      return;
    }
    if (await recorder.start()) {
      Keyboard.dismiss();
      recSince.current = Date.now();
      recLocked.current = false;
      // Finger schon wieder oben (z. B. Mikrofon-Abfrage dazwischen) → normale Aufnahme wie nach Tippen
      setRecording(mode === 'hold' && micDown.current.down ? 'hold' : 'tap');
    } else {
      showToast(t('Aufnahme geht gerade nicht.'));
    }
  };

  const attach = async () => {
    if (!isReal || pending || ended) {
      showToast(isReal ? t('Fotos gehen erst, wenn ihr verbunden seid.') : t('Fotos gehen nur in echten Chats.'));
      return;
    }
    const go = async (camera: boolean) => {
      if (!camera) {
        // Galerie (0.82): mehrere Fotos auf einmal – seit 11.11. immer erst Vorschau (kleine Bilder + „Auch senden an“)
        const g = await pickPhotos(10);
        if (g.status === 'ok' && g.items.length) {
          setPendingPhoto({items: g.items.map(it => ({data: it.data, w: it.width, h: it.height}))});
        } else if (g.status === 'unavailable') {
          showToast(PHOTO_TEXTS.unavailable);
        }
        return;
      }
      const r = await pickPhoto(camera);
      if (r.status === 'ok') {
        setPendingPhoto({items: [{data: r.data, w: r.width, h: r.height}]}); // erst Vorschau + Bildunterschrift (0.32)
      } else if (r.status === 'denied' || r.status === 'unavailable') {
        showToast(PHOTO_TEXTS[r.status]);
      }
    };
    // Datei (0.51) – Ende-zu-Ende verschlüsselt; über 4 MB bis 1 GB als große Datei (0.56, 0.124, 20.12.)
    const goFile = async () => {
      const id = newMediaId();
      const r = await pickFile(id);
      if (r.status === 'ok') {
        messenger.sendMedia(chat.id, {m: 'file', ...(r.big ? {bigId: id, key: r.key} : {data: r.data}), n: r.name, mt: r.mime, sz: r.size, reply: replyTo ?? undefined});
        setReplyTo(null);
      } else if (r.status === 'toolarge' || r.status === 'unavailable') {
        showToast(MEDIA_TEXTS[r.status]);
      }
    };
    // Videos (0.124): mehrere auf einmal, sofort Platzhalter mit Fortschritt im Chat (lib/videoQueue.ts)
    const goVideos = async () => {
      const jobs = await pickVideos();
      if (jobs === 'unavailable') {
        showToast(MEDIA_TEXTS.unavailable);
        return;
      }
      if (!jobs) {
        return;
      }
      const chatId = chat.id;
      const send = messenger.sendMedia;
      let reply = replyTo ?? undefined; // Antwort hängt am ersten fertigen Video
      setReplyTo(null);
      addVideos(
        chatId,
        jobs,
        (r, id) => {
          const q = reply;
          reply = undefined;
          send(chatId, {m: 'video', ...(r.big ? {bigId: id, key: r.key} : {data: r.data}), n: r.name, mt: r.mime, sz: r.size, d: r.ms, w: r.width, h: r.height, th: r.thumb, reply: q});
        },
        why => showToast(why === 'toolarge' ? MEDIA_TEXTS.toolarge : t('Ein Video konnte nicht vorbereitet werden.')),
      );
    };
    askConfirm({
      title: t('Senden'),
      text: t('Alles Ende-zu-Ende verschlüsselt. Fotos verkleinert und ohne Aufnahmeort.'),
      actions: [
        {label: t('Fotos aus der Galerie'), onPress: () => go(false)},
        {label: t('Foto aufnehmen'), onPress: () => go(true)},
        {label: t('Videos (bis {n} auf einmal)', {n: MAX_VIDEOS}), onPress: goVideos},
        {label: t('Datei (bis 1 GB)'), onPress: goFile},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  };

  // Geteiltes aus einer anderen App (0.81): ein Foto → Vorschau mit Bildunterschrift; mehrere Fotos, Videos, Dateien → gleich
  // senden; Text → ins Eingabefeld (zum Ändern vor dem Senden)
  const sendPicked = (r: PickedFile, id: string, video: boolean) => {
    if (r.status !== 'ok') {
      if (r.status === 'toolarge') {
        showToast(MEDIA_TEXTS.toolarge);
      }
      return;
    }
    messenger.sendMedia(chat.id, {
      m: video ? 'video' : 'file',
      ...(r.big ? {bigId: id, key: r.key} : {data: r.data}),
      n: r.name,
      mt: r.mime,
      sz: r.size,
      ...(video ? {d: r.ms, w: r.width, h: r.height, th: r.thumb} : {}),
    });
  };
  const shareDone = React.useRef(false);
  useEffect(() => {
    if (!shareIn || shareDone.current) {
      return;
    }
    shareDone.current = true;
    (async () => {
      const s = await getShare();
      if (!s || s.id !== shareIn) {
        return;
      }
      const text = shareText !== undefined ? shareText.trim() : s.text;
      if (text) {
        setDraft(d => (d ? d + ' ' : '') + text);
      }
      const imgs = s.items.filter(isImage);
      const rest = s.items.filter(i => !isImage(i));
      if (imgs.length && !rest.length) {
        // nur Fotos → Vorschau (11.11.: auch mehrere, mit „Auch senden an“)
        const got: SendPhoto[] = [];
        for (const i of imgs) {
          const r = await shareImage(i.index);
          if (r.status === 'ok') {
            got.push({data: r.data, w: r.width, h: r.height});
          }
        }
        if (got.length) {
          setPendingPhoto({items: got});
        }
      } else {
        for (const i of imgs) {
          const r = await shareImage(i.index);
          if (r.status === 'ok') {
            await messenger.sendPhoto(chat.id, r.data, r.width, r.height);
          }
        }
      }
      for (const i of rest) {
        const id = newMediaId();
        sendPicked(await shareFile(i.index, id, isVideo(i)), id, isVideo(i));
      }
      clearShare();
    })().catch(() => clearShare());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareIn]);

  // Bild aus der Zwischenablage (0.74; 0.81 zusätzlich als Leiste über dem Eingabefeld): erst Vorschau, dann senden
  const pasteClip = async () => {
    setClipOffer(false);
    const before = await clipboardStampNow();
    const r = await pastePhoto();
    clipboardHandled(before); // dieses Bild nicht noch einmal anbieten (Kennung vor UND nach dem Auslesen)
    if (r.status === 'ok') {
      setPendingPhoto({items: [{data: r.data, w: r.width, h: r.height}], clip: true});
    } else {
      showToast(t('In der Zwischenablage ist kein Bild.'));
    }
  };
  // Leiste „Bild einfügen“ (0.81, User 23.10.): beim Öffnen des Chats, beim Tippen ins Feld und beim Zurückkommen in die App
  // nachsehen, ob ein Bild kopiert ist – nur die Art des Inhalts, das Bild selbst wird erst beim Antippen gelesen
  const [clipOffer, setClipOffer] = useState(false);
  const [pickText, setPickText] = useState<string | null>(null);
  const checkClip = React.useCallback(() => {
    if (!clipOfferOn()) {
      return; // Leiste abgeschaltet (Standard seit 06.12.)
    }
    clipboardNewImage().then(setClipOffer).catch(() => {});
  }, []);
  useEffect(() => {
    checkClip();
    const sub = RNAppState.addEventListener('change', s => s === 'active' && checkClip());
    return () => sub.remove();
  }, [checkClip]);

  // Bild direkt ins Textfeld einfügen (27.10., User; ersetzt „+ → Bild aus Zwischenablage“): solange das Feld den
  // Fokus hat, wartet die App auf ein eingefügtes Bild → Vorschau wie bei jedem Foto, danach wieder warten
  const pasteGen = React.useRef(0);
  const armPaste = React.useCallback(() => {
    const tag = findNodeHandle(inputRef.current);
    if (tag == null) {
      return;
    }
    const gen = ++pasteGen.current;
    const wait = () =>
      waitPastedImage(tag).then(r => {
        if (r.status !== 'ok' || gen !== pasteGen.current) {
          return;
        }
        clipboardHandled();
        setClipOffer(false);
        setPendingPhoto({items: [{data: r.data, w: r.width, h: r.height}], clip: true});
        wait(); // Feld hat evtl. noch den Fokus → nächstes Bild
      });
    wait();
  }, []);
  const disarmPaste = React.useCallback(() => {
    pasteGen.current++;
    stopPastedImage();
  }, []);
  useEffect(() => disarmPaste, [disarmPaste]);

  // Tipp auf den Chat-Kopf (0.37): Namen & Farbe des Kontakts, Aussehen des Chats (nur für mich), Gruppen-Infos
  const [personOpen, setPersonOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const person = partnerName ? messenger.people[partnerName.toLowerCase()] : undefined;
  // Stummschalten (0.79): Person gilt in beiden Bereichen, Gruppe einzeln
  const muteKey = muteKeyOf({groupId: live.groupId, partner: partnerName ?? undefined});
  const muteUntil = mutedUntil(messenger.mutes, muteKey);
  const confirmMoveSecret = () =>
    askConfirm({
      title: t('Chat mit {name} in den Geheimen Bereich verschieben?', {name: live.username}),
      text: t('Der ganze bisherige Verlauf und alle neuen Nachrichten liegen dann bei euch beiden nur noch im Geheimen Bereich. {name} sieht dort einen Hinweis, dass du den Chat verschoben hast.', {name: live.username}),
      actions: [
        {
          label: t('Verschieben'),
          onPress: () => {
            messenger.moveChatToSecret(chat.id);
            navigation.replace('Pin', {openChatId: chatIdOf(partnerName as string, 'secret')}); // nach der PIN direkt im geheimen Chat
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  const headerMenu = () =>
    askConfirm({
      title: live.username,
      text: live.handle && live.handle !== live.username ? '@' + live.handle : undefined,
      actions: [
        ...(isRealGroup
          ? [{label: t('Gruppen-Infos'), onPress: () => navigation.navigate('GroupInfo', {chatId: chat.id, secret})}]
          : [
              {label: t('Namen & Farbe ändern'), onPress: () => setPersonOpen(true)},
              ...(partnerName
                ? [{label: t('Profilbild ändern'), onPress: () => askContactPic(live.username, partnerName, !!person?.pic, navigation, messenger.setContactPic, showToast)}]
                : []),
              // 26.10. (Tester, Entwurf docs/entwuerfe/chat-verschieben.png): für beide, einseitig
              ...(isReal && !secret && partnerName && !pending && !ended
                ? [{label: t('In den Geheimen Bereich verschieben'), onPress: confirmMoveSecret}]
                : []),
            ]),
        {label: t('Chat-Farbe & Hintergrund'), onPress: () => setLookOpen(true)},
        {label: t('Verschwindende Nachrichten ({time})', {time: t(ttlLabel(live.ttl))}), onPress: openTimer},
        ...(isReal ? [{label: live.noRead ? t('Lesebestätigungen (aus)') : t('Lesebestätigungen (an)'), onPress: openReadReceipts}] : []),
        ...(isReal && muteKey ? [{label: muteUntil ? t('Stumm aufheben') : t('Stummschalten'), onPress: () => askMute(live.username, muteKey, messenger.mutes, messenger.setMute)}] : []),
        // Melden (22.11., App-Store-Regel 1.2) – Einzelchat; in Gruppen über die Nachricht eines Mitglieds
        ...(isReal && !isRealGroup && partnerName
          ? [{label: t('Melden …'), style: 'danger' as const, onPress: () => askReport({user: partnerName, name: live.username, msgs: reportMsgs(messages), onBlocked: () => navigation.goBack()})}]
          : []),
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  const bubbleColor = isMono ? accent : live.bubble ?? accent; // meine Sprechblasen in diesem Chat (nur für mich)
  // Zitat aus einer Nachricht machen (Foto: Bildunterschrift oder „📷 Foto“)
  const quoteOf = (m: Message, withId: boolean): Quote => ({
    ...(withId ? {id: m.id} : {}),
    from: m.fromMe ? username : m.from ?? partnerName ?? live.username,
    text: (m.kind === 'photo' && !m.photo?.m ? m.photo?.c || '📷 Foto' : m.text).slice(0, 300),
    ...(m.kind === 'photo' && !m.photo?.m ? {photo: true} : {}),
  });
  const startReply = (m: Message) => {
    if (!isReal || ended || pending || m.kind === 'info') {
      return;
    }
    setEditing(null);
    setReplyTo(quoteOf(m, true));
    setTimeout(() => inputRef.current?.focus(), 200);
  };
  const quoteName = (from: string) => (from.toLowerCase() === username.toLowerCase() ? t('Du') : senderLook(from).name);
  const quoteColor = (from: string) => (from.toLowerCase() === username.toLowerCase() ? bubbleColor : senderLook(from).color);
  // Foto zum Zitat (nur wenn die Nachricht in DIESEM Chat liegt)
  const quotePhoto = (q: Quote) => {
    const m = q.id && q.photo ? messages.find(x => x.id === q.id) : undefined;
    return m?.photo ? {id: m.id, k: m.photo.k} : undefined;
  };
  const jumpTo = (id?: string) => {
    const i = id ? items.findIndex(x => x.id === id) : -1;
    if (i < 0) {
      showToast(t('Die Nachricht gibt es nicht mehr.'));
      return;
    }
    listRef.current?.scrollToIndex({index: i, viewPosition: 0.5, animated: true});
    setFlashId(id as string);
    setTimeout(() => setFlashId(f => (f === id ? null : f)), 1600);
  };
  // Farbe der Blasen des Gegenübers: seine Kontaktfarbe (gilt für Name UND Blasen, User 14.10.).
  // Gruppen: jedes Mitglied in seiner Kontaktfarbe, außer in dieser Gruppe abgeschaltet (chat.plainBubbles).
  const theirBubble = (m: Message): string | undefined => {
    if (!isReal) {
      return undefined;
    }
    if (isMono) {
      return theirPat(m) ? colors.patBase : undefined; // Glas-Optik: keine Farben, nur Muster auf Grau (0.78)
    }
    if (isRealGroup) {
      return live.plainBubbles || !m.from ? undefined : messenger.people[m.from.toLowerCase()]?.color;
    }
    return partnerName ? messenger.people[partnerName.toLowerCase()]?.color : undefined;
  };
  // Muster zur Kontaktfarbe (0.75) – nur wenn auch eine Farbe gewählt ist
  const theirPat = (m: Message): number | undefined => {
    const who = isRealGroup ? (live.plainBubbles ? undefined : m.from) : partnerName;
    const p = who ? messenger.people[who.toLowerCase()] : undefined;
    return p?.color || isMono ? p?.pat : undefined;
  };
  const senderLook = (name: string) => {
    const p = messenger.people[name.toLowerCase()];
    return {name: p?.nick?.trim() || name, color: isMono ? colors.textSecondary : p?.color ?? nameColor(name)};
  };
  // Gruppe: auf den Namen eines Unbekannten tippen (04.11., vorher nur lange drücken) → Kontaktanfrage
  const askContact = (name: string, quiet = false) =>
    askContactRequest(messenger, username, name, secret ? 'secret' : 'open', showToast, quiet);
  // Haken einer eigenen Nachricht (0.62): Uhr = wird gesendet, ! = fehlgeschlagen, sonst Kapsel (Variante B)
  const ticks = (item: Message, fg: string) =>
    item.status === 'sending' ? (
      <TimerIcon size={11} color={fg} />
    ) : item.status === 'failed' ? (
      <Text style={styles.failed}>!</Text>
    ) : (
      (() => {
        const g = isRealGroup ? readInfo(item) : null;
        const all = g ? g.total > 0 && g.n >= g.total : !!item.read;
        const some = g ? g.n > 0 : !!item.read;
        return (
          <View style={styles.tickCap}>
            {some ? (
              <DoubleCheckIcon size={15} color={g && all ? TICK_ALL : TICK_READ} />
            ) : (
              <CheckIcon size={11} color={TICK_SENT} strokeWidth={2.6} />
            )}
          </View>
        );
      })()
    );
  // Gruppen: wie viele der anderen Mitglieder haben gelesen? (0.62)
  const readInfo = (m: Message) => {
    const others = (live.members ?? []).filter(n => n.toLowerCase() !== username.toLowerCase());
    const got = new Set((m.readBy ?? []).map(n => n.toLowerCase()));
    return {others, got, n: others.filter(n => got.has(n.toLowerCase())).length, total: others.length};
  };

  // ---------- Kopfzeile ----------
  // 26.10. (User: „redundante Infos“): geprüft / ungeprüft / Schlüssel geändert zeigt schon das Schild rechts
  // (und der Hinweis darunter) – der Text darunter nur noch, wenn er etwas anderes sagt.
  const statusText =
    verifyState === 'changed' || verifyState === 'verified'
      ? null
      : isRealGroup && !ended
      ? isReal && !pending
        ? t('{n} Mitglieder', {n: (live.members ?? []).length})
        : t('{n} Mitglieder · tippen für Infos', {n: (live.members ?? []).length})
      : ended
      ? isRealGroup
        ? t('Gruppe beendet')
        : t('Chat beendet')
      : pending
      ? t('Anfrage gesendet · wartet')
      : isReal && !messenger.online
      ? t('Offline · Nachrichten warten')
      : null;
  // Löschzeit immer klein unter dem Namen (User 25.12., Entwurf docs/entwuerfe/loeschzeit-oben.png A); Tipp = Zeit ändern
  const showTtl = isReal && !pending && !ended;
  const ttlNow = live.ttl ?? TTL_DEFAULT;
  const status: React.ReactNode =
    statusText || showTtl ? (
      <View style={styles.statusRow}>
        {statusText ? <Text style={[styles.statusText, styles.statusPlain]} numberOfLines={1}>{statusText}{showTtl ? ' · ' : ''}</Text> : null}
        {showTtl ? (
          <Pressable onPress={openTimer} hitSlop={6} style={styles.ttlTap} accessibilityLabel={t('Zeit für verschwindende Nachrichten ändern')}>
            <TimerIcon size={11} color={colors.textMuted} />
            <Text style={[styles.statusText, styles.ttlText]} numberOfLines={1}>
              {t('Löschen nach')} <Text style={{color: ttlNow < TTL_DEFAULT ? accent : colors.accentText}}>{t(ttlLabel(ttlNow))}</Text>
            </Text>
          </Pressable>
        ) : null}
      </View>
    ) : null;
  const shieldColor = verifyState === 'changed' ? colors.warning : verifyState === 'verified' ? accent : colors.textSecondary;
  // echte Einzelchats: Prüfen geht erst, wenn verschlüsselt (sonst gibt es keine Schlüssel zum Vergleichen)
  const showBanner = verifyState !== 'verified' && !chat.isGroup && !pending && !ended && (!isReal || e2eOn || verifyState === 'changed');

  // ---------- einzelne Nachricht ----------
  const renderMessage = ({item}: {item: Message & {dayHeader?: string}}) => {
    const bubble = sel && !selectable(item) ? <View style={styles.selDim} pointerEvents="none">{renderBubble(item)}</View> : renderBubble(item);
    const body =
      isReal && item.kind !== 'info' ? (
        <SwipeToReply onReply={() => startReply(item)} enabled={canAct && !sel} onSwipe={setSwiping}>
          <View style={flashId === item.id ? styles.flash : null}>{bubble}</View>
        </SwipeToReply>
      ) : (
        bubble
      );
    const newLine =
      firstNew && firstNew.id === item.id ? (
        <View style={styles.newLine}>
          <View style={[styles.newLineBar, {backgroundColor: accent + '88'}]} />
          <Text style={[styles.newLineText, {color: accent}]}>
            {firstNew.n === 1 ? t('1 neue Nachricht') : t('{n} neue Nachrichten', {n: firstNew.n})}
          </Text>
          <View style={[styles.newLineBar, {backgroundColor: accent + '88'}]} />
        </View>
      ) : null;
    // in einer View, damit die umgedrehte Liste Tageszeile und Nachricht nicht vertauscht
    return item.dayHeader || newLine ? (
      <View>
        {item.dayHeader ? <Text style={styles.day}>{item.dayHeader}</Text> : null}
        {newLine}
        {body}
      </View>
    ) : (
      body
    );
  };

  const renderBubble = (item: Message) => {
    const mine = item.fromMe;
    const kind = item.kind ?? 'text';

    if (kind === 'info') {
      return (
        <View style={styles.infoLine}>
          {item.text.startsWith('📞') ? null : item.text.includes('in den Geheimen Bereich verschoben') ? (
            <LockLineIcon size={12} color={colors.textMuted} />
          ) : (
            <TimerIcon size={12} color={colors.textMuted} />
          )}
          <Text style={styles.infoLineText}>{shownText(item.text)}</Text>
        </View>
      );
    }

    if (kind === 'photo' && item.photo && !item.photo.m) {
      // Reaktionen (26.10., User: „Bilder kann ich nicht mit Emojis kommentieren“): wurden gespeichert, aber nie
      // angezeigt – das Foto schneidet alles am Rand ab, darum sitzen die Reaktionen außerhalb seines Rahmens.
      const chips = reactionChips(item, styles.reactRowPhoto);
      const photoBubble = (
        <PhotoBubble
          item={item}
          onOpen={() => openPhoto(item.id)}
          onLongPress={() => setMenuFor(item)} // User 21.11.: Fotos bekommen dasselbe Menü wie Texte (Liken, Weiterleiten, Löschen)
          selected={sel ? sel.includes(item.id) : undefined}
          onSelect={() => toggleSel(item)}
          status={
            <>
              <Text style={styles.photoTime}>{item.time}</Text>
              {mine ? (
                <Pressable style={styles.readIcon} hitSlop={10} disabled={!isRealGroup} onPress={() => setReadSheet(item)}>
                  {ticks(item, '#F0F3EC')}
                </Pressable>
              ) : null}
            </>
          }
        />
      );
      // Gruppe (03.11., User: „bei Bildern steht kein Absender“): Name über dem Foto wie bei Textblasen
      const photoSender =
        isRealGroup && !mine && item.from ? (
          <Text
            style={[styles.sender, styles.photoSender, {color: senderLook(item.from).color}]}
            onPress={() => item.from && askContact(item.from, true)}
            onLongPress={() => item.from && askContact(item.from)}
            suppressHighlighting>
            {senderLook(item.from).name}
          </Text>
        ) : null;
      // Foto als Antwort (15.12.): Zitat über dem Foto
      const photoQuote = item.reply ? (
        <View style={[styles.photoQuote, mine && styles.alignRight]}>
          <QuoteBox
            quote={item.reply}
            name={quoteName(item.reply.from)}
            color={quoteColor(item.reply.from)}
            photo={quotePhoto(item.reply)}
            onPress={item.reply.id ? () => jumpTo(item.reply?.id) : undefined}
          />
        </View>
      ) : null;
      if (photoSender || photoQuote) {
        return (
          <View style={[chips ? styles.photoWithReactions : styles.photoWithSender, mine && styles.alignRight]}>
            {photoSender}
            {photoQuote}
            {photoBubble}
            {chips}
          </View>
        );
      }
      return chips ? <View style={[styles.photoWithReactions, mine && styles.alignRight]}>{photoBubble}{chips}</View> : photoBubble;
    }

    if (kind === 'photo' && !item.photo) {
      return (
        <Pressable style={[styles.photo, mine && styles.alignRight]}>
          <Svg style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="glow" cx="30%" cy="10%" r="90%">
                <Stop offset="0" stopColor={accent} stopOpacity={0.22} />
                <Stop offset="1" stopColor={accent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#glow)" />
          </Svg>
          <View style={[styles.eyeRing, {borderColor: accent}]}>
            <EyeIcon size={24} color={accent} />
          </View>
          <Text style={styles.photoText}>{item.text}</Text>
        </Pressable>
      );
    }

    if (kind === 'voice') {
      return (
        <View style={[styles.voice, mine && styles.alignRight]}>
          <View style={[styles.play, {backgroundColor: accent}]}>
            <PlayIcon size={17} color={INK} />
          </View>
          <View style={styles.wave}>
            {WAVE.map((h, i) => (
              <View
                key={i}
                style={[styles.waveBar, {height: h, backgroundColor: i < WAVE_PLAYED ? accent : colors.line}]}
              />
            ))}
          </View>
          <Text style={styles.voiceTime}>{item.text}</Text>
        </View>
      );
    }

    // Notfall vom Zuhause-Bot (03.11.): rote Karte mit „Ich kümmere mich“ / „Fehlalarm“ – nur vom eingestellten Zuhause-Kontakt
    if (item.hal && !mine && homeBot && live.partner === homeBot) {
      return (
        <Pressable delayLongPress={350} onLongPress={() => setMenuFor(item)}>
          <HomeAlarmCard hal={item.hal} time={item.time} />
        </Pressable>
      );
    }

    // SOS-Notruf (26.10.): auffällige orange Karte mit Standort; Entwarnung als grüne Zeile
    if (item.sos) {
      const s = item.sos;
      const who = mine ? t('Du') : live.username;
      if (s.end) {
        return (
          <Pressable style={[styles.sosOk, mine && styles.alignRight]} delayLongPress={350} onLongPress={() => setMenuFor(item)}>
            <Text style={styles.sosOkText}>{mine ? t('✓ Du hast Entwarnung gegeben.') : t('✓ Entwarnung – {name} ist in Sicherheit.', {name: who})}</Text>
            <Text style={styles.sosTime}>{item.time}</Text>
          </Pressable>
        );
      }
      const has = typeof s.lat === 'number' && typeof s.lon === 'number';
      return (
        <Pressable style={styles.sosCard} delayLongPress={350} onLongPress={() => setMenuFor(item)}>
          <Text style={styles.sosTitle}>{mine ? t('🆘 Dein Notruf') : t('🆘 NOTFALL – {name} braucht Hilfe', {name: who})}</Text>
          <Text style={styles.sosMeta}>
            {item.time}
            {has ? ' · ' + accText(s.acc ?? 0) : ' · ' + t('Standort nicht verfügbar')}
          </Text>
          <View style={styles.sosBtns}>
            {has ? (
              <Pressable
                style={({pressed}) => [styles.sosBtn, pressed && styles.pressed]}
                onPress={() => Linking.openURL(nativeMapLink(s.lat as number, s.lon as number, who)).catch(() => Linking.openURL(mapLink(s.lat as number, s.lon as number)))}>
                <Text style={styles.sosBtnText}>{t('📍 Karte öffnen')}</Text>
              </Pressable>
            ) : null}
            {!mine && partnerName ? (
              <Pressable
                style={({pressed}) => [styles.sosBtn, styles.sosBtnGhost, pressed && styles.pressed]}
                onPress={async () => {
                  const err = await startCall(partnerName, chat.id, !!secret, false);
                  if (err) {
                    showToast(err);
                  }
                }}>
                <Text style={[styles.sosBtnText, styles.sosBtnGhostText]}>{t('📞 Anrufen')}</Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      );
    }

    // Blasen des Gegenübers in seiner Kontaktfarbe (0.41, nur für mich); in Gruppen pro Gruppe abschaltbar
    const theirColor = !mine ? theirBubble(item) : undefined;
    const light = mine || (!isMono && !!theirColor); // farbige Blase → Schrift in INK
    const bubbleStyle = mine
      ? [styles.bubble, styles.bubbleMine, {backgroundColor: bubbleColor}]
      : [styles.bubble, styles.bubbleTheirs, theirColor ? {backgroundColor: theirColor} : null];
    const metaColor = light ? INK_SOFT : colors.textMuted;

    return (
      <Pressable
        style={[bubbleStyle, item.reactions && Object.keys(item.reactions).length ? styles.withReactions : null]}
        delayLongPress={350}
        onLongPress={() => setMenuFor(item)}>
        {theirColor ? <PatternFill color={theirColor} pat={theirPat(item)} style={styles.patTheirs} /> : null}
        {item.fwd ? <Text style={[styles.fwd, {color: light ? INK_SOFT : colors.textMuted}]}>{t('↪ Weitergeleitet')}</Text> : null}
        {item.reply ? (
          <QuoteBox
            quote={item.reply}
            name={quoteName(item.reply.from)}
            color={quoteColor(item.reply.from)}
            photo={quotePhoto(item.reply)}
            mine={light}
            onPress={item.reply.id ? () => jumpTo(item.reply?.id) : undefined}
          />
        ) : null}
        {isRealGroup && !mine && item.from ? (
          <Text
            style={[styles.sender, {color: light ? INK_SOFT2 : senderLook(item.from).color}]}
            onPress={() => item.from && askContact(item.from, true)}
            onLongPress={() => item.from && askContact(item.from)}
            suppressHighlighting>
            {senderLook(item.from).name}
          </Text>
        ) : null}
        {item.photo?.m ? (
          <MediaBody item={item} light={light} accent={accent} secret={!!secret} onToast={showToast} onLoad={() => messenger.requestDownload(chat.id, item.id)} onLongPress={() => setMenuFor(item)} />
        ) : kind === 'file' ? (
          <View style={styles.fileCard}>
            <View style={styles.fileIconBox}>
              <FileIcon size={20} color={colors.textPrimary} />
            </View>
            <View style={styles.fileTexts}>
              <Text style={styles.fileName} numberOfLines={1}>
                {item.text}
              </Text>
              <Text style={styles.fileInfo}>{item.fileInfo} · verschlüsselt</Text>
            </View>
          </View>
        ) : (
          <LinkText style={[styles.bubbleText, light && styles.bubbleTextMine]} text={item.text} mention={mentionLook} />
        )}
        <View style={styles.meta}>
          <Text style={[styles.time, {color: metaColor}]}>
            {item.edited ? 'bearbeitet · ' : ''}
            {item.time}
          </Text>
          {mine && (
            <Pressable
              style={styles.readIcon}
              hitSlop={10}
              disabled={!isRealGroup}
              onPress={() => setReadSheet(item)}
              accessibilityLabel={isRealGroup ? t('Wer hat gelesen?') : undefined}>
              {ticks(item, metaColor)}
            </Pressable>
          )}
        </View>
        {reactionChips(item)}
      </Pressable>
    );
  };

  // Reaktionen unter der Nachricht: zusammengefasst mit Anzahl, Tipp zeigt wer
  const reactionChips = (item: Message, extra?: object) => {
    const list = Object.values(item.reactions ?? {});
    if (!list.length) {
      return null;
    }
    const counts = new Map<string, number>();
    list.forEach(e => counts.set(e, (counts.get(e) ?? 0) + 1));
    return (
      <Pressable style={[styles.reactRow, item.fromMe && styles.reactRowMine, extra]} hitSlop={6} onPress={() => setReactSheet(item)}>
        {[...counts].map(([e, n]) => (
          <Text key={e} style={styles.reactChip}>
            {e}
            {n > 1 ? ` ${n}` : ''}
          </Text>
        ))}
      </Pressable>
    );
  };

  // Löschen für alle: eigene; in Gruppen als Admin alle (User-Entscheidung 11.10.)
  // Löschen (User 21.11.): „nur für mich“ geht immer; „für alle“ bei eigenen, im Einzelchat auch bei fremden, in Gruppen fremde nur Admins
  const canDeleteAll = (m: Message) => isReal && !ended && (m.fromMe || !isRealGroup || amAdmin);
  const canAct = isReal && !ended && !pending;

  // nur fertige Fotos (keine Sprachnachrichten/Dateien/Videos, nichts noch nicht Geladenes)
  const selectable = (m: Message) => m.kind === 'photo' && !!m.photo && !m.photo.m && (m.fromMe || !!m.photo.ok);
  const toggleSel = (m: Message) => {
    if (!selectable(m)) {
      return;
    }
    setSel(cur => {
      if (!cur) {
        return cur;
      }
      const next = cur.includes(m.id) ? cur.filter(x => x !== m.id) : [...cur, m.id];
      return next.length ? next : null;
    });
  };
  const selectAll = () => setSel(live.messages.filter(selectable).map(m => m.id));
  const forwardSel = () => {
    const ids = new Set(sel ?? []);
    const photos = live.messages
      .filter(m => ids.has(m.id) && selectable(m))
      .map(m => ({src: m.id, k: m.photo!.k, w: m.photo!.w, h: m.photo!.h, c: m.photo!.c}));
    setSel(null);
    if (photos.length) {
      navigation.navigate('Forward', {text: photos.length === 1 ? t('1 Foto') : t('{n} Fotos', {n: photos.length}), secret, photos});
    }
  };
  const selMenu = () => {
    const m = live.messages.find(x => x.id === sel?.[0]);
    setSel(null);
    if (m) {
      setMenuFor(m);
    }
  };

  const menuAction = (what: 'edit' | 'forward' | 'copy' | 'part' | 'save' | 'delete' | 'reply' | 'quote' | 'select' | 'report') => {
    const m = menuFor;
    setMenuFor(null);
    if (!m) {
      return;
    }
    if (what === 'report') {
      const who = isRealGroup ? (m.from as string) : (partnerName as string);
      askReport({
        user: who,
        name: isRealGroup ? senderLook(who).name : live.username,
        group: isRealGroup,
        msgs: reportMsgs(messages, isRealGroup ? who : undefined),
        ...(isRealGroup ? {} : {onBlocked: () => navigation.goBack()}),
      });
    } else if (what === 'part') {
      // „Teil kopieren“ (24.11.): eigenes Fenster – iPhone öffnet es erst, wenn das Menü ganz zu ist
      setTimeout(() => setPickText(m.text), Platform.OS === 'ios' ? 450 : 0);
    } else if (what === 'select') {
      setSel([m.id]);
    } else if (what === 'reply') {
      startReply(m);
    } else if (what === 'quote') {
      navigation.navigate('Forward', {text: m.text, secret, quote: quoteOf(m, false), fromChat: chat.id});
    } else if (what === 'edit') {
      setReplyTo(null);
      setEditing(m);
      setDraft(mentionMembers.length ? toDisplay(m.text, mentionMembers) : m.text);
      setTimeout(() => inputRef.current?.focus(), 250);
    } else if (what === 'forward') {
      const p = m.kind === 'photo' ? m.photo : undefined;
      const extra = p?.m ? {m: p.m, d: p.d, n: p.n, mt: p.mt, sz: p.sz, th: p.th, ...(p.big ? {big: true} : {})} : {};
      navigation.navigate('Forward', {text: m.text, secret, photo: p ? {src: m.id, k: p.k, w: p.w, h: p.h, c: p.c, ...extra} : undefined});
    } else if (what === 'save') {
      // Foto in die Galerie (User 04.11.: auch im Geheimen Bereich, direkt aus dem Menü)
      if (m.photo && !m.photo.m) {
        photoUri(m.id, m.photo.k).then(async u => {
          const ok = u ? await saveToGallery(u.slice(u.indexOf(',') + 1)) : false;
          showToast(ok ? t('In der Galerie gespeichert (Bilder/thalixcrypt).') : t('Speichern hat nicht geklappt.'));
        });
      }
    } else if (what === 'copy') {
      if (m.kind === 'photo' && m.photo && !m.photo.m) {
        // Bild kopieren (0.81): entschlüsselt, ohne Metadaten – zum Einfügen in andere Apps oder Chats
        photoUri(m.id, m.photo.k).then(async u => {
          const ok = u ? await copyImage(u.slice(u.indexOf(',') + 1)) : false;
          showToast(ok ? t('Bild kopiert') : t('Kopieren ging nicht'));
        });
        return;
      }
      Clipboard.setString(m.text);
      showToast(t('Kopiert'));
    } else {
      // iPhone: die Nachfrage geht erst auf, wenn das Menü-Fenster ganz zu ist (sonst erscheint sie gar nicht)
      setTimeout(() => confirmUnsend(m), Platform.OS === 'ios' ? 450 : 0);
    }
  };

  const react = (m: Message, emoji: string) => {
    setMenuFor(null);
    setEmojiFor(null);
    messenger.reactMessage(chat.id, m.id, emoji);
  };

  const confirmUnsend = (item: Message) => {
    const all = canDeleteAll(item);
    askConfirm({
      title: t('Nachricht löschen?'),
      text: !all
        ? t('Sie verschwindet nur bei dir – die anderen sehen sie weiter.')
        : isRealGroup
          ? t('„Nur für mich“: weg bei dir, die anderen sehen sie weiter. „Für alle“: weg bei allen in der Gruppe.')
          : t('„Nur für mich“: weg bei dir, {name} sieht sie weiter. „Für alle“: weg bei dir und bei {name}.', {name: firstName}),
      actions: [
        {label: t('Nur für mich löschen'), onPress: () => messenger.deleteMessages(chat.id, [item.id], true)},
        ...(all ? [{label: t('Für alle löschen'), style: 'danger' as const, onPress: () => messenger.deleteMessages(chat.id, [item.id])}] : []),
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  };

  const hasDraft = draft.trim().length > 0;

  return (
    <KeyboardAvoidingView
      style={[styles.container, live.bg && !isGlass ? {backgroundColor: live.bg} : null, {paddingTop: insets.top + (secret ? 0 : 6)}]}
      behavior="padding" // auch Android: wegen Edge-to-Edge schiebt Android selbst nichts mehr hoch (11.10.)
      >
      <ThemeBg />
      {secret && <SecretBanner />}

      {sel ? (
        <View style={[styles.header, styles.selHeader]}>
          <Pressable onPress={() => setSel(null)} hitSlop={12} accessibilityLabel={t('Auswahl beenden')} style={styles.backButton}>
            <Text style={[styles.selX, {color: accent}]}>✕</Text>
          </Pressable>
          <Text style={styles.selCount} numberOfLines={1}>
            {t('{n} ausgewählt', {n: sel.length})}
          </Text>
          {sel.length === 1 ? (
            // Lachendes Gesicht statt „⋯“ (User 01.11.): öffnet das Menü mit den Reaktionen oben
            <Pressable onPress={selMenu} hitSlop={10} accessibilityLabel={t('Reagieren')} style={styles.selDots}>
              <Text style={styles.selDotsText}>😄</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={selectAll} style={({pressed}) => [styles.selAll, {borderColor: accent}, pressed && styles.pressed]}>
            <Text style={[styles.selAllText, {color: accent}]}>{t('Alle Fotos')}</Text>
          </Pressable>
        </View>
      ) : (
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityLabel={t('Zurück')}
          style={styles.backButton}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>

        <Pressable
          style={styles.headerTap}
          disabled={!isReal || ended}
          onPress={headerMenu}>
          <Avatar chat={live} size={42} radius={13} style={styles.avatarGap} zoom />

          <View style={styles.headerTexts}>
            <View style={styles.nameRow}>
              <Text style={[styles.name, styles.nameShrink, live.nameColor ? {color: live.nameColor} : null]} numberOfLines={1}>
                {live.username}
                {live.handle && live.handle !== live.username ? <Text style={styles.handle}>  @{live.handle}</Text> : null}
              </Text>
              {/* Name „support“ vergibt nur der Betreiber → echtes Support-Konto (30.11.) */}
              {!isRealGroup && isSupport(live.partner) ? <Text style={styles.official}>{t('OFFIZIELL')}</Text> : null}
            </View>
            {status}
          </View>
        </Pressable>

        {!isRealGroup && (
          <Pressable
            hitSlop={8}
            accessibilityLabel={t('Anrufen')}
            style={({pressed}) => [styles.phoneButton, pressed && styles.pressed]}
            onPress={async () => {
              if (!isReal || pending || ended || !partnerName) {
                showToast(isReal ? t('Anrufen geht erst, wenn ihr verbunden seid.') : t('Anrufe gehen nur in echten Chats.'));
                return;
              }
              if (!e2eOn) {
                showToast(t('Schreib {name} zuerst eine Nachricht – Anrufe gehen nur verschlüsselt.', {name: firstName}));
                return;
              }
              const go = async (video: boolean) => {
                const err = await startCall(partnerName, chat.id, !!secret, video);
                if (err) {
                  showToast(err);
                }
              };
              askConfirm({
                title: t('{name} anrufen', {name: firstName}),
                text: t('Ende-zu-Ende verschlüsselt – direkt von Handy zu Handy.'),
                actions: [
                  {label: t('Sprachanruf'), onPress: () => go(false)},
                  {label: t('Videoanruf'), onPress: () => go(true)},
                  {label: t('Abbrechen'), style: 'cancel'},
                ],
              });
            }}>
            <PhoneIcon size={23} color={colors.textPrimary} />
          </Pressable>
        )}

        {!isRealGroup && (
        <Pressable
          onPress={() => setSheetOpen(true)}
          accessibilityLabel={t('Verbindung prüfen')}
          style={({pressed}) => [
            styles.shieldButton,
            verifyState === 'verified' && {backgroundColor: accent, borderColor: accent},
            verifyState === 'changed' && {borderColor: colors.warning + '88'},
            pressed && styles.pressed,
          ]}>
          <ShieldShape state={verifyState} color={shieldColor} />
        </Pressable>
        )}
      </View>
      )}

      {showBanner && (
        <Pressable
          style={[styles.banner, verifyState === 'changed' && {borderColor: colors.warning + '66'}]}
          onPress={() => setSheetOpen(true)}>
          <ShieldShape state={verifyState} color={shieldColor} size={18} />
          <Text style={styles.bannerText} numberOfLines={2}>
            {verifyState === 'changed' ? (
              <>
                <Text style={[styles.bannerBold, {color: colors.warning}]}>{t('Schlüssel geändert.')} </Text>
                {t('Bitte kurz neu prüfen.')}
              </>
            ) : (
              <>
                <Text style={styles.bannerBold}>{t('Noch nicht geprüft.')} </Text>
                {t('Dauert 10 Sekunden.')}
              </>
            )}
          </Text>
          <Text style={[styles.bannerGo, {color: verifyState === 'changed' ? colors.warning : accent}]}>
            {t('Jetzt prüfen →')}
          </Text>
        </Pressable>
      )}

      {isReal && muteUntil ? (
        <Pressable
          style={({pressed}) => [styles.mutePill, pressed && styles.pressed]}
          onPress={() => askMute(live.username, muteKey, messenger.mutes, messenger.setMute)}
          accessibilityLabel={t('Stumm aufheben')}>
          <BellOffIcon size={14} color={colors.iconMuted} />
          <Text style={styles.mutePillText}>
            {muteText(muteUntil)} · <Text style={{color: accent, fontWeight: '800'}}>{t('Aufheben')}</Text>
          </Text>
        </Pressable>
      ) : null}

      {/* Umgedrehte Liste (11.10.): Chat öffnet immer unten bei der neuesten Nachricht.
          Darum stehen Kopf- und Fußteil hier vertauscht: "Footer" ist oben, "Header" ist unten. */}
      <View style={styles.listWrap}>
      <FlatList
        ref={listRef}
        data={items}
        inverted
        scrollEnabled={!swiping}
        onScrollToIndexFailed={e => {
          listRef.current?.scrollToOffset({offset: e.averageItemLength * e.index, animated: true});
          setTimeout(() => listRef.current?.scrollToIndex({index: e.index, viewPosition: 0.5, animated: true}), 350);
        }}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.list}
        onScroll={e => setShowDown(e.nativeEvent.contentOffset.y > 250)}
        onViewableItemsChanged={onViewable}
        scrollEventThrottle={100}
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          <>
            {isReal && e2eOn ? (
              <View style={[styles.e2eBox, {borderColor: accent + '55'}]}>
                <View style={styles.e2eIcon}>
                  <LockLineIcon size={15} color={accent} />
                </View>
                <Text style={styles.e2eText}>
                  <Text style={[styles.testBold, {color: accent}]}>{t('Ende-zu-Ende verschlüsselt.')} </Text>
                  {isRealGroup
                    ? t('Nur die Mitglieder können diese Nachrichten lesen – auch der thalixcrypt-Server nicht. Mit Quantenschutz (MLS · X-Wing).')
                    : t('Nur ihr beide könnt diese Nachrichten lesen – auch der thalixcrypt-Server nicht. Mit Quantenschutz (MLS · X-Wing).')}
                </Text>
              </View>
            ) : isReal ? (
              <View style={[styles.e2eBox, styles.testBox]}>
                <View style={styles.e2eIcon}>
                  <WarningIcon size={15} color={colors.warning} />
                </View>
                <Text style={styles.e2eText}>
                  <Text style={styles.testBold}>{t('Achtung:')} </Text>
                  {isRealGroup
                    ? t('Noch nicht Ende-zu-Ende verschlüsselt. Die Verschlüsselung startet von selbst mit der nächsten Nachricht, sobald alle Mitglieder die neue thalixcrypt-Version haben.')
                    : t('Noch nicht Ende-zu-Ende verschlüsselt. Die Verschlüsselung startet von selbst mit der nächsten Nachricht, sobald @{name} die neue thalixcrypt-Version hat.', {name: live.username})}
                </Text>
              </View>
            ) : (
              <View style={styles.e2eBox}>
                <View style={styles.e2eIcon}>
                  <LockLineIcon size={15} color={accent} />
                </View>
                <Text style={styles.e2eText}>
                  {t('Nachrichten und Anrufe sind Ende-zu-Ende verschlüsselt. Niemand außerhalb dieses Chats kann sie lesen – auch thalixcrypt nicht.')}
                </Text>
              </View>
            )}
            {!isReal && <Text style={styles.day}>HEUTE</Text>}
            {pending && (
              <Text style={styles.pendingNote}>
                Deine Anfrage an @{live.username} ist unterwegs. Sobald sie angenommen wird, könnt ihr schreiben.
              </Text>
            )}
          </>
        }
        renderItem={renderMessage}
        ListHeaderComponent={
          <>
          {prepVideos.map(v => (
            <VideoPrepBubble key={v.name} v={v} accent={accent} onCancel={() => cancelVideo(v.name)} />
          ))}
          {!isReal && chat.disappearing ? (
            <View style={styles.timerPill}>
              <TimerIcon size={14} color={accent} />
              <Text style={styles.timerText}>{t('Nachrichten verschwinden nach 24 h')}</Text>
            </View>
          ) : undefined}
          </>
        }
      />
      {showDown && (
        <Pressable
          onPress={() => listRef.current?.scrollToOffset({offset: 0, animated: true})}
          accessibilityLabel={t('Zur neuesten Nachricht')}
          hitSlop={8}
          style={({pressed}) => [styles.downButton, {borderColor: accent + '66'}, pressed && styles.pressed]}>
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
            <Path d="M12 5v13M6 12l6 6 6-6" stroke={accent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          {newBelow > 0 && (
            <View style={[styles.downBadge, {backgroundColor: accent}]}>
              <Text style={styles.downBadgeText}>{newBelow}</Text>
            </View>
          )}
        </Pressable>
      )}
      </View>

      {pending || ended ? (
        <View style={[styles.lockedRow, {paddingBottom: bottomInset + 14}]}>
          <Text style={styles.lockedText}>
            {ended
              ? isRealGroup
                ? t('Diese Gruppe gibt es nicht mehr oder du bist nicht mehr dabei.')
                : t('Dieser Chat wurde gelöscht – für beide. Für einen neuen Chat braucht es eine neue Anfrage.')
              : t('Wartet, bis @{name} deine Anfrage annimmt …', {name: live.username})}
          </Text>
        </View>
      ) : sel ? (
        <View style={[styles.selBottom, {paddingBottom: bottomInset + 10}]}>
          <Pressable onPress={forwardSel} style={({pressed}) => [styles.selForward, {backgroundColor: accent}, pressed && styles.pressed]}>
            <Text style={styles.selForwardText}>{t('Weiterleiten ({n})', {n: sel.length})}</Text>
          </Pressable>
        </View>
      ) : (
      <>
      {replyTo && !editing && !pending && !ended ? (
        <ReplyBar quote={replyTo} name={quoteName(replyTo.from)} photo={quotePhoto(replyTo)} color={quoteColor(replyTo.from)} onClose={() => setReplyTo(null)} />
      ) : null}
      {editing && (
        <View style={[styles.editBar, {borderLeftColor: accent}]}>
          <View style={styles.editTexts}>
            <Text style={[styles.editTitle, {color: accent}]}>{t('Nachricht bearbeiten')}</Text>
            <Text style={styles.editOld} numberOfLines={1}>
              {editing.text}
            </Text>
          </View>
          <Pressable
            hitSlop={10}
            accessibilityLabel={t('Bearbeiten abbrechen')}
            onPress={() => {
              setEditing(null);
              setDraft(getDraft(chat.id));
              Keyboard.dismiss();
            }}>
            <Text style={styles.editX}>✕</Text>
          </Pressable>
        </View>
      )}
      {recording === 'tap' ? (
        <VoiceRecorderBar
          accent={bubbleColor}
          bottom={insets.bottom + 10}
          since={recSince.current}
          onCancel={() => setRecording(false)}
          onSend={(data, ms) => {
            setRecording(false);
            messenger.sendMedia(chat.id, {m: 'voice', data, d: ms, mt: 'audio/mp4', sz: Math.round((data.length * 3) / 4), reply: replyTo ?? undefined});
            setReplyTo(null);
          }}
        />
      ) : (
      <>
      {clipOffer && isReal && !ended && !pending ? (
        <View style={styles.clipBar}>
          <Pressable style={({pressed}) => [styles.clipGo, pressed && styles.pressed]} onPress={pasteClip} accessibilityLabel={t('Kopiertes Bild senden')}>
            <Text style={styles.clipText}>🖼  {t('Kopiertes Bild senden')}</Text>
          </Pressable>
          <Pressable
            hitSlop={10}
            onPress={() => {
              clipboardHandled();
              setClipOffer(false);
            }}
            accessibilityLabel={t('Schließen')}>
            <Text style={styles.clipX}>✕</Text>
          </Pressable>
        </View>
      ) : null}
      {mentionList.length && !recording ? (
        <View style={[styles.mentionBox, {borderColor: secret ? colors.secretAccentDark : colors.line}]}>
          <Text style={styles.mentionHint}>{t('Erwähnen')}</Text>
          {mentionList.map((m, i) => {
            const look = senderLook(m.user);
            return (
              <Pressable
                key={m.user}
                style={({pressed}) => [styles.mentionRow, (pressed || i === 0) && (secret ? styles.mentionRowOn : styles.mentionRowOnGreen)]}
                onPress={() => pickMention(m)}
                accessibilityLabel={t('{name} erwähnen', {name: m.nick})}>
                <View style={[styles.mentionAv, {backgroundColor: look.color}]}>
                  <Text style={styles.mentionAvText}>{m.nick.slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.mentionName} numberOfLines={1}>{m.nick}</Text>
                  {m.nick !== m.user ? <Text style={styles.mentionUser} numberOfLines={1}>{m.user}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <View style={[styles.inputRow, {paddingBottom: bottomInset + 10}]}>
        {recording === 'hold' ? (
          // Mikrofon-Knopf muss stehen bleiben (er hält den Finger), darum nur der linke Teil getauscht
          <VoiceRecorderBar
            hold
            control={holdCtl}
            accent={bubbleColor}
            bottom={0}
            since={recSince.current}
            onCancel={() => setRecording(false)}
            onSend={(data, ms) => {
              setRecording(false);
              messenger.sendMedia(chat.id, {m: 'voice', data, d: ms, mt: 'audio/mp4', sz: Math.round((data.length * 3) / 4), reply: replyTo ?? undefined});
              setReplyTo(null);
            }}
          />
        ) : (
        <>
        <Pressable style={({pressed}) => [styles.plusButton, pressed && styles.pressed]} accessibilityLabel={t('Foto senden')} onPress={attach}>
          <PlusIcon size={22} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.inputBox}>
          <TextInput
            ref={inputRef}
            style={styles.input}
            placeholder={t('Nachricht')}
            placeholderTextColor={colors.textMuted}
            value={draft}
            onChangeText={setDraft}
            onSelectionChange={e => setCursor(e.nativeEvent.selection.end)}
            onFocus={() => {
              checkClip();
              armPaste();
            }}
            onBlur={disarmPaste}
            multiline
          />
          {!hasDraft && isReal && !editing && !ended && !pending ? <QuickReplies color={accent} onSend={sendQuick} /> : null}
        </View>
        </>
        )}
        {recording === 'hold' ? (
          // nach oben wischen = sperren (12.11.)
          <View pointerEvents="none" style={[styles.lockPill, {bottom: bottomInset + 72}]}>
            <LockLineIcon size={16} color={colors.textPrimary} />
            <Text style={styles.lockUp}>⌃</Text>
          </View>
        ) : null}
        <Pressable
          style={({pressed}) => [styles.micButton, {backgroundColor: bubbleColor}, (pressed || recording === 'hold') && styles.pressed, recording === 'hold' && styles.micHold]}
          accessibilityLabel={hasDraft ? t('Senden') : t('Sprachnachricht')}
          onPress={hasDraft ? send : () => startVoice('tap')}
          onLongPress={hasDraft ? undefined : () => startVoice('hold')}
          delayLongPress={300}
          pressRetentionOffset={{top: 600, bottom: 200, left: 600, right: 200}}
          onPressIn={e => {
            micDown.current = {x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, down: true};
          }}
          onTouchMove={e => {
            if (recording !== 'hold' || recLocked.current) {
              return;
            }
            if (e.nativeEvent.pageX - micDown.current.x < -110) {
              holdCtl.current?.(false);
            } else if (e.nativeEvent.pageY - micDown.current.y < -90) {
              recLocked.current = true;
              holdCtl.current?.('lock');
              Vibration.vibrate(15);
              setRecording('tap');
            }
          }}
          onPressOut={() => {
            micDown.current.down = false;
            if (recording === 'hold' && !recLocked.current) {
              holdCtl.current?.(true);
            }
          }}>
          {hasDraft ? <SendIcon size={22} color={INK} /> : <MicIcon size={22} color={INK} />}
        </Pressable>
      </View>
      </>
      )}
      </>
      )}
      {toast ? (
        <View style={[styles.toast, {backgroundColor: accent, bottom: insets.bottom + 84}]} pointerEvents="none">
          <ShieldShape state="verified" color={accent} size={20} />
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      <PhotoSendSheet
        photos={pendingPhoto?.items ?? null}
        accent={accent}
        targets={alsoTargets}
        openTargets={alsoOpen}
        onCancel={() => {
          if (pendingPhoto?.clip) {
            clipboardHandled(); // Kennung kann sich beim Auslesen geändert haben (iPhone, 04.11.)
          }
          setPendingPhoto(null);
        }}
        onSend={(caption, also) => {
          const p = pendingPhoto;
          if (p?.clip) {
            clipboardHandled();
          }
          setPendingPhoto(null);
          if (p) {
            listRef.current?.scrollToOffset({offset: 0, animated: true});
            const ids = [chat.id, ...also];
            const reply = replyTo ?? undefined; // Antwort (15.12.): nur erstes Foto, nur in diesem Chat
            setReplyTo(null);
            (async () => {
              // Bildunterschrift am ersten Foto; jeder Chat bekommt eigene Nachrichten in derselben Reihenfolge
              for (const [i, ph] of p.items.entries()) {
                for (const id of ids) {
                  await messenger.sendPhoto(id, ph.data, ph.w, ph.h, i === 0 ? caption : undefined, i === 0 && id === chat.id ? reply : undefined);
                }
              }
            })();
            if (also.length) {
              showToast(t('An {n} Chats gesendet', {n: ids.length}));
            }
          }
        }}
      />
      {partnerName ? (
        <PersonSheet
          visible={personOpen}
          handle={partnerName}
          nick={person?.nick}
          color={person?.color}
          pat={person?.pat}
          onSave={(nick, color, pat) => {
            messenger.setPerson(partnerName, {nick: nick || undefined, color, pat, asked: true});
            setPersonOpen(false);
          }}
          onClose={() => setPersonOpen(false)}
        />
      ) : null}
      <ChatLookSheet
        visible={lookOpen}
        bubble={live.bubble}
        bg={live.bg}
        accent={accent}
        their={
          isRealGroup
            ? {group: true, on: !live.plainBubbles, onToggle: on => messenger.setChatLook(chat.id, {plainBubbles: !on})}
            : partnerName
              ? {name: live.username, color: person?.color, onPick: c => messenger.setPerson(partnerName, {color: c, asked: true})}
              : undefined
        }
        onChange={look => messenger.setChatLook(chat.id, look)}
        onClose={() => setLookOpen(false)}
      />
      <PhotoViewer
        photos={viewer?.photos ?? null}
        start={viewer?.at ?? 0}
        canSave /* User 03.11.: Fotos auch im Geheimen Bereich speichern */
        onClose={() => setViewer(null)}
        onSaved={ok => {
          setViewer(null);
          showToast(ok ? t('In der Galerie gespeichert (Bilder/thalixcrypt).') : t('Speichern hat nicht geklappt.'));
        }}
      />

      {/* Langes Tippen auf eine Nachricht (0.16, Entwurf vom 11.10. abgenommen) */}
      <Modal visible={!!menuFor} transparent animationType="fade" onRequestClose={() => setMenuFor(null)}>
        <Pressable style={styles.dim} onPress={() => setMenuFor(null)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
          <View style={styles.grab} />
          {menuFor && (
            <>
              {canAct && (
                <View style={styles.emojiRow}>
                  {QUICK.map(e => {
                    const mineNow = Object.entries(menuFor.reactions ?? {}).some(
                      ([n, x]) => x === e && n.toLowerCase() === username.toLowerCase(),
                    );
                    return (
                      <Pressable
                        key={e}
                        onPress={() => react(menuFor, e)}
                        style={({pressed}) => [styles.emojiBtn, mineNow && {backgroundColor: accent + '44'}, pressed && styles.pressed]}>
                        <Text style={styles.emoji}>{e}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    accessibilityLabel={t('Weitere Emojis')}
                    onPress={() => {
                      setEmojiFor(menuFor);
                      setMenuFor(null);
                    }}
                    style={({pressed}) => [styles.emojiBtn, pressed && styles.pressed]}>
                    <PlusIcon size={20} color={colors.textSecondary} />
                  </Pressable>
                </View>
              )}
              <Text style={styles.menuQuote} numberOfLines={2}>
                „{menuFor.text}“
              </Text>
              {/* Nicht zugestellt (0.81): Grund zeigen + erneut senden */}
              {menuFor.fromMe && menuFor.status === 'failed' && (
                <>
                  <Text style={styles.menuFail}>
                    {t('Nicht zugestellt.')} {failText(menuFor.fail)}
                  </Text>
                  <MenuRow
                    label={t('Erneut senden')}
                    d={ICON_RETRY}
                    color={accent}
                    onPress={() => {
                      const m = menuFor;
                      setMenuFor(null);
                      messenger.retryMessage(chat.id, m.id);
                    }}
                  />
                </>
              )}
              {canAct && menuFor.fromMe && (menuFor.kind ?? 'text') === 'text' && (
                <MenuRow label={t('Bearbeiten')} d={ICON_EDIT} color={accent} onPress={() => menuAction('edit')} />
              )}
              {canAct && <MenuRow label={t('Antworten')} d={ICON_REPLY} color={accent} onPress={() => menuAction('reply')} />}
              {isRealGroup && menuFor.fromMe && menuFor.status !== 'sending' && menuFor.status !== 'failed' && (
                <MenuRow
                  label={t('Gelesen von … ({n} von {total})', {n: readInfo(menuFor).n, total: readInfo(menuFor).total})}
                  d={ICON_READ}
                  color={accent}
                  onPress={() => {
                    const m = menuFor;
                    setMenuFor(null);
                    setReadSheet(m);
                  }}
                />
              )}
              {canAct && (menuFor.kind !== 'photo' || menuFor.fromMe || menuFor.photo?.ok) && (
                <MenuRow label={t('Weiterleiten')} d={ICON_FWD} color={accent} onPress={() => menuAction('forward')} />
              )}
              {/* mehrere Fotos auf einmal weiterleiten (vorher direkt per langem Drücken, 21.11. ins Menü) – nicht im Geheimen Bereich */}
              {!secret && canAct && selectable(menuFor) && (
                <MenuRow label={t('Mehrere Fotos auswählen')} d={ICON_SELECT} color={accent} onPress={() => menuAction('select')} />
              )}
              {canAct && <MenuRow label={t('In anderem Chat zitieren')} d={ICON_QUOTE} color={accent} onPress={() => menuAction('quote')} />}
              {/* Kopieren auch im Geheimen Bereich (User 01.11., vorher seit 14.10. aus) – dafür dort keine Screenshots (screenGuard) */}
              {(menuFor.kind !== 'photo' || (!!menuFor.photo && !menuFor.photo.m && (menuFor.fromMe || !!menuFor.photo.ok))) && <MenuRow label={menuFor.kind === 'photo' ? t('Bild kopieren') : t('Alles kopieren')} d={ICON_COPY} color={accent} onPress={() => menuAction('copy')} />}
              {/* nur ein Stück des Textes (24.11., User) – Anfang und Ende mit den Griffen des Handys markieren */}
              {(menuFor.kind ?? 'text') === 'text' && menuFor.text.trim().length > 1 && <MenuRow label={t('Teil kopieren')} d={ICON_COPY} color={accent} onPress={() => menuAction('part')} />}
              {menuFor.kind === 'photo' && !!menuFor.photo && !menuFor.photo.m && (menuFor.fromMe || !!menuFor.photo.ok) && (
                <MenuRow label={t('In Galerie speichern')} d={ICON_SAVE} color={accent} onPress={() => menuAction('save')} />
              )}
              {isReal && (
                <MenuRow label={t('Löschen …')} d={ICON_TRASH} color={colors.dangerBright} danger onPress={() => menuAction('delete')} />
              )}
              {isReal && !menuFor.fromMe && menuFor.kind !== 'info' && (isRealGroup ? !!menuFor.from : !!partnerName) && (
                <MenuRow label={t('Melden …')} d={ICON_FLAG} color={colors.dangerBright} danger onPress={() => menuAction('report')} />
              )}
            </>
          )}
        </View>
      </Modal>

      <TextPickSheet
        text={pickText}
        onClose={() => setPickText(null)}
        onCopied={msg => {
          setPickText(null);
          showToast(msg);
        }}
      />

      {/* "+" = alle Emojis: beliebte zum Antippen, alle anderen über die Emoji-Tastatur */}
      <Modal visible={!!emojiFor} transparent animationType="slide" onRequestClose={() => setEmojiFor(null)}>
        <Pressable style={styles.dim} onPress={() => setEmojiFor(null)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>{t('Reaktion wählen')}</Text>
          <View style={styles.emojiGrid}>
            {MORE.map(e => (
              <Pressable key={e} onPress={() => emojiFor && react(emojiFor, e)} style={({pressed}) => [styles.emojiCell, pressed && styles.pressed]}>
                <Text style={styles.emoji}>{e}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.emojiInputBox}>
            <TextInput
              style={styles.emojiInput}
              placeholder={t('Anderes Emoji über die Tastatur …')}
              placeholderTextColor={colors.textMuted}
              onChangeText={t => {
                const first = firstEmoji(t);
                if (first && emojiFor) {
                  react(emojiFor, first);
                }
              }}
            />
          </View>
        </View>
      </Modal>

      {/* Wer hat wie reagiert? */}
      <Modal visible={!!reactSheet} transparent animationType="slide" onRequestClose={() => setReactSheet(null)}>
        <Pressable style={styles.dim} onPress={() => setReactSheet(null)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 24}]}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>{t('Reaktionen')}</Text>
          {reactSheet &&
            Object.entries(reactSheet.reactions ?? {}).map(([n, e]) => {
              const me = n.toLowerCase() === username.toLowerCase();
              return (
                <Pressable
                  key={n}
                  disabled={!me}
                  onPress={() => {
                    messenger.reactMessage(chat.id, reactSheet.id, e);
                    setReactSheet(null);
                  }}
                  style={styles.readRow}>
                  <Text style={[styles.readName, {color: me ? colors.textPrimary : nameColor(n)}]}>
                    {me ? t('Du · tippen zum Entfernen') : `@${n}`}
                  </Text>
                  <Text style={styles.emoji}>{e}</Text>
                </Pressable>
              );
            })}
        </View>
      </Modal>

      {/* Gruppen: wer hat gelesen? ✓✓ = gelesen, grauer ✓ = noch nicht (User-Wunsch 11.10.) */}
      <Modal visible={!!readSheet} transparent animationType="slide" onRequestClose={() => setReadSheet(null)}>
        <Pressable style={styles.dim} onPress={() => setReadSheet(null)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 24}]}>
          <View style={styles.grab} />
          {readSheet && (() => {
            const {others, got, n: count} = readInfo(readSheet);
            return (
              <>
                <Text style={styles.sheetTitle} numberOfLines={2}>
                  „{readSheet.text}“
                </Text>
                <Text style={styles.readCount}>{t('GELESEN VON {n} VON {total}', {n: count, total: others.length})}</Text>
                {others.map(n => {
                  const read = got.has(n.toLowerCase());
                  const look = senderLook(n);
                  return (
                    <View key={n} style={styles.readRow}>
                      <Text style={[styles.readName, {color: look.color}]} numberOfLines={1}>
                        {look.name}
                      </Text>
                      {read ? (
                        <DoubleCheckIcon size={19} color={count >= others.length ? TICK_ALL : TICK_READ} />
                      ) : (
                        <Text style={styles.readNot}>{t('noch nicht gelesen')}</Text>
                      )}
                    </View>
                  );
                })}
              </>
            );
          })()}
        </View>
      </Modal>

      {/* Fenster "Verbindung pruefen" */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <Pressable style={styles.dim} onPress={() => setSheetOpen(false)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 24}]}>
          <View style={styles.grab} />
          {isReal && verifyState === 'verified' ? (
            <>
              <Text style={styles.sheetTitle}>{t('Alles sauber ✓')}</Text>
              <Text style={styles.sheetText}>
                {t('Eure Verbindung wurde geprüft: Die Schlüssel auf beiden Handys stimmen überein. Niemand kann sich zwischen euch mogeln oder mitlesen.')}
              </Text>
              <Pressable style={({pressed}) => [styles.opt, pressed && styles.pressed]} onPress={showQr}>
                <View style={styles.optIcon}>
                  <QrIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('Sicherheitsnummer ansehen')}</Text>
                  <Text style={styles.optText}>{t('60 Ziffern + QR-Code aus euren echten Schlüsseln')}</Text>
                </View>
              </Pressable>
              <Pressable
                style={({pressed}) => [styles.opt, pressed && styles.pressed]}
                onPress={() => {
                  setSheetOpen(false);
                  navigation.navigate('EncryptionInfo');
                }}>
                <View style={styles.optIcon}>
                  <LockLineIcon size={18} color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('Wie sicher ist thalixcrypt?')}</Text>
                  <Text style={styles.optText}>{t('So funktioniert die Verschlüsselung.')}</Text>
                </View>
              </Pressable>
            </>
          ) : isReal ? (
            <>
              <Text style={styles.sheetTitle}>
                {verifyState === 'changed' ? t('Hat {name} ein neues Handy?', {name: firstName}) : t('Verbindung mit {name} prüfen', {name: firstName})}
              </Text>
              <Text style={styles.sheetText}>
                {verifyState === 'changed'
                  ? t('Der Schlüssel von {name} hat sich geändert – das passiert bei einem neuen Handy oder einer Neuinstallation. Frag kurz auf anderem Weg nach und prüft dann neu.', {name: firstName})
                  : t('So stellst du sicher, dass sich niemand zwischen euch gemogelt hat – auch nicht der Server. Danach ist das Schild bei euch beiden grün.')}
              </Text>
              <Pressable style={({pressed}) => [styles.opt, {backgroundColor: accent, borderColor: accent}, pressed && styles.pressed]} onPress={sendCheckLink}>
                <View style={[styles.optIcon, styles.optIconOnAccent]}>
                  <LinkIcon color={INK} />
                </View>
                <View style={styles.optBody}>
                  <Text style={[styles.optTitle, {color: INK}]}>{t('Prüf-Link schicken')}</Text>
                  <Text style={[styles.optText, {color: INK_SOFT2}]}>{t('per SMS, Mail, WhatsApp … – nicht über thalixcrypt')}</Text>
                </View>
              </Pressable>
              <Pressable style={({pressed}) => [styles.opt, pressed && styles.pressed]} onPress={pasteCheckLink}>
                <View style={styles.optIcon}>
                  <LinkIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('Prüf-Link einfügen')}</Text>
                  <Text style={styles.optText}>{t('{name} hat dir einen geschickt? Nachricht kopieren, dann hier tippen.', {name: firstName})}</Text>
                </View>
              </Pressable>
              <Pressable style={({pressed}) => [styles.opt, pressed && styles.pressed]} onPress={showQr}>
                <View style={styles.optIcon}>
                  <QrIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('Sicherheitsnummer vergleichen')}</Text>
                  <Text style={styles.optText}>{t('Ihr seid zusammen? Code scannen – oder am Telefon die Ziffern vergleichen.')}</Text>
                </View>
              </Pressable>
              {verifyState === 'changed' && (
                <Pressable
                  style={({pressed}) => [styles.opt, pressed && styles.pressed]}
                  onPress={() => {
                    setSheetOpen(false);
                    if (partnerName) {
                      messenger.ackChanged(partnerName).catch(() => {});
                    }
                  }}>
                  <View style={styles.optIcon}>
                    <WarningIcon size={18} color={colors.warning} />
                  </View>
                  <View style={styles.optBody}>
                    <Text style={styles.optTitle}>{t('Hinweis ausblenden')}</Text>
                    <Text style={styles.optText}>{t('Ohne Prüfen – das Schild bleibt grau.')}</Text>
                  </View>
                </Pressable>
              )}
            </>
          ) : verifyState === 'verified' ? (
            <>
              <Text style={styles.sheetTitle}>{t('Alles sauber ✓')}</Text>
              <Text style={styles.sheetText}>
                {t('Eure Verbindung wurde geprüft. Niemand kann sich zwischen euch mogeln oder mitlesen.')}
              </Text>
              <Pressable style={styles.opt} onPress={showQr}>
                <View style={styles.optIcon}>
                  <QrIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('Sicherheitsnummer ansehen')}</Text>
                  <Text style={styles.optText}>{t('Für Technik-Fans: Zahlen und QR-Code.')}</Text>
                </View>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.sheetTitle}>
                {verifyState === 'changed' ? t('Hat {name} ein neues Handy?', {name: firstName}) : t('Verbindung mit {name} prüfen', {name: firstName})}
              </Text>
              <Text style={styles.sheetText}>
                {verifyState === 'changed'
                  ? t('Der Schlüssel hat sich geändert. Frag kurz auf anderem Weg nach und prüft dann neu – danach ist das Schild wieder grün.')
                  : t('So stellst du sicher, dass sich niemand zwischen euch gemogelt hat. Danach ist das Schild bei euch beiden grün.')}
              </Text>
              <Pressable style={({pressed}) => [styles.opt, {backgroundColor: accent, borderColor: accent}, pressed && styles.pressed]} onPress={sendCheckLink}>
                <View style={[styles.optIcon, styles.optIconOnAccent]}>
                  <LinkIcon color={INK} />
                </View>
                <View style={styles.optBody}>
                  <Text style={[styles.optTitle, {color: INK}]}>{t('Prüf-Link schicken')}</Text>
                  <Text style={[styles.optText, {color: INK_SOFT2}]}>
                    {t('per SMS, Mail, Signal … – gilt einmal, 24 Stunden')}
                  </Text>
                </View>
              </Pressable>
              <Pressable style={({pressed}) => [styles.opt, pressed && styles.pressed]} onPress={showQr}>
                <View style={styles.optIcon}>
                  <QrIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{t('QR-Code zeigen')}</Text>
                  <Text style={styles.optText}>{t('Ihr seid zusammen? {name} scannt deinen Code.', {name: firstName})}</Text>
                </View>
              </Pressable>
              <Pressable style={({pressed}) => [styles.opt, pressed && styles.pressed]} onPress={scanQr}>
                <View style={styles.optIcon}>
                  <ScanIcon color={accent} />
                </View>
                <View style={styles.optBody}>
                  <Text style={styles.optTitle}>{firstName}s Code scannen</Text>
                  <Text style={styles.optText}>{t('Kamera öffnet sich.')}</Text>
                </View>
              </Pressable>
            </>
          )}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  selHeader: {backgroundColor: colors.surfaceAlt},
  selX: {fontSize: 22, fontWeight: '700'},
  selCount: {flex: 1, color: colors.textPrimary, fontSize: 17, fontWeight: '800', marginLeft: 6},
  selDots: {paddingHorizontal: 10},
  selDotsText: {fontSize: 24},
  selAll: {borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6},
  selAllText: {fontSize: 14, fontWeight: '800'},
  selDim: {opacity: 0.4},
  selBottom: {paddingHorizontal: 14, paddingTop: 10},
  selForward: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center'},
  selForwardText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  sosCard: {alignSelf: 'stretch', backgroundColor: '#3a1606', borderWidth: 2, borderColor: '#FF8A1F', borderRadius: 20, padding: 14, marginBottom: 10},
  sosTitle: {color: '#FF8A1F', fontWeight: '900', fontSize: 18},
  sosMeta: {color: '#ffd2a6', fontSize: 13.5, marginTop: 6},
  sosBtns: {flexDirection: 'row', marginTop: 12},
  sosBtn: {flex: 1, backgroundColor: '#FF8A1F', borderRadius: 12, paddingVertical: 11, alignItems: 'center', marginRight: 8},
  sosBtnText: {color: '#111', fontWeight: '800', fontSize: 14.5},
  sosBtnGhost: {backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#FF8A1F', marginRight: 0},
  sosBtnGhostText: {color: '#FF8A1F'},
  sosOk: {alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: '#13261a', borderWidth: 1.5, borderColor: '#4fd17a', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 10},
  sosOkText: {color: '#a8f0bf', fontSize: 15, fontWeight: '600'},
  sosTime: {color: '#7fbf95', fontSize: 11, textAlign: 'right', marginTop: 3},
  container: {flex: 1, backgroundColor: colors.background},
  pressed: {opacity: 0.75, transform: [{scale: 0.96}]},

  // Kopfzeile
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backButton: {width: 36, height: 44, alignItems: 'center', justifyContent: 'center'},
  avatar: {width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginLeft: 4},
  initials: {fontSize: 16, fontWeight: '700', letterSpacing: 0.3},
  avatarGap: {marginLeft: 4},
  handle: {color: colors.textMuted, fontSize: 12.5, fontWeight: '500'},
  headerTap: {flex: 1, flexDirection: 'row', alignItems: 'center'},
  sender: {fontSize: 12.5, fontWeight: '800', marginBottom: 2},
  fwd: {fontSize: 12, fontStyle: 'italic', marginBottom: 2},
  reactRow: {
    flexDirection: 'row',
    position: 'absolute',
    bottom: -14,
    left: 10,
    backgroundColor: colors.cardAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  reactRowMine: {left: undefined, right: 10},
  withReactions: {marginBottom: 22},
  photoWithReactions: {alignSelf: 'flex-start', marginBottom: 12},
  photoWithSender: {alignSelf: 'flex-start'},
  photoSender: {marginLeft: 6, marginBottom: 3},
  photoQuote: {maxWidth: 260, marginBottom: 4},
  reactRowPhoto: {bottom: -4},
  reactChip: {fontSize: 14, color: colors.textPrimary, marginHorizontal: 2},
  emojiRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14},
  emojiBtn: {width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.cardAlt},
  emoji: {fontSize: 26},
  menuQuote: {color: colors.textSecondary, fontSize: 14, marginBottom: 6},
  emojiGrid: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 12},
  emojiCell: {width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center'},
  emojiInputBox: {marginTop: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12, backgroundColor: colors.surfaceAlt},
  emojiInput: {color: colors.textPrimary, fontSize: 16, height: 46},
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surfaceAlt,
    borderLeftWidth: 3,
    borderRadius: 10,
  },
  editTexts: {flex: 1},
  editTitle: {fontSize: 13, fontWeight: '800'},
  editOld: {color: colors.textSecondary, fontSize: 13, marginTop: 1},
  editX: {color: colors.textSecondary, fontSize: 18, paddingHorizontal: 6},
  flash: {backgroundColor: colors.flash, borderRadius: 18},
  readCount: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 10, marginBottom: 8},
  tickCap: {backgroundColor: colors.tickCap, borderRadius: 9, height: 17, minWidth: 22, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center'},
  readNot: {color: colors.textMuted, fontSize: 13},
  readRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  readName: {fontSize: 15.5, fontWeight: '700'},
  headerTexts: {flex: 1, marginLeft: 12},
  name: {color: colors.textPrimary, fontSize: 17, fontWeight: '700'},
  nameRow: {flexDirection: 'row', alignItems: 'center'},
  nameShrink: {flexShrink: 1},
  official: {marginLeft: 7, backgroundColor: colors.neonGreen, color: colors.onNeon, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1.5, overflow: 'hidden'},
  statusText: {fontSize: 12.5, fontWeight: '600', marginLeft: 5},
  statusPlain: {color: colors.textMuted, marginLeft: 0, flexShrink: 1},
  statusRow: {flexDirection: 'row', alignItems: 'center', marginTop: 3},
  ttlTap: {flexDirection: 'row', alignItems: 'center', flexShrink: 0},
  ttlText: {color: colors.textMuted, marginLeft: 4, fontWeight: '600'},
  phoneButton: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 8},
  shieldButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  list: {paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12},
  listWrap: {flex: 1},
  newLine: {flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 10, paddingHorizontal: 4},
  newLineBar: {flex: 1, height: 1},
  newLineText: {fontSize: 12, fontWeight: '700'},
  downBadge: {position: 'absolute', top: -7, right: -7, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center'},
  downBadgeText: {color: colors.background, fontSize: 11, fontWeight: '800'},
  downButton: {
    position: 'absolute',
    right: 16,
    bottom: 14,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
  },

  // Hinweis Ende-zu-Ende
  e2eBox: {
    flexDirection: 'row',
    backgroundColor: colors.sheet,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 8,
  },
  e2eIcon: {marginRight: 10, marginTop: 1},
  e2eText: {flex: 1, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18},
  day: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    textAlign: 'center',
    marginTop: 18,
    marginBottom: 12,
  },

  // Sprechblasen
  bubble: {maxWidth: '80%', borderRadius: 18, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 8, marginBottom: 10},
  bubbleTheirs: {backgroundColor: BUBBLE_THEIRS, alignSelf: 'flex-start', borderBottomLeftRadius: 6},
  patTheirs: {borderRadius: 18, borderBottomLeftRadius: 6},
  bubbleMine: {alignSelf: 'flex-end', borderBottomRightRadius: 6},
  bubbleText: {color: colors.textPrimary, fontSize: 16, lineHeight: 22},
  bubbleTextMine: {color: INK},
  meta: {flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', marginTop: 4},
  time: {fontSize: 11, fontFamily: monoFont, fontWeight: '700'},
  readIcon: {marginLeft: 4},
  failed: {color: colors.dangerBright, fontSize: 13, fontWeight: '900'},
  mention: {fontWeight: '800', backgroundColor: 'rgba(255,255,255,0.14)'},
  mentionMe: {fontWeight: '800', color: INK},
  mentionBox: {marginHorizontal: 10, marginBottom: 6, paddingVertical: 6, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1},
  mentionHint: {color: colors.textMuted, fontSize: 12, paddingHorizontal: 14, paddingTop: 2, paddingBottom: 4},
  mentionRow: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 8},
  mentionRowOn: {backgroundColor: 'rgba(167,127,224,0.14)'},
  mentionRowOnGreen: {backgroundColor: 'rgba(189,252,77,0.10)'},
  flex1: {flex: 1},
  mentionAv: {width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center'},
  mentionAvText: {color: '#0E0E0C', fontWeight: '800', fontSize: 14},
  mentionName: {color: colors.textPrimary, fontSize: 16, fontWeight: '600'},
  mentionUser: {color: colors.textMuted, fontSize: 13},
  clipBar: {flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, marginBottom: 6, paddingLeft: 4, paddingRight: 12, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line},
  clipGo: {flex: 1, paddingVertical: 11, paddingHorizontal: 10},
  clipText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  clipX: {color: colors.textMuted, fontSize: 18},
  menuFail: {color: colors.dangerBright, fontSize: 13.5, lineHeight: 19, marginBottom: 10, marginHorizontal: 4},
  testBox: {borderColor: colors.warning + '55'},
  testBold: {color: colors.warning, fontWeight: '800'},
  pendingNote: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, textAlign: 'center', marginTop: 24, marginHorizontal: 24},
  lockedRow: {paddingHorizontal: 24, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border},
  lockedText: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, textAlign: 'center'},
  alignRight: {alignSelf: 'flex-end'},

  // Datei
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.sheet,
    borderRadius: 13,
    padding: 10,
    paddingRight: 16,
    marginTop: 2,
    marginHorizontal: -6,
  },
  fileIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  fileTexts: {flexShrink: 1},
  fileName: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  fileInfo: {color: colors.textSecondary, fontSize: 11.5, fontFamily: monoFont, marginTop: 3},

  // Foto "einmal ansehen"
  photo: {
    width: 220,
    height: 106,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: BUBBLE_THEIRS,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  eyeRing: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoText: {color: colors.textPrimary, fontSize: 13, marginTop: 9},
  photoTime: {color: '#F0F3EC', fontSize: 11, fontFamily: monoFont},

  // Sprachnachricht
  voice: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: BUBBLE_THEIRS,
    borderRadius: 22,
    padding: 6,
    paddingRight: 14,
    marginBottom: 10,
  },
  play: {width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingLeft: 2},
  wave: {flexDirection: 'row', alignItems: 'center', height: 32, marginHorizontal: 12},
  waveBar: {width: 3, borderRadius: 1.5, marginHorizontal: 1.2},
  voiceTime: {color: colors.textSecondary, fontSize: 12, fontFamily: monoFont, fontWeight: '700'},

  // verschwindende Nachrichten
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: colors.card,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 4,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  timerText: {color: colors.textOnSurface, fontSize: 12, marginLeft: 6},
  timerChange: {fontSize: 12, fontWeight: '700', marginLeft: 8},
  infoLine: {flexDirection: 'row', alignItems: 'center', alignSelf: 'center', marginVertical: 8, paddingHorizontal: 24},
  infoLineText: {color: colors.textMuted, fontSize: 12, marginLeft: 6, textAlign: 'center', flexShrink: 1},

  // Eingabezeile
  inputRow: {flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, paddingTop: 8},
  plusButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputBox: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginHorizontal: 8,
  },
  input: {flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 10, maxHeight: 120},
  lockPill: {position: 'absolute', right: 15, width: 44, height: 92, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12},
  lockUp: {color: colors.textMuted, fontSize: 16, lineHeight: 18},
  micButton: {width: 50, height: 50, borderRadius: 17, alignItems: 'center', justifyContent: 'center'},
  micHold: {transform: [{scale: 1.15}]},

  // Hinweis "Noch nicht geprueft"
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bannerText: {flex: 1, color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginLeft: 9},
  bannerBold: {color: colors.textPrimary, fontWeight: '700'},
  mutePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginHorizontal: 14,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  mutePillText: {color: colors.textSecondary, fontSize: 13, marginLeft: 7},
  bannerGo: {fontSize: 12.5, fontWeight: '800', marginLeft: 8},

  // kurze Meldung unten
  toast: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  toastText: {flex: 1, color: INK, fontSize: 14, fontWeight: '700', marginLeft: 10},

  // Fenster "Verbindung pruefen"
  dim: {flex: 1, backgroundColor: colors.overlay},
  sheet: {
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  grab: {width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 16},
  sheetTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  sheetText: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 6, marginBottom: 4},
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 13,
  },
  optIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  optIconOnAccent: {backgroundColor: 'rgba(14,14,12,0.13)'},
  optBody: {flex: 1},
  optTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  optText: {color: colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: 2},
});
