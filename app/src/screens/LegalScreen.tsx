// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView, Linking} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {ChevronLeftIcon} from '../components/icons';
import legal from '../legal/rechtliches.json';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'Legal'>;
type Kind = 'nutzung' | 'datenschutz' | 'impressum';

// Datenschutzerklärung + Impressum (12.10.). Text steht in legal/rechtliches.json – dieselbe Datei
// liegt auch beim Server (Webseiten /datenschutz und /impressum), beide immer gleich halten.
// Erreichbar: Profil → „Datenschutz & Impressum“ und im Onboarding unter „Konto anlegen“.
// Seit 0.60 auch die Nutzungsbedingungen (Reiter „Bedingungen“, Webseite /nutzungsbedingungen).
export default function LegalScreen({navigation, route}: Props) {
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<Kind>(route.params.kind);

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{t('Rechtliches')}</Text>
      </View>

      <View style={styles.tabs}>
        {(['nutzung', 'datenschutz', 'impressum'] as const).map(k => (
          <Pressable key={k} onPress={() => setKind(k)} style={[styles.tab, kind === k && styles.tabActive]}>
            <Text style={[styles.tabText, kind === k && styles.tabTextActive]}>
              {k === 'nutzung' ? 'Bedingungen' : k === 'datenschutz' ? 'Datenschutz' : 'Impressum'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView key={kind} contentContainerStyle={{paddingBottom: insets.bottom + 30}}>
        <Text style={styles.title}>{kind === 'nutzung' ? 'Nutzungsbedingungen' : kind === 'datenschutz' ? 'Datenschutzerklärung' : 'Impressum'}</Text>
        <Text style={styles.stand}>Stand {legal.stand}</Text>
        {legal[kind].map((sec: {title?: string; lines: string[]; neu?: boolean}, i: number) => (
          <View key={i} style={styles.section}>
            {sec.title ? (
              <Text style={styles.h2}>
                {sec.title}
                {sec.neu ? <Text style={styles.neu}>{'  NEU  '}</Text> : null}
              </Text>
            ) : null}
            {sec.lines.map((l, j) => (
              <Line key={j} text={l} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

// Eine Zeile: „• “ am Anfang = Aufzählung, https-Adressen sind antippbar
function Line({text}: {text: string}) {
  const bullet = text.startsWith('• ');
  const body = bullet ? text.slice(2) : text;
  const parts = body.split(/(https:\/\/\S+)/);
  const content = parts.map((p, i) =>
    p.startsWith('https://') ? (
      <Text key={i} style={styles.link} onPress={() => Linking.openURL(p)}>
        {p}
      </Text>
    ) : (
      p
    ),
  );
  return bullet ? (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={[styles.p, styles.flex]}>{content}</Text>
    </View>
  ) : (
    <Text style={styles.p}>{content}</Text>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background, paddingHorizontal: 18},
  flex: {flex: 1},
  top: {flexDirection: 'row', alignItems: 'center', marginBottom: 12},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  tabs: {flexDirection: 'row', marginBottom: 14},
  tab: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  tabActive: {backgroundColor: colors.neonGreen},
  tabText: {color: colors.textOnSurface, fontSize: 13.5, fontWeight: '600'},
  tabTextActive: {color: colors.onNeon, fontWeight: '800'},
  title: {color: colors.textPrimary, fontSize: 24, fontWeight: '800', marginTop: 4},
  stand: {color: colors.textMuted, fontSize: 12.5, marginTop: 4, marginBottom: 6},
  section: {marginTop: 14},
  h2: {color: colors.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 6},
  p: {color: colors.textOnSurface, fontSize: 14, lineHeight: 21, marginBottom: 6},
  link: {color: colors.neonGreen},
  neu: {color: '#0E0E0C', backgroundColor: '#ECFF00', fontSize: 11, fontWeight: '900'}, // geänderte Abschnitte (24.11.)
  bulletRow: {flexDirection: 'row'},
  bulletDot: {color: colors.neonGreen, fontSize: 14, lineHeight: 21, width: 16},
});
