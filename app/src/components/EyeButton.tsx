// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {Pressable} from 'react-native';
import Svg, {Path, Circle} from 'react-native-svg';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';

// Auge im Passwortfeld (User-Wunsch 11.10., seit 0.65 als eigener Baustein): Tippen zeigt/versteckt das Passwort.
export default function EyeButton({shown, onPress}: {shown: boolean; onPress: () => void}) {
  const color = shown ? colors.neonGreen : colors.iconMuted;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      style={({pressed}) => [{marginLeft: 8}, pressed && {opacity: 0.6}]}
      accessibilityRole="button"
      accessibilityLabel={shown ? t('Passwort verstecken') : t('Passwort anzeigen')}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
        <Path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
        <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.8} />
        {!shown && <Path d="M4 20L20 4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />}
      </Svg>
    </Pressable>
  );
}
