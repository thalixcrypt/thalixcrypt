// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useRef, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {changePassword, getMe} from '../state/serverApi';
import {askConfirm} from '../components/ConfirmSheet';
import {ChevronLeftIcon} from '../components/icons';
import EyeButton from '../components/EyeButton';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'ChangePassword'>;

// Passwort ändern (0.64). Andere Anmeldungen des Kontos werden beendet. Danach: Hinweis auf den Rettungsschlüssel.
// 0.132 (Sicherheitsprüfung, User 17.11., Entwurf docs/entwuerfe/sicherheit-passwort-vorschau.png): statt der PIN
// das jetzige Passwort – vergessen → die 12 Wörter. Prüft der Server (0.34.0), Fehlversuche bremst er dort.

export default function ChangePasswordScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {sessionToken} = useAppState();
  const [old, setOld] = useState('');
  const [useWords, setUseWords] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const pwRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const pwOk = pw.length >= 8;
  const same = pw === pw2;
  const words = phrase.trim() ? phrase.trim().split(/\s+/).length : 0;
  const proofOk = useWords ? words === 12 : old.length > 0;
  const ok = proofOk && pwOk && same && !busy && !!sessionToken;

  const save = async () => {
    if (!sessionToken) {
      return;
    }
    setError('');
    setBusy(true);
    const r = await changePassword(sessionToken, pw, useWords ? {recoveryPhrase: phrase} : {oldPassword: old});
    setBusy(false);
    if (!r.ok) {
      setError(
        r.error === 'wrong_password'
          ? t('Das jetzige Passwort stimmt nicht.')
          : r.error === 'wrong_recovery'
            ? t('Die 12 Wörter stimmen nicht.')
            : r.error === 'too_many_attempts'
              ? t('Zu viele falsche Versuche. Bitte warte 15 Minuten.')
              : r.error === 'too_many_requests'
          ? t('Heute wurde das Passwort schon oft geändert. Bitte versuch es morgen wieder.')
          : r.error === 'offline'
            ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.')
            : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'),
      );
      return;
    }
    const me = await getMe(sessionToken);
    const noRecovery = me.ok && !(me.data as {hasRecovery?: boolean}).hasRecovery;
    askConfirm({
      title: t('Passwort geändert'),
      text: noRecovery
        ? t('Schreib dir das neue Passwort auf. Leg jetzt noch deinen Rettungsschlüssel (12 Wörter) an – damit kommst du auch ohne Passwort wieder in dein Konto.')
        : t('Schreib dir das neue Passwort auf. Auf anderen Geräten musst du dich neu anmelden.'),
      actions: noRecovery
        ? [
            {label: t('Rettungsschlüssel anlegen'), onPress: () => navigation.replace('Recovery')},
            {label: t('Später'), style: 'cancel', onPress: () => navigation.goBack()},
          ]
        : [{label: t('OK'), style: 'cancel', onPress: () => navigation.goBack()}],
    });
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
          <Text style={styles.topTitle}>{t('Passwort ändern')}</Text>
        </View>

        <Text style={styles.title}>{t('Neues Passwort')}</Text>
        <Text style={styles.intro}>
          {useWords
            ? t('Gib die 12 Wörter deines Rettungsschlüssels ein. Andere Geräte, auf denen du angemeldet bist, werden danach abgemeldet.')
            : t('Zur Sicherheit gibst du dein jetziges Passwort ein. Andere Geräte, auf denen du angemeldet bist, werden danach abgemeldet.')}
        </Text>

        {useWords ? (
          <>
            <Text style={styles.label}>
              {t('Deine 12 Wörter')} ({words} / 12)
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
          </>
        ) : (
          <>
            <Text style={styles.label}>{t('Jetziges Passwort')}</Text>
            <View style={styles.input}>
              <TextInput
                style={styles.inputText}
                value={old}
                onChangeText={setOld}
                key={showOld ? 'old-shown' : 'old-hidden'}
                secureTextEntry={showOld ? undefined : true}
                keyboardType={showOld ? 'visible-password' : 'default'}
                autoCorrect={false}
                autoCapitalize="none"
                textContentType="password"
                returnKeyType="next"
                onSubmitEditing={() => pwRef.current?.focus()}
              />
              <EyeButton shown={showOld} onPress={() => setShowOld(v => !v)} />
            </View>
          </>
        )}
        <Pressable
          onPress={() => {
            setUseWords(v => !v);
            setError('');
          }}
          hitSlop={8}>
          <Text style={styles.link}>
            {useWords ? t('Doch mit dem jetzigen Passwort') : t('Passwort vergessen? Mit Rettungsschlüssel (12 Wörter)')}
          </Text>
        </Pressable>

        <Text style={styles.label}>{t('Neues Passwort')}</Text>
        <View style={styles.input}>
          <TextInput
            ref={pwRef}
            style={styles.inputText}
            value={pw}
            onChangeText={setPw}
            key={showPw ? 'pw-shown' : 'pw-hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            autoCapitalize="none"
            textContentType="newPassword"
            placeholder={t('mindestens 8 Zeichen')}
            placeholderTextColor="#5d615a"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(v => !v)} />
        </View>

        <Text style={styles.label}>{t('Passwort wiederholen')}</Text>
        <View style={[styles.input, pw2.length > 0 && !same && {borderColor: colors.dangerBright + '88'}]}>
          <TextInput
            style={styles.inputText}
            value={pw2}
            onChangeText={setPw2}
            key={showPw ? 'pw2-shown' : 'pw2-hidden'}
            secureTextEntry={showPw ? undefined : true}
            keyboardType={showPw ? 'visible-password' : 'default'}
            autoCorrect={false}
            autoCapitalize="none"
            textContentType="newPassword"
            placeholderTextColor="#5d615a"
          />
          <EyeButton shown={showPw} onPress={() => setShowPw(v => !v)} />
        </View>
        {pw2.length > 0 && !same ? <Text style={styles.error}>{t('Die Passwörter sind nicht gleich.')}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable disabled={!ok} onPress={save} style={({pressed}) => [styles.button, !ok && styles.buttonOff, pressed && {opacity: 0.85}]}>
          <Text style={styles.buttonText}>{busy ? t('Wird gespeichert …') : t('Passwort ändern')}</Text>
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
  inputMulti: {height: 96, alignItems: 'flex-start', paddingVertical: 10},
  inputTextMulti: {height: '100%', textAlignVertical: 'top'},
  link: {color: colors.accentText, fontSize: 13, marginTop: 10},
  error: {color: colors.dangerBright, fontSize: 12.5, marginTop: 8},
  button: {
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 26,
  },
  buttonOff: {opacity: 0.35},
  buttonText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
});
