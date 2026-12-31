// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {ChevronLeftIcon} from './icons';
import {t} from '../lib/i18n';

// Kopfzeile fuer Unterseiten: Zurueck-Pfeil + grosser Titel
export default function ScreenHeader({title, onBack, right}: {title: string; onBack: () => void; right?: React.ReactNode}) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityLabel={t('Zurück')} style={styles.back}>
        <ChevronLeftIcon size={26} color={colors.textPrimary} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8},
  back: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  title: {flex: 1, color: colors.textPrimary, fontSize: 24, fontWeight: '900', letterSpacing: -0.4, marginLeft: 2},
  right: {minWidth: 44, alignItems: 'flex-end'},
});
