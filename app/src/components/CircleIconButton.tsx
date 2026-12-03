// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {Pressable, Text, StyleSheet} from 'react-native';

type Props = {
  backgroundColor: string;
  textColor: string;
  label: string; // Platzhalter-Symbol (Emoji/Zeichen), bis echte Icons eingebaut werden
  onPress: () => void;
  size?: number;
};

// Einfacher runder Knopf fuer die Symbole oben rechts (Kill-Switch, Safe, Zurueck-Pfeil).
// Nutzt bewusst noch keine Icon-Bibliothek, um erstmal ohne Zusatz-Installation lauffaehig zu sein.
export default function CircleIconButton({
  backgroundColor,
  textColor,
  label,
  onPress,
  size = 40,
}: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.base,
        {
          backgroundColor,
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}>
      <Text style={[styles.label, {color: textColor, fontSize: size * 0.5}]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {alignItems: 'center', justifyContent: 'center'},
  label: {fontWeight: '700'},
});
