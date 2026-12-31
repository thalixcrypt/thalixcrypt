// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useMemo, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors, monoFont} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {setRecovery} from '../state/serverApi';
import {makeRecoveryWords} from '../lib/recoveryWords';
import {askConfirm} from '../components/ConfirmSheet';
import {ChevronLeftIcon, CheckIcon, WarningIcon} from '../components/icons';
import {getLang, t} from '../lib/i18n';
import EyeButton from '../components/EyeButton';

type Props = NativeStackScreenProps<RootStackParamList, 'Recovery'>;

// Rettungsschlüssel nachträglich festlegen (12.10.): für Konten, die früher nur eine E-Mail angegeben haben.
// Erreichbar im Profil (nur wenn der Server meldet, dass noch keine 12 Wörter festgelegt sind). Braucht das Passwort.
export default function RecoveryScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {sessionToken} = useAppState();
  const words = useMemo(() => makeRecoveryWords(getLang()), []);
  const [wroteDown, setWroteDown] = useState(false);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ok = wroteDown && password.length > 0 && !busy && !!sessionToken;

  const save = async () => {
    if (!sessionToken) {
      return;
    }
    setBusy(true);
    setError('');
    const r = await setRecovery(sessionToken, password, words.join(' ').toLowerCase());
    setBusy(false);
    if (r.ok) {
      askConfirm({
        title: t('Rettungsschlüssel gespeichert'),
        text: t('Wenn du dein Passwort vergisst, kommst du mit diesen 12 Wörtern wieder in dein Konto.'),
        actions: [{label: t('OK'), style: 'cancel'}],
      });
      navigation.goBack();
      return;
    }
    setError(
      r.error === 'wrong_password'
        ? t('Das Passwort stimmt nicht.')
        : r.error === 'too_many_attempts'
          ? t('Zu viele Versuche. Bitte warte 15 Minuten.')
          : r.error === 'offline'
            ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.')
            : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'),
    );
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior="height">
      <ThemeBg />
      <ScrollView
        contentContainerStyle={{paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: 18}}
        keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
            <ChevronLeftIcon size={26} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.topTitle}>{t('Rettungsschlüssel')}</Text>
        </View>

        <Text style={styles.title}>{t('Deine 12 Wörter')}</Text>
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

        <View style={styles.info}>
          <WarningIcon size={18} color={colors.dangerBright} />
          <Text style={styles.infoText}>{t('Kein Foto davon machen – lieber auf Papier.')}</Text>
        </View>

        <Pressable style={styles.checkRow} onPress={() => setWroteDown(v => !v)} hitSlop={8}>
          <View style={[styles.checkBox, wroteDown && styles.checkBoxOn]}>
            {wroteDown && <CheckIcon size={13} color={colors.onNeon} strokeWidth={3.5} />}
          </View>
          <Text style={styles.checkText}>{t('Ich habe die Wörter aufgeschrieben')}</Text>
        </Pressable>

        <Text style={styles.label}>{t('Zur Bestätigung: dein Passwort')}</Text>
        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            value={password}
            onChangeText={setPassword}
            key={showPw ? 'pw-shown' : 'pw-hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            autoCapitalize="none"
            placeholderTextColor="#5d615a"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(v => !v)} />
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          disabled={!ok}
          onPress={save}
          style={({pressed}) => [styles.button, !ok && styles.buttonOff, pressed && {opacity: 0.85}]}>
          <Text style={styles.buttonText}>{busy ? t('Wird gespeichert …') : 'Speichern'}</Text>
        </Pressable>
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
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8},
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
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.dangerBright + '55',
    borderRadius: 14,
    padding: 13,
  },
  infoText: {flex: 1, color: colors.textSecondary, fontSize: 12.5, lineHeight: 18},
  checkRow: {flexDirection: 'row', alignItems: 'center', marginTop: 16},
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
  label: {color: colors.textSecondary, fontSize: 12.5, marginTop: 22, marginBottom: 6},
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
  error: {color: colors.dangerBright, fontSize: 12.5, marginTop: 8},
  button: {
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  buttonOff: {opacity: 0.35},
  buttonText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
});
