// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator, Platform} from 'react-native';

const IOS = Platform.OS === 'ios'; // iPhone: Face ID statt Fingerabdruck (0.66)
import * as Keychain from 'react-native-keychain';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {BackspaceIcon, FingerprintIcon, KeyIcon, EyeIcon} from '../../components/icons';
import {AreaShell, AreaIntro} from './AreaShell';
import {MIN_VAULT_PASSWORD, passwordStrength} from '../vaultKey';
import {t} from '../../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'VaultLock'>;

// Tresor öffnen (0.43, User-Entwurf docs/entwuerfe/tresor-passwort.png):
//  setup   – noch nie eingerichtet: Tresor-Passwort festlegen (einmalig, bleibt bei Updates gleich)
//  migrate – bis 0.42 gab es eine 6-stellige PIN: einmal alte PIN eingeben → Passwort festlegen (Einträge bleiben)
//  unlock  – Fingerabdruck oder Tresor-Passwort
//  change  – Passwort ändern (aus dem Tresor-Menü)
// Falsche Eingaben löschen NICHTS (der Tresor überlebt auch den Kill-Switch) – nach 5 Fehlversuchen 60 s Pause.
// Fingerabdruck: Android gibt den im Sicherheitschip abgelegten Tresor-Schlüssel nur nach erkanntem Finger heraus.
const BIO = 'cipher.vaultbio';
let fails = 0;
let lockedUntil = 0;

const STRENGTH = ['', 'Zu kurz', 'Mittel', 'Stark', 'Sehr stark'];

