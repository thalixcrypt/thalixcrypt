// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import HelpPill from '../components/HelpPill';
import {View, Text, StyleSheet, Pressable, TextInput, AppState as RNAppState} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import {BackspaceIcon, LockIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {t} from '../lib/i18n';
import {clearShare} from '../lib/share';
import {bioName, bioAvailable, enableSecretBio, hasSecretBio, unlockSecretBio} from '../lib/secretBio';
import {secretBioAsked, setSecretBioAsked} from '../lib/uiPrefs';
import EyeButton from '../components/EyeButton';
import {hasSecretVault, secretKind, secretMaster, secretUnlocked, unlockWithMaster} from '../state/secretArea';

type Props = NativeStackScreenProps<RootStackParamList, 'Pin'>;

// PIN-Abfrage vor dem Geheimen Bereich (abgestimmter Entwurf vom 29.09.).
// Es gibt keine Ersatz-PIN mehr (0.131) – ohne lesbare PIN bleibt der Geheime Bereich zu.
// Die verbleibenden Versuche merkt sich die App auch beim Verlassen des Bildschirms.
// 17.11.: Die PIN öffnet jetzt den Schlüssel des Geheimen Bereichs (state/secretArea.ts). Art wählbar
// (Entwurf docs/entwuerfe/geheim-pin-art.png): 4 Ziffern, 6 Ziffern oder Passwort (Eingabefeld statt Ziffernfeld).

const MAX_ATTEMPTS = 3;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'cancel', '0', 'back'] as const;

// warten, bis die App nach der Face-ID-Abfrage wieder ganz aktiv ist (+ kurze Pause, höchstens 2 s)
function whenActive(): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        sub.remove();
        clearTimeout(limit);
        setTimeout(resolve, 250);
      }
    };
    const sub = RNAppState.addEventListener('change', s => s === 'active' && finish());
    const limit = setTimeout(finish, 2000);
    if (RNAppState.currentState === 'active') {
      finish();
    }
  });
}

