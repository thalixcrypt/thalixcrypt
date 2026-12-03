// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useRef} from 'react';
import {Animated, Image, PanResponder, StyleSheet, View, type GestureResponderEvent} from 'react-native';

// Foto in der Vollansicht zoomen (0.81, User 23.10.): zwei Finger = zoomen (1–5×), ein Finger = verschieben (nur gezoomt),
// Doppeltipp = 2,5× an der Stelle bzw. zurück. Ohne Zusatzpaket – PanResponder + native Animation.
// 07.11.: ungezoomt seitlich wischen = nächstes/voriges Foto (onSwipe, Bild folgt dem Finger).
const MAX = 5;

type Pt = {x: number; y: number};
const pts = (e: GestureResponderEvent): Pt[] => e.nativeEvent.touches.map(t => ({x: t.pageX, y: t.pageY}));
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});

export default function ZoomImage({uri, onSwipe}: {uri: string; onSwipe?: (dir: 1 | -1) => boolean}) {
  const swipeRef = useRef(onSwipe);
  swipeRef.current = onSwipe;
  const pinched = useRef(false); // in dieser Geste schon mit zwei Fingern gezoomt → kein Bildwechsel
  const box = useRef({x: 0, y: 0, w: 1, h: 1});
  const cur = useRef({s: 1, x: 0, y: 0}); // aktueller Stand
  const start = useRef({s: 1, x: 0, y: 0, n: 0, d: 1, m: {x: 0, y: 0} as Pt, p: {x: 0, y: 0} as Pt});
  const tap = useRef({at: 0, moved: false, t0: 0});
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;

  const center = () => ({x: box.current.x + box.current.w / 2, y: box.current.y + box.current.h / 2});
  // nicht weiter schieben, als das vergrößerte Bild reicht
  const clamp = (s: number, x: number, y: number) => {
    const mx = ((s - 1) * box.current.w) / 2;
    const my = ((s - 1) * box.current.h) / 2;
    return {s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y))};
  };
  const show = (v: {s: number; x: number; y: number}, animate = false) => {
    cur.current = v;
    if (animate) {
      Animated.parallel([
        Animated.spring(scale, {toValue: v.s, useNativeDriver: true, friction: 8}),
        Animated.spring(tx, {toValue: v.x, useNativeDriver: true, friction: 8}),
        Animated.spring(ty, {toValue: v.y, useNativeDriver: true, friction: 8}),
      ]).start();
    } else {
      scale.setValue(v.s);
      tx.setValue(v.x);
      ty.setValue(v.y);
    }
  };
  // Ausgangslage für die laufende Geste merken (auch wenn ein zweiter Finger dazukommt oder einer abhebt)
  const begin = (p: Pt[]) => {
    const c = cur.current;
    start.current = {s: c.s, x: c.x, y: c.y, n: p.length, d: p.length > 1 ? dist(p[0], p[1]) : 1, m: p.length > 1 ? mid(p[0], p[1]) : p[0], p: p[0]};
  };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        tap.current = {...tap.current, moved: false, t0: Date.now()};
        pinched.current = false;
        begin(pts(e));
      },
      onPanResponderMove: e => {
        const p = pts(e);
        if (!p.length) {
          return;
        }
        if (p.length !== start.current.n) {
          begin(p);
          return;
        }
        const st = start.current;
        const c = center();
        if (p.length > 1) {
          tap.current.moved = true;
          pinched.current = true;
          const s = Math.max(0.8, Math.min(MAX, (st.s * dist(p[0], p[1])) / st.d));
          const m = mid(p[0], p[1]);
          // Punkt unter den Fingern bleibt unter den Fingern
          const qx = (st.m.x - c.x - st.x) / st.s;
          const qy = (st.m.y - c.y - st.y) / st.s;
          show(clamp(s, m.x - c.x - s * qx, m.y - c.y - s * qy));
        } else {
          const dx = p[0].x - st.p.x;
          const dy = p[0].y - st.p.y;
          if (Math.abs(dx) + Math.abs(dy) > 8) {
            tap.current.moved = true;
          }
          if (cur.current.s > 1.01) {
            show(clamp(cur.current.s, st.x + dx, st.y + dy));
          } else if (swipeRef.current && !pinched.current && Math.abs(dx) > Math.abs(dy)) {
            tx.setValue(dx); // ungezoomt: Bild folgt dem Finger zur Seite
          }
        }
      },
      onPanResponderRelease: (e, g) => {
        const now = Date.now();
        if (swipeRef.current && !pinched.current && cur.current.s <= 1.01 && Math.abs(g.dx) > Math.abs(g.dy)) {
          const far = Math.abs(g.dx) > 70 || (Math.abs(g.dx) > 25 && Math.abs(g.vx) > 0.4);
          if (far && swipeRef.current(g.dx < 0 ? 1 : -1)) {
            return; // neues Foto kommt (eigene ZoomImage)
          }
          if (Math.abs(g.dx) > 8) {
            show({s: 1, x: 0, y: 0}, true);
            return;
          }
        }
        const quick = !tap.current.moved && now - tap.current.t0 < 300;
        if (quick && now - tap.current.at < 320) {
          // Doppeltipp: an der Stelle 2,5× – oder zurück auf ganz
          tap.current.at = 0;
          if (cur.current.s > 1.01) {
            show({s: 1, x: 0, y: 0}, true);
          } else {
            const c = center();
            const s = 2.5;
            const px = e.nativeEvent.pageX - c.x;
            const py = e.nativeEvent.pageY - c.y;
            show(clamp(s, -px * (s - 1), -py * (s - 1)), true);
          }
          return;
        }
        tap.current.at = quick ? now : 0;
        if (cur.current.s < 1.05) {
          show({s: 1, x: 0, y: 0}, true);
        }
      },
    }),
  ).current;

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={e => {
        const {width, height} = e.nativeEvent.layout;
        box.current = {x: 0, y: 0, w: width, h: height};
      }}
      {...responder.panHandlers}>
      <Animated.View style={[StyleSheet.absoluteFill, {transform: [{translateX: tx}, {translateY: ty}, {scale}]}]}>
        <Image source={{uri}} style={StyleSheet.absoluteFill} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}