export default function VaultLockScreen({navigation, route}: Props) {
  const {notebook} = useAppState();
  const change = route.params?.change === true;
  const next = route.params?.next ?? 'Vault';
  const [step, setStep] = useState<'pin' | 'set' | 'unlock' | 'change'>(
    change ? 'change' : notebook.vaultMode === 'migrate' ? 'pin' : notebook.vaultMode === 'setup' ? 'set' : 'unlock',
  );
  const [pin, setPin] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [old, setOld] = useState('');
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{text: string; bad?: boolean} | null>(null);
  const [busy, setBusy] = useState(false);
  const [bio, setBio] = useState(false);
  const busyPin = useRef(false);

  const enter = () => {
    if (next === 'Backup') {
      navigation.replace('Backup', {ownVault: true});
    } else {
      navigation.replace('Vault', {tab: route.params?.tab});
    }
  };
  const locked = () => {
    if (Date.now() < lockedUntil) {
      setMsg({text: t('Zu viele Fehlversuche – bitte {s} s warten.', {s: Math.ceil((lockedUntil - Date.now()) / 1000)}), bad: true});
      return true;
    }
    return false;
  };
  const failed = (text: string) => {
    fails++;
    if (fails >= 5) {
      lockedUntil = Date.now() + 60000;
      fails = 0;
    }
    setMsg({text, bad: true});
  };

  // Fingerabdruck-Kopie des Schlüssels im Sicherheitschip ablegen (wenn das Handy einen Fingerabdruck kennt)
  const storeBio = async (keyB64: string) => {
    const type = await Keychain.getSupportedBiometryType().catch(() => null);
    if (type) {
      await Keychain.setGenericPassword('vault', keyB64, {
        service: BIO,
        accessControl: Keychain.ACCESS_CONTROL.BIOMETRY_ANY,
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        storage: Keychain.STORAGE_TYPE.AES_GCM,
      }).catch(() => {});
    }
  };

  const tryBio = async () => {
    try {
      const r = await Keychain.getGenericPassword({
        service: BIO,
        authenticationPrompt: {title: t('Passwort-Tresor öffnen'), cancel: t('Passwort eingeben')},
      });
      if (r && notebook.unlockVaultKey(r.password)) {
        fails = 0;
        enter();
      } else if (r) {
        setMsg({text: IOS ? t('Face ID ist veraltet – bitte einmal das Passwort eingeben.') : t('Fingerabdruck ist veraltet – bitte einmal das Passwort eingeben.'), bad: true});
      }
    } catch {
      // abgebrochen oder nicht erkannt → Passwort
    }
  };

  useEffect(() => {
    if (step !== 'unlock') {
      return;
    }
    (async () => {
      const has = await Keychain.hasGenericPassword({service: BIO}).catch(() => false);
      setBio(!!has);
      if (has) {
        tryBio();
      }
    })();
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- alte PIN (nur Umstieg)
  const onDigit = (d: string) => {
    if (busyPin.current || pin.length >= 6 || locked()) {
      return;
    }
    const n = pin + d;
    setPin(n);
    if (n.length < 6) {
      return;
    }
    busyPin.current = true;
    setTimeout(() => {
      busyPin.current = false;
      setPin('');
      if (notebook.checkVaultPin(n)) {
        fails = 0;
        setMsg(null);
        setStep('set');
      } else {
        failed(t('Falsche PIN.'));
      }
    }, 120);
  };

  const strength = passwordStrength(pw);
  const pwOk = pw.length >= MIN_VAULT_PASSWORD && pw === pw2;

  const doSet = async () => {
    if (!pwOk || busy) {
      return;
    }
    setBusy(true);
    const keyB64 = await notebook.createVault(pw);
    await storeBio(keyB64);
    setBusy(false);
    enter();
  };

  const doUnlock = async () => {
    if (!pw || busy || locked()) {
      return;
    }
    setBusy(true);
    const ok = await notebook.unlockVault(pw);
    setBusy(false);
    if (!ok) {
      setPw('');
      failed(t('Falsches Passwort.'));
      return;
    }
    fails = 0;
    // Fingerabdruck-Kopie fehlt oder ist veraltet (z.B. neuer Finger eingerichtet) → jetzt neu ablegen
    const k = notebook.vaultKeyB64();
    if (k) {
      await storeBio(k);
    }
    enter();
  };

  const doChange = async () => {
    if (!old || !pwOk || busy || locked()) {
      return;
    }
    setBusy(true);
    const ok = await notebook.changeVaultPassword(old, pw);
    setBusy(false);
    if (!ok) {
      failed(t('Das bisherige Passwort stimmt nicht.'));
      return;
    }
    fails = 0;
    navigation.goBack();
  };

  const field = (value: string, set: (v: string) => void, placeholder: string, onSubmit?: () => void) => (
    <View style={styles.input}>
      <TextInput
        style={styles.inputText}
        value={value}
        onChangeText={t => {
          set(t);
          setMsg(null);
        }}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        key={show ? 'shown' : 'hidden'}
        secureTextEntry={!show}
        keyboardType={show ? 'visible-password' : 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={onSubmit}
      />
      <Pressable hitSlop={10} onPress={() => setShow(v => !v)} accessibilityLabel={show ? t('Passwort verstecken') : t('Passwort anzeigen')}>
        <EyeIcon size={20} color={show ? colors.neonGreen : colors.iconMuted} />
      </Pressable>
    </View>
  );

  const strengthBar = (
    <>
      <View style={styles.bar}>
        {[1, 2, 3, 4].map(i => (
          <View key={i} style={[styles.barPart, i <= strength && {backgroundColor: strength <= 1 ? colors.dangerBright : colors.neonGreen}]} />
        ))}
      </View>
      <Text style={[styles.strength, {color: strength <= 1 ? colors.dangerBright : colors.neonGreen}]}>{t(STRENGTH[strength])}</Text>
    </>
  );

  return (
    <AreaShell label="PASSWORT-TRESOR" tab={route.params?.tab && !change ? 'vault' : undefined} onBack={() => navigation.goBack()}>
      <ScrollView contentContainerStyle={[styles.wrap, route.params?.tab && styles.wrapNav]} keyboardShouldPersistTaps="handled">
        <View style={styles.keyBox}>
          <KeyIcon size={30} color={colors.neonGreen} />
        </View>

        {step === 'pin' ? (
          <>
            <Text style={styles.title}>{t('Bisherige Tresor-PIN')}</Text>
            <Text style={styles.sub}>{t('Einmalig: Danach legst du ein starkes Tresor-Passwort fest. Deine Einträge bleiben erhalten.')}</Text>
            <View style={styles.dots}>
              {Array.from({length: 6}, (_, i) => (
                <View key={i} style={[styles.dot, i < pin.length && styles.dotOn]} />
              ))}
            </View>
            <Text style={[styles.msg, msg?.bad && {color: colors.dangerBright}]}>{msg?.text ?? ' '}</Text>
            <View style={styles.pad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'].map((k, i) =>
                k === '' ? (
                  <View key={`leer${i}`} style={styles.keyPlain} />
                ) : k === 'back' ? (
                  <Pressable key={k} style={styles.keyPlain} onPress={() => setPin(p => p.slice(0, -1))} accessibilityLabel={t('Löschen')}>
                    <BackspaceIcon size={30} color={colors.textPrimary} />
                  </Pressable>
                ) : (
                  <Pressable key={k} style={({pressed}) => [styles.key, pressed && styles.keyPressed]} onPress={() => onDigit(k)}>
                    <Text style={styles.keyText}>{k}</Text>
                  </Pressable>
                ),
              )}
            </View>
          </>
        ) : step === 'set' || step === 'change' ? (
          <>
            <Text style={styles.title}>{step === 'change' ? t('Tresor-Passwort ändern') : t('Tresor-Passwort festlegen')}</Text>
            <Text style={styles.sub}>
              {step === 'change'
                ? t('Deine Einträge bleiben, wie sie sind.')
                : t('Einmalig – danach bleibt es bei jedem Update gleich.')}
            </Text>
            {step === 'change' ? field(old, setOld, t('Bisheriges Passwort')) : null}
            {field(pw, setPw, step === 'change' ? t('Neues Passwort') : t('Tresor-Passwort'))}
            {strengthBar}
            {field(pw2, setPw2, t('Passwort wiederholen'), step === 'change' ? doChange : doSet)}
            {pw2.length > 0 && pw !== pw2 ? <Text style={styles.bad}>{t('Die Passwörter sind verschieden.')}</Text> : null}
            <Text style={styles.small}>{t('Mindestens {n} Zeichen. Tipp: ein ganzer Satz ist stark und leicht zu merken.', {n: MIN_VAULT_PASSWORD})}</Text>
            {step === 'set' ? (
              <View style={styles.warn}>
                <Text style={styles.warnText}>
                  <Text style={styles.warnBold}>{t('Wichtig:')} </Text>
                  {t('Vergisst du das Passwort, kann niemand den Tresor öffnen – auch wir nicht. Mach danach eine Sicherung.')}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.msg, msg?.bad && {color: colors.dangerBright}]}>{msg?.text ?? ' '}</Text>
            <Pressable
              style={({pressed}) => [styles.btn, !(pwOk && (step === 'set' || old)) && styles.btnOff, pressed && styles.pressed]}
              disabled={!(pwOk && (step === 'set' || old)) || busy}
              onPress={step === 'change' ? doChange : doSet}>
              {busy ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.btnText}>{step === 'change' ? t('Passwort ändern') : t('Passwort festlegen')}</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('Tresor öffnen')}</Text>
            <Text style={styles.sub}>{bio ? IOS ? t('Mit Face ID – oder deinem Tresor-Passwort.') : t('Mit Fingerabdruck – oder deinem Tresor-Passwort.') : t('Mit deinem Tresor-Passwort.')}</Text>
            {bio ? (
              <Pressable style={({pressed}) => [styles.bioBtn, pressed && styles.pressed]} onPress={tryBio}>
                <FingerprintIcon size={24} color={colors.neonGreen} />
                <Text style={styles.bioText}>{IOS ? t('Mit Face ID öffnen') : t('Mit Fingerabdruck öffnen')}</Text>
              </Pressable>
            ) : null}
            {field(pw, setPw, t('Tresor-Passwort'), doUnlock)}
            <Text style={[styles.msg, msg?.bad && {color: colors.dangerBright}]}>{msg?.text ?? ' '}</Text>
            <Pressable style={({pressed}) => [styles.btn, !pw && styles.btnOff, pressed && styles.pressed]} disabled={!pw || busy} onPress={doUnlock}>
              {busy ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.btnText}>{t('Öffnen')}</Text>}
            </Pressable>
          </>
        )}
      </ScrollView>
      <AreaIntro
        visible={step === 'set' && !change && notebook.ready && !notebook.prefs.vaultIntro}
        area="vault"
        onDone={() => notebook.savePrefs({vaultIntro: true})}
      />
    </AreaShell>
  );
}

