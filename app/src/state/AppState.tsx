// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {clearDrafts} from '../lib/drafts';
import {AppState as RNAppState, NativeModules, Platform} from 'react-native';
import React, {createContext, useContext, useState, useMemo, useEffect, useCallback, useRef} from 'react';
import {registerPush} from '../lib/push';
import {updateBadge} from '../lib/badge';
import {avatarFile, ownPicFile, groupPicFile} from '../lib/avatars';
import {muteKeyOf, mutedUntil} from '../lib/mute';
import {disableSecretBio} from '../lib/secretBio';
import {colors, isMono, isGlas} from '../theme/colors';
import type {Chat} from '../data/mockData';
import {loadSession, saveSession, clearSession, loadPinStrict, savePin, loadPrefs, savePrefs} from './secureStore';
import {setLangPref} from '../lib/i18n';
import type {LangPref} from '../lib/i18n';
import {useMessenger} from '../messaging/useMessenger';
import {useNotebook} from '../notes/useNotebook';
import type {Notebook} from '../notes/useNotebook';
import type {Messenger} from '../messaging/useMessenger';
import {getMe, login, recoverAccount} from './serverApi';
import {forgetHomeBot} from '../home/homeStore';
import {makePinCheck, pinMatches} from '../crypto/pinHash';
import {hasSecretVault, removeSecretVault, secretBroken, secretReady, setupSecret, unlockSecret} from './secretArea';
import {pinLaterFor, setPinLaterFor} from '../lib/uiPrefs';
import {wipeSecretDb} from './secretDb';
import type {PinCheck} from '../crypto/pinHash';

// PIN fuer den Geheimen Bereich: wird in der Einfuehrung festgelegt (Registrieren und Anmelden).
// 0.131 (Sicherheitsprüfung 16.11.): keine Test-PIN „1234“ mehr – fehlt die PIN oder ist sie nicht lesbar, bleibt der
// Geheime Bereich zu (vorher öffnete ein Lesefehler mit 1234 und überschrieb danach die echte PIN).
// Seit Version 0.5: Anmeldung, PIN und verbleibende PIN-Versuche werden im Tresor des Handys
// gespeichert (secureStore.ts) und beim Start wieder geladen.
// Seit Version 0.8: ECHTE Chats kommen aus dem Nachrichten-Motor (messaging/useMessenger.ts).
// Die Beispiel-Chats aus den Entwürfen gibt es weiter – nur sichtbar, wenn im Profil eingeschaltet.
const MAX_PIN_ATTEMPTS = 3;

type AppStateValue = {
  loaded: boolean; // erst true, wenn der Tresor gelesen wurde
  openChats: Chat[];
  secretChats: Chat[];
  username: string;
  setUsername: (name: string) => void;
  sessionToken: string | null; // Anmelde-Ausweis vom Server (noch nicht dauerhaft gespeichert)
  setSessionToken: (token: string | null) => void;
  setSecretPin: (pin: string) => Promise<void>;
  skipSecretPin: (user: string) => void;
  needsNewPin: () => Promise<boolean>;
  pinAttemptsLeft: number;
  // 17.11.: öffnet bei richtiger PIN den Schlüssel des Geheimen Bereichs (dauert einen Moment)
  checkPin: (attempt: string) => Promise<'correct' | 'wrong' | 'wiped'>;
  resetPinAttempts: () => void;
  wipeAllChats: () => void;
  wipeSecretArea: () => void;
  logout: () => void; // Anmeldung auf diesem Handy vergessen (+ Chats auf diesem Handy löschen)
  // 01.12. (Entwurf docs/entwuerfe/neu-anmelden.png): Server nimmt die Anmeldung nicht mehr an (401) → Karte
  // „Anmeldung abgelaufen“; Wieder-Anmelden behält alles auf dem Handy (nur neuer Anmelde-Ausweis)
  authLost: boolean;
  relogin: (password: string) => Promise<{ok: true} | {ok: false; error: string}>;
  reloginRecover: (phrase: string, newPassword: string) => Promise<{ok: true} | {ok: false; error: string}>;
  langPref: LangPref; // Sprache der App (0.51)
  setLang: (p: LangPref) => void;
  messenger: Messenger;
  notebook: Notebook; // Notizen + Passwort-Tresor (0.24)
  nameOf: (handle: string) => string; // Spitzname, sonst der echte Username (0.44)
};

const AppStateContext = createContext<AppStateValue | undefined>(undefined);

