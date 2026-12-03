// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Server-Puls (User 15.11., Entwurf docs/entwuerfe/zuhause-server-puls.png): der Zuhause-Bot fragt den thalixcrypt-Server
// jede Minute an. Oben läuft ein Herzschlag (grün = erreichbar, rot + flach = Ausfall), darunter 24 Stunden in halben
// Stunden mit Uhrzeit-Leiste und der Uhrzeit jedes Ausfalls.
import React, {useEffect, useRef, useState} from 'react';
import {AccessibilityInfo, Animated, Easing, StyleSheet, Text, View} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {colors} from '../theme/colors';
import {t, dateLocale, decimal} from '../lib/i18n';
import type {HaItem} from '../home/haModel';

const GREEN = '#5DD67A';
const RED = '#F0466E';
const BAR_OK = '#5DBB4F';
const BAR_BAD = '#E5534B';
const BEAT = 92; // Abstand zweier Schläge in Punkten
const H = 46;
const MID = 24;

// ein Schlag: flach – Zacke hoch – tief – klein hoch – flach
const beatPath = (x0: number) =>
  ` L${x0 + BEAT * 0.35} ${MID} L${x0 + BEAT * 0.45} ${MID - 17} L${x0 + BEAT * 0.55} ${MID + 13} L${x0 + BEAT * 0.65} ${MID - 6} L${x0 + BEAT * 0.72} ${MID} L${x0 + BEAT} ${MID}`;
const wave = (w: number, beats: number) => {
  let d = `M0 ${MID}`;
  for (let x = 0, n = 0; x < w; x += BEAT, n++) {
    d += n < beats ? beatPath(x) : ` L${x + BEAT} ${MID}`;
  }
  return d;
};
const clock = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});

