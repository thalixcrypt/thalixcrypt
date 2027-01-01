// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator, ScrollView, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {useHome} from '../home/homeStore';
import {askCheckCode, skipCheck, startProve, useProve} from '../home/homeProve';
import {cleanCode} from '../home/haPair';
import {openSupport} from '../lib/support';
import {askConfirm} from '../components/ConfirmSheet';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeCheck'>;

// Verbindung prüfen (31.12., Entwurf docs/entwuerfe/zuhause-schluessel.png): Home Assistant zeigt einen Code, den der Server
// nicht kennt. Stimmt er, ist bewiesen, dass App und Zuhause direkt miteinander sprechen (Ablauf in home/haPair.ts).
export default function HomeCheckScreen({navigation, route}: Props) {
  const pair = !!route.params?.pair; // gerade verbunden, aber ohne Geheimnis (Prüfung 0.160)
  const insets = useSafeAreaInsets();
  const {messenger, openChats} = useAppState();
  const {bot} = useHome();
  const prove = useProve();
  const [raw, setRaw] = useState('');
  const code = cleanCode(raw).slice(0, 6);
  const [silent, setSilent] = useState(false);
  const st = prove && prove.k === 'r' && prove.bot === bot ? prove.st : 'ask';
  const ask = () => {
    setRaw('');
    setSilent(false);
    if (bot) {
      askCheckCode(bot);
    }
  };
  useEffect(() => {
    if (bot) {
      askCheckCode(bot);
    }
  }, [bot]);
  useEffect(() => {
    if (st !== 'ask') {
      return;
    }
    const tm = setTimeout(() => setSilent(true), 25000);
    return () => clearTimeout(tm);
  }, [st, code]);
  const check = () => {
    if (bot && code.length === 6) {
      startProve(bot, 'r', code);
    }
  };
  const fail = st === 'bad' || st === 'many';
  const leave = () => {
    if (pair) {
      navigation.reset({index: 1, routes: [{name: 'Chats'}, {name: 'Home', params: {tab: true}}]} as never);
    } else if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('Chats');
    }
  };
  // Älteres Add-on kann nicht prüfen: nur nach ausdrücklicher Warnung weiter
  const skip = () =>
    askConfirm({
      title: t('Ohne Prüfung verbinden?'),
      text: t('Dann ist nicht sicher, dass du wirklich mit deinem Home Assistant sprichst. Besser: das Add-on in Home Assistant aktualisieren und nochmal versuchen.'),
      actions: [
        {
          label: t('Trotzdem verbinden'),
          style: 'danger',
          onPress: () => {
            if (bot) {
              skipCheck(bot);
            }
            leave();
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.flex}>
      <View style={[styles.container, {paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20}]}>
        <ThemeBg />
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>{st === 'ok' ? t('Schlüssel geprüft') : fail ? t('Prüfung nicht bestanden') : t('Verbindung prüfen')}</Text>
          {st === 'ask' ? (
            <>
              <ActivityIndicator color={colors.neonGreen} style={styles.spin} />
              <Text style={styles.text}>{silent ? t('Dein Zuhause antwortet nicht. Läuft das thalixcrypt-Add-on? Für die Prüfung braucht es Version 1.28.0 oder neuer.') : t('Frage dein Zuhause …')}</Text>
            </>
          ) : st === 'shown' || st === 'run' ? (
            <>
              <Text style={styles.text}>{t('In Home Assistant steht jetzt eine Mitteilung mit einem Code. Tippe ihn hier ein.')}</Text>
              <TextInput
                style={styles.input}
                value={raw}
                onChangeText={setRaw}
                editable={st !== 'run'}
                placeholder="M4X-T9R"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={24}
                returnKeyType="go"
                onSubmitEditing={check}
              />
              <Text style={styles.small}>{t('Der Code kommt nicht über unseren Server. Nur wer vor deinem Home Assistant sitzt, kennt ihn.')}</Text>
              {st === 'run' ? <ActivityIndicator color={colors.neonGreen} style={styles.spin} /> : null}
            </>
          ) : st === 'ok' ? (
            <>
              <Text style={styles.check}>✓</Text>
              <Text style={styles.text}>{t('Es ist wirklich dein Home Assistant. Niemand sitzt dazwischen.')}</Text>
            </>
          ) : (
            <View style={styles.bad}>
              <Text style={styles.badHead}>{t('Der Code passt nicht')}</Text>
              <Text style={styles.badText}>{t('Vielleicht vertippt oder abgelaufen. Klappt es mit einem neuen Code wieder nicht, sitzt vielleicht jemand dazwischen. Dann stoppe das Add-on in Home Assistant und schreib uns.')}</Text>
            </View>
          )}
        </ScrollView>
        {st === 'shown' || st === 'run' ? (
          <Pressable onPress={check} disabled={code.length !== 6 || st === 'run'} style={({pressed}) => [styles.btn, (code.length !== 6 || st === 'run') && styles.off, pressed && styles.pressed]}>
            <Text style={styles.btnText}>{t('Prüfen')}</Text>
          </Pressable>
        ) : fail || (st === 'ask' && silent) ? (
          <Pressable onPress={ask} style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
            <Text style={styles.btnText}>{t('Nochmal versuchen')}</Text>
          </Pressable>
        ) : null}
        {pair && st === 'ask' && silent ? (
          <Pressable onPress={skip} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
            <Text style={styles.btn2Text}>{t('Ohne Prüfung weiter')}</Text>
          </Pressable>
        ) : null}
        {fail ? (
          <Pressable onPress={() => openSupport(messenger, openChats, navigation as never, text => askConfirm({title: text, actions: [{label: t('OK')}]}))} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
            <Text style={styles.btn2Text}>{t('Support schreiben')}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={leave} style={({pressed}) => [st === 'ok' ? styles.btn : styles.btn2, pressed && styles.pressed]}>
          <Text style={st === 'ok' ? styles.btnText : styles.btn2Text}>{st === 'ok' ? t('Fertig') : t('Später')}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1, backgroundColor: colors.background},
  container: {flex: 1, backgroundColor: colors.background, paddingHorizontal: 20},
  scroll: {paddingBottom: 20, paddingTop: 30},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '900', lineHeight: 31, textAlign: 'center'},
  text: {color: colors.textSecondary, fontSize: 15, lineHeight: 21, marginTop: 12, marginBottom: 18, textAlign: 'center'},
  small: {color: colors.textMuted, fontSize: 12.5, lineHeight: 18, textAlign: 'center'},
  spin: {marginTop: 18},
  input: {height: 56, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: 4, textAlign: 'center', marginBottom: 14},
  check: {color: colors.accentText, fontSize: 64, fontWeight: '900', textAlign: 'center', marginTop: 20},
  bad: {borderWidth: 1.5, borderColor: '#FF453A', backgroundColor: 'rgba(255,69,58,0.14)', borderRadius: 16, padding: 16, marginTop: 18},
  badHead: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '800', marginBottom: 5},
  badText: {color: colors.textPrimary, fontSize: 14, lineHeight: 20},
  btn: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  btn2: {height: 48, borderRadius: 16, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  btn2Text: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  off: {opacity: 0.4},
  pressed: {opacity: 0.8},
});