export default function PinScreen({navigation, route}: Props) {
  const forwardText = route.params?.forwardText;
  const forwardPhoto = route.params?.forwardPhoto;
  const forwardPhotos = route.params?.forwardPhotos;
  const forwardQuote = route.params?.forwardQuote;
  const openChatId = route.params?.openChatId;
  const share = route.params?.share; // Teilen an thalixcrypt → geheimer Chat (31.10.)
  const next = route.params?.next; // 'Notes': PIN schützt die Notizen (0.24)
  const insets = useSafeAreaInsets();
  const {checkPin, pinAttemptsLeft, secretChats, resetPinAttempts, username, needsNewPin, setSecretPin} = useAppState();
  // „Nur Zuhause“ (18.11.): in der Einführung keine PIN → hier beim ersten Öffnen festlegen (2× eingeben)
  const [setup, setSetup] = useState(false);
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [setupMsg, setSetupMsg] = useState('');
  useEffect(() => {
    needsNewPin().then(setSetup).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [pin, setPin] = useState('');
  const [wiped, setWiped] = useState(false);
  const kind = setup ? 'pin4' : secretKind();
  const PIN_LENGTH = kind === 'pin6' ? 6 : 4;
  const [checking, setChecking] = useState(false); // Schlüssel wird gerade geprüft (dauert einen Moment)
  const [pw, setPw] = useState('');
  const [pwShown, setPwShown] = useState(false);

  const lastAttempt = pinAttemptsLeft === 1;

  // richtige PIN oder Face ID → weiter wie bisher
  const proceed = () => {
    if (next === 'Notes') {
      navigation.replace('Notes');
    } else if (share) {
      navigation.replace('Share', {share, secret: true});
    } else if (forwardText !== undefined) {
      navigation.replace('Forward', {text: forwardText, secret: true, photo: forwardPhoto, photos: forwardPhotos, quote: forwardQuote}); // weiterleiten in geheime Chats
    } else {
      navigation.replace('SecretArea', {tab: true});
      const target = openChatId ? secretChats.find(c => c.id === openChatId) : undefined;
      if (target) {
        navigation.navigate('Conversation', {chat: target, secret: true}); // direkt in den Chat der Benachrichtigung
      }
    }
  };

  // Face ID / Fingerabdruck (26.10., Tester): eingerichtet → sofort fragen; nicht erkannt → PIN wie bisher
  // 29.10. (Tester, echtes iPhone): Face ID startete, während der PIN-Bildschirm noch hereinglitt, und der Wechsel kam,
  // während die App durch die Face-ID-Abfrage kurz „inaktiv“ war → Geheimer Bereich sichtbar, aber keine Berührung kam
  // an. Jetzt: Face ID erst nach dem Hereingleiten, Wechsel erst, wenn die App wieder ganz aktiv ist.
  const [bio, setBio] = useState(false);
  const busy = useRef(false);
  const tryBio = async () => {
    if (busy.current) {
      return;
    }
    busy.current = true;
    if (await needsNewPin()) {
      busy.current = false;
      return; // noch keine PIN festgelegt → Face ID hat nichts zu öffnen
    }
    const r = await unlockSecretBio(username);
    // alter Merker ohne Schlüssel (bis 0.131) gilt nur, solange es den eigenen Schlüssel noch nicht gibt –
    // danach einmal die PIN, dann wird der Schlüssel für Face ID hinterlegt (17.11.)
    const ok = r === 'legacy' ? !hasSecretVault() : r ? await unlockWithMaster(r) : false;
    busy.current = false;
    if (ok) {
      resetPinAttempts();
      await whenActive();
      proceed();
    }
  };
  useEffect(() => {
    let alive = true;
    let shown = false;
    let has = false;
    const start = () => alive && shown && has && tryBio();
    const sub = navigation.addListener('transitionEnd', () => {
      shown = true;
      start();
    });
    const fallback = setTimeout(() => {
      shown = true;
      start();
    }, 700); // falls transitionEnd ausbleibt
    hasSecretBio(username).then(h => {
      has = h;
      setBio(h);
      start();
    });
    return () => {
      alive = false;
      sub();
      clearTimeout(fallback);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // nach der ersten richtigen PIN einmal anbieten – ERST fragen, DANN weiter (26.10.: Frage + gleichzeitiger
  // Seitenwechsel ließ auf echten iPhones ein unsichtbares Fenster zurück → Geheimer Bereich eingefroren)
  const correctPin = async () => {
    if (bio && secretMaster()) {
      enableSecretBio(username, secretMaster()).catch(() => {}); // Face ID bekommt den (neuen) Schlüssel
    }
    if (bio || secretBioAsked(username) || !(await bioAvailable())) {
      proceed();
      return;
    }
    setSecretBioAsked(username, true);
    // im PIN-Bildschirm selbst (kein zweites Fenster): der PIN-Bildschirm ist auf iOS schon ein eigenes Fenster,
    // ein weiteres ging dort nie auf und blockierte unsichtbar alle Berührungen
    setOffer(true);
  };
  const [offer, setOffer] = useState(false);
  const answerOffer = (yes: boolean) => {
    setOffer(false);
    (yes ? enableSecretBio(username, secretMaster()) : Promise.resolve(false)).catch(() => false).finally(proceed);
  };

  let message = '';
  if (setup) {
    message = setupMsg;
  } else if (wiped) {
    message = t('Zu oft falsch.\nAlle geheimen Nachrichten wurden gelöscht.');
  } else if (pinAttemptsLeft === 1) {
    message = t('Letzter Versuch.\nDanach wird der Geheime Bereich gelöscht.');
  } else if (pinAttemptsLeft < MAX_ATTEMPTS) {
    message = kind === 'pw' ? t('Falsches Passwort · noch {n} Versuche', {n: pinAttemptsLeft}) : t('Falscher PIN · noch {n} Versuche', {n: pinAttemptsLeft});
  }

  const submitNew = async (p: string) => {
    setPin('');
    if (firstPin === null) {
      const d = p.split('').map(Number);
      const weak = d.every(x => x === d[0]) || d.every((x, i) => !i || x === d[i - 1] + 1) || d.every((x, i) => !i || x === d[i - 1] - 1);
      if (weak) {
        setSetupMsg(t('Diese PIN ist zu leicht zu erraten.\nBitte wähle eine andere.'));
        return;
      }
      setFirstPin(p);
      setSetupMsg('');
      return;
    }
    if (p !== firstPin) {
      setFirstPin(null);
      setSetupMsg(t('Die PINs stimmen nicht überein.\nBitte nochmal neu festlegen.'));
      return;
    }
    setChecking(true);
    await setSecretPin(p);
    setChecking(false);
    if (hasSecretVault() && secretUnlocked()) {
      setSetup(false);
      correctPin();
    } else {
      setFirstPin(null);
      setSetupMsg(t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'));
    }
  };

  const submit = async (attempt: string) => {
    if (setup) {
      submitNew(attempt);
      return;
    }
    setChecking(true);
    const result = await checkPin(attempt);
    setChecking(false);
    setPin('');
    setPw('');
    if (result === 'correct') {
      correctPin();
    } else if (result === 'wiped') {
      setWiped(true);
      setTimeout(() => navigation.replace('Chats', {tab: true}), 1800);
    }
  };

  const cancel = () => {
    if (forwardText !== undefined || next || share) {
      if (share) {
        clearShare(); // Teilen abgebrochen → nicht beim nächsten Öffnen wieder anbieten
      }
      navigation.goBack(); // Weiterleiten / Teilen / Notizen abgebrochen → zurück
    } else {
      navigation.replace('Chats', {tab: true});
    }
  };

  const onKeyPress = (key: (typeof KEYS)[number]) => {
    if (wiped || checking) {
      return;
    }
    if (key === 'cancel') {
      cancel();
      return;
    }
    if (key === 'back') {
      setPin(prev => prev.slice(0, -1));
      return;
    }
    if (pin.length >= PIN_LENGTH) {
      return;
    }

    const nextPin = pin + key;
    setPin(nextPin);

    if (nextPin.length === PIN_LENGTH) {
      // kurz stehen lassen, damit man das letzte Kaestchen noch gefuellt sieht
      setTimeout(() => submit(nextPin), 150);
    }
  };

  const renderKey = (key: (typeof KEYS)[number]) => {
    if (key === 'cancel') {
      return (
        <Pressable key={key} style={styles.keyPlain} onPress={() => onKeyPress(key)}>
          <Text style={styles.cancelText} numberOfLines={1}>
            {t('Abbrechen')}
          </Text>
        </Pressable>
      );
    }
    if (key === 'back') {
      return (
        <Pressable
          key={key}
          style={styles.keyPlain}
          accessibilityLabel={t('Löschen')}
          onPress={() => onKeyPress(key)}>
          <BackspaceIcon size={30} color={colors.textPrimary} />
        </Pressable>
      );
    }
    return (
      <Pressable
        key={key}
        style={({pressed}) => [styles.key, pressed && styles.keyPressed]}
        onPress={() => onKeyPress(key)}>
        <Text style={styles.keyText}>{key}</Text>
      </Pressable>
    );
  };

  const pipColor = lastAttempt || wiped ? colors.dangerBright : colors.secretAccent;

  return (
    <View style={[styles.container, {paddingTop: insets.top + 4, paddingBottom: insets.bottom + 28}]}>
      <ThemeBg />
      <SecretBanner />

      <View style={styles.top}>
        <View style={styles.tile}>
          <LockIcon size={47} color={colors.onNeon} holeColor={colors.secretAccent} />
        </View>
        <Text style={styles.title}>{next === 'Notes' ? 'Notizen' : t('Geheimer Bereich')}</Text>
        <Text style={styles.subtitle}>
          {setup
            ? firstPin === null
              ? t('Lege eine PIN für deinen Geheimen Bereich fest')
              : t('PIN zur Sicherheit nochmal eingeben')
            : kind === 'pw'
              ? t('Passwort eingeben')
              : t('PIN eingeben')}
        </Text>
        {next !== 'Notes' && !setup ? <HelpPill guide="geheim" color={colors.secretAccent} style={styles.help} /> : null}

        {kind === 'pw' ? (
          <View style={styles.pwWrap}>
            <View style={styles.pwField}>
              <TextInput
                style={styles.pwInput}
                value={pw}
                onChangeText={setPw}
                secureTextEntry={!pwShown}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                editable={!wiped && !checking}
                returnKeyType="go"
                onSubmitEditing={() => pw && !checking && submit(pw)}
                placeholder={t('Passwort')}
                placeholderTextColor={colors.textSecondary}
              />
              <EyeButton shown={pwShown} onPress={() => setPwShown(v => !v)} />
            </View>
            <Pressable
              style={({pressed}) => [styles.pwBtn, (!pw || checking) && styles.pwBtnOff, pressed && styles.keyPressed]}
              disabled={!pw || checking || wiped}
              onPress={() => submit(pw)}>
              <Text style={styles.pwBtnText}>{checking ? t('Moment …') : t('Öffnen')}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.boxes}>
            {Array.from({length: PIN_LENGTH}).map((_, i) => {
              const filled = i < pin.length;
              return (
                <View key={i} style={[styles.box, PIN_LENGTH > 4 && styles.boxSmall, filled && styles.boxFilled]}>
                  {filled && <View style={styles.boxDot} />}
                </View>
              );
            })}
          </View>
        )}

        {/* verbleibende Versuche */}
        <View style={[styles.pips, setup && {opacity: 0}]}>
          {Array.from({length: MAX_ATTEMPTS}).map((_, i) => (
            <View
              key={i}
              style={[
                styles.pip,
                {backgroundColor: !wiped && i < pinAttemptsLeft ? pipColor : colors.line},
              ]}
            />
          ))}
        </View>

        <View style={styles.messageBox}>
          {message ? (
            <Text style={styles.message}>{message}</Text>
          ) : bio && !wiped ? (
            <Pressable onPress={tryBio} hitSlop={10}>
              <Text style={styles.bioLink}>{t('Mit {bio} öffnen', {bio: bioName()})}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {kind === 'pw' ? (
        <Pressable style={styles.pwCancel} onPress={cancel} hitSlop={10}>
          <Text style={styles.cancelText}>{t('Abbrechen')}</Text>
        </Pressable>
      ) : (
        <View style={styles.keypad}>
          {[0, 1, 2, 3].map(row => (
            <View key={row} style={styles.keyRow}>
              {KEYS.slice(row * 3, row * 3 + 3).map(key => renderKey(key))}
            </View>
          ))}
        </View>
      )}

      {offer ? (
        <View style={styles.offerDim}>
          <View style={[styles.offerSheet, {paddingBottom: insets.bottom + 22}]}>
            <Text style={styles.offerTitle}>{t('Geheimen Bereich mit {bio} öffnen?', {bio: bioName()})}</Text>
            <Text style={styles.offerText}>
              {t('Klappt {bio} nicht, fragt die App wie bisher nach der PIN. Ausschalten kannst du das jederzeit unter Einstellungen.', {bio: bioName()})}
            </Text>
            <Pressable style={({pressed}) => [styles.offerBtn, pressed && styles.keyPressed]} onPress={() => answerOffer(true)}>
              <Text style={styles.offerBtnText}>{t('Ja, {bio} benutzen', {bio: bioName()})}</Text>
            </Pressable>
            <Pressable style={({pressed}) => [styles.offerBtn, styles.offerCancel, pressed && styles.keyPressed]} onPress={() => answerOffer(false)}>
              <Text style={styles.offerBtnText}>{t('Nein, nur PIN')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const KEY = 68;
const COL_GAP = 46;

const styles = StyleSheet.create({
  help: {alignSelf: 'center', marginTop: 10},
  offerDim: {position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end'},
  offerSheet: {backgroundColor: colors.sheet, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 22},
  offerTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  offerText: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 6},
  offerBtn: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 10, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border},
  offerCancel: {backgroundColor: 'transparent'},
  offerBtnText: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  bioLink: {color: colors.secretAccent, fontSize: 16, fontWeight: '700', textAlign: 'center'},
  container: {flex: 1, backgroundColor: colors.background, justifyContent: 'space-between'},
  top: {alignItems: 'center', paddingTop: 34},
  tile: {
    width: 64,
    height: 64,
    borderRadius: 15,
    backgroundColor: colors.secretAccent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileIcon: {width: 40, height: 40},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '900', marginTop: 22},
  subtitle: {color: colors.textSecondary, fontSize: 15, marginTop: 6},
  boxes: {flexDirection: 'row', marginTop: 24},
  box: {
    width: 48,
    height: 56,
    borderRadius: 12,
    marginHorizontal: 6,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSmall: {width: 40, marginHorizontal: 4},
  boxFilled: {borderWidth: 2, borderColor: colors.secretAccent},
  pwWrap: {alignSelf: 'stretch', paddingHorizontal: 28, marginTop: 24},
  pwField: {flexDirection: 'row', alignItems: 'center', height: 54, borderRadius: 14, paddingHorizontal: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1.5, borderColor: colors.secretAccent},
  pwInput: {flex: 1, color: colors.textPrimary, fontSize: 18, paddingVertical: 0},
  pwBtn: {height: 52, borderRadius: 16, marginTop: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.secretAccent},
  pwBtnOff: {opacity: 0.45},
  pwBtnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  pwCancel: {alignSelf: 'center', paddingVertical: 14},
  boxDot: {width: 14, height: 14, borderRadius: 7, backgroundColor: colors.secretAccent},
  pips: {flexDirection: 'row', marginTop: 20},
  pip: {width: 22, height: 5, borderRadius: 3, marginHorizontal: 3},
  messageBox: {height: 48, marginTop: 12, justifyContent: 'flex-start'},
  message: {
    color: colors.dangerBright,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 20,
  },
  keypad: {width: KEY * 3 + COL_GAP * 2, alignSelf: 'center', rowGap: 11},
  keyRow: {flexDirection: 'row', justifyContent: 'space-between'},
  key: {
    width: KEY,
    height: KEY,
    borderRadius: KEY / 2,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {backgroundColor: colors.secretAccentDark},
  keyText: {color: colors.textPrimary, fontSize: 28, fontWeight: '500'},
  keyPlain: {width: KEY, height: KEY, alignItems: 'center', justifyContent: 'center'},
  cancelText: {color: colors.textSecondary, fontSize: 15, width: 96, textAlign: 'center'},
});
