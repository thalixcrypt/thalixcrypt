// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {askConfirm} from '../components/ConfirmSheet';
import {ChevronLeftIcon} from '../components/icons';
import EyeButton from '../components/EyeButton';
import {t} from '../lib/i18n';
import {changeSecret, lockSecret, secretKind} from '../state/secretArea';
import {validSecret, type LockKind} from '../crypto/secretKey';

type Props = NativeStackScreenProps<RootStackParamList, 'SecretLock'>;

// Sperre des Geheimen Bereichs wählen (17.11., Entwurf docs/entwuerfe/geheim-pin-art.png):
// jetzige PIN → Art (4 Ziffern / 6 Ziffern / Passwort) → neue PIN 2×. Die jetzige PIN zählt zu den 3 Versuchen
// (3× falsch löscht wie immer alle geheimen Nachrichten). Ändern verpackt nur den Schlüssel neu – Chats bleiben.

export const lockLabel = (k: LockKind) => (k === 'pin6' ? t('6 Ziffern') : k === 'pw' ? t('Passwort') : t('4 Ziffern'));

const OPTIONS: Array<{k: LockKind; icon: string; sub: () => string; bars: number}> = [
  {k: 'pin4', icon: '1234', sub: () => t('schnell zu tippen'), bars: 1},
  {k: 'pin6', icon: '123456', sub: () => t('deutlich schwerer zu erraten'), bars: 2},
  {k: 'pw', icon: 'Abc', sub: () => t('Buchstaben + Zahlen, mind. 8 Zeichen – am sichersten'), bars: 3},
];