export function ServerPulse({item: i}: {item: HaItem}) {
  const [w, setW] = useState(0);
  const [, tick] = useState(0);
  const shift = useRef(new Animated.Value(0)).current;
  const on = i.st === 'on';
  const off = i.st === 'off';
  useEffect(() => {
    // „geprüft vor … s“ mitzählen
    const id = setInterval(() => tick(x => x + 1), 10000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!on || !w) {
      return;
    }
    let loop: Animated.CompositeAnimation | null = null;
    let stop = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then(reduce => {
        if (reduce || stop) {
          return;
        }
        shift.setValue(0);
        loop = Animated.loop(Animated.timing(shift, {toValue: -BEAT, duration: 1150, easing: Easing.linear, useNativeDriver: true}));
        loop.start();
      });
    return () => {
      stop = true;
      loop?.stop();
    };
  }, [on, w, shift]);

  const end = i.chk ?? Date.now();
  const start = end - 864e5;
  const xOf = (ms: number) => ((ms - start) / 864e5) * w;
  const hb = (i.hb ?? '').padStart(48, '2').slice(-48);
  const outs = (i.outs ?? []).filter(o => (o[1] || end) >= start);
  const ago = i.chk ? Math.max(0, Math.round((Date.now() - i.chk) / 1000)) : -1;
  const sub = off
    ? t('seit {t} · keine Antwort', {t: clock(i.since ?? end)})
    : on
      ? ago < 0
        ? t('erreichbar')
        : ago < 90
          ? t('erreichbar · geprüft vor {n} s', {n: ago})
          : t('erreichbar · geprüft vor {n} Min.', {n: Math.round(ago / 60)})
      : t('noch keine Prüfung');
  const col = on ? GREEN : off ? RED : colors.iconMuted;

  // Uhrzeiten alle 3 Stunden (volle Stunden), Ausfälle mit Uhrzeit; dicht beieinander → zweite Zeile
  const ticks: {x: number; l: string}[] = [];
  if (w) {
    const d = new Date(start);
    d.setMinutes(0, 0, 0);
    for (let ms = d.getTime() + 3600e3; ms < end; ms += 3600e3) {
      const h = new Date(ms).getHours();
      const x = xOf(ms);
      if (h % 3 === 0 && x > 14 && x < w - 18) {
        ticks.push({x, l: `${String(h).padStart(2, '0')}:00`});
      }
    }
  }
  const ends = [-999, -999]; // rechter Rand der letzten Beschriftung je Zeile
  const marks = outs.map(o => {
    const x = Math.max(0, xOf(o[0]));
    const l = !o[1] ? t('seit {t}', {t: clock(o[0])}) : o[1] - o[0] >= 60e3 ? `${clock(o[0])}–${clock(o[1])}` : clock(o[0]);
    const lw = l.length * 6.4; // ungefähre Breite
    const left = x > w - 60 ? x - lw : Math.max(0, x - 22);
    const row = left > ends[0] + 4 ? 0 : 1;
    ends[row] = left + lw;
    return {x, row, l};
  });
  const rows = marks.some(m => m.row) ? 2 : marks.length ? 1 : 0;

  return (
    <View style={[styles.card, off && styles.redCard]}>
      <View style={styles.head}>
        <Text style={[styles.title, off && styles.redText]} numberOfLines={1}>
          {off ? t('Server nicht erreichbar') : 'thalixcrypt-Server'}
        </Text>
        <Text style={[styles.ms, {color: on ? colors.accentText : off ? RED : colors.textSecondary}]}>{on && i.ms !== undefined ? `${i.ms} ms` : '–'}</Text>
      </View>
      <Text style={styles.sub}>{sub}</Text>

      <View style={styles.waveBox} onLayout={e => setW(Math.round(e.nativeEvent.layout.width))}>
        {w ? (
          <Animated.View style={{width: w + BEAT, transform: [{translateX: on ? shift : 0}]}}>
            <Svg width={w + BEAT} height={H}>
              <Path d={`M0 ${MID} L${w + BEAT} ${MID}`} stroke={col} strokeOpacity={0.18} strokeWidth={1} />
              {on || off ? (
                <>
                  <Path d={wave(w + BEAT, on ? 99 : 2)} stroke={col} strokeOpacity={0.2} strokeWidth={7} fill="none" strokeLinejoin="round" />
                  <Path d={wave(w + BEAT, on ? 99 : 2)} stroke={col} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
                </>
              ) : null}
            </Svg>
          </Animated.View>
        ) : null}
      </View>

      <Text style={styles.cap}>{t('LETZTE 24 STUNDEN')}</Text>
      <View style={styles.strip}>
        {hb.split('').map((c, k) => (
          <View key={k} style={[styles.bar, {backgroundColor: c === '1' ? BAR_BAD : c === '0' ? BAR_OK : colors.line}]} />
        ))}
      </View>
      <View style={{height: 18 + rows * 16}}>
        {ticks.map(k => (
          <View key={k.l} style={[styles.tick, {left: k.x}]}>
            <View style={styles.tickLine} />
            <Text style={styles.tickText}>{k.l}</Text>
          </View>
        ))}
        {marks.map((m, k) => (
          <React.Fragment key={k}>
            <View style={[styles.outLine, {left: m.x, height: 30}]} />
            <Text
              style={[styles.outText, {top: 18 + m.row * 16}, m.x > w - 60 ? {right: Math.max(0, w - m.x - 2)} : {left: Math.max(0, m.x - 22)}]}
              numberOfLines={1}>
              {m.l}
            </Text>
          </React.Fragment>
        ))}
      </View>
      {i.pct !== undefined ? (
        <Text style={styles.sum}>
          <Text style={styles.sumB}>{`${decimal(i.pct)} %`}</Text>
          {' ' + t('erreichbar') + ' · ' + (outs.length ? (outs.length === 1 ? t('1 Aussetzer') : t('{n} Aussetzer', {n: outs.length})) : t('kein Ausfall'))}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 12, marginBottom: 9},
  redCard: {borderColor: '#ff6b5b', borderWidth: 1.5},
  head: {flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between'},
  title: {color: colors.textPrimary, fontWeight: '800', fontSize: 15, flexShrink: 1},
  redText: {color: '#ff8a7a'},
  ms: {fontWeight: '800', fontSize: 12.5, fontVariant: ['tabular-nums']},
  sub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  waveBox: {height: H, marginTop: 8, marginBottom: 4, overflow: 'hidden'},
  cap: {color: colors.textSecondary, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, marginBottom: 5},
  strip: {flexDirection: 'row', height: 22, gap: 2},
  bar: {flex: 1, borderRadius: 2},
  tick: {position: 'absolute', top: 0, alignItems: 'center', width: 40, marginLeft: -20},
  tickLine: {width: 1, height: 5, backgroundColor: colors.line},
  tickText: {color: colors.textSecondary, fontSize: 10, fontVariant: ['tabular-nums']},
  outLine: {position: 'absolute', top: -24, width: 2, marginLeft: -1, backgroundColor: BAR_BAD},
  outText: {position: 'absolute', color: '#ff8a7a', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums']},
  sum: {color: colors.textSecondary, fontSize: 12, marginTop: 4},
  sumB: {color: colors.textPrimary, fontWeight: '800'},
});
