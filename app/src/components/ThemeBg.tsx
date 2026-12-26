// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, RadialGradient, Stop, Rect} from 'react-native-svg';
import {colors, isGlas} from '../theme/colors';

// Ruhiger Grau-Verlauf hinter der Glas-Optik (0.78). In „Bunt“ nichts – dort bleibt der schlichte dunkle Grund.
// Einmal gezeichnet, keine Bewegung → kaum Rechenlast.
export default function ThemeBg() {
  if (!colors.glass) {
    return null;
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="0.35" y2="1">
            <Stop offset="0" stopColor={colors.bgTop} />
            <Stop offset="1" stopColor={colors.bgBottom} />
          </LinearGradient>
          <RadialGradient id="h" cx="25%" cy="18%" r="55%">
            <Stop offset="0" stopColor={colors.bgTop} stopOpacity={0.9} />
            <Stop offset="1" stopColor={colors.bgTop} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#g)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#h)" />
        {isGlas ? <Auras /> : null}
      </Svg>
    </View>
  );
}

// Glas (14.12.): drei farbige Lichtscheine (Indigo oben links, Violett rechts, Cyan unten) – einmal gezeichnet, ohne Bewegung
const AURAS: [string, string, string, string, number][] = [
  ['a1', '18%', '14%', '#4B4FD8', 0.42],
  ['a2', '92%', '46%', '#7A3FC8', 0.28],
  ['a3', '10%', '88%', '#1F7FA8', 0.22],
];
function Auras() {
  return (
    <>
      <Defs>
        {AURAS.map(([id, cx, cy, c, o]) => (
          <RadialGradient key={id} id={id} cx={cx} cy={cy} r="55%">
            <Stop offset="0" stopColor={c} stopOpacity={o} />
            <Stop offset="1" stopColor={c} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      {AURAS.map(([id]) => (
        <Rect key={id} x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      ))}
    </>
  );
}