export default function SecretLockScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {checkPin, pinAttemptsLeft} = useAppState();
  const now = secretKind();
  const [step, setStep] = useState<'current' | 'choose' | 'new'>('current');
  const [cur, setCur] = useState('');
  const [kind, setKind] = useState<LockKind>(now);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const leave = () => {
    lockSecret(); // Bereich war nur zum Umpacken offen
    navigation.goBack();
  };

  const checkCurrent = async () => {
    setBusy(true);
    setError('');
    const r = await checkPin(cur);
    setBusy(false);
    setCur('');
    if (r === 'correct') {
      setStep('choose');
    } else if (r === 'wiped') {
      askConfirm({title: t('Zu oft falsch'), text: t('Zu oft falsch.\nAlle geheimen Nachrichten wurden gelöscht.'), actions: [{label: t('OK'), style: 'cancel', onPress: leave}]});
    } else {
      setError(pinAttemptsLeft - 1 === 1 ? t('Letzter Versuch.\nDanach wird der Geheime Bereich gelöscht.') : now === 'pw' ? t('Falsches Passwort · noch {n} Versuche', {n: pinAttemptsLeft - 1}) : t('Falscher PIN · noch {n} Versuche', {n: pinAttemptsLeft - 1}));
    }
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await changeSecret(a, kind);
    } catch {
      setBusy(false);
      setError(t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'));
      return;
    }
    setBusy(false);
    askConfirm({
      title: t('Gespeichert'),
      text: kind === 'pw' ? t('Der Geheime Bereich öffnet sich ab jetzt mit deinem neuen Passwort. Schreib es dir gut auf.') : t('Der Geheime Bereich öffnet sich ab jetzt mit deiner neuen PIN.'),
      actions: [{label: t('OK'), style: 'cancel', onPress: leave}],
    });
  };

  const digits = (k: LockKind) => (k === 'pw' ? undefined : k === 'pin6' ? 6 : 4);
  const field = (value: string, set: (v: string) => void, k: LockKind, opts: {placeholder?: string; autoFocus?: boolean; onSubmit?: () => void; bad?: boolean}) => (
    <View style={[styles.input, opts.bad && {borderColor: colors.dangerBright + '88'}]}>
      <TextInput
        style={styles.inputText}
        value={value}
        onChangeText={v => set(k === 'pw' ? v : v.replace(/\D/g, ''))}
        key={(shown ? 's' : 'h') + k}
        secureTextEntry={shown ? undefined : true}
        keyboardType={k === 'pw' ? (shown ? 'visible-password' : 'default') : 'number-pad'}
        maxLength={digits(k)}
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={opts.autoFocus}
        placeholder={opts.placeholder}
        placeholderTextColor="#5d615a"
        returnKeyType="done"
        onSubmitEditing={opts.onSubmit}
      />
      <EyeButton shown={shown} onPress={() => setShown(v => !v)} />
    </View>
  );

  const newOk = validSecret(kind, a) && a === b && !busy;

  return (
    <KeyboardAvoidingView style={styles.container} behavior="height">
      <ThemeBg />
      <ScrollView contentContainerStyle={{paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: 18}} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <Pressable onPress={leave} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
            <ChevronLeftIcon size={26} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.topTitle}>{t('Sperre Geheimer Bereich')}</Text>
        </View>

        {step === 'current' ? (
          <>
            <Text style={styles.title}>{now === 'pw' ? t('Jetziges Passwort') : t('Jetzige PIN')}</Text>
            <Text style={styles.intro}>{t('Gib zuerst ein, womit du den Geheimen Bereich jetzt öffnest. Achtung: 3× falsch löscht alle geheimen Nachrichten.')}</Text>
            <Text style={styles.label}>{now === 'pw' ? t('Jetziges Passwort') : t('Jetzige PIN')}</Text>
            {field(cur, setCur, now, {autoFocus: true, onSubmit: () => cur && !busy && checkCurrent()})}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable disabled={!cur || busy} onPress={checkCurrent} style={({pressed}) => [styles.button, (!cur || busy) && styles.buttonOff, pressed && {opacity: 0.85}]}>
              <Text style={styles.buttonText}>{busy ? t('Moment …') : t('Weiter')}</Text>
            </Pressable>
          </>
        ) : step === 'choose' ? (
          <>
            <Text style={styles.title}>{t('Womit sperren?')}</Text>
            <Text style={styles.intro}>{t('3× falsch eingegeben löscht weiter alle geheimen Nachrichten – egal welche Art.')}</Text>
            {OPTIONS.map(o => (
              <Pressable
                key={o.k}
                onPress={() => {
                  setKind(o.k);
                  setA('');
                  setB('');
                  setStep('new');
                }}
                style={({pressed}) => [styles.opt, o.k === now && styles.optOn, pressed && {opacity: 0.8}]}>
                <View style={styles.optIcon}>
                  <Text style={[styles.optIconText, o.icon.length > 4 && {fontSize: 10}]}>{o.icon}</Text>
                </View>
                <View style={{flex: 1}}>
                  <Text style={styles.optTitle}>
                    {lockLabel(o.k)}
                    {o.k === now ? <Text style={{color: colors.secretAccent}}>  ✓</Text> : null}
                  </Text>
                  <Text style={styles.optSub}>{o.sub()}</Text>
                </View>
                <View style={styles.bars}>
                  {[0, 1, 2].map(i => (
                    <View key={i} style={[styles.bar, i < o.bars && styles.barOn]} />
                  ))}
                </View>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <Text style={styles.title}>{kind === 'pw' ? t('Neues Passwort') : t('Neue PIN')}</Text>
            <Text style={styles.intro}>
              {kind === 'pw' ? t('Mindestens 8 Zeichen. Schreib es dir gut auf – ohne kommst du nicht mehr in den Geheimen Bereich.') : t('{n} Ziffern. Nimm keine, die man leicht errät (z. B. Geburtstag).', {n: digits(kind) ?? 4})}
            </Text>
            <Text style={styles.label}>{kind === 'pw' ? t('Neues Passwort') : t('Neue PIN')}</Text>
            {field(a, setA, kind, {autoFocus: true, placeholder: kind === 'pw' ? t('mindestens 8 Zeichen') : undefined})}
            <Text style={styles.label}>{kind === 'pw' ? t('Passwort wiederholen') : t('PIN wiederholen')}</Text>
            {field(b, setB, kind, {bad: b.length > 0 && a !== b, onSubmit: () => newOk && save()})}
            {b.length > 0 && a !== b ? <Text style={styles.error}>{kind === 'pw' ? t('Die Passwörter sind nicht gleich.') : t('Die PINs sind nicht gleich.')}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable disabled={!newOk} onPress={save} style={({pressed}) => [styles.button, !newOk && styles.buttonOff, pressed && {opacity: 0.85}]}>
              <Text style={styles.buttonText}>{busy ? t('Wird gespeichert …') : t('Speichern')}</Text>
            </Pressable>
            <Pressable onPress={() => setStep('choose')} hitSlop={8}>
              <Text style={styles.link}>{t('Andere Art wählen')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  top: {flexDirection: 'row', alignItems: 'center', marginBottom: 12},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '800', marginTop: 6},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 8},
  label: {color: colors.textSecondary, fontSize: 12.5, marginTop: 18, marginBottom: 6},
  input: {height: 48, borderRadius: 13, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.secretAccent + '88', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14},
  inputText: {flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 0, letterSpacing: 1},
  link: {color: colors.secretAccent, fontSize: 13, marginTop: 16, textAlign: 'center'},
  error: {color: colors.dangerBright, fontSize: 12.5, marginTop: 8, lineHeight: 18},
  button: {height: 54, borderRadius: 18, backgroundColor: colors.secretAccent, alignItems: 'center', justifyContent: 'center', marginTop: 26},
  buttonOff: {opacity: 0.35},
  buttonText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  opt: {flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 13, marginTop: 10, borderWidth: 1, borderColor: 'transparent'},
  optOn: {borderColor: colors.secretAccent},
  optIcon: {width: 42, height: 42, borderRadius: 12, backgroundColor: colors.secretAccent + '26', alignItems: 'center', justifyContent: 'center'},
  optIconText: {color: colors.secretAccent, fontWeight: '800', fontSize: 13},
  optTitle: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '800'},
  optSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2, lineHeight: 17},
  bars: {flexDirection: 'row', gap: 3},
  bar: {width: 7, height: 18, borderRadius: 2, backgroundColor: colors.line},
  barOn: {backgroundColor: colors.secretAccent},
});
