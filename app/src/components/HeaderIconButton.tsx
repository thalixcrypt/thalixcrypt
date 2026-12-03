// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {Pressable, Image, StyleSheet, ImageSourcePropType, View} from 'react-native';

type Props = {
  backgroundColor: string;
  onPress: () => void;
  // Entweder ein Bild (Totenkopf, Tresor) oder ein eigenes Symbol (z.B. Pfeil)
  source?: ImageSourcePropType;
  children?: React.ReactNode;
  iconScale?: number; // wie viel der Knopfflaeche das Symbol einnimmt
  size?: number;
  radius?: number; // Eckenrundung; Standard wie die anderen Knoepfe
  borderColor?: string; // Rahmen (dunkle Knöpfe mit grünem Symbol, 12.10.)
  autoWidth?: boolean; // wächst mit dem Inhalt (z.B. Nutzer-Zähler), mindestens so breit wie hoch
  accessibilityLabel: string;
};

// Eckig-runder Knopf oben rechts, wie im Mockup (Kill-Switch, Geheimer Bereich, Zurueck).
export default function HeaderIconButton({
  backgroundColor,
  onPress,
  source,
  children,
  iconScale = 0.7,
  size = 46,
  radius,
  borderColor,
  autoWidth,
  accessibilityLabel,
}: Props) {
  const iconSize = size * iconScale;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({pressed}) => [
        styles.base,
        {backgroundColor, height: size, borderRadius: radius ?? size * 0.24},
        autoWidth ? {minWidth: size, paddingHorizontal: 10} : {width: size},
        borderColor ? {borderWidth: 1, borderColor} : null,
        pressed && styles.pressed,
      ]}>
      {source ? (
        <Image source={source} style={{width: iconSize, height: iconSize}} resizeMode="contain" />
      ) : (
        <View>{children}</View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {alignItems: 'center', justifyContent: 'center'},
  pressed: {opacity: 0.75, transform: [{scale: 0.96}]},
});