export function AppStateProvider({children}: {children: React.ReactNode}) {
  const [langPref, setLangPrefState] = useState<LangPref>('auto');
  // Sprache der App (0.51): automatisch (Handy-Sprache), Deutsch oder Englisch
  const setLang = (p: LangPref) => {
    setLangPrefState(p);
    if (Platform.OS === 'android') {
      // 31.10.: Neuaufbau der Navigation (key=lang) ließ auf Android danach Seiten unsichtbar aufgehen →
      // wie beim Optik-Wechsel: Wahl speichern, dann Oberfläche neu laden
      NativeModules.Media?.setLang?.(p);
      savePrefs({lang: p}).finally(() => (NativeModules.Photo as {reloadApp?: () => void} | undefined)?.reloadApp?.());
      return;
    }
    setLangPref(p);
    savePrefs({lang: p});
  };
  const [pinAttemptsLeft, setPinAttemptsLeft] = useState(MAX_PIN_ATTEMPTS);
  // nur der Prüfwert der PIN (0.21); null = noch keine PIN festgelegt → Test-PIN
  const [pinCheck, setPinCheck] = useState<PinCheck | null>(null);
  const pinUnreadable = useRef(false); // PIN-Eintrag ließ sich nicht lesen → nichts speichern, nichts öffnen

  const [username, setUsername] = useState('');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authLost, setAuthLost] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Beim Start: Anmeldung + PIN aus dem Tresor holen
  useEffect(() => {
    (async () => {
      const [session, pinState, prefs] = await Promise.all([
        loadSession(),
        loadPinStrict().catch(() => {
          pinUnreadable.current = true;
          return null;
        }),
        loadPrefs(),
      ]);
      if (prefs) {
        setLangPref(prefs.lang ?? 'auto');
        setLangPrefState(prefs.lang ?? 'auto');
      }
      if (session) {
        setUsername(session.username);
        setSessionToken(session.token);
      }
      if (pinState) {
        // alte Einträge (bis 0.20) hatten die PIN selbst → einmalig in einen Prüfwert umwandeln
        setPinCheck(pinState.check ?? (pinState.pin ? makePinCheck(pinState.pin) : null));
        setPinAttemptsLeft(pinState.attemptsLeft);
      }
      setLoaded(true);
      // im Hintergrund prüfen, ob es das Konto auf dem Server noch gibt
      if (session) {
        const me = await getMe(session.token);
        if (!me.ok && me.status === 401) {
          setAuthLost(true); // 01.12.: nicht mehr still abmelden (Chats wären weg) → Karte „Anmeldung abgelaufen“
        }
      }
    })();
  }, []);

  // Änderungen sofort im Tresor speichern
  useEffect(() => {
    if (!loaded) {
      return;
    }
    if (sessionToken) {
      saveSession({username, token: sessionToken});
    } else {
      clearSession();
    }
  }, [loaded, username, sessionToken]);

  // PIN + verbleibende Versuche sofort im Tresor speichern
  useEffect(() => {
    if (loaded && !pinUnreadable.current) {
      savePin({...(pinCheck ? {check: pinCheck} : {}), attemptsLeft: pinAttemptsLeft});
    }
  }, [loaded, pinCheck, pinAttemptsLeft]);

  const messenger = useMessenger({loaded, token: sessionToken, username, onAuthLost: () => setAuthLost(true)});
  const notebook = useNotebook({loaded, username, messenger});

  // Benachrichtigungen: dieses Handy beim Server für "Neue Nachricht" anmelden (0.12).
  // Beim Abmelden löscht der Server die Anmeldung mitsamt Weckruf-Adresse.
  useEffect(() => {
    if (loaded && sessionToken) {
      return registerPush(sessionToken);
    }
  }, [loaded, sessionToken]);

  // offen / geheim: echte Chats (neueste zuerst)
  const byTime = (a: Chat, b: Chat) => (b.lastTs ?? 0) - (a.lastTs ?? 0);
  // Spitznamen, Kontaktfarben, Profilbilder (0.37) einsetzen – nur Anzeige, gespeichert wird der echte Username
  const {people, avatars, mutes, gpics} = messenger;
  const decorated = useMemo(
    () =>
      messenger.realChats.map(c => {
        if (!c.partner) {
          // Gruppe: in der Vorschau „Spitzname: …“ statt „username: …“ (0.44)
          const last = c.messages[c.messages.length - 1];
          const nick = last && !last.fromMe && last.from ? people[last.from.toLowerCase()]?.nick?.trim() : '';
          const prefix = last?.from + ': ';
          const gp = c.groupId ? gpics[c.groupId] : undefined; // Gruppenbild (04.11.)
          const pic = gp?.k && !gp.del ? {avatarFile: groupPicFile(c.groupId as string), avatarKey: gp.k} : {};
          return nick && c.lastMessage.startsWith(prefix) ? {...c, ...pic, lastMessage: nick + ': ' + c.lastMessage.slice(prefix.length)} : {...c, ...pic};
        }
        const k = c.partner.toLowerCase();
        const p = people[k];
        const av = avatars[k];
        const name = p?.nick?.trim();
        return {
          ...c,
          username: name || c.username,
          handle: c.partner,
          ...(name ? {initials: initialsOf(name)} : {}),
          ...(p?.color ? {avatarBg: p.color, avatarFg: '#0E0E0C', nameColor: p.color, avatarPat: p.pat} : {}),
          // eigenes Bild für den Kontakt (0.84) geht vor; 'none' = keins anzeigen
          ...(typeof p?.pic === 'object'
            ? {avatarFile: ownPicFile(k), avatarKey: p.pic.k}
            : p?.pic === 'none'
              ? {avatarFile: undefined, avatarKey: undefined}
              : av
                ? {avatarFile: avatarFile(k), avatarKey: av.k}
                : {}),
        };
      }).map(c => {
        const until = mutedUntil(mutes, muteKeyOf(c));
        return until ? {...c, mutedUntil: until} : c;
      }).map(c =>
        // Glas-Optik (0.78): keine Kontaktfarben/Muster in Kästchen und Namen – nur Grau
        isMono
          ? {...c, avatarBg: colors.cardAlt, avatarFg: colors.textPrimary, nameColor: undefined, avatarPat: undefined}
          : isGlas // Glas (14.12.): Kästchen neutrales Glas, nur die Buchstaben tragen die Kontaktfarbe
            ? {...c, avatarBg: colors.cardAlt, avatarFg: c.nameColor ?? colors.avFg, nameColor: undefined, avatarPat: undefined}
            : c,
      ),
    [messenger.realChats, people, avatars, mutes, gpics],
  );
  const nameOf = useCallback((handle: string) => people[handle.toLowerCase()]?.nick?.trim() || handle, [people]);
  const realOpen = useMemo(() => decorated.filter(c => c.area !== 'secret').sort(byTime), [decorated]);
  const realSecret = useMemo(() => decorated.filter(c => c.area === 'secret').sort(byTime), [decorated]);
  const openChats = realOpen;

  // Zahl am App-Symbol (0.94): alle Ungelesenen aus beiden Bereichen, stummgeschaltete Chats zählen nicht
  const badgeCount = useMemo(() => decorated.reduce((n, c) => n + (c.mutedUntil ? 0 : c.unread || 0), 0), [decorated]);
  const appActive = useAppActive();
  useEffect(() => {
    if (loaded && messenger.chatsLoaded) {
      updateBadge(sessionToken, badgeCount, appActive);
    }
  }, [loaded, messenger.chatsLoaded, sessionToken, badgeCount, appActive]);
  const secretChats = realSecret;

  const wipeAllChats = () => {
    // Kill-Switch (0.81, User 23.10.): ALLE Nachrichten in beiden Bereichen weg – bei mir und beim Gegenüber –,
    // aber Kontakte und Gruppen bleiben (vorher wurden die ganzen Chats samt Kontakt gelöscht → alles neu verbinden).
    messenger.clearAllMessages();
    clearDrafts();
  };

  const wipeSecretArea = () => {
    messenger.clearAllMessages('secret'); // 3× falsche PIN (0.81): alle geheimen Nachrichten weg, Kontakte bleiben
    clearDrafts();
  };

  const resetPinAttempts = () => setPinAttemptsLeft(MAX_PIN_ATTEMPTS);

  const logout = () => {
    disableSecretBio(username); // Face ID für den Geheimen Bereich gehört zu diesem Konto
    messenger.clearLocal();
    clearDrafts();
    forgetHomeBot();
    setSessionToken(null);
    setUsername('');
    setAuthLost(false);
  };

  const relogin = async (password: string) => {
    const r = await login(username, password);
    if (!r.ok) {
      return {ok: false as const, error: r.error};
    }
    setSessionToken(r.data.token);
    setAuthLost(false);
    return {ok: true as const};
  };

  const reloginRecover = async (phrase: string, newPassword: string) => {
    const r = await recoverAccount(username, phrase, newPassword);
    if (!r.ok) {
      return {ok: false as const, error: r.error};
    }
    setSessionToken(r.data.token);
    setAuthLost(false);
    return {ok: true as const};
  };

  // Einführung (Registrieren/Anmelden): neue PIN = neuer Schlüssel für den Geheimen Bereich (17.11.).
  // Klappt das nicht (Tresor des Handys streikt), bleibt die alte Prüfung – Umzug dann bei der nächsten PIN.
  const setSecretPin = (pin: string) => {
    pinUnreadable.current = false; // neu festgelegt (Einführung) → wieder speichern
    resetPinAttempts();
    setPinCheck(makePinCheck(pin));
    setPinLaterFor(null);
    wipeSecretDb(); // Reste eines früheren Kontos wären mit dem neuen Schlüssel ohnehin nicht lesbar
    return setupSecret(pin, 'pin4')
      .then(() => setPinCheck(null))
      .catch(() => {});
  };

  // „Nur Zuhause“ (18.11.): Einführung ohne PIN – alte PIN/Schlüssel eines früheren Kontos weg, PIN kommt beim ersten
  // Öffnen des Geheimen Bereichs (PinScreen fragt needsNewPin)
  const skipSecretPin = (user: string) => {
    pinUnreadable.current = false;
    resetPinAttempts();
    setPinCheck(null);
    wipeSecretDb();
    removeSecretVault().catch(() => {});
    disableSecretBio(user);
    setPinLaterFor(user);
  };
  // Darf PinScreen eine neue PIN festlegen? Nur mit Merker aus der Einführung UND wirklich ohne PIN/Schlüssel –
  // ein unlesbarer Eintrag zählt nie als „keine PIN“
  const needsNewPin = async () => {
    await secretReady();
    return !!username && pinLaterFor() === username.toLowerCase() && !pinUnreadable.current && !pinCheck && !hasSecretVault();
  };

  const checkPin = async (attempt: string): Promise<'correct' | 'wrong' | 'wiped'> => {
    await secretReady();
    let ok: boolean;
    if (hasSecretVault()) {
      if (secretBroken()) {
        return 'wrong'; // Schlüssel gerade nicht lesbar → nie öffnen, aber auch nichts löschen
      }
      ok = await unlockSecret(attempt);
    } else if (pinCheck) {
      // noch alte PIN-Prüfung (bis 0.131): bei richtiger PIN einmalig den eigenen Schlüssel anlegen (Umzug)
      ok = pinMatches(attempt, pinCheck);
      if (ok) {
        await setupSecret(attempt, 'pin4')
          .then(() => setPinCheck(null))
          .catch(() => {
            if (!pinCheck.iter) {
              setPinCheck(makePinCheck(attempt)); // alten Prüfwert (ohne Rundenzahl) ins neue Format bringen
            }
          });
      }
    } else {
      return 'wrong'; // keine (lesbare) PIN → nie öffnen, aber auch nichts löschen
    }
    if (ok) {
      resetPinAttempts();
      return 'correct';
    }
    const remaining = pinAttemptsLeft - 1;
    if (remaining <= 0) {
      wipeSecretArea();
      resetPinAttempts();
      return 'wiped';
    }
    setPinAttemptsLeft(remaining);
    return 'wrong';
  };

  const value = useMemo(
    () => ({
      loaded,
      openChats,
      secretChats,
      username,
      setUsername,
      sessionToken,
      setSessionToken,
      setSecretPin,
      skipSecretPin,
      needsNewPin,
      pinAttemptsLeft,
      checkPin,
      resetPinAttempts,
      wipeAllChats,
      wipeSecretArea,
      logout,
      authLost,
      relogin,
      reloginRecover,
      langPref,
      setLang,
      messenger,
      notebook,
      nameOf,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, openChats, secretChats, pinAttemptsLeft, pinCheck, username, sessionToken, authLost, langPref, messenger, notebook, nameOf],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState muss innerhalb von AppStateProvider verwendet werden');
  }
  return ctx;
}

// Initialen aus einem Namen ("Tante Maria" → TM, "xk_83q" → XK)
function initialsOf(name: string) {
  const p = name.split(/[\s_.]+/).filter(Boolean);
  return ((p.length >= 2 ? p[0][0] + p[1][0] : name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2)) || '?').toUpperCase();
}

// true, solange die App im Vordergrund ist – beim Zurückkommen wird die Symbol-Zahl neu gemeldet
function useAppActive() {
  const [active, setActive] = useState(RNAppState.currentState === 'active');
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', st => setActive(st === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}
