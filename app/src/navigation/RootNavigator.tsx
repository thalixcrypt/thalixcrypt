// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {firstTimeLink, offerServerLink, parseServerLink, serverChoice, takeServerLink, type ServerChoice} from '../lib/serverChoice';
import {setPairWaiting} from '../lib/pairLink';
import {Linking, Alert, AppState as RNAppState} from 'react-native';
import {NavigationContainer, StackActions} from '@react-navigation/native';
import {navRef, updateCurrentRoute} from './navRef';
import {lockSecret, secretUnlocked} from '../state/secretArea';

// Seite gehört zum Geheimen Bereich (Bereich selbst oder Seite mit params.secret)
const isSecretRoute = (r: {name: string; params?: object}) => r.name === 'SecretArea' || (r.params as {secret?: boolean} | undefined)?.secret === true;
import {GlobalNav} from '../components/BottomNav';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import type {RootStackParamList} from './types';
import OnboardingScreen from '../screens/OnboardingScreen';
import ChatsScreen from '../screens/ChatsScreen';
import PinScreen from '../screens/PinScreen';
import SecretAreaScreen from '../screens/SecretAreaScreen';
import ConversationScreen from '../screens/ConversationScreen';
import SecurityNumberScreen from '../screens/SecurityNumberScreen';
import EncryptionInfoScreen from '../screens/EncryptionInfoScreen';
import ProfileScreen from '../screens/ProfileScreen';
import NewChatScreen from '../screens/NewChatScreen';
import RequestsScreen from '../screens/RequestsScreen';
import InviteQrScreen from '../screens/InviteQrScreen';
import InviteScreen from '../screens/InviteScreen';
import NewGroupScreen from '../screens/NewGroupScreen';
import GroupInfoScreen from '../screens/GroupInfoScreen';
import ForwardScreen from '../screens/ForwardScreen';
import ShareScreen from '../screens/ShareScreen';
import {getShare} from '../lib/share';
import {externalOpen} from '../lib/externalDialog';
import NotesScreen from '../notes/ui/NotesScreen';
import HomeScreen from '../screens/HomeScreen';
import NoteEditScreen from '../notes/ui/NoteEditScreen';
import VaultLockScreen from '../notes/ui/VaultLockScreen';
import VaultScreen from '../notes/ui/VaultScreen';
import VaultEditScreen from '../notes/ui/VaultEditScreen';
import BackupScreen from '../notes/ui/BackupScreen';
import LegalScreen from '../screens/LegalScreen';
import FeedbackScreen from '../screens/FeedbackScreen';
import LicensesScreen from '../screens/LicensesScreen';
import EmergencyScreen from '../screens/EmergencyScreen';
import SosSetupScreen from '../screens/SosSetupScreen';
import NinaScreen from '../screens/NinaScreen';
import ChangePasswordScreen from '../screens/ChangePasswordScreen';
import SecretLockScreen from '../screens/SecretLockScreen';
import FocusScreen from '../screens/FocusScreen';
import RecoveryScreen from '../screens/RecoveryScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import ServerSwitchScreen from '../screens/ServerSwitchScreen';
import ContactsScreen from '../screens/ContactsScreen';
import AvatarCropScreen from '../screens/AvatarCropScreen';
import CallsScreen from '../screens/CallsScreen';
import HomePairScreen from '../screens/HomePairScreen';
import HomeCheckScreen from '../screens/HomeCheckScreen';
import {pairLinkSecret} from '../home/homeProve';
import HomeLinkScreen from '../screens/HomeLinkScreen';
import HomeFamilyScreen from '../screens/HomeFamilyScreen';
import {inviteSecret, isHomeLink, parseInvite} from '../messaging/transport';
import {parseCheckLink} from '../messaging/useMessenger';
import {onPushOpened} from '../lib/push';
import {AppStateProvider, useAppState} from '../state/AppState';
import CallOverlay from '../calls/CallOverlay';
import UpdateBanner from '../components/UpdateBanner';
import {getLang, onLangChange, t} from '../lib/i18n';
import {ConfirmHost} from '../components/ConfirmSheet';
import {FirstTipHost} from '../components/FirstTip';
import {ReportHost} from '../components/ReportSheet';
import {HomeAlarmHost} from '../components/HomeAlarm';
import {UpdateRequiredHost} from '../components/UpdateRequired';
import {View} from 'react-native';
import {applyCoverAll} from '../lib/screenGuard';
import {coverAll, getAreas, homeFirst} from '../lib/uiPrefs';
import {colors} from '../theme/colors';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Wechsel über die Leiste unten (27.10.): ohne Schiebe-Animation wie Kontakte/Anrufe, sonst wandert die Leiste mit der Seite mit
const tabSwitch = ({route}: {route: {params?: object}}) => ({animation: (route.params as {tab?: boolean} | undefined)?.tab ? ('none' as const) : ('default' as const)});
// Seiten, die ein Link öffnet (02.12.): kommt der Link, während die App im Hintergrund liegt, blieb die Seite auf Android
// schwarz (Einblend-Bewegung läuft im Hintergrund nicht zu Ende) – wie beim Teilen (Share) ohne Bewegung öffnen
const linkOpened = {animation: 'none' as const};

