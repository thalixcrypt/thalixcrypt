// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useMemo, useRef, useState} from 'react';
import EyeButton from '../components/EyeButton';
import {SLOGAN} from '../lib/brand';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  Keyboard,
  KeyboardAvoidingView,
  BackHandler,
  Animated,
  Easing,
  AccessibilityInfo,
  useWindowDimensions,
  Linking,
  Modal,
  NativeModules,
} from 'react-native';
import OrbitKey from '../components/OrbitKey';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors, monoFont} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {checkUsername, registerAccount, login, recoverAccount, NameCheck} from '../state/serverApi';
import {makeRecoveryWords} from '../lib/recoveryWords';
import {DARK_BUTTON} from '../components/ChatListLayout';
import SkullIcon from '../components/SkullIcon';
import {SOS_ORANGE} from '../components/SosButton';
import {
  ShieldIcon,
  WarningIcon,
  LockIcon,
  LockOutlineIcon,
  BackspaceIcon,
  CheckIcon,
  PlusIcon,
} from '../components/icons';
import {getLang, t} from '../lib/i18n';
import {applyFocus, setTermsSeen, type Focus} from '../lib/uiPrefs';
import legal from '../legal/rechtliches.json';
import {onPairWaiting, pairWaiting} from '../lib/pairLink';
import {homeSetupUrl} from '../lib/help';
import {FOCUS_OPTIONS} from './FocusScreen';
import {HouseIcon, ChatBubbleIcon} from '../components/icons';
import ServerPicker, {type PickResult} from '../components/ServerPicker';
import {onServerLink, serverChoice, serverLabel, setServerChoice, takeServerLink, type ServerChoice} from '../lib/serverChoice';

type Props = NativeStackScreenProps<RootStackParamList, 'Onboarding'>;

// Einfuehrung beim ersten Start – genau nach dem abgenommenen Entwurf vom 02.10.
// 1 Konto anlegen · 1b Rettungsschluessel (immer, seit 12.10. keine E-Mail mehr) · 2 So findest du andere
// · 3 Deine Knoepfe & Sicherheit · 4 PIN festlegen.
// Mit {helpOnly: true} (Einstellungen → Einführung ansehen) wird nur die Erklär-Seite „Drei Dinge“ gezeigt.
// 0.72 (User 21.10.): Seite „So findest du andere“ gestrichen – steckt jetzt in „Drei Dinge“ (Freunde finden) → 3 Schritte.
//
// Seit 02.10. abends ECHT: "Name frei?" fragt den cipher-Server, am Ende wird das Konto dort angelegt.
// Noch Platzhalter: die 12 Woerter kommen aus einer kleinen Liste (spaeter grosse Wortliste,
// damit der Rettungsschluessel wirklich nicht zu erraten ist).

// login / forgot = "Ich habe schon ein Konto" (Anmelden bzw. Passwort vergessen), danach nur noch PIN
// purpose = „Wofür willst du thalixcrypt nutzen?“ ganz am Anfang (18.11., User, Entwurf docs/entwuerfe/zuhause-start-frage.png);
// homeThings = „Drei Dinge zu deinem Zuhause“ statt „Vier Dinge“ + PIN bei „Nur Zuhause“ (Entwurf zuhause-konto.png)
type Step = 'purpose' | 'account' | 'recovery' | 'buttons' | 'pin' | 'login' | 'forgot' | 'homeThings';
const STEP_NUMBER: Record<Step, number> = {purpose: 1, account: 1, recovery: 1, buttons: 2, pin: 3, login: 1, forgot: 1, homeThings: 2};


function loginErrorText(e: string) {
  switch (e) {
    case 'wrong_login':
      return t('Username oder Passwort stimmt nicht.');
    case 'wrong_recovery':
      return t('Username oder Wörter stimmen nicht.');
    case 'too_many_attempts':
      return t('Zu viele Versuche. Bitte warte 15 Minuten und versuch es dann nochmal.');
    case 'offline':
      return t('Der thalixcrypt-Server ist gerade nicht erreichbar.');
    case 'password_invalid':
      return t('Das neue Passwort braucht mindestens 8 Zeichen.');
    default:
      return t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.');
  }
}

const INK = colors.onNeon;
// zu einfache PINs: alles gleich (1111) oder aufsteigend/absteigend (1234, 4321)
function isWeakPin(pin: string): boolean {
  const d = pin.split('').map(Number);
  const same = d.every(x => x === d[0]);
  const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const down = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  return same || up || down;
}

