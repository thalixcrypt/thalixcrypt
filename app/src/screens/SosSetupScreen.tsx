// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useMemo, useState} from 'react';
import HelpPill from '../components/HelpPill';
import {View, Text, Pressable, StyleSheet, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ScreenHeader from '../components/ScreenHeader';
import ThemeBg from '../components/ThemeBg';
import Avatar from '../components/Avatar';
import {SOS_ORANGE} from '../components/SosButton';
import {useAppState} from '../state/AppState';
import {locationAllowed} from '../lib/location';
import {t} from '../lib/i18n';
import {emNumbers} from '../lib/emergency';
import {isSupport} from '../lib/support';
import {HOME_NAME} from '../components/HomeInviteCard';
import {currentHomeBot} from '../home/homeStore';

type Props = NativeStackScreenProps<RootStackParamList, 'SosSetup'>;

// Notfall-Kontakte für den SOS-Knopf (26.10.): bis zu 5 Kontakte, liegt verschlüsselt nur auf diesem Handy.
const MAX = 5;

export default function SosSetupScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {openChats, secretChats, messenger} = useAppState();
  const [picked, setPicked] = useState<string[]>(messenger.sosContacts);
  const people = useMemo(() => {
    const seen = new Map<string, (typeof openChats)[number]>();
    for (const c of [...openChats, ...secretChats]) {
      // 02.12.: Zuhause-Konto und Support können im Notfall nicht helfen → nicht anbieten
      const bot = (c.partner || '').toLowerCase() === (currentHomeBot() || '').toLowerCase() || HOME_NAME.test(c.partner || '') || isSupport(c.partner);
      if (c.partner && !c.pending && !c.isGroup && !bot && !seen.has(c.partner.toLowerCase())) {
        seen.set(c.partner.toLowerCase(), c);
      }
    }
    return [...seen.entries()].sort((a, b) => a[1].username.localeCompare(b[1].username, 'de', {sensitivity: 'base'}));
  }, [openChats, secretChats]);
  const toggle = (k: string) =>
    setPicked(p => (p.includes(k) ? p.filter(x => x !== k) : p.length >= MAX ? p : [...p, k]));
  const save = async () => {
    messenger.setSosContacts(picked);
    if (picked.length) {
      await locationAllowed().catch(() => false); // einmal um Erlaubnis fragen, nicht erst im Notfall
    }
    navigation.goBack();
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <ScreenHeader title={t('Notfall-Kontakte')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 110}]}>
        <Text style={styles.intro}>
          {t('Hältst du oben den SOS-Knopf 2 Sekunden fest, bekommen diese Kontakte nach 5 Sekunden einen Notruf mit deinem Standort – verschlüsselt. Bis zu 5 Kontakte.')}
        </Text>
        <Text style={styles.warn}>{t('SOS ersetzt nicht {nr}: Polizei und Rettungsdienst werden nicht benachrichtigt.', {nr: emNumbers().call})}</Text>
        <HelpPill guide="sos" color="#FF9A3C" style={{marginBottom: 14}} />
        {people.length === 0 ? <Text style={styles.empty}>{t('Du hast noch keine Kontakte.')}</Text> : null}
        {people.map(([k, c]) => {
          const on = picked.includes(k);
          return (
            <Pressable key={k} style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => toggle(k)} accessibilityRole="checkbox" accessibilityState={{checked: on}}>
              <View style={[styles.box, on && styles.boxOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
              <Avatar chat={c} size={38} />
              <Text style={styles.name} numberOfLines={1}>
                {c.username}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable style={({pressed}) => [styles.save, {bottom: insets.bottom + 20}, pressed && styles.pressed]} onPress={save} accessibilityRole="button">
        <Text style={styles.saveText}>{picked.length ? t('Speichern ({n})', {n: picked.length}) : t('Speichern – SOS aus')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8},
  intro: {color: colors.textSecondary, fontSize: 15.5, lineHeight: 22},
  warn: {color: SOS_ORANGE, fontSize: 14, fontWeight: '700', marginTop: 10, marginBottom: 16},
  empty: {color: colors.textMuted, fontSize: 15, marginTop: 20},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line},
  pressed: {opacity: 0.7},
  box: {width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  boxOn: {backgroundColor: SOS_ORANGE, borderColor: SOS_ORANGE},
  tick: {color: '#111', fontWeight: '900', fontSize: 15},
  name: {flex: 1, color: colors.textPrimary, fontSize: 16.5, fontWeight: '700', marginLeft: 12},
  save: {position: 'absolute', left: 20, right: 20, backgroundColor: SOS_ORANGE, borderRadius: 20, paddingVertical: 17, alignItems: 'center'},
  saveText: {color: '#111', fontSize: 17, fontWeight: '900'},
});
