// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {IS_PLAY} from './store'; // Google-Play-Fassung bekommt keinen „Neue Version“-Hinweis vom Server (27.10.)
import {
  getMessaging,
  getToken,
  onTokenRefresh,
  setBackgroundMessageHandler,
  getInitialNotification,
  onNotificationOpenedApp,
  requestPermission,
  AuthorizationStatus,
} from '@react-native-firebase/messaging';
import {call} from '../state/serverApi';
import {APP_BUILD} from '../state/appVersion';
import {getLang, onLangChange} from './i18n';
import {isOwnServer} from './serverChoice';

// Benachrichtigungen (0.12, User-Entscheidung 11.10.: "Google-Weckruf").
// Der Server schickt über Google (Firebase Cloud Messaging) nur "Neue Nachricht" – ohne Inhalt,
// ohne Absender. Android zeigt das selbst an (Ton, Vibration, Zeichen oben in der Leiste),
// auch wenn thalixcrypt geschlossen ist. Die Nachricht selbst holt die App wie bisher beim Server ab.
// Fehlt die Firebase-Datei (google-services.json), passiert hier einfach nichts.

function messaging() {
  try {
    return getMessaging();
  } catch {
    return null; // Firebase nicht eingerichtet
  }
}

// Muss beim Start einmal gesetzt sein, sonst meckert Firebase im Hintergrund. Die Anzeige macht Android.
// Hintergrund-Abholen (0.53): useMessenger meldet hier seine Abhol-Funktion an. Läuft die App noch im Hintergrund,
// holt sie bei jeder Benachrichtigung die Nachrichten sofort ab. (Ist sie ganz beendet, gibt es keine Funktion – dann
// passiert wie bisher alles beim Öffnen.)
let backgroundFetch: (() => Promise<void>) | null = null;
export function setBackgroundFetch(fn: (() => Promise<void>) | null) {
  backgroundFetch = fn;
}

export function initPushBackground() {
  const m = messaging();
  if (m) {
    setBackgroundMessageHandler(m, async msg => {
      const kind = (msg?.data as {kind?: string} | undefined)?.kind;
      if (backgroundFetch && kind !== 'update') {
        await backgroundFetch().catch(() => {});
      }
    });
  }
}

async function askPermission() {
  if (Platform.OS === 'ios') {
    // iPhone (0.67): Erlaubnis über Apple (Firebase leitet sie weiter)
    const m = messaging();
    if (!m) {
      return false;
    }
    const st = await requestPermission(m, {alert: true, sound: true, badge: true});
    return st === AuthorizationStatus.AUTHORIZED || st === AuthorizationStatus.PROVISIONAL;
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return r === PermissionsAndroid.RESULTS.GRANTED;
  }
  return true;
}

// Adresse für den VoIP-Weckruf (nur iPhone, nicht im Simulator). iOS liefert sie kurz nach dem Start → kurz warten.
async function voipToken(): Promise<string> {
  const ck = Platform.OS === 'ios' ? (NativeModules.CallKit as {voipToken(): Promise<string>} | undefined) : undefined;
  for (let i = 0; ck && i < 10; i++) {
    const tok = await ck.voipToken().catch(() => '');
    if (tok) {
      return tok;
    }
    await new Promise<void>(r => setTimeout(r, 1000));
  }
  return '';
}

// Nach dem Anmelden: Erlaubnis holen und dem Server sagen, wohin er den Weckruf schicken soll.
// Gibt eine Aufräum-Funktion zurück (für useEffect).
export function registerPush(sessionToken: string): () => void {
  const m = messaging();
  if (!m) {
    return () => {};
  }
  let stopped = false;
  let last = '';
  const send = async (fcm: string) => {
    if (!stopped && fcm) {
      last = fcm;
      const voip = await voipToken();
      if (stopped) {
        return;
      }
      // build: Update-Hinweis nur an ältere Apps (0.50); lang: Hinweise auf Deutsch oder Englisch (0.55)
      // voip (16.11.): iPhone-Anrufe als VoIP-Weckruf → klingelt über CallKit, auch im Auto/gesperrt
      call('/api/push', {method: 'PUT', body: JSON.stringify({token: fcm, build: APP_BUILD, lang: getLang(), os: Platform.OS, ...(IS_PLAY ? {store: 'play'} : {}), ...(voip ? {voip} : {})})}, sessionToken); // os (0.67): iPhone klingelt über normale Benachrichtigung
    }
  };
  const offLang = onLangChange(() => send(last));
  (async () => {
    try {
      // eigener Server ohne Weckruf-Weiterleitung: nicht nach Mitteilungen fragen, es kämen ohnehin keine (01.12.)
      if (isOwnServer()) {
        const h = await call<{push?: string}>('/api/health');
        if (stopped || !h.ok || h.data.push !== 'relay') {
          return;
        }
      }
      if (!(await askPermission())) {
        return;
      }
      send(await getToken(m));
    } catch {
      // kein Google-Dienst / offline → beim nächsten Start nochmal
    }
  })();
  const unsub = onTokenRefresh(m, send);
  return () => {
    stopped = true;
    unsub();
    offLang();
  };
}

// Benachrichtigung angetippt (0.17): kind = 'msg' (neue Nachricht) oder 'req' (Kontaktanfrage).
// Die Benachrichtigung verrät nicht, von wem – die App sucht danach selbst den passenden Chat.
export function onPushOpened(cb: (kind: string) => void): () => void {
  const m = messaging();
  if (!m) {
    return () => {};
  }
  getInitialNotification(m)
    .then(msg => msg && cb(String(msg.data?.kind ?? 'msg')))
    .catch(() => {});
  return onNotificationOpenedApp(m, msg => cb(String(msg.data?.kind ?? 'msg')));
}
