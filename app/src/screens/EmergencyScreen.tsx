// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ScreenHeader from '../components/ScreenHeader';
import ThemeBg from '../components/ThemeBg';
import {SOS_ORANGE} from '../components/SosButton';
import {t} from '../lib/i18n';
import {emClean, emDefaults, emHere, emNumbers, emValid, setEmNumbers} from '../lib/emergency';

type Props = NativeStackScreenProps<RootStackParamList, 'Emergency'>;

// Notrufnummern selbst eintragen (30.12., Entwurf docs/entwuerfe/notrufnummern.png)
export default function EmergencyScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const std = emDefaults(emHere());
  const [police, setPolice] = useState(emNumbers().police);
  const [call, setCall] = useState(emNumbers().call);
  const ok = emValid(police) && emValid(call);
  const save = () => {
    if (ok) {
      setEmNumbers({police, call});
      navigation.goBack();
    }
  };
  const field = (value: string, set: (s: string) => void, label: string) => (
    <TextInput
      value={value}
      onChangeText={v => set(emClean(v))}
      keyboardType="phone-pad"
      maxLength={24}
      accessibilityLabel={label}
      style={[styles.input, !emValid(value) && styles.bad]}
    />
  );
  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <ScreenHeader title={t('Notrufnummern')} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]} keyboardShouldPersistTaps="handled">
          <Text style={styles.intro}>
            {t('Diese Nummern erscheinen als Anruf-Knöpfe bei Alarm und SOS.')}{' '}
            {std.land ? t('Vorschlag für: {land}', {land: t(std.land)}) : t('Vorschlag: 112 – gilt in der ganzen EU und in vielen weiteren Ländern.')}
          </Text>
          <Text style={styles.sec}>{t('POLIZEI')}</Text>
          {field(police, setPolice, t('Polizei'))}
          <Text style={styles.hint}>{t('Steht beim Einbruch-Alarm als erster Knopf.')}</Text>
          <Text style={styles.sec}>{t('NOTRUF')}</Text>
          {field(call, setCall, t('Notruf'))}
          <Text style={styles.hint}>{t('Bei Feuer, Rauch, Wasser und beim SOS-Knopf.')}</Text>
          <Text style={styles.warn}>{t('Bitte nicht zum Testen anrufen. Prüfe die Nummern vor einer Reise ins Ausland.')}</Text>
          <Pressable onPress={save} disabled={!ok} accessibilityRole="button" style={({pressed}) => [styles.done, !ok && styles.dim, pressed && styles.pressed]}>
            <Text style={styles.doneText}>{t('Speichern')}</Text>
          </Pressable>
          <Pressable
            hitSlop={8}
            accessibilityRole="button"
            onPress={() => {
              setPolice(std.police);
              setCall(std.call);
            }}>
            <Text style={styles.reset}>{t('Auf Vorschlag zurücksetzen')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  content: {paddingHorizontal: 20, paddingTop: 8},
  intro: {color: colors.textSecondary, fontSize: 15, lineHeight: 21},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2, marginTop: 22, marginBottom: 7, marginHorizontal: 4},
  input: {
    color: colors.textPrimary,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 2,
  },
  bad: {borderColor: SOS_ORANGE},
  hint: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 8, marginHorizontal: 4},
  warn: {color: SOS_ORANGE, fontSize: 14, lineHeight: 19, fontWeight: '700', marginTop: 20, marginHorizontal: 4},
  done: {height: 50, borderRadius: 16, backgroundColor: colors.textPrimary, alignItems: 'center', justifyContent: 'center', marginTop: 20},
  dim: {opacity: 0.4},
  doneText: {color: colors.background, fontSize: 16, fontWeight: '800'},
  reset: {color: colors.textSecondary, fontSize: 14, fontWeight: '700', textAlign: 'center', textDecorationLine: 'underline', marginTop: 16},
  pressed: {opacity: 0.75},
});
