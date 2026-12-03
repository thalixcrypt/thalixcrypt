// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {Pressable, StyleSheet, Text, ViewStyle} from 'react-native';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {Guide, openGuide} from '../lib/help';

// Kleiner Knopf „Hilfe ›“ (02.12., Entwurf docs/entwuerfe/hilfe-knopf.png): öffnet die Bildanleitung zu genau dieser Funktion
export default function HelpPill({guide, style, color}: {guide: Guide; style?: ViewStyle; color?: string}) {
  const c = color ?? colors.accentText;
  return (
    <Pressable
      onPress={() => openGuide(guide)}
      hitSlop={8}
      accessibilityRole="link"
      accessibilityLabel={t('Hilfe')}
      style={({pressed}) => [styles.pill, {borderColor: c}, pressed && styles.pressed, style]}>
      <Text style={[styles.text, {color: c}]}>{t('Hilfe')} ›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {alignSelf: 'flex-start', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5},
  text: {fontSize: 13.5, fontWeight: '800'},
  pressed: {opacity: 0.7},
});