// ---------- kleine Symbole nur fuer diese Seite ----------
export default function OnboardingScreen({navigation, route}: Props) {
  const helpOnly = !!route.params?.helpOnly;
  const insets = useSafeAreaInsets();
  const {width: winW} = useWindowDimensions();
  const {setSecretPin, skipSecretPin, setUsername: saveUsername, setSessionToken} = useAppState();

  // 31.10. (User, Entwurf docs/entwuerfe/start-login.png): Start = Anmelden, Registrieren nur als kleiner Link.
  // 18.11.: Start = Frage „Wofür?“, Anmelden als kleiner Link darunter
  const [step, setStep] = useState<Step>(helpOnly ? 'buttons' : 'purpose');
  const [pick, setPick] = useState<Focus | null>(pairWaiting() ? 'home' : null); // Link aus Home Assistant → Zuhause vorgewählt
  const homeOnly = pick === 'home';
  useEffect(() => onPairWaiting(() => pairWaiting() && setPick(p => p ?? 'home')), []);
  // Vorspann beim ersten Öffnen: nur Orbit-Schlüssel + Name, dann blendet die Schrift aus und das Anmeldefeld ein
  const intro = useRef(new Animated.Value(helpOnly ? 1 : 0)).current;
  const [introDone, setIntroDone] = useState(helpOnly);
  useEffect(() => {
    if (helpOnly) {
      return;
    }
    let anim: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduce => {
        if (cancelled) {
          return;
        }
        anim = Animated.sequence([
          Animated.delay(reduce ? 600 : 2000),
          Animated.timing(intro, {toValue: 1, duration: reduce ? 1 : 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true}),
        ]);
        anim.start(() => setIntroDone(true));
      });
    return () => {
      cancelled = true;
      anim?.stop();
    };
  }, [helpOnly, intro]);

  // Schritt 1
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [ageOk, setAgeOk] = useState(false); // Mindestalter 16 bestätigt (0.61, Nutzungsbedingungen Abschnitt 3)
  // Schritt 1b
  const words = useMemo(() => makeRecoveryWords(getLang()), []);
  const [wroteDown, setWroteDown] = useState(false);
  // Schritt 4
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [pinMessage, setPinMessage] = useState('');
  const [registering, setRegistering] = useState(false);
  // "Ich habe schon ein Konto"
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [loginName, setLoginName] = useState('');
  // Server wählen (30.11., Entwurf docs/entwuerfe/selfhosted-app.png): Kasten unten auf Startfrage, Registrieren und Anmelden
  const [serverOpen, setServerOpen] = useState<ServerChoice | null | false>(false);
  const [serverFromLink, setServerFromLink] = useState(false); // 0.140: aus Link → Warnung + Häkchen
  const [serverAsking, setServerAsking] = useState(false); // Nachfrage „Wirklich ein eigener Server?“ offen (31.12.)
  const [serverPick, setServerPick] = useState<PickResult | null>(null);
  useEffect(() => {
    const show = () => {
      const c = takeServerLink();
      if (c) {
        setServerPick(null);
        setServerFromLink(true);
        setServerAsking(false);
        setServerOpen(c);
      }
    };
    show();
    return onServerLink(show);
  }, []);
  const useServer = async () => {
    if (!serverPick) {
      return;
    }
    const now = serverChoice();
    const next = serverPick.main ? null : serverPick.choice;
    setServerOpen(false);
    if ((now?.u ?? '') === (next?.u ?? '') && (now?.fp ?? '') === (next?.fp ?? '')) {
      return;
    }
    await setServerChoice(next);
    (NativeModules.Photo as {reloadApp?: () => void} | undefined)?.reloadApp?.(); // Adresse gilt ab dem Neustart
  };
  const [loginPw, setLoginPw] = useState('');
  const [phrase, setPhrase] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [showMissing, setShowMissing] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Tastatur beim Registrieren (29.12., Fund: sie verdeckte „Passwort wiederholen“): Eingabetaste springt weiter, beide
  // Passwortfelder rutschen nach oben, „Zurück“ macht solange Platz
  const pw1Ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pw2Ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pwY = useRef(0);
  const [kbOpen, setKbOpen] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKbOpen(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKbOpen(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  const showField = (y: number) => setTimeout(() => scrollRef.current?.scrollTo({y: Math.max(0, y - 4), animated: true}), 250);
  const [showPw, setShowPw] = useState(false); // Auge: Passwörter sichtbar
  // Anmeldung erst nach festgelegter PIN wirklich speichern
  const [pendingLogin, setPendingLogin] = useState<{token: string; username: string} | null>(null);
  // Antwort des Servers auf "Ist der Name frei?"
  const [nameCheck, setNameCheck] = useState<{name: string; result: NameCheck | 'checking'} | null>(null);

  const goBack = () => {
    if (helpOnly) {
      navigation.goBack();
      return;
    }
    if (step === 'account' || step === 'login') {
      setFormError('');
      setStep('purpose');
    } else if (step === 'forgot') {
      setFormError('');
      setStep('login');
    } else if (step === 'recovery') setStep('account');
    else if (step === 'buttons') setStep('recovery');
    else if (step === 'pin') {
      setPin('');
      setFirstPin(null);
      setPinMessage('');
      setStep(mode === 'login' ? 'login' : 'buttons');
    }
  };

  // Zurueck-Taste von Android: einen Schritt zurueck statt App verlassen
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) {
        return false; // z.B. Seite "Verschluesselung" ist offen – die schliesst sich normal
      }
      if (!helpOnly && (step === 'purpose' || step === 'homeThings')) {
        return true; // auf der ersten Seite (bzw. nach dem Anlegen) nichts tun
      }
      goBack();
      return true;
    });
    return () => sub.remove();
  });

  // ---------- Pruefungen Schritt 1 ----------
  // Groß/klein erlaubt; "NachtFalke" und "nachtfalke" gelten beim Server als derselbe Name
  const nameValid = /^[A-Za-z0-9_.]{3,20}$/.test(username);
  const check = nameCheck && nameCheck.name === username ? nameCheck.result : null;
  const nameTaken = nameValid && (check === 'taken' || check === 'invalid');
  const nameOffline = nameValid && check === t('offline');
  const nameChecking = nameValid && (check === null || check === 'checking');
  const nameOk = nameValid && check === 'free';
  const pwOk = password.length >= 8;
  const pwMatch = password2.length > 0 && password === password2;
  const accountOk = nameOk && pwOk && pwMatch && ageOk;
  // „Weiter“ bleibt antippbar und sagt, was noch fehlt (User 08.12.: Nutzer wusste nicht, warum Weiter nicht ging)
  const accountMissing = !nameValid
    ? t('Bitte einen Usernamen wählen (3–20 Zeichen).')
    : nameTaken
      ? t('Dieser Username ist schon vergeben – bitte einen anderen wählen.')
      : nameOffline
        ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.')
        : !nameOk
          ? t('Username wird noch geprüft …')
          : !pwOk
            ? t('Das Passwort braucht mindestens 8 Zeichen.')
            : !pwMatch
              ? t('Bitte das Passwort ein zweites Mal gleich eingeben.')
              : !ageOk
                ? t('Bitte noch den Haken setzen: „mindestens 16 Jahre“.')
                : '';

  useEffect(() => {
    if (!nameValid || helpOnly) {
      return;
    }
    let cancelled = false;
    setNameCheck({name: username, result: 'checking'});
    const t = setTimeout(async () => {
      const result = await checkUsername(username);
      if (!cancelled) {
        setNameCheck({name: username, result});
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [username, nameValid, helpOnly]);

  // Konto beim Server anlegen (ganz am Ende, nach der PIN)
  // nach Anlegen/Anmelden: PIN (oder bei „Nur Zuhause“ später), gewählten Schwerpunkt setzen, weiter
  const afterAccount = (token: string, user: string, finalPin: string | null) => {
    setSessionToken(token);
    if (finalPin) {
      setSecretPin(finalPin);
    } else {
      skipSecretPin(user);
    }
    saveUsername(user);
    if (!pick) {
      navigation.replace('Focus'); // Schwerpunkt wählen (17.11.) – nur wer direkt „anmelden“ getippt hat
      return;
    }
    applyFocus(pick);
    if (pick === 'home' && !pairWaiting()) {
      setStep('homeThings');
      return;
    }
    toApp();
  };
  const toApp = () =>
    navigation.reset({index: homeOnly ? 1 : 0, routes: homeOnly ? [{name: 'Chats', params: {tab: true}}, {name: 'Home', params: {tab: true}}] : [{name: 'Chats', params: {tab: true}}]} as never);

  const createAccount = async (finalPin: string | null) => {
    setRegistering(true);
    setBusy(true);
    setFormError('');
    setPinMessage(t('Konto wird angelegt …'));
    const r = await registerAccount({
      username,
      password,
      recoveryPhrase: words.join(' ').toLowerCase(),
    });
    setRegistering(false);
    setBusy(false);
    if (r.ok) {
      setTermsSeen(legal.stand); // hat den Bedingungen gerade zugestimmt → kein Hinweis „geändert“
      afterAccount(r.data.token, r.data.username, finalPin);
      return;
    }
    if (r.error === 'signup_closed') {
      // eigener Server mit „Neue Konten erlauben: aus“ (30.11.)
      setFirstPin(null);
      setPinMessage('');
      setStep('account');
      setFormError(t('Auf diesem Server können keine neuen Konten angelegt werden. Frag den Besitzer des Servers.'));
      return;
    }
    if (r.error === 'name_taken') {
      // jemand war schneller – zurueck zu Schritt 1
      setFirstPin(null);
      setPinMessage('');
      setNameCheck({name: username, result: 'taken'});
      setStep('account');
      return;
    }
    if (!finalPin) {
      setFormError(r.error === 'offline' ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.') : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'));
      return;
    }
    // Server nicht erreichbar o.ae.: PIN bleibt gemerkt, nochmal bestaetigen = nochmal versuchen
    setPinMessage(
      r.error === t('offline')
        ? t('Server nicht erreichbar.\nGib die PIN nochmal ein, um es erneut zu versuchen.')
        : t('Da ist etwas schiefgegangen.\nGib die PIN nochmal ein, um es erneut zu versuchen.'),
    );
  };

  // ---------- Anmelden / Passwort vergessen ----------
  const loginNameOk = /^[A-Za-z0-9_.]{3,20}$/.test(loginName.trim());
  const phraseWords = phrase.trim() ? phrase.trim().split(/\s+/).length : 0;
  const loginOk = loginNameOk && loginPw.length > 0 && !busy;
  const forgotOk = loginNameOk && phraseWords === 12 && newPw.length >= 8 && newPw === newPw2 && !busy;

  const doLogin = async () => {
    setBusy(true);
    setFormError('');
    const r = await login(loginName.trim(), loginPw);
    setBusy(false);
    if (r.ok && homeOnly) {
      afterAccount(r.data.token, r.data.username, null); // „Nur Zuhause“: PIN erst beim ersten Öffnen des Geheimen Bereichs
      return;
    }
    if (r.ok) {
      setPendingLogin(r.data);
      setMode('login');
      setStep('pin');
      return;
    }
    setFormError(loginErrorText(r.error));
  };

  const doRecover = async () => {
    setBusy(true);
    setFormError('');
    const r = await recoverAccount(loginName.trim(), phrase, newPw);
    setBusy(false);
    if (r.ok) {
      setPendingLogin(r.data);
      setMode('login');
      setStep('pin');
      return;
    }
    setFormError(loginErrorText(r.error));
  };

  const finishLogin = (finalPin: string) => {
    if (!pendingLogin) {
      return;
    }
    afterAccount(pendingLogin.token, pendingLogin.username, finalPin);
  };

  // ---------- PIN-Eingabe ----------
  const onPinKey = (key: string) => {
    if (key === 'back') {
      setPin(p => p.slice(0, -1));
      return;
    }
    if (pin.length >= 4 || registering) return;
    const next = pin + key;
    setPin(next);
    if (next.length < 4) return;
    setTimeout(() => {
      setPin('');
      if (firstPin === null) {
        if (isWeakPin(next)) {
          setPinMessage(t('Diese PIN ist zu leicht zu erraten.\nBitte wähle eine andere.'));
          return;
        }
        setFirstPin(next);
        setPinMessage('');
      } else if (next === firstPin) {
        if (mode === 'login') {
          finishLogin(next);
        } else {
          createAccount(next);
        }
      } else {
        setFirstPin(null);
        setPinMessage(t('Die PINs stimmen nicht überein.\nBitte nochmal neu festlegen.'));
      }
    }, 150);
  };

  const next = () => {
    if (helpOnly) {
      navigation.goBack();
      return;
    }
    if (step === 'login') {
      doLogin();
      return;
    }
    if (step === 'forgot') {
      doRecover();
      return;
    }
    if (step === 'purpose') setStep('account');
    else if (step === 'account') {
      if (!accountOk) {
        setShowMissing(true);
        if (nameOk && pwOk && pwMatch) {
          scrollRef.current?.scrollToEnd({animated: true});
        } else {
          scrollRef.current?.scrollTo({y: 0, animated: true});
        }
        return;
      }
      setShowMissing(false);
      setStep('recovery');
    }
    else if (step === 'recovery') {
      if (homeOnly) {
        createAccount(null);
      } else {
        setStep('buttons');
      }
    }
    else if (step === 'buttons') setStep('pin');
  };

  const nextEnabled =
    step === 'account'
      ? true
      : step === 'recovery'
        ? wroteDown && !busy
        : step === 'purpose'
          ? !!pick
        : step === 'login'
          ? loginOk
          : step === 'forgot'
            ? forgotOk
            : true;
  const lila = step === 'pin';
  const nextLabel =
    helpOnly && step === 'buttons'
      ? t('Fertig')
      : step === 'login'
        ? busy
          ? t('Melde an …')
          : t('Anmelden')
        : step === 'forgot'
          ? busy
            ? t('Einen Moment …')
            : t('Passwort neu setzen')
          : busy && step === 'recovery'
            ? t('Konto wird angelegt …')
            : t('Weiter');
  const showBackLink = helpOnly || (step !== 'pin' && step !== 'purpose');

  // ---------- Kopf: Fortschritt + Schrittangabe ----------
  const header = (
    <>
      {!helpOnly && mode === 'register' && step !== 'login' && step !== 'forgot' && step !== 'purpose' && step !== 'homeThings' && (
        <View style={styles.prog}>
          {(homeOnly ? [1, 2] : [1, 2, 3]).map(n => (
            <View
              key={n}
              style={[
                styles.progBar,
                n <= (homeOnly && step === 'recovery' ? 2 : STEP_NUMBER[step]) && {backgroundColor: lila ? colors.secretAccent : colors.neonGreen},
              ]}
            />
          ))}
        </View>
      )}
    </>
  );
  const stepLabel = (center = false) => (
    <Text style={[styles.step, center && styles.center]}>
      {helpOnly
        ? 'HILFE'
        : step === 'login' || step === 'forgot'
          ? 'ANMELDEN'
          : mode === 'login'
            ? t('FAST GESCHAFFT')
            : homeOnly
              ? t('SCHRITT {n} VON 2', {n: step === 'recovery' ? 2 : 1})
              : t('SCHRITT {n} VON 3', {n: STEP_NUMBER[step]})}
    </Text>
  );

  // ---------- Inhalte ----------
  // Server wählen (30.11.): wer nichts ändert, merkt nichts davon
  const serverBox = (
    <Pressable
      style={({pressed}) => [styles.serverBox, pressed && {opacity: 0.7}]}
      onPress={() => {
        setServerPick(null);
        setServerAsking(false);
        setServerFromLink(false);
        setServerOpen(serverChoice());
      }}
      hitSlop={6}>
      <Text style={styles.serverText} numberOfLines={1}>
        {t('Server')}: <Text style={styles.serverName}>{serverLabel()}</Text>
      </Text>
      <Text style={styles.serverLink}>{t('ändern')} ›</Text>
    </Pressable>
  );
  const serverModal = (
    <Modal visible={serverOpen !== false} transparent animationType="slide" onRequestClose={() => setServerOpen(false)}>
      <Pressable style={styles.sheetDim} onPress={() => setServerOpen(false)} />
      <KeyboardAvoidingView behavior="padding" style={styles.sheetWrap} pointerEvents="box-none">
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {serverAsking ? null : <Text style={styles.sheetTitle}>{t('Welcher Server?')}</Text>}
            {serverOpen !== false ? <ServerPicker key={serverOpen ? serverOpen.u + (serverOpen.fp ?? '') : '-'} initial={serverOpen} onChange={setServerPick} fromLink={serverFromLink} onAsking={setServerAsking} /> : null}
            {serverAsking ? null : (
            <Pressable
              style={({pressed}) => [styles.btn, styles.sheetBtn, !serverPick && styles.btnDim, pressed && !!serverPick && styles.pressed]}
              disabled={!serverPick}
              onPress={useServer}>
              <Text style={styles.btnText}>{serverPick?.main ? t('thalixcrypt.de nutzen') : t('Diesen Server nutzen')}</Text>
            </Pressable>
            )}
            <Pressable onPress={() => setServerOpen(false)} hitSlop={10}>
              <Text style={styles.backLink}>{t('Abbrechen')}</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );

  let content: React.ReactNode = null;

  if (step === 'account') {
    let nameHint: React.ReactNode = null;
    if (username.length > 0 && !nameValid) {
      nameHint = (
        <Text style={styles.hint}>{t('3–20 Zeichen: Buchstaben (ohne Umlaute), Zahlen, _ und . – keine Leerzeichen')}</Text>
      );
    }
    if (nameOffline) {
      nameHint = (
        <Text style={[styles.hint, {color: colors.warning}]}>{t('Der thalixcrypt-Server ist gerade nicht erreichbar – ohne ihn kann kein Konto angelegt werden.')}</Text>
      );
    }
    content = (
      <>
        <View style={styles.logo}>
          <View style={styles.logoDot} />
          <Text style={styles.logoText}>thalixcrypt</Text>
          <Text style={styles.logoSlogan}> – {t(SLOGAN)}</Text>
        </View>
        {stepLabel()}
        <Text style={styles.title}>{t('Willkommen bei thalixcrypt')}</Text>
        <Text style={styles.intro}>{t('Hier brauchst du keine Telefonnummer und keinen echten Namen. Du wählst nur einen Usernamen – mehr sehen andere nicht von dir.')}</Text>

        <Text style={styles.label}>Username</Text>
        <View
          style={[
            styles.input,
            nameOk && {borderColor: colors.neonGreen + '66'},
            nameTaken && {borderColor: colors.dangerBright + '88'},
          ]}>
          <TextInput
            style={styles.inputText}
            value={username}
            onChangeText={setUsername}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => pw1Ref.current?.focus()}
            placeholder={t('dein_username')}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            maxLength={20}
          />
          {nameOk && (
            <View style={styles.statusRow}>
              <CheckIcon size={12} color={colors.neonGreen} strokeWidth={3.5} />
              <Text style={[styles.statusText, {color: colors.neonGreen}]}>{t('frei')}</Text>
            </View>
          )}
          {nameTaken && <Text style={[styles.statusText, {color: colors.dangerBright}]}>{t('✗ vergeben')}</Text>}
          {nameChecking && <Text style={[styles.statusText, {color: colors.textMuted}]}>{t('prüfe …')}</Text>}
          {nameOffline && <Text style={[styles.statusText, {color: colors.warning}]}>{t('offline')}</Text>}
        </View>
        {nameHint}

        <Text style={styles.label} onLayout={e => (pwY.current = e.nativeEvent.layout.y)}>{t('Passwort')}</Text>
        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            ref={pw1Ref}
            value={password}
            onChangeText={setPassword}
            onFocus={() => showField(pwY.current)}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => pw2Ref.current?.focus()}
            key={showPw ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            placeholder={t('mindestens 8 Zeichen')}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(s => !s)} />
        </View>
        {password.length > 0 && !pwOk && (
          <Text style={styles.hintRed}>{t('Noch {n} Zeichen', {n: 8 - password.length})}</Text>
        )}

        <Text style={styles.label}>{t('Passwort wiederholen')}</Text>
        <View style={[styles.input, password2.length > 0 && !pwMatch && {borderColor: colors.dangerBright + '88'}]}>
          <TextInput
            style={styles.inputText}
            ref={pw2Ref}
            value={password2}
            onChangeText={setPassword2}
            onFocus={() => showField(pwY.current)}
            returnKeyType="done"
            key={showPw ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(s => !s)} />
        </View>
        {password2.length > 0 && !pwMatch && <Text style={styles.hintRed}>{t('Die Passwörter sind nicht gleich.')}</Text>}

        <View style={styles.info}>
          <View style={styles.infoIcon}>
            <ShieldIcon size={18} color={colors.neonGreen} />
          </View>
          <Text style={styles.infoText}>
            <Text style={styles.infoBold}>{t('Warum anonym?')} </Text>
            {t('Wir kennen weder deine Nummer noch deine E-Mail-Adresse noch dein Adressbuch. Nur Username und Passwort – plus 12 Wörter, falls du dein Passwort einmal vergisst.')}
          </Text>
        </View>

        <Pressable style={[styles.checkRow, showMissing && nameOk && pwOk && pwMatch && !ageOk && styles.checkRowMissing]} onPress={() => setAgeOk(v => !v)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{checked: ageOk}}>
          <View style={[styles.checkBox, ageOk && styles.checkBoxOn]}>
            {ageOk && <CheckIcon size={13} color={INK} strokeWidth={3.5} />}
          </View>
          <Text style={[styles.checkText, styles.flex]}>{t('Ich bin mindestens 16 Jahre alt – oder meine Eltern sind einverstanden.')}</Text>
        </Pressable>

        <Pressable
          style={({pressed}) => [styles.haveAccount, pressed && {opacity: 0.6}]}
          onPress={() => navigation.navigate('Legal', {kind: 'nutzung'})}
          hitSlop={8}>
          <Text style={styles.haveAccountText}>
            {t('Mit dem Anlegen eines Kontos akzeptierst du die')} <Text style={styles.haveAccountLink}>{t('Nutzungsbedingungen')}</Text>.{'\n'}
            <Text style={styles.haveAccountLink}>{t('Datenschutz')}</Text> · <Text style={styles.haveAccountLink}>{t('Impressum')}</Text>
          </Text>
        </Pressable>

        <Pressable
          style={({pressed}) => [styles.haveAccount, pressed && {opacity: 0.6}]}
          onPress={() => {
            setFormError('');
            setStep('login');
          }}
          hitSlop={8}>
          <Text style={styles.haveAccountText}>
            {t('Ich habe schon ein Konto –')} <Text style={styles.haveAccountLink}>{t('anmelden')}</Text>
          </Text>
        </Pressable>
        {serverBox}
      </>
    );
  }

  if (step === 'forgot') {
    content = (
      <>
        {stepLabel()}
        <Text style={styles.title}>{t('Passwort vergessen?')}</Text>
        <Text style={styles.intro}>{t('Gib deinen Usernamen und die 12 Wörter deines Rettungsschlüssels ein. Dann kannst du ein neues Passwort festlegen.')}</Text>

        <Text style={styles.label}>Username</Text>
        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            value={loginName}
            onChangeText={setLoginName}
            placeholder={t('dein_username')}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            maxLength={20}
          />
        </View>

        <Text style={styles.label}>
          {t('Deine 12 Wörter')} <Text style={styles.labelSoft}>({phraseWords} von 12)</Text>
        </Text>
        <View style={[styles.input, styles.inputMulti]}>
          <TextInput
            style={[styles.inputText, styles.inputTextMulti]}
            value={phrase}
            onChangeText={setPhrase}
            placeholder={t('z.B. anker wolke kerze …')}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            multiline
          />
        </View>

        <Text style={styles.label}>{t('Neues Passwort')}</Text>
        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            value={newPw}
            onChangeText={setNewPw}
            key={showPw ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            placeholder={t('mindestens 8 Zeichen')}
            placeholderTextColor="#5d615a"
            autoCapitalize="none"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(s => !s)} />
        </View>
        <Text style={styles.label}>{t('Neues Passwort wiederholen')}</Text>
        <View style={[styles.input, newPw2.length > 0 && newPw !== newPw2 && {borderColor: colors.dangerBright + '88'}]}>
          <TextInput
            style={styles.inputText}
            value={newPw2}
            onChangeText={setNewPw2}
            key={showPw ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            autoCapitalize="none"
            placeholderTextColor="#5d615a"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(s => !s)} />
        </View>

        {formError ? <Text style={styles.formError}>{formError}</Text> : null}

        <View style={styles.info}>
          <View style={styles.infoIcon}>
            <ShieldIcon size={18} color={colors.neonGreen} />
          </View>
          <Text style={styles.infoText}>{t('Keine 12 Wörter? Melde dich mit deinem Passwort an und lege sie im Profil unter „Rettungsschlüssel erstellen“ fest.')}</Text>
        </View>
      </>
    );
  }

  if (step === 'recovery') {
    content = (
      <>
        {stepLabel()}
        <Text style={styles.title}>{t('Dein Rettungsschlüssel')}</Text>
        <Text style={styles.intro}>{t('Schreib dir diese 12 Wörter auf Papier auf. Nur damit kommst du wieder in dein Konto, wenn du dein Passwort vergisst.')}</Text>
        <View style={styles.words}>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <View key={i} style={styles.wordRow}>
              {[i, i + 6].map(j => (
                <View key={j} style={styles.word}>
                  <Text style={styles.wordNo}>{j + 1}</Text>
                  <Text style={styles.wordText}>{words[j]}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        <View style={[styles.info, styles.infoWarn]}>
          <View style={styles.infoIcon}>
            <WarningIcon size={18} color={colors.dangerBright} />
          </View>
          <Text style={styles.infoText}>
            <Text style={[styles.infoBold, {color: colors.dangerBright}]}>{t('Wir können dir dann nicht helfen.')} </Text>
            {t('Das ist der Preis für echte Anonymität. Kein Foto davon machen – lieber auf Papier.')}
          </Text>
        </View>
        <Pressable style={styles.checkRow} onPress={() => setWroteDown(v => !v)} hitSlop={8}>
          <View style={[styles.checkBox, wroteDown && styles.checkBoxOn]}>
            {wroteDown && <CheckIcon size={13} color={INK} strokeWidth={3.5} />}
          </View>
          <Text style={styles.checkText}>{t('Ich habe die Wörter aufgeschrieben')}</Text>
        </Pressable>
        {formError ? <Text style={styles.formError}>{formError}</Text> : null}
      </>
    );
  }

  if (step === 'buttons') {
    // 0.72 (User 21.10., Entwurf docs/entwuerfe/control-center-schlank-2.png): statt 6 Einträgen + Kasten nur das Nötigste
    content = (
      <>
        {stepLabel()}
        <Text style={styles.title}>{t('Vier Dinge, die du kennen solltest')}</Text>
        <Text style={styles.lead}>{t('Nur du und dein Gegenüber könnt eure Nachrichten lesen – auch sonst keiner.')}</Text>

        <View style={styles.leg3}>
          <View style={[styles.kb3, {backgroundColor: colors.neonGreen}]}>
            <PlusIcon size={30} color={INK} strokeWidth={2.6} />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Freunde finden')}</Text>
            <Text style={styles.legText3}>{t('Mit + schickst du eine Einladung – per WhatsApp, SMS oder QR-Code.')}</Text>
          </View>
        </View>

        <View style={styles.leg3}>
          <View style={[styles.kb3, styles.kbDark]}>
            <LockOutlineIcon size={28} color={colors.neonGreen} />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Geheimer Bereich')}</Text>
            <Text style={styles.legText3}>{t('Ganz oben in der Chatliste: Chats, die nur mit deiner PIN aufgehen.')}</Text>
          </View>
        </View>

        {/* SOS-Notruf (26.10.) */}
        <View style={styles.leg3}>
          <View style={[styles.kb3, {backgroundColor: SOS_ORANGE}]}>
            <Text style={styles.sosLabel}>SOS</Text>
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Notruf')}</Text>
            <Text style={styles.legText3}>{t('2 Sekunden festhalten: deine Notfall-Kontakte bekommen eine Meldung mit deinem Standort.')}</Text>
          </View>
        </View>

        <View style={styles.leg3}>
          <View style={[styles.kb3, {backgroundColor: colors.danger}]}>
            <SkullIcon size={40} />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Alles löschen')}</Text>
            <Text style={styles.legText3}>{t('Löscht alle Nachrichten für immer. 4× tippen, dann nach unten ziehen.')}</Text>
          </View>
        </View>

        <Text style={styles.later}>
          {t('Alles Weitere erklärt die App, wenn du es zum ersten Mal brauchst. Jederzeit nachlesen: Menü oben neben dem Namen → Hilfe.')}
        </Text>
      </>
    );
  }

  if (step === 'homeThings') {
    // Entwurf docs/entwuerfe/zuhause-konto.png Bild 2: keine PIN, keine Messenger-Erklärung
    content = (
      <>
        <Text style={styles.title}>{t('Drei Dinge zu deinem Zuhause')}</Text>
        <Text style={styles.lead}>{t('Nur du und deine Familie sehen, was dein Haus meldet – sonst keiner, auch wir nicht.')}</Text>
        <View style={styles.leg3}>
          <View style={[styles.kb3, {backgroundColor: colors.danger}]}>
            <WarningIcon size={28} color="#fff" />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Alarm')}</Text>
            <Text style={styles.legText3}>{t('Geht eine Tür auf, während die Alarmanlage an ist, klingelt dein Handy laut.')}</Text>
          </View>
        </View>
        <View style={styles.leg3}>
          <View style={[styles.kb3, {backgroundColor: colors.neonGreen}]}>
            <HouseIcon size={28} color={INK} />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Von überall')}</Text>
            <Text style={styles.legText3}>{t('Licht, Radio, Fernseher – auch unterwegs, ohne Portfreigabe.')}</Text>
          </View>
        </View>
        <View style={styles.leg3}>
          <View style={[styles.kb3, styles.kbDark]}>
            <ChatBubbleIcon size={26} color={colors.neonGreen} />
          </View>
          <View style={styles.legBody}>
            <Text style={styles.legTitle3}>{t('Familie')}</Text>
            <Text style={styles.legText3}>{t('Lade sie ein – jeder entscheidet, welche Meldungen er bekommt.')}</Text>
          </View>
        </View>
        <Text style={styles.later}>{t('Totenkopf, Notruf, Notizen und Tresor kannst du jederzeit unter Einstellungen einschalten.')}</Text>
      </>
    );
  }

  // ---------- Startseite: Vorspann + „Wofür?“ (18.11.) ----------
  if (step === 'purpose' && !helpOnly) {
    const orbit = Math.min(winW * 0.72, 300);
    const introOut = intro.interpolate({inputRange: [0, 0.5], outputRange: [1, 0], extrapolate: 'clamp'});
    const formIn = intro.interpolate({inputRange: [0.35, 1], outputRange: [0, 1], extrapolate: 'clamp'});
    const formRise = intro.interpolate({inputRange: [0, 1], outputRange: [24, 0]});
    const icon = (v: Focus, on: boolean) => {
      const c = on ? INK : colors.neonGreen;
      return v === 'home' ? <HouseIcon size={22} color={c} /> : v === 'chat' ? <ChatBubbleIcon size={22} color={c} /> : <Text style={[styles.purposeStar, {color: c}]}>✦</Text>;
    };
    return (
      <View style={[styles.container, {paddingTop: insets.top + 14}]}>
        <ThemeBg />
        <Animated.View style={[styles.flex, {opacity: formIn, transform: [{translateY: formRise}]}]} pointerEvents={introDone ? 'auto' : 'none'}>
          <ScrollView style={styles.flex} contentContainerStyle={[styles.scroll, {paddingTop: 30}]} showsVerticalScrollIndicator={false}>
            <View style={styles.logo}>
              <View style={styles.logoDot} />
              <Text style={styles.logoText}>thalixcrypt</Text>
              <Text style={styles.logoSlogan}> – {t(SLOGAN)}</Text>
            </View>
            <Text style={styles.title}>{t('Wofür willst du thalixcrypt nutzen?')}</Text>
            <Text style={styles.intro}>{t('Du kannst das jederzeit in den Einstellungen ändern.')}</Text>
            <View style={{height: 10}} />
            {FOCUS_OPTIONS.map(o => {
              const on = o.v === pick;
              return (
                <Pressable key={o.v} onPress={() => setPick(o.v)} style={({pressed}) => [styles.purpose, on && styles.purposeOn, pressed && {opacity: 0.85}]}>
                  <View style={[styles.purposeIc, on && styles.purposeIcOn]}>{icon(o.v, on)}</View>
                  <View style={styles.flex}>
                    <Text style={styles.purposeTitle}>{o.label()}</Text>
                    <Text style={styles.purposeSub}>{o.sub()}</Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={[styles.side, {paddingBottom: insets.bottom + 14}]}>
            <Pressable style={({pressed}) => [styles.btn, !pick && styles.btnDim, pressed && !!pick && styles.pressed]} disabled={!pick} onPress={next}>
              <Text style={styles.btnText}>{t('Weiter')}</Text>
            </Pressable>
            <Pressable
              style={({pressed}) => [styles.haveAccount, pressed && {opacity: 0.6}]}
              onPress={() => {
                setFormError('');
                setStep('login');
              }}
              hitSlop={10}>
              <Text style={styles.haveAccountText}>
                {t('Ich habe schon ein Konto –')} <Text style={styles.haveAccountLink}>{t('anmelden')}</Text>
              </Text>
            </Pressable>
            {serverBox}
          </View>
        </Animated.View>
        {/* Vorspann: Orbit-Schlüssel + Name, blendet aus */}
        {!introDone ? (
          <Animated.View style={[StyleSheet.absoluteFill, styles.introLayer, {opacity: introOut}]} pointerEvents="none">
            <OrbitKey size={orbit} />
            <Text style={[styles.welcomeName, {marginTop: 18}]}>thalixcrypt</Text>
            <Text style={styles.welcomeSlogan}>{t(SLOGAN)}</Text>
          </Animated.View>
        ) : null}
        {serverModal}
      </View>
    );
  }

  if (step === 'pin') {
    const confirming = firstPin !== null;
    content = (
      <>
        {stepLabel(true)}
        <View style={styles.tile}>
          <LockIcon size={44} color={colors.onNeon} holeColor={colors.secretAccent} />
        </View>
        <Text style={[styles.title, styles.center, styles.pinTitle]}>
          {confirming ? t('PIN zur Sicherheit\nnochmal eingeben') : t('PIN für deinen\nGeheimen Bereich')}
        </Text>
        <Text style={[styles.intro, styles.center, styles.pinIntro]}>
          {confirming
            ? t('Gib dieselben 4 Ziffern noch einmal ein.')
            : t('Wähle 4 Ziffern. Nimm nicht dein Geburtsdatum oder 1234.')}
        </Text>
        <View style={styles.pins}>
          {[0, 1, 2, 3].map(i => (
            <View key={i} style={[styles.pinBox, i < pin.length && styles.pinBoxOn]}>
              {i < pin.length && <View style={styles.pinDot} />}
            </View>
          ))}
        </View>
        <Text style={styles.pinNote}>
          {pinMessage ||
            t('⚠ 3× falsch = Geheimer Bereich wird gelöscht.\nAuch eine vergessene PIN lässt sich nicht retten.')}
        </Text>
        <View style={styles.pad}>
          {[
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
            ['', '0', 'back'],
          ].map((row, r) => (
            <View key={r} style={styles.padRow}>
              {row.map((k, i) =>
                k === '' ? (
                  <View key={i} style={styles.padKeyEmpty} />
                ) : k === 'back' ? (
                  <Pressable key={i} style={styles.padKeyEmpty} onPress={() => onPinKey('back')} accessibilityLabel={t('Löschen')}>
                    <BackspaceIcon size={26} color={colors.textPrimary} />
                  </Pressable>
                ) : (
                  <Pressable
                    key={i}
                    style={({pressed}) => [styles.padKey, pressed && {backgroundColor: colors.secretAccentDark}]}
                    onPress={() => onPinKey(k)}>
                    <Text style={styles.padText}>{k}</Text>
                  </Pressable>
                ),
              )}
            </View>
          ))}
        </View>
      </>
    );
  }

  // ---------- Startseite: Vorspann + Anmelden (31.10.) ----------
  if (step === 'login' && !helpOnly) {
    const orbit = Math.min(winW * 0.72, 300);
    const lift = intro.interpolate({inputRange: [0, 1], outputRange: [110, 0]});
    const shrink = intro.interpolate({inputRange: [0, 1], outputRange: [1, 0.78]});
    const brandOut = intro.interpolate({inputRange: [0, 0.45], outputRange: [1, 0], extrapolate: 'clamp'});
    const formIn = intro.interpolate({inputRange: [0.35, 1], outputRange: [0, 1], extrapolate: 'clamp'});
    const formRise = intro.interpolate({inputRange: [0, 1], outputRange: [24, 0]});
    return (
      <KeyboardAvoidingView style={[styles.container, {paddingTop: insets.top}]} behavior="padding">
        <ThemeBg />
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.welcome, {paddingBottom: insets.bottom + 20}]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Animated.View style={{alignItems: 'center', transform: [{translateY: lift}]}}>
            <Animated.View style={{transform: [{scale: shrink}], marginVertical: -orbit * 0.11}}>
              <OrbitKey size={orbit} />
            </Animated.View>
            <Animated.View style={[styles.welcomeBrand, {top: orbit * 0.89 + 18, opacity: brandOut}]} pointerEvents="none">
              <Text style={styles.welcomeName}>thalixcrypt</Text>
              <Text style={styles.welcomeSlogan}>{t(SLOGAN)}</Text>
            </Animated.View>
          </Animated.View>

          <Animated.View
            style={[styles.welcomeForm, {opacity: formIn, transform: [{translateY: formRise}]}]}
            pointerEvents={introDone ? 'auto' : 'none'}>
            <Text style={styles.welcomeLabel}>USERNAME</Text>
            <View style={styles.input}>
              <TextInput
                style={styles.inputText}
                value={loginName}
                onChangeText={setLoginName}
                placeholder={t('dein_username')}
                placeholderTextColor="#5d615a"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                importantForAutofill="no"
                maxLength={20}
              />
            </View>
            <Text style={styles.welcomeLabel}>{t('PASSWORT')}</Text>
            <View style={styles.input}>
              <TextInput
                style={styles.inputText}
                value={loginPw}
                onChangeText={setLoginPw}
                key={showPw ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
                secureTextEntry={showPw ? undefined : true}
                keyboardType={showPw ? 'visible-password' : 'default'}
                autoCorrect={false}
                autoCapitalize="none"
                placeholderTextColor="#5d615a"
                returnKeyType="go"
                onSubmitEditing={() => loginOk && doLogin()}
              />
              <EyeButton shown={showPw} onPress={() => setShowPw(s => !s)} />
            </View>

            {formError ? <Text style={styles.formError}>{formError}</Text> : null}

            <Pressable
              style={({pressed}) => [styles.btn, styles.welcomeBtn, !loginOk && styles.btnDim, pressed && loginOk && styles.pressed]}
              disabled={!loginOk}
              onPress={doLogin}>
              <Text style={styles.btnText}>{busy ? t('Melde an …') : t('Anmelden')}</Text>
            </Pressable>

            {/* „Passwort vergessen?“ erst nach einer fehlgeschlagenen Anmeldung (User 31.10.) */}
            {formError ? (
              <Pressable
                style={({pressed}) => [styles.haveAccount, pressed && {opacity: 0.6}]}
                onPress={() => {
                  setFormError('');
                  setStep('forgot');
                }}
                hitSlop={8}>
                <Text style={styles.haveAccountLink}>{t('Passwort vergessen?')}</Text>
              </Pressable>
            ) : null}

            <Pressable
              style={({pressed}) => [styles.haveAccount, pressed && {opacity: 0.6}]}
              onPress={() => {
                setFormError('');
                setStep(pick ? 'account' : 'purpose');
              }}
              hitSlop={10}>
              <Text style={styles.haveAccountText}>
                {t('Neu hier?')} <Text style={styles.haveAccountLink}>{t('Registrieren')}</Text>
              </Text>
            </Pressable>
            {serverBox}
          </Animated.View>
        </ScrollView>
        {serverModal}
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, {paddingTop: insets.top + 14}]}
      behavior="padding" // auch Android: wegen Edge-to-Edge schiebt Android selbst nichts mehr hoch (11.10.)
      >
      <ThemeBg />
      <View style={styles.side}>{header}</View>
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {content}
      </ScrollView>

      <View style={[styles.side, {paddingBottom: insets.bottom + 14}]}>
        {step === 'homeThings' ? (
          <>
            <Pressable
              style={({pressed}) => [styles.btn, pressed && styles.pressed]}
              onPress={() => {
                Linking.openURL(homeSetupUrl(true)).catch(() => {});
                toApp();
              }}>
              <Text style={styles.btnText}>{t('Zuhause jetzt verbinden')}</Text>
            </Pressable>
            <Pressable onPress={toApp} hitSlop={10}>
              <Text style={styles.backLink}>{t('Erst mal umsehen')}</Text>
            </Pressable>
          </>
        ) : step === 'pin' ? (
          <Text style={styles.backLink}>
            {firstPin === null ? t('Danach PIN zur Sicherheit nochmal eingeben') : ' '}
          </Text>
        ) : (
          <>
            {step === 'account' && showMissing && !!accountMissing && <Text style={styles.missing}>{accountMissing}</Text>}
            <Pressable
              style={({pressed}) => [styles.btn, !nextEnabled && styles.btnDim, pressed && nextEnabled && styles.pressed]}
              disabled={!nextEnabled}
              onPress={next}>
              <Text style={styles.btnText}>{nextLabel}</Text>
            </Pressable>
            {showBackLink && !(kbOpen && step === 'account') && (
              <Pressable onPress={goBack} hitSlop={10}>
                <Text style={styles.backLink}>{t('Zurück')}</Text>
              </Pressable>
            )}
          </>
        )}
      </View>
      {serverModal}
    </KeyboardAvoidingView>
  );
}

const KEY = 58;

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  side: {paddingHorizontal: 22},
  scroll: {paddingHorizontal: 22, paddingBottom: 16},
  center: {textAlign: 'center'},
  pressed: {opacity: 0.85, transform: [{scale: 0.98}]},

  prog: {flexDirection: 'row', gap: 6, marginBottom: 22},
  progBar: {flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.line},
  step: {fontFamily: monoFont, fontSize: 11, color: colors.textMuted, letterSpacing: 1.5, marginBottom: 8},
  title: {color: colors.textPrimary, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, lineHeight: 32},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 9},
  introStrong: {color: colors.textPrimary, fontWeight: '700'},

  welcome: {flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26},
  welcomeBrand: {position: 'absolute', left: -60, right: -60, alignItems: 'center'},
  welcomeName: {color: colors.textPrimary, fontSize: 34, fontWeight: '900', letterSpacing: -1.2},
  welcomeSlogan: {color: colors.neonGreen, fontSize: 17, fontWeight: '600', marginTop: 6},
  welcomeForm: {marginTop: 26},
  welcomeLabel: {fontFamily: monoFont, color: colors.textMuted, fontSize: 11.5, letterSpacing: 1.3, marginTop: 14, marginBottom: 7, marginLeft: 4},
  welcomeBtn: {marginTop: 22},
  logo: {flexDirection: 'row', alignItems: 'center', marginBottom: 18},
  logoDot: {width: 9, height: 9, borderRadius: 2, backgroundColor: colors.neonGreen, marginRight: 7},
  logoText: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  logoSlogan: {color: colors.neonGreen, fontSize: 15, fontWeight: '700'},

  label: {color: colors.textSecondary, fontSize: 12.5, marginTop: 14, marginBottom: 6},
  labelSoft: {color: colors.textMuted},
  input: {
    height: 48,
    borderRadius: 13,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  inputText: {flex: 1, color: colors.textPrimary, fontSize: 15, paddingVertical: 0},
  statusRow: {flexDirection: 'row', alignItems: 'center'},
  statusText: {fontSize: 12.5, fontWeight: '700', marginLeft: 4},
  hint: {color: colors.textMuted, fontSize: 12, marginTop: 5},
  hintRed: {color: colors.dangerBright, fontSize: 12, marginTop: 5},

  info: {
    flexDirection: 'row',
    marginTop: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 13,
  },
  infoWarn: {borderColor: colors.dangerBright + '55'},
  infoIcon: {marginRight: 11, marginTop: 1},
  infoText: {flex: 1, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18},
  infoBold: {color: colors.textPrimary, fontWeight: '700'},

  words: {marginTop: 18},
  wordRow: {flexDirection: 'row', gap: 8, marginBottom: 8},
  word: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  wordNo: {fontFamily: monoFont, color: colors.textMuted, fontSize: 11, width: 22},
  wordText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  checkRow: {flexDirection: 'row', alignItems: 'center', marginTop: 16},
  checkRowMissing: {borderWidth: 1.5, borderColor: colors.dangerBright, backgroundColor: colors.dangerBright + '14', borderRadius: 10, padding: 8, marginHorizontal: -9},
  missing: {color: colors.dangerBright, fontSize: 13, textAlign: 'center', marginBottom: 10, lineHeight: 18},
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkBoxOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  checkText: {color: colors.textPrimary, fontSize: 14},

  opt: {
    flexDirection: 'row',
    marginTop: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 13,
  },
  optIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
  },
  optBody: {flex: 1},
  optTitleRow: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap'},
  optTitle: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '700', marginBottom: 4},
  optText: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17},
  tag: {
    fontFamily: monoFont,
    fontSize: 9.5,
    color: colors.neonGreen,
    borderWidth: 1,
    borderColor: colors.neonGreen + '55',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginLeft: 7,
    marginBottom: 4,
  },
  flow: {flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 5},
  flowArrow: {color: colors.textSecondary, fontSize: 11},
  chip: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    backgroundColor: colors.cardAlt,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  chipGreen: {color: colors.neonGreen, backgroundColor: colors.neonGreen + '22'},
  chipRed: {color: colors.dangerBright, backgroundColor: '#E23B3B22'},

  leg: {flexDirection: 'row', alignItems: 'center', marginTop: 14},
  lead: {color: colors.textSecondary, fontSize: 16, lineHeight: 23, marginTop: 10},
  leg3: {flexDirection: 'row', alignItems: 'center', marginTop: 26},
  kb3: {width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center'},
  legTitle3: {color: colors.textPrimary, fontSize: 18, fontWeight: '800'},
  sosLabel: {color: '#111', fontWeight: '900', fontSize: 15, letterSpacing: 0.5},
  legText3: {color: colors.textSecondary, fontSize: 14.5, lineHeight: 20, marginTop: 3},
  later: {color: colors.textMuted, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 36},
  legBody: {flex: 1, marginLeft: 13},
  legTitle: {color: colors.textPrimary, fontSize: 14, fontWeight: '700', marginBottom: 2},
  legText: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17},
  chatsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 32,
    paddingHorizontal: 11,
    borderRadius: 16,
    backgroundColor: colors.neonGreen,
  },
  chatsPillText: {color: INK, fontWeight: '800', fontSize: 12.5, marginLeft: 5},
  kb: {width: 46, height: 46, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  kbBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.neonGreen,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kbBadgeText: {color: INK, fontSize: 10, fontWeight: '800'},
  // dunkle Knöpfe mit grünem Symbol wie in der Chatliste (seit 0.23)
  kbDark: {backgroundColor: DARK_BUTTON.backgroundColor, borderWidth: 1, borderColor: DARK_BUTTON.borderColor},
  kbCount: {color: colors.neonGreen, fontFamily: monoFont, fontWeight: '700', fontSize: 13, letterSpacing: -0.3},
  sec: {
    marginTop: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 13,
  },
  secHead: {flexDirection: 'row', alignItems: 'center', marginBottom: 4},
  secTitle: {color: colors.textPrimary, fontSize: 13.5, fontWeight: '700', marginLeft: 7},
  secItem: {flexDirection: 'row', marginTop: 5},
  secDot: {width: 6, height: 6, borderRadius: 3, backgroundColor: colors.neonGreen, marginTop: 6, marginRight: 9},
  secText: {flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 17},
  haveAccount: {alignSelf: 'center', marginTop: 18, paddingVertical: 4},
  serverBox: {
    marginTop: 30,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(189,252,77,0.55)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
  },
  serverText: {flex: 1, color: '#9a9c93', fontSize: 13.5},
  serverName: {color: '#F2F2EE', fontWeight: '700'},
  serverLink: {color: colors.neonGreen, fontWeight: '700', fontSize: 13.5, marginLeft: 10},
  sheetDim: {...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.6)'},
  sheetWrap: {flex: 1, justifyContent: 'flex-end'},
  sheet: {backgroundColor: '#1a1b16', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingTop: 22, maxHeight: '92%'},
  sheetTitle: {color: '#F2F2EE', fontSize: 22, fontWeight: '800', marginBottom: 4},
  sheetBtn: {marginTop: 18},
  haveAccountText: {color: colors.textSecondary, fontSize: 14},
  haveAccountLink: {color: colors.neonGreen, fontSize: 14, fontWeight: '700'},
  formError: {color: colors.dangerBright, fontSize: 13, lineHeight: 18, marginTop: 12},
  inputMulti: {height: 96, alignItems: 'flex-start', paddingVertical: 10},
  inputTextMulti: {height: '100%', textAlignVertical: 'top'},
  more: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  moreText: {color: colors.neonGreen, fontSize: 13.5, fontWeight: '700'},

  tile: {
    width: 60,
    height: 60,
    borderRadius: 15,
    backgroundColor: colors.secretAccent,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: 4,
  },
  pinTitle: {fontSize: 24, lineHeight: 28, marginTop: 14},
  pinIntro: {minHeight: 40}, // gleich hoch bei 1 oder 2 Zeilen, damit das Tastenfeld nicht springt
  pins: {flexDirection: 'row', justifyContent: 'center', gap: 10, marginTop: 18},
  pinBox: {
    width: 46,
    height: 54,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxOn: {borderWidth: 2, borderColor: colors.secretAccent},
  pinDot: {width: 13, height: 13, borderRadius: 7, backgroundColor: colors.secretAccent},
  pinNote: {color: colors.dangerBright, fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 14, minHeight: 36},
  pad: {alignSelf: 'center', marginTop: 12, width: KEY * 3 + 40 * 2},
  padRow: {flexDirection: 'row', justifyContent: 'space-between', marginBottom: 9},
  padKey: {
    width: KEY,
    height: KEY,
    borderRadius: KEY / 2,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padKeyEmpty: {width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center'},
  padText: {color: colors.textPrimary, fontSize: 23, fontWeight: '500'},

  introLayer: {alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background},
  purpose: {flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surfaceAlt, borderRadius: 18, padding: 14, marginTop: 10, borderWidth: 1.5, borderColor: colors.border},
  purposeOn: {borderColor: colors.neonGreen, backgroundColor: colors.neonGreen + '14'},
  purposeIc: {width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.neonGreen + '22'},
  purposeIcOn: {backgroundColor: colors.neonGreen},
  purposeStar: {fontSize: 22, fontWeight: '900'},
  purposeTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  purposeSub: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginTop: 3},
  btn: {height: 54, borderRadius: 17, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnDim: {opacity: 0.35},
  btnText: {color: INK, fontSize: 16, fontWeight: '800'},
  backLink: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 12},
});
