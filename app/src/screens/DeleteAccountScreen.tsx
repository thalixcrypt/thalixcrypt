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
import {deleteAccount} from '../state/serverApi';
import {askConfirm} from '../components/ConfirmSheet';
import {ChevronLeftIcon, WarningIcon} from '../components/icons';
import {t} from '../lib/i18n';
import EyeButton from '../components/EyeButton';

type Props = NativeStackScreenProps<RootStackParamList, 'DeleteAccount'>;

// Konto endgültig löschen (User 12.10., Pflicht für DSGVO + Play Store). Braucht das Passwort.
// Server: Konto, Kontakte (→ Chats verschwinden auch beim Gegenüber), Gruppen-Mitgliedschaften, Schlüssel.
// Handy: wie Abmelden alle Chats. Notizen + Passwort-Tresor bleiben (wie bei Kill-Switch/Abmelden, User-Entscheidung 11.10.).
export default function DeleteAccountScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {sessionToken, username, logout} = useAppState();
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ok = password.length > 0 && !busy && !!sessionToken;

  const reallyDelete = async () => {
    if (!sessionToken) {
      return;
    }
    setBusy(true);
    setError('');
    const r = await deleteAccount(sessionToken, password);
    setBusy(false);
    if (r.ok) {
      logout();
      navigation.reset({index: 0, routes: [{name: 'Onboarding'}]});
      askConfirm({
        title: t('Konto gelöscht'),
        text: t('Dein thalixcrypt-Konto und alle Daten dazu auf dem Server sind gelöscht.'),
        actions: [{label: t('OK'), style: 'cancel'}],
      });
      return;
    }
    setError(
      r.error === 'wrong_login'
        ? t('Das Passwort stimmt nicht.')
        : r.error === 'offline'
          ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.')
          : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'),
    );
  };

  const onPress = () =>
    askConfirm({
      title: t('Konto wirklich löschen?'),
      text: t('@{name} wird endgültig gelöscht. Das lässt sich nicht rückgängig machen.', {name: username}),
      actions: [
        {label: t('Endgültig löschen'), style: 'danger', onPress: reallyDelete},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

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
          <Text style={styles.topTitle}>{t('Konto löschen')}</Text>
        </View>

        <Text style={styles.title}>{t('Konto endgültig löschen')}</Text>
        <Text style={styles.intro}>{t('Das passiert, wenn du dein Konto löschst:')}</Text>

        <Text style={styles.point}>{t('• Dein Username, dein Passwort und deine 12 Wörter werden vom Server gelöscht.')}</Text>
        <Text style={styles.point}>{t('• Alle Chats verschwinden – auf diesem Handy und bei deinen Kontakten.')}</Text>
        <Text style={styles.point}>{t('• Du trittst aus allen Gruppen aus.')}</Text>
        <Text style={styles.point}>{t('• Dein Username wird wieder frei, andere können ihn dann nehmen.')}</Text>
        <Text style={styles.point}>{t('• Notizen und Passwort-Tresor bleiben auf diesem Handy. Mach vorher eine Sicherung, wenn du die App danach entfernen willst.')}</Text>

        <View style={styles.info}>
          <WarningIcon size={18} color={colors.dangerBright} />
          <Text style={styles.infoText}>{t('Das lässt sich nicht rückgängig machen.')}</Text>
        </View>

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
          onPress={onPress}
          style={({pressed}) => [styles.button, !ok && styles.buttonOff, pressed && {opacity: 0.85}]}>
          <Text style={styles.buttonText}>{busy ? t('Wird gelöscht …') : t('Konto löschen')}</Text>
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
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 8},
  point: {color: colors.textOnSurface, fontSize: 14, lineHeight: 21, marginBottom: 6},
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
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  buttonOff: {opacity: 0.35},
  buttonText: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
});
