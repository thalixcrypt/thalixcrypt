// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors, monoFont} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {sendFeedback} from '../state/serverApi';
import {openSupport} from '../lib/support';
import {APP_VERSION} from '../state/appVersion';
import {askConfirm} from '../components/ConfirmSheet';
import {ChevronLeftIcon, CheckIcon} from '../components/icons';
import {getLang, t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'Feedback'>;

// Problem melden (0.57, User 16.10.: Tester außerhalb der Familie). Geht an den Server (data/feedback.json, 90 Tage),
// nie Chat-Inhalte. Technische Angaben nur, wenn das Häkchen gesetzt ist.
function techInfo() {
  const c = (Platform.constants ?? {}) as {Release?: string; Model?: string; Manufacturer?: string; Brand?: string};
  const maker = c.Manufacturer || c.Brand || '';
  return {
    app: APP_VERSION,
    os: `${Platform.OS === 'android' ? 'Android' : 'iOS'} ${c.Release ?? Platform.Version}`,
    model: [maker, c.Model].filter(Boolean).join(' '),
    lang: getLang(),
  };
}

export default function FeedbackScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {sessionToken, messenger, openChats} = useAppState();
  const [text, setText] = useState('');
  const [withInfo, setWithInfo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const info = techInfo();
  const ok = text.trim().length > 2 && !busy && !!sessionToken;

  const send = async () => {
    if (!sessionToken) {
      return;
    }
    setBusy(true);
    setError('');
    const r = await sendFeedback(sessionToken, text.trim(), withInfo ? info : undefined);
    setBusy(false);
    if (r.ok) {
      askConfirm({
        title: t('Danke!'),
        text: t('Deine Meldung ist angekommen. Sie hilft uns, thalixcrypt besser zu machen.'),
        actions: [{label: t('OK'), style: 'cancel'}],
      });
      navigation.goBack();
      return;
    }
    setError(
      r.error === 'too_many_requests'
        ? t('Du hast heute schon viele Meldungen geschickt. Bitte versuch es morgen wieder.')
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
          <Text style={styles.topTitle}>{t('Problem melden')}</Text>
        </View>

        <Text style={styles.title}>{t('Was ist passiert?')}</Text>
        <Text style={styles.intro}>
          {t('Beschreib kurz, was nicht geklappt hat und was du gerade gemacht hast. Bitte keine Passwörter oder privaten Nachrichten hineinschreiben.')}
        </Text>

        <View style={styles.input}>
          <TextInput
            style={styles.inputText}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={4000}
            placeholder={t('z.B. Das Video lädt nicht, wenn …')}
            placeholderTextColor="#5d615a"
            textAlignVertical="top"
          />
        </View>

        <Pressable style={styles.checkRow} onPress={() => setWithInfo(v => !v)} hitSlop={8}>
          <View style={[styles.checkBox, withInfo && styles.checkBoxOn]}>
            {withInfo && <CheckIcon size={13} color={colors.onNeon} strokeWidth={3.5} />}
          </View>
          <Text style={styles.checkText}>{t('Technische Angaben mitschicken')}</Text>
        </Pressable>
        <Text style={styles.techText}>
          {t('App {app} · {os} · {model}', {app: info.app, os: info.os, model: info.model || '?'})}
        </Text>
        <Text style={styles.note}>{t('Mit der Meldung sehen wir deinen Usernamen, damit wir nachfragen können. Nach 90 Tagen wird sie gelöscht.')}</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable disabled={!ok} onPress={send} style={({pressed}) => [styles.button, !ok && styles.buttonOff, pressed && {opacity: 0.85}]}>
          <Text style={styles.buttonText}>{busy ? t('Wird gesendet …') : t('Meldung senden')}</Text>
        </Pressable>

        {/* 30.11.: wer eine Antwort möchte, schreibt direkt an @support */}
        <Pressable
          style={({pressed}) => [styles.support, pressed && {opacity: 0.8}]}
          onPress={() => openSupport(messenger, openChats, navigation, msg => setError(msg))}>
          <Text style={styles.supportTitle}>{t('Du möchtest eine Antwort?')}</Text>
          <Text style={styles.supportText}>{t('Schreib direkt an @support – wir melden uns im Chat.')}</Text>
          <Text style={styles.supportLink}>{t('Support-Chat öffnen ›')}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  support: {marginTop: 22, borderWidth: 1.5, borderColor: colors.accentText, borderRadius: 14, padding: 14},
  supportTitle: {color: colors.accentText, fontSize: 14, fontWeight: '800'},
  supportText: {color: colors.textPrimary, fontSize: 14, lineHeight: 20, marginTop: 4},
  supportLink: {color: colors.accentText, fontSize: 14, fontWeight: '700', marginTop: 6},
  top: {flexDirection: 'row', alignItems: 'center', marginBottom: 12},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '800', marginTop: 6},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8},
  input: {
    minHeight: 160,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginTop: 18,
  },
  inputText: {flex: 1, color: colors.textPrimary, fontSize: 15, lineHeight: 21, padding: 0, minHeight: 130},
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
  techText: {color: colors.textMuted, fontFamily: monoFont, fontSize: 11.5, marginTop: 6, marginLeft: 32},
  note: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 16},
  error: {color: colors.dangerBright, fontSize: 12.5, marginTop: 10},
  button: {
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  buttonOff: {opacity: 0.35},
  buttonText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
});
