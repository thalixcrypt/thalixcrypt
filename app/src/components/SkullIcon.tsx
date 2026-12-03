// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef} from 'react';
import {AccessibilityInfo, Animated, Easing, StyleSheet, View} from 'react-native';
import Svg, {Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop} from 'react-native-svg';

// Totenkopf mit glühenden Augen (0.45, User-Wahl 14.10., Entwurf docs/entwuerfe/totenkopf-augen.png + totenkopf-glow-4s.mp4).
// Selbst gezeichnet (kein Emoji). Die Augen pulsieren langsam: 2 s heller, 2 s dunkler.
// Die Animation läuft über den nativen Treiber (nur die Deckkraft einer Ebene) – kostet praktisch keine Rechenzeit.
// „Animationen reduzieren“ am Handy → Augen leuchten ruhig.

const PULSE_MS = 2000; // eine Richtung; ganzer Durchgang = 4 s
const MIN_GLOW = 0.12;

// Kopf-Umriss, Mitte bei 100/100
const SKULL =
  'M100 22c-40 0-66 28-66 64 0 20 8 34 20 42v16c0 9 7 15 15 15h62c8 0 15-6 15-15v-16c12-8 20-22 20-42 0-36-26-64-66-64z';
const NOSE = 'M100 108c-5 0-10 9-10 14 0 3 3 4 5 2l5-4 5 4c2 2 5 1 5-2 0-5-5-14-10-14z';
const TEETH = [68, 81, 94, 107, 120];

// badge = mit rotem Hintergrund (Knopf), sonst nur der Kopf
export default function SkullIcon({size, badge, radius}: {size: number; badge?: boolean; radius?: number}) {
  const glow = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduce => {
        if (!alive || reduce) {
          return;
        }
        const ease = Easing.inOut(Easing.sin);
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(glow, {toValue: MIN_GLOW, duration: PULSE_MS, easing: ease, useNativeDriver: true}),
            Animated.timing(glow, {toValue: 1, duration: PULSE_MS, easing: ease, useNativeDriver: true}),
          ]),
        );
        loop.start();
      });
    return () => {
      alive = false;
      loop?.stop();
    };
  }, [glow]);

  // ohne Hintergrund: nur den Kopf zeigen (Ausschnitt um den Kopf)
  const viewBox = badge ? '0 0 200 200' : '30 18 140 145';
  const head = badge ? 'translate(16 18) scale(.84)' : undefined;
  const r = radius != null ? (radius / size) * 200 : 52;

  return (
    <View style={{width: size, height: size}}>
      <Svg width={size} height={size} viewBox={viewBox}>
        <Defs>
          <LinearGradient id="skRed" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#B42A2A" />
            <Stop offset="1" stopColor="#8E1C1F" />
          </LinearGradient>
          <RadialGradient id="skBone" cx="38%" cy="28%" r="80%">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.55" stopColor="#eceae6" />
            <Stop offset="1" stopColor="#a9a7a2" />
          </RadialGradient>
          <RadialGradient id="skSocket" cx="50%" cy="40%" r="60%">
            <Stop offset="0" stopColor="#050505" />
            <Stop offset="0.7" stopColor="#1c1c1c" />
            <Stop offset="1" stopColor="#5a5856" />
          </RadialGradient>
          <LinearGradient id="skShine" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        {badge ? <Rect x="0" y="0" width="200" height="200" rx={r} fill="url(#skRed)" /> : null}
        <G transform={head}>
          {/* weicher Schatten unter dem Kopf */}
          <Path d={SKULL} fill="#3a0606" opacity={0.35} transform="translate(0 5)" />
          <Path d={SKULL} fill="url(#skBone)" />
          <Ellipse cx="82" cy="46" rx="26" ry="12" fill="url(#skShine)" opacity={0.75} transform="rotate(-18 82 46)" />
          <Ellipse cx="74" cy="92" rx="20" ry="19" fill="url(#skSocket)" />
          <Ellipse cx="126" cy="92" rx="20" ry="19" fill="url(#skSocket)" />
          {/* glimmende Pupillen (bleiben, wenn das Glühen schwach ist) */}
          <Ellipse cx="74" cy="92" rx="5" ry="5" fill="#5a0b08" />
          <Ellipse cx="126" cy="92" rx="5" ry="5" fill="#5a0b08" />
          <Path d={NOSE} fill="#2a2827" />
          {TEETH.map((x, i) => (
            <Rect key={x} x={x} y="134" width="12.5" height={i === 0 || i === 4 ? 20 : 21} rx="4" fill="#fbfaf8" stroke="#8d8a85" strokeWidth="1.6" />
          ))}
        </G>
      </Svg>
      {/* Glühen als eigene Ebene: nur ihre Deckkraft wird animiert */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {opacity: glow}]}>
        <Svg width={size} height={size} viewBox={viewBox}>
          <Defs>
            <RadialGradient id="skHalo" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#ff2a1a" stopOpacity="0.85" />
              <Stop offset="1" stopColor="#ff2a1a" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="skGlow" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#fff1ea" />
              <Stop offset="0.3" stopColor="#ff4a36" />
              <Stop offset="0.75" stopColor="#b3120b" />
              <Stop offset="1" stopColor="#5a0b08" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <G transform={head}>
            <Ellipse cx="74" cy="92" rx="24" ry="23" fill="url(#skHalo)" />
            <Ellipse cx="126" cy="92" rx="24" ry="23" fill="url(#skHalo)" />
            <Ellipse cx="74" cy="92" rx="12" ry="11.5" fill="url(#skGlow)" />
            <Ellipse cx="126" cy="92" rx="12" ry="11.5" fill="url(#skGlow)" />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}
