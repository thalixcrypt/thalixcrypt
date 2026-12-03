// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, StyleSheet, LayoutChangeEvent} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import {guardScreen} from '../lib/screenGuard';
import Svg, {Path} from 'react-native-svg';
import {colors} from '../theme/colors';
import {LockIcon} from './icons';

// Schmaler Warnstreifen-Banner des Geheimen Bereichs (neongelb/schwarz, wie Absperrband),
// mit weiss umrandetem Kreis und Vorhaengeschloss in der Mitte. Masse aus dem Mockup.
const HEIGHT = 24;
const PERIOD = 27; // Abstand von Streifen zu Streifen
const STRIPE = 15; // Breite des lila Streifens
const CIRCLE = 42;

// label (0.24): statt des Schlosses ein Wort in der Mitte, z.B. "NOTIZEN" / "PASSWORT-TRESOR" (User-Wunsch 12.10.)
export default function SecretBanner({label}: {label?: string} = {}) {
  const [width, setWidth] = useState(0);
  // Jede Seite des Geheimen Bereichs zeigt dieses Band (mit Schloss) → solange sie vorne ist: keine Screenshots
  const focused = useIsFocused();
  useEffect(() => (focused && !label ? guardScreen() : undefined), [focused, label]);
  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  let d = '';
  for (let x = -HEIGHT - PERIOD; x < width + PERIOD; x += PERIOD) {
    // schraeger Streifen "/" als Parallelogramm
    d += `M${x} ${HEIGHT}L${x + HEIGHT} 0L${x + HEIGHT + STRIPE} 0L${x + STRIPE} ${HEIGHT}Z`;
  }

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <View style={styles.stripes}>
        {width > 0 && (
          <Svg width={width} height={HEIGHT}>
            <Path d={d} fill={colors.bannerStripe} />
          </Svg>
        )}
      </View>
      {label ? (
        <View style={styles.pill}>
          <Text style={styles.pillText}>{label}</Text>
        </View>
      ) : (
        <View style={styles.circle}>
          <LockIcon size={25} color="#FFFFFF" holeColor="#0A0C0A" />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {height: CIRCLE, justifyContent: 'center', alignItems: 'center'},
  stripes: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: (CIRCLE - HEIGHT) / 2,
    height: HEIGHT,
    backgroundColor: colors.bannerBg,
  },
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#0A0C0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {width: 19, height: 19},
  pill: {
    height: CIRCLE - 6,
    paddingHorizontal: 16,
    borderRadius: (CIRCLE - 6) / 2,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#0A0C0A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 1.6},
});
