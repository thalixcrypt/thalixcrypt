// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {t} from '../lib/i18n';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {colors} from '../theme/colors';

// Hinweis oben in der Chat-Liste: "2 Kontaktanfragen" → öffnet die Anfragen-Seite
export default function RequestsBanner({
  names,
  outgoingCount,
  accent,
  onPress,
}: {
  names: string[];
  outgoingCount: number;
  accent: string;
  onPress: () => void;
}) {
  if (!names.length && !outgoingCount) {
    return null;
  }
  const n = names.length;
  // 24.10.: übersetzt (vorher fest deutsch – ein Tester fand es in der englischen App)
  const title = n === 0 ? t('Deine Anfragen') : n === 1 ? t('1 Kontaktanfrage') : t('{n} Kontaktanfragen', {n});
  const sub =
    n === 0
      ? outgoingCount === 1
        ? t('1 wartet auf Antwort')
        : t('{n} warten auf Antwort', {n: outgoingCount})
      : n === 1
      ? `@${names[0]} ` + t('möchte mit dir schreiben')
      : t('@{name} und {n} weitere', {name: names[0], n: n - 1});
  return (
    <Pressable
      onPress={onPress}
      style={({pressed}) => [styles.box, n > 0 && {borderColor: accent + '88'}, pressed && {opacity: 0.8}]}>
      <View style={[styles.icon, n > 0 && {backgroundColor: accent}]}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path
            d="M15 19c0-2.2-2.7-4-6-4s-6 1.8-6 4M9 12a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM19 8v6M16 11h6"
            stroke={n > 0 ? colors.onNeon : colors.textPrimary}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      </View>
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Text style={[styles.go, {color: n > 0 ? accent : colors.textSecondary}]}>{t('Ansehen →')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  body: {flex: 1},
  title: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  sub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  go: {fontSize: 13, fontWeight: '800', marginLeft: 8},
});
