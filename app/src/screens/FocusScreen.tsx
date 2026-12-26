// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {applyFocus, type Focus} from '../lib/uiPrefs';
import {HouseIcon, ChatBubbleIcon} from '../components/icons';

type Props = NativeStackScreenProps<RootStackParamList, 'Focus'>;

// „Wofür willst du thalixcrypt nutzen?“ (17.11., User, Entwurf docs/entwuerfe/profil-start.png) – einmal nach Anmelden/
// Registrieren. Setzt nur die Schalter unter Einstellungen → Darstellung (dort jederzeit änderbar), löscht nichts.

// 18.11.: Texte wie im Entwurf docs/entwuerfe/zuhause-start-frage.png (auch Startfrage der Einführung)
export const FOCUS_OPTIONS: Array<{v: Focus; label: () => string; sub: () => string}> = [
  {v: 'home', label: () => t('Nur Zuhause'), sub: () => t('Home Assistant: Alarm, Meldungen, Licht, Fernbedienung. Nachrichten an die Familie gehen trotzdem.')},
  {v: 'chat', label: () => t('Nur Messenger'), sub: () => t('Anonym schreiben mit Geheimem Bereich, Notruf und Totenkopf.')},
  {v: 'all', label: () => t('Beides'), sub: () => t('Messenger, Zuhause, Notizen und Passwort-Tresor.')},
]

export default function FocusScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const [pick, setPick] = useState<Focus>('all');

  const done = () => {
    applyFocus(pick);
    navigation.reset({index: pick === 'home' ? 1 : 0, routes: pick === 'home' ? [{name: 'Chats', params: {tab: true}}, {name: 'Home', params: {tab: true}}] : [{name: 'Chats', params: {tab: true}}]} as never);
  };

  const icon = (v: Focus, on: boolean) => {
    const c = on ? colors.onNeon : colors.neonGreen;
    return v === 'home' ? <HouseIcon size={22} color={c} /> : v === 'chat' ? <ChatBubbleIcon size={22} color={c} /> : <Text style={[styles.star, {color: c}]}>✦</Text>;
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20}]}>
      <ThemeBg />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>{t('Wofür willst du thalixcrypt nutzen?')}</Text>
        <Text style={styles.intro}>{t('Du kannst das jederzeit in den Einstellungen ändern.')}</Text>
        {FOCUS_OPTIONS.map(o => {
          const on = o.v === pick;
          return (
            <Pressable key={o.v} onPress={() => setPick(o.v)} style={({pressed}) => [styles.opt, on && styles.optOn, pressed && {opacity: 0.85}]}>
              <View style={[styles.ic, on && styles.icOn]}>{icon(o.v, on)}</View>
              <View style={styles.optText}>
                <Text style={styles.optTitle}>{o.label()}</Text>
                <Text style={styles.optSub}>{o.sub()}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable onPress={done} style={({pressed}) => [styles.btn, pressed && {opacity: 0.85}]}>
        <Text style={styles.btnText}>{t('Weiter')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background, paddingHorizontal: 20},
  scroll: {paddingBottom: 20},
  title: {color: colors.textPrimary, fontSize: 28, fontWeight: '900', lineHeight: 33},
  intro: {color: colors.textSecondary, fontSize: 14, marginTop: 8, marginBottom: 20},
  opt: {flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: colors.surfaceAlt, borderRadius: 18, padding: 14, marginBottom: 10, borderWidth: 1.5, borderColor: colors.border},
  optOn: {borderColor: colors.neonGreen},
  ic: {width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.neonGreen + '22'},
  icOn: {backgroundColor: colors.neonGreen},
  star: {fontSize: 22, fontWeight: '900'},
  optText: {flex: 1},
  optTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  optSub: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginTop: 3},
  hint: {color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8},
  btn: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
});