let startLinkDone = ''; // eigener Server (30.11.): Start-Link schon ausgewertet

export default function RootNavigator() {
  return (
    <AppStateProvider>
      <AppNavigator />
    </AppStateProvider>
  );
}

// Wartet, bis Anmeldung und PIN aus dem Tresor des Handys geladen sind.
// Wer schon ein Konto hat, startet direkt in den Chats, sonst kommt die Einführung.
function AppNavigator() {
  const [lang, setLangState] = useState(getLang());
  useEffect(() => onLangChange(setLangState), []);
  useEffect(() => applyCoverAll(coverAll()), []); // gespeicherten Schalter ans Handy geben (0.132)
  const {loaded, sessionToken, messenger} = useAppState();
  const pendingInvite = useRef<{token: string; home?: boolean; s?: string} | null>(null);

  // Benachrichtigung angetippt (0.17): sobald die neuen Nachrichten da sind, in den Chat mit der
  // neuesten ungelesenen springen. Geheimer Chat → erst PIN. Kontaktanfrage → Anfragen-Seite.
  const pushOpen = useRef<{kind: string; at: number} | null>(null);
  // immer den aktuellen Stand lesen (das "angetippt"-Signal kann vor oder nach den neuen Nachrichten kommen)
  const latest = useRef({sessionToken, chats: messenger.realChats});
  latest.current = {sessionToken, chats: messenger.realChats};
  const jumpFromPush = () => {
    const p = pushOpen.current;
    if (!p || !latest.current.sessionToken || !navRef.isReady()) {
      return;
    }
    if (p.kind === 'req') {
      pushOpen.current = null;
      navRef.navigate('Requests');
      return;
    }
    const target = latest.current.chats
      .filter(c => c.unread > 0)
      .sort((a, b) => (b.lastTs ?? 0) - (a.lastTs ?? 0))[0];
    if (!target) {
      if (Date.now() - p.at > 10000) {
        pushOpen.current = null; // nichts Neues angekommen (z.B. nicht im WLAN) → in der Übersicht bleiben
      }
      return;
    }
    pushOpen.current = null;
    if (target.area === 'secret') {
      navRef.navigate('Pin', {openChatId: target.id});
    } else {
      navRef.navigate('Conversation', {chat: target});
    }
  };
  useEffect(
    () =>
      onPushOpened(kind => {
        if (kind === 'call' || kind === 'update') {
          return; // Anruf (0.33): der Anruf-Bildschirm erscheint von selbst; neue Version (0.50): der Hinweis oben erscheint von selbst
        }
        if (kind === 'nina') {
          // NINA-Warnung (20.12.): die blaue Karte steht oben in den Chats
          const go = (n: number) => {
            if (navRef.isReady()) {
              navRef.navigate('Chats', {tab: true});
            } else if (n < 20) {
              setTimeout(() => go(n + 1), 300);
            }
          };
          go(0);
          return;
        }
        if (kind === 'wx' || kind === 'kat' || kind === 'joined') { // joined (31.12.): Familien-Link geöffnet, die Nachfrage steht oben auf Zuhause
          // Wetter-/Katastrophenwarnung (06.12.): direkt auf die Zuhause-Seite, dort steht die Karte
          const go = (n: number) => {
            if (navRef.isReady()) {
              navRef.navigate('Home', {tab: true, start: Date.now()});
            } else if (n < 20) {
              setTimeout(() => go(n + 1), 300);
            }
          };
          go(0);
          return;
        }
        pushOpen.current = {kind, at: Date.now()};
        jumpFromPush();
        // falls die Nachrichten noch unterwegs sind: ein paar Sekunden lang nachsehen
        const timer = setInterval(() => {
          jumpFromPush();
          if (!pushOpen.current) {
            clearInterval(timer);
          }
        }, 700);
        setTimeout(() => clearInterval(timer), 11000);
      }),
    [],
  );
  useEffect(() => {
    jumpFromPush();
  }, [messenger.realChats, sessionToken]);

  // Prüf-Link geöffnet (thalixcrypt://pruefen/…, 0.19) → prüfen, sobald Chats und Schlüssel geladen sind
  const pendingCheck = useRef<string | null>(null);
  const runCheck = () => {
    const url = pendingCheck.current;
    if (!url || !sessionToken || !messenger.mode || !messenger.realChats.length) {
      return;
    }
    pendingCheck.current = null;
    // 0.140 (Sicherheitsprüfung 03.12.): ein Prüf-Link beweist nur etwas, wenn er über einen ANDEREN Weg kam (WhatsApp, persönlich).
    // Steht er hier im Chat, kann ihn auch jemand geschickt haben, der sich dazwischengeschaltet hat → erst nachfragen.
    Alert.alert(
      t('Prüf-Link öffnen?'),
      t('Hast du diesen Link außerhalb von thalixcrypt bekommen – z. B. per WhatsApp, SMS oder persönlich? Ein Prüf-Link, der hier im Chat steht, beweist nichts.'),
      [
        {text: t('Abbrechen'), style: 'cancel'},
        {text: t('Ja, von außerhalb'), onPress: () => doCheck(url)},
      ],
    );
  };
  const doCheck = (url: string) => {
    messenger.applyCheck(url).then(r => {
      const who = r.partner ? `@${r.partner}` : t('deinem Kontakt');
      const msg: Record<string, [string, string]> = {
        ok: [t('Alles sauber ✓'), t('Die Verbindung mit {name} ist geprüft. Das Schild ist jetzt bei euch beiden grün.', {name: who})],
        mismatch: ['Achtung!', t('Die Codes stimmen nicht überein. Vielleicht hat sich jemand zwischen dich und {name} gemogelt. Vergleicht die Sicherheitsnummer persönlich.', {name: who})],
        nokeys: [t('Noch nicht verschlüsselt'), t('Schreibt euch zuerst eine Nachricht, dann den Prüf-Link nochmal öffnen.')],
        own: [t('Dein eigener Prüf-Link'), t('Diesen Link muss dein Kontakt öffnen, nicht du.')],
        unknown: ['Unbekannt', t('Du hast keinen Chat mit {name}.', {name: who})],
        error: [t('Prüf-Link ungültig'), t('Der Link ist unvollständig.')],
      };
      Alert.alert(...msg[r.result]);
    }).catch(() => Alert.alert('Prüfen fehlgeschlagen', t('Bitte gleich nochmal versuchen.')));
  };
  // Der Link-Empfänger wird nur einmal angemeldet → immer die aktuelle Fassung aufrufen
  const runCheckRef = useRef(runCheck);
  runCheckRef.current = runCheck;
  useEffect(() => {
    runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messenger.realChats, messenger.mode, sessionToken]);

  // Einladungslink geöffnet (cipher://einladung/…) → Einladung anzeigen.
  // Wer noch kein Konto hat, sieht sie direkt nach der Einführung.
  const openInvite = (token: string, home?: boolean, s?: string) => {
    if (navRef.isReady() && sessionToken) {
      navRef.navigate('Invite', {token, home, s});
    } else {
      pendingInvite.current = {token, home, s};
    }
  };
  // Zuhause verbinden (18.11.): thalixcrypt://zuhause/<code> oder https://thalixcrypt.de/z/<code> (Mitteilung in Home Assistant)
  const pendingPair = useRef<{code: string; s?: string} | null>(null);
  const openPair = (code: string, s?: string) => {
    if (navRef.isReady() && sessionToken) {
      navRef.navigate('HomePair', {code, s});
    } else {
      pendingPair.current = {code, s};
      setPairWaiting(true);
    }
  };
  useEffect(() => {
    if (sessionToken && pendingPair.current && navRef.isReady()) {
      const c = pendingPair.current;
      pendingPair.current = null;
      setPairWaiting(false);
      setTimeout(() => navRef.navigate('HomePair', c), 600);
    }
  }, [sessionToken]);
  const pairCode = (url: string) => (/^(?:thalixcrypt:\/\/zuhause\/|https:\/\/thalixcrypt\.(?:de|com)\/z\/)([A-Za-z2-9]{6})\b/.exec(url) || [])[1]?.toUpperCase() ?? null;
  // Eigener Server (30.11.): QR-Code der Einrichtungsseite als Link geöffnet → angemeldet: Wechsel-Seite, sonst Anmelde-Seite
  const openServer = (url: string) => {
    const c = parseServerLink(url);
    if (!c) {
      return false;
    }
    const now = serverChoice();
    if (!sessionToken && now?.u === c.u && (now.fp ?? '') === (c.fp ?? '')) {
      return true; // schon gewählt (Android liefert den Link nach dem Neustart noch einmal)
    }
    if (navRef.isReady() && sessionToken) {
      navRef.navigate('ServerSwitch', {pre: c});
    } else {
      offerServerLink(c); // abgemeldet: Anmelde-Seite zeigt die Auswahl
      pendingServer.current = c; // App startet gerade erst: kommt doch noch eine Anmeldung, dann Wechsel-Seite
    }
    return true;
  };
  const pendingServer = useRef<ServerChoice | null>(null);
  useEffect(() => {
    if (sessionToken && pendingServer.current && navRef.isReady()) {
      const c = pendingServer.current;
      pendingServer.current = null;
      if (takeServerLink()) {
        // noch nicht von der Anmelde-Seite übernommen = es war doch jemand angemeldet
        setTimeout(() => navRef.navigate('ServerSwitch', {pre: c}), 600);
      }
    }
  }, [sessionToken]);
  useEffect(() => {
    Linking.getInitialURL()
      .then(url => {
        if (url && parseServerLink(url)) {
          // der Start-Link wird bei jeder An-/Abmeldung erneut gelesen → nur einmal auswerten
          if (url !== startLinkDone) {
            startLinkDone = url;
            firstTimeLink(url) && openServer(url);
          }
          return;
        }
        const t = url && parseInvite(url);
        const pc = url && pairCode(url);
        if (pc) {
          openPair(pc, pairLinkSecret(url));
        } else if (t) {
          openInvite(t, isHomeLink(url), inviteSecret(url));
        } else if (url && parseCheckLink(url)) {
          pendingCheck.current = url;
          runCheckRef.current();
        }
      })
      .catch(() => {});
    const sub = Linking.addEventListener('url', ({url}) => {
      if (parseServerLink(url)) {
        firstTimeLink(url) && openServer(url);
        return;
      }
      const t = parseInvite(url);
      const pc = pairCode(url);
      if (pc) {
        openPair(pc, pairLinkSecret(url));
      } else if (t) {
        openInvite(t, isHomeLink(url), inviteSecret(url));
      } else if (parseCheckLink(url)) {
        pendingCheck.current = url;
        runCheckRef.current();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionToken]);
  useEffect(() => {
    if (sessionToken && pendingInvite.current && navRef.isReady()) {
      const t = pendingInvite.current;
      pendingInvite.current = null;
      setTimeout(() => navRef.navigate('Invite', t), 600);
    }
  }, [sessionToken]);

  // Teilen an thalixcrypt (0.81): beim Start und jedes Mal, wenn die App nach vorne kommt, nachsehen, ob etwas geteilt wurde
  const shownShare = useRef<string | null>(null);
  useEffect(() => {
    if (!sessionToken) {
      return;
    }
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = (left = 20) =>
      getShare().then(s => {
        if (!s || s.id === shownShare.current) {
          return;
        }
        if (navRef.isReady()) {
          shownShare.current = s.id;
          navRef.navigate('Share', {share: s});
        } else if (left > 0) {
          clearTimeout(retry);
          retry = setTimeout(() => check(left - 1), 500); // langsames Handy: Seiten noch nicht bereit (29.12.)
        }
      });
    const first = setTimeout(() => check(), 800);
    const sub = RNAppState.addEventListener('change', st => st === 'active' && setTimeout(() => check(), 300));
    return () => {
      clearTimeout(first);
      clearTimeout(retry);
      sub.remove();
    };
  }, [sessionToken]);

  // Geheimer Bereich sperrt sich, sobald die App in den Hintergrund geht (User 04.11.: iPhone zeigte nach App-Wechsel
  // den geheimen Chat ohne PIN). Eigene Fenster (Fotoauswahl, Kamera, Video …) zählen nicht. Alles ab der ersten
  // geheimen Seite fliegt raus, statt dessen PIN – danach geht es zurück in den zuletzt offenen geheimen Chat.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', st => {
      if (st !== 'background' || externalOpen() || !navRef.isReady()) {
        return;
      }
      lockSecret(); // Schlüssel des Geheimen Bereichs aus dem Speicher (17.11.)
      const state = navRef.getRootState();
      const routes = state?.routes ?? [];
      const isSecret = isSecretRoute;
      const first = routes.findIndex(isSecret);
      if (first < 0 || routes[routes.length - 1]?.name === 'Pin') {
        return;
      }
      const chat = [...routes].reverse().find(r => r.name === 'Conversation' && isSecret(r));
      const openChatId = (chat?.params as {chat?: {id: string}} | undefined)?.chat?.id;
      const keep = routes.slice(0, first).map(r => ({name: r.name, params: r.params, key: r.key}));
      navRef.reset({index: keep.length, routes: [...keep, {name: 'Pin', params: openChatId ? {openChatId} : undefined}]} as never);
    });
    return () => sub.remove();
  }, []);

  if (!loaded) {
    return <View style={{flex: 1, backgroundColor: colors.background}} />;
  }
  return (
      <View style={{flex: 1, backgroundColor: colors.background}}>
      {/* thx-screens: das liegt unter der Glas-Leiste und wird auf Android für den Glas-Effekt weichgezeichnet */}
      <View nativeID="thx-screens" collapsable={false} style={{flex: 1}}>
      <NavigationContainer
        key={lang /* Sprache gewechselt (0.51) → alles neu in der neuen Sprache */}
        ref={navRef}
        onStateChange={() => {
          updateCurrentRoute();
          // keine geheime Seite mehr offen → Geheimer Bereich zu, Schlüssel weg (17.11.)
          if (secretUnlocked() && !(navRef.getRootState()?.routes ?? []).some(isSecretRoute)) {
            lockSecret();
          }
        }}
        onReady={() => {
          updateCurrentRoute();
          // Schwerpunkt „Mein Zuhause“ (17.11.): App startet auf Zuhause (Chats bleibt darunter)
          if (sessionToken && homeFirst(getAreas()) && navRef.getRootState()?.routes?.[0]?.name === 'Chats') {
            navRef.dispatch(StackActions.push('Home', {tab: true}));
          }
          if (sessionToken && pendingInvite.current) {
            const t = pendingInvite.current;
            pendingInvite.current = null;
            navRef.navigate('Invite', t);
          }
        }}
        theme={{
          dark: true,
          colors: {
            primary: colors.neonGreen,
            background: colors.background,
            card: colors.background,
            text: colors.textPrimary,
            border: colors.border,
            notification: colors.neonGreen,
          },
          fonts: {
            regular: {fontFamily: 'System', fontWeight: '400'},
            medium: {fontFamily: 'System', fontWeight: '500'},
            bold: {fontFamily: 'System', fontWeight: '700'},
            heavy: {fontFamily: 'System', fontWeight: '900'},
          },
        }}>
        <Stack.Navigator
          initialRouteName={sessionToken ? 'Chats' : 'Onboarding'}
          screenOptions={{headerShown: false}}>
          <Stack.Screen name="Onboarding" component={OnboardingScreen} />
          {/* nach der Einrichtung ohne Einblenden (17.12.: Android ließ die Chatliste sonst halb durchsichtig hängen) */}
          <Stack.Screen name="Chats" component={ChatsScreen} options={tabSwitch} />
          <Stack.Screen
            name="Pin"
            component={PinScreen}
            options={{presentation: 'modal'}}
          />
          {/* nach der PIN ohne Einblenden (17.12.: Android ließ die geheime Liste nach dem Wechsel vom PIN-Fenster halb durchsichtig hängen) */}
          <Stack.Screen name="SecretArea" component={SecretAreaScreen} options={tabSwitch} />
          {/* iOS 26+: Wischen nach rechts IRGENDWO hieße „zurück“ und schluckte „nach rechts wischen = zitieren“ (22.10.).
              Im Chat geht Zurück-Wischen darum nur vom linken Rand aus, wie früher. */}
          <Stack.Screen name="Conversation" component={ConversationScreen} options={{fullScreenGestureEnabled: false}} />
          <Stack.Screen name="SecurityNumber" component={SecurityNumberScreen} />
          <Stack.Screen name="EncryptionInfo" component={EncryptionInfoScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} options={tabSwitch} />
          <Stack.Screen name="NewChat" component={NewChatScreen} />
          <Stack.Screen name="Requests" component={RequestsScreen} />
          <Stack.Screen name="InviteQr" component={InviteQrScreen} />
          <Stack.Screen name="Invite" component={InviteScreen} options={linkOpened} />
          <Stack.Screen name="NewGroup" component={NewGroupScreen} />
          <Stack.Screen name="GroupInfo" component={GroupInfoScreen} />
          <Stack.Screen name="Forward" component={ForwardScreen} />
          {/* ohne Übergang (11.11.): kam Teilen, während die App im Hintergrund lag, blieb die Seite auf Android unsichtbar */}
          <Stack.Screen name="Share" component={ShareScreen} options={{animation: 'none'}} />
          <Stack.Screen name="Notes" component={NotesScreen} options={tabSwitch} />
          <Stack.Screen name="Home" component={HomeScreen} options={tabSwitch} />
          <Stack.Screen name="HomePair" component={HomePairScreen} options={linkOpened} />
          <Stack.Screen name="HomeCheck" component={HomeCheckScreen} />
          <Stack.Screen name="HomeLink" component={HomeLinkScreen} />
          <Stack.Screen name="HomeFamily" component={HomeFamilyScreen} />
          <Stack.Screen name="NoteEdit" component={NoteEditScreen} />
          <Stack.Screen name="VaultLock" component={VaultLockScreen} options={tabSwitch} />
          <Stack.Screen name="Vault" component={VaultScreen} options={tabSwitch} />
          <Stack.Screen name="VaultEdit" component={VaultEditScreen} />
          <Stack.Screen name="Backup" component={BackupScreen} />
          <Stack.Screen name="Legal" component={LegalScreen} />
          <Stack.Screen name="Feedback" component={FeedbackScreen} />
          <Stack.Screen name="Licenses" component={LicensesScreen} />
          <Stack.Screen name="Emergency" component={EmergencyScreen} />
          <Stack.Screen name="SosSetup" component={SosSetupScreen} />
          <Stack.Screen name="Nina" component={NinaScreen} />
          <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
          <Stack.Screen name="SecretLock" component={SecretLockScreen} />
          <Stack.Screen name="Focus" component={FocusScreen} options={{gestureEnabled: false}} />
          <Stack.Screen name="Recovery" component={RecoveryScreen} />
          <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
          <Stack.Screen name="ServerSwitch" component={ServerSwitchScreen} options={linkOpened} />
          <Stack.Screen name="AvatarCrop" component={AvatarCropScreen} />
          <Stack.Screen name="Contacts" component={ContactsScreen} options={{animation: 'none'}} />
          <Stack.Screen name="Calls" component={CallsScreen} options={{animation: 'none'}} />
        </Stack.Navigator>
      </NavigationContainer>
      </View>
      {/* Leiste unten als oberste Ebene (27.10., neue Aufteilung): bleibt beim Wechseln stehen, Seiten laufen darunter */}
      <GlobalNav />
      {/* Hinweis "Neue Version verfügbar" (Testphase) */}
      <UpdateBanner />
      <ConfirmHost />
      <FirstTipHost />
      <ReportHost />
      <CallOverlay />
      <HomeAlarmHost />
      <UpdateRequiredHost />
      </View>
  );
}
