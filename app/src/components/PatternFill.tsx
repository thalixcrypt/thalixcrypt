// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {StyleSheet, View, StyleProp, ViewStyle} from 'react-native';
import Svg, {Defs, Pattern, Rect, Circle, Path, LinearGradient, RadialGradient, Stop} from 'react-native-svg';

// Muster für Kontaktfarben (0.75, User-Entwurf docs/entwuerfe/kontaktfarben.png): liegt hinter Blasen und Kästchen.
// pat 0 = keins, 1–16 = Muster in der Kontaktfarbe. Zart gehalten, damit die Schrift lesbar bleibt.
// Nur auf diesem Handy (meta.people[..].pat) – wird nie verschickt.
export const PATTERN_COUNT = 16;

const L = 'rgba(255,255,255,0.32)'; // helle Linien
const D = 'rgba(0,0,0,0.16)'; // dunkle Linien

function tile(id: string, size: number, body: React.ReactNode, rotate?: number) {
  return (
    <Pattern id={id} patternUnits="userSpaceOnUse" width={size} height={size} patternTransform={rotate ? `rotate(${rotate})` : undefined}>
      {body}
    </Pattern>
  );
}

// Ein Muster als <Defs>-Eintrag (Füllung per url(#p)) oder als fertige Fläche (Verläufe)
function defs(pat: number, color: string) {
  switch (pat) {
    case 1: return tile('p', 9, <Rect x={6} y={0} width={3} height={9} fill={L} />, 45); // Streifen schräg
    case 2: return tile('p', 8, <Rect x={0} y={6} width={8} height={2} fill={D} />); // Streifen quer
    case 3: return tile('p', 9, <Rect x={6} y={0} width={3} height={9} fill={L} />); // Streifen längs
    case 4: return tile('p', 9, <Circle cx={4.5} cy={4.5} r={2} fill={L} />); // Punkte fein
    case 5: return tile('p', 12, <Circle cx={6} cy={6} r={2.8} fill={D} />); // Punkte grob
    case 6: return tile('p', 12, <><Rect x={0} y={0} width={6} height={6} fill={L} /><Rect x={6} y={6} width={6} height={6} fill={L} /></>); // Karo
    case 10: return tile('p', 12, <Path d="M0 6 Q3 2 6 6 T12 6" stroke={L} strokeWidth={2} fill="none" />); // Wellen
    case 11: return tile('p', 10, <><Rect x={4} y={0} width={1} height={10} fill={D} /><Rect x={9} y={0} width={1} height={10} fill={L} /></>, 45); // Doppelstreifen
    case 12: return tile('p', 10, <><Rect x={0} y={0} width={5} height={5} fill={L} /><Rect x={5} y={5} width={5} height={5} fill={L} /></>, 45); // Rauten
    case 13: return tile('p', 7, <Rect x={5} y={0} width={2} height={7} fill={L} />, 60); // feine Schräge
    case 15: return tile('p', 12, <Path d="M0 9 L3 3 L6 9 L9 3 L12 9" stroke={L} strokeWidth={2} fill="none" />); // Zickzack
    case 7: case 8: case 9: {
      const [a, b] = pat === 7 ? [color, '#FFD84D'] : pat === 8 ? [color, '#7B61FF'] : ['#4FC3F7', color];
      return (
        <LinearGradient id="p" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={a} />
          <Stop offset="1" stopColor={b} />
        </LinearGradient>
      );
    }
    case 14:
      return (
        <RadialGradient id="p" cx="30%" cy="30%" r="70%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.4} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      );
    case 16:
      return (
        <LinearGradient id="p" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.5" stopColor={color} />
          <Stop offset="0.5" stopColor="#FFD84D" />
        </LinearGradient>
      );
    default:
      return null;
  }
}

export default function PatternFill({color, pat, radius = 0, style}: {color: string; pat?: number; radius?: number; style?: StyleProp<ViewStyle>}) {
  if (!pat || pat < 1 || pat > PATTERN_COUNT) {
    return null;
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, {borderRadius: radius, overflow: 'hidden'}, style]}>
      <Svg width="100%" height="100%">
        <Defs>{defs(pat, color)}</Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={color} />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#p)" />
      </Svg>
    </View>
  );
}