const styles = StyleSheet.create({
  wrap: {alignItems: 'stretch', paddingTop: 16, paddingHorizontal: 22, paddingBottom: 40},
  wrapNav: {paddingBottom: 120}, // Platz für die Leiste unten
  keyBox: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {color: colors.textPrimary, fontSize: 23, fontWeight: '900', textAlign: 'center'},
  sub: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 6, textAlign: 'center'},
  input: {
    height: 50,
    borderRadius: 15,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 14,
  },
  inputText: {flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 0},
  bar: {flexDirection: 'row', gap: 5, marginTop: 9},
  barPart: {flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.line},
  strength: {fontSize: 12.5, fontWeight: '700', marginTop: 5},
  bad: {color: colors.dangerBright, fontSize: 12.5, marginTop: 6},
  small: {color: colors.textMuted, fontSize: 12.5, marginTop: 8, lineHeight: 18},
  warn: {marginTop: 14, borderWidth: 1, borderColor: colors.secretBanner + '55', backgroundColor: colors.card, borderRadius: 12, padding: 11},
  warnText: {color: colors.textOnSurface, fontSize: 13, lineHeight: 19},
  warnBold: {color: colors.secretBanner, fontWeight: '800'},
  msg: {color: colors.textSecondary, fontSize: 14, marginTop: 12, minHeight: 20, textAlign: 'center'},
  btn: {height: 52, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  btnOff: {opacity: 0.35},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.85},
  bioBtn: {flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', height: 50, marginTop: 18},
  bioText: {color: colors.neonGreen, fontSize: 16, fontWeight: '700'},
  dots: {flexDirection: 'row', marginTop: 24, alignSelf: 'center'},
  dot: {width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: colors.line, marginHorizontal: 7},
  dotOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  pad: {flexDirection: 'row', flexWrap: 'wrap', width: 300, justifyContent: 'space-between', marginTop: 8, alignSelf: 'center'},
  key: {width: 84, height: 84, borderRadius: 42, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', marginBottom: 14},
  keyPressed: {backgroundColor: colors.line},
  keyText: {color: colors.textPrimary, fontSize: 30, fontWeight: '500'},
  keyPlain: {width: 84, height: 84, alignItems: 'center', justifyContent: 'center', marginBottom: 14},
});
