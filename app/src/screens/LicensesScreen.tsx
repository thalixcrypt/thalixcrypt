// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, FlatList} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors, monoFont} from '../theme/colors';
import {ChevronLeftIcon} from '../components/icons';
import {t} from '../lib/i18n';
import LICENSES from '../legal/licenses.json';

type Props = NativeStackScreenProps<RootStackParamList, 'Licenses'>;
type Item = {name: string; version: string; license: string; copyright: string[]};

// Open-Source-Lizenzen (0.59): Bausteine, die in der App stecken, mit Copyright-Hinweis + jeder Lizenz im Wortlaut.
// Erzeugt von tools/licenses.mjs (nach neuen Paketen neu laufen lassen).
const data = LICENSES as {items: Item[]; texts: Record<string, string>};
const KINDS = Object.keys(data.texts);

export default function LicensesScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<string | null>(null);

  const header = (
    <View>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{t('Open-Source-Lizenzen')}</Text>
      </View>
      <Text style={styles.intro}>
        {t('thalixcrypt baut auf freier Software auf. Danke an alle, die sie geschrieben haben! Hier stehen alle Bausteine mit ihren Lizenzen.')}
      </Text>
      <Text style={styles.section}>{t('Lizenztexte')}</Text>
      {KINDS.map(k => (
        <View key={k} style={styles.card}>
          <Pressable onPress={() => setOpen(o => (o === k ? null : k))} style={styles.kindRow} hitSlop={4}>
            <Text style={styles.kind}>{k}</Text>
            <Text style={styles.toggle}>{open === k ? t('zuklappen') : t('anzeigen')}</Text>
          </Pressable>
          {open === k ? <Text style={styles.text}>{data.texts[k]}</Text> : null}
        </View>
      ))}
      <Text style={styles.section}>{t('Bausteine ({n})', {n: data.items.length})}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <ThemeBg />
      <FlatList
        data={data.items}
        keyExtractor={i => i.name}
        ListHeaderComponent={header}
        contentContainerStyle={{paddingTop: insets.top + 6, paddingBottom: insets.bottom + 30, paddingHorizontal: 18}}
        renderItem={({item}) => (
          <View style={styles.item}>
            <Text style={styles.name}>
              {item.name}
              {item.version ? <Text style={styles.meta}>{'  ' + item.version}</Text> : null}
            </Text>
            <Text style={styles.meta}>{item.license}</Text>
            {item.copyright.map(c => (
              <Text key={c} style={styles.copy}>
                {c}
              </Text>
            ))}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  top: {flexDirection: 'row', alignItems: 'center', marginBottom: 12},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 21},
  section: {color: colors.textMuted, fontFamily: monoFont, fontSize: 12, letterSpacing: 1.2, marginTop: 24, marginBottom: 8, textTransform: 'uppercase'},
  card: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 12, marginBottom: 8, padding: 12},
  kindRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  kind: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  toggle: {color: colors.neonGreen, fontSize: 13, fontWeight: '700'},
  text: {color: colors.textSecondary, fontFamily: monoFont, fontSize: 10.5, lineHeight: 15, marginTop: 10},
  item: {paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border},
  name: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
  meta: {color: colors.textMuted, fontFamily: monoFont, fontSize: 11.5, fontWeight: '400', marginTop: 2},
  copy: {color: colors.textSecondary, fontSize: 11.5, marginTop: 2},
});
