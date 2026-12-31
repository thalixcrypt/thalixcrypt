// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {useSyncExternalStore} from 'react';
import {AppState, Linking, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {IS_PLAY} from './store'; // Google-Play-Fassung bekommt keinen „Neue Version“-Hinweis vom Server (27.10.)
import {
  getMessaging,
  getToken,
  onTokenRefresh,
  setBackgroundMessageHandler,
  getInitialNotification,
  onNotificationOpenedApp,
  requestPermission,
  hasPermission,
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

// Erlaubnis (20.12.): Früher fragte die App gleich nach dem Anlegen des Kontos – auf Android sprang die Frage mitten in
// die PIN-Eingabe, „Nicht zulassen“ lag über den Tasten 4 5 6 → alle neuen Android-Nutzer hatten Benachrichtigungen aus.
// Jetzt wird beim Start nur nachgesehen; gefragt wird erst über die Karte in Chatliste/Zuhause (components/NotifCard).
// Stand: 'ok' erlaubt · 'ask' noch nicht gefragt (grüne Karte) · 'off' abgelehnt (orange Karte → Einstellungen) · 'none' gar nicht nötig
export type NotifState = 'ok' | 'ask' | 'off' | 'none' | 'unknown';
const ui = createMMKV({id: 'cipher.ui'});
const listeners = new Set<() => void>();
let state: NotifState = 'unknown';
const setState = (s: NotifState) => {
  if (s !== state) {
    state = s;
    listeners.forEach(l => l());
  }
};
// Welche Karte gerade zu sehen ist: 'ask' (grün), 'off' (orange) oder nichts. „Später“ blendet beide 7 Tage aus.
let laterUntil = ui.getNumber('notifLater') ?? 0;
let cardKey = '';
let cardVal: 'ask' | 'off' | null = null;
function card(): 'ask' | 'off' | null {
  const k = `${state}|${laterUntil}`;
  if (k !== cardKey) {
    cardKey = k;
    cardVal = (state === 'ask' || state === 'off') && Date.now() > laterUntil ? state : null;
  }
  return cardVal;
}
export function useNotifCard(): 'ask' | 'off' | null {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    card,
  );
}
// Stand ohne „Später“ – für „Deine ersten Schritte“ auf Zuhause (29.12.)
export function useNotifState(): NotifState {
  return useSyncExternalStore(
    l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
export function notifLater(days = 7) { // 25.12.: mit verbundenem Zuhause „Morgen“ = 1 Tag
  laterUntil = Date.now() + days * 86400e3;
  ui.set('notifLater', laterUntil);
  listeners.forEach(l => l());
}

async function checkPermission(): Promise<NotifState> {
  if (Platform.OS === 'ios') {
    const m = messaging();
    if (!m) {
      return 'none';
    }
    const st = await hasPermission(m);
    if (st === AuthorizationStatus.AUTHORIZED || st === AuthorizationStatus.PROVISIONAL) {
      return 'ok';
    }
    return st === AuthorizationStatus.NOT_DETERMINED ? 'ask' : 'off';
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)) {
      return 'ok';
    }
    // Android sagt nicht, ob schon abgelehnt wurde → gemerkt, wenn Android „nicht mehr fragen“ meldete
    return ui.getBoolean('notifBlocked') ? 'off' : 'ask';
  }
  return 'ok';
}

async function askPermission(): Promise<NotifState> {
  if (Platform.OS === 'ios') {
    const m = messaging();
    if (!m) {
      return 'none';
    }
    const st = await requestPermission(m, {alert: true, sound: true, badge: true});
    return st === AuthorizationStatus.AUTHORIZED || st === AuthorizationStatus.PROVISIONAL ? 'ok' : 'off';
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (r === PermissionsAndroid.RESULTS.GRANTED) {
      ui.remove('notifBlocked');
      return 'ok';
    }
    // abgelehnt: Android fragt höchstens noch einmal von selbst; „nicht mehr fragen“ → nur noch Einstellungen
    if (r === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
      ui.set('notifBlocked', true);
      return 'off';
    }
    return 'ask';
  }
  return 'ok';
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

// Karte „Einschalten“ (grün) bzw. „Einstellungen öffnen“ (orange)
let activeAsk: (() => Promise<void>) | null = null;
export function enableNotif() {
  if (state === 'off') {
    // iPhone (23.12.): openSettings landete auf der Startseite der Einstellungen → ab iOS 16 direkt „Mitteilungen“ der App
    const open = Platform.OS === 'ios' ? Linking.openURL('app-settings:notifications') : Promise.reject();
    open.catch(() => Linking.openSettings()).catch(() => {});
  } else {
    activeAsk?.();
  }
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
  let ready: (() => Promise<void>) | null = null;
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
          setState('none');
          return;
        }
      }
      ready = async () => send(await getToken(m));
      const st = await checkPermission();
      if (stopped) {
        return;
      }
      setState(st);
      if (st === 'ok') {
        await ready();
      }
    } catch {
      // kein Google-Dienst / offline → beim nächsten Start nochmal
    }
  })();
  const unsub = onTokenRefresh(m, send);
  // Zurück aus den Einstellungen: neu nachsehen und ggf. anmelden
  const appSub = AppState.addEventListener('change', async a => {
    if (a !== 'active' || stopped || !ready || state === 'none') {
      return;
    }
    const st = await checkPermission().catch(() => state);
    setState(st);
    if (st === 'ok' && !last) {
      ready().catch(() => {});
    }
  });
  activeAsk = async () => {
    const t0 = Date.now();
    const st = await askPermission().catch(() => 'off' as NotifState);
    setState(st);
    // Android hatte schon „nicht mehr fragen“ gespeichert und zeigt nichts an → gleich zu den Einstellungen
    if (st === 'off' && Platform.OS === 'android' && Date.now() - t0 < 500) {
      Linking.openSettings().catch(() => {});
    }
    if (st === 'ok' && ready) {
      ready().catch(() => {});
    }
  };
  return () => {
    stopped = true;
    activeAsk = null;
    setState('unknown');
    unsub();
    offLang();
    appSub.remove();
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
