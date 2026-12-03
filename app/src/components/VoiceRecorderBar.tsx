// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Animated, Easing, ActivityIndicator} from 'react-native';
import {colors, monoFont} from '../theme/colors';
import {recorder, audio, clockOf} from '../lib/media';
import {SendIcon, PlayIcon, TrashIcon} from './icons';
import {t} from '../lib/i18n';

// Aufnahme einer Sprachnachricht (0.51): ersetzt die Eingabezeile, solange aufgenommen wird.
// ✕ = verwerfen (nichts bleibt übrig), Pfeil = senden. Höchstens 5 Minuten.
const MAX_MS = 5 * 60 * 1000;
const PREVIEW_ID = 'rec-preview';

// hold (28.10.): Mikrofon wird gehalten – nur das Kästchen wird gezeigt (der Knopf bleibt daneben stehen),
// Loslassen = senden, nach links wischen = verwerfen; gesteuert über control. 'lock' (12.11.) = nach oben gewischt:
// die Aufnahme läuft weiter und die normale Leiste übernimmt (since = Beginn der Aufnahme, damit die Zeit weiterzählt).
// Anhalten (12.11., Entwurf docs/entwuerfe/sprachnachricht-pause.png): ❚❚ hält an → ▶ anhören, ● weiter aufnehmen,
// Mülleimer = verwerfen, Pfeil = senden.
export function VoiceRecorderBar({
  accent,
  bottom,
  since,
  onSend,
  onCancel,
  hold,
  control,
}: {
  accent: string;
  bottom: number;
  since?: number;
  onSend: (data: string, ms: number) => void;
  onCancel: () => void;
  hold?: boolean;
  control?: React.MutableRefObject<((cmd: boolean | 'lock') => void) | null>;
}) {
  const [ms, setMs] = useState(() => (since ? Date.now() - since : 0));
  const [levels, setLevels] = useState<number[]>(() => Array(24).fill(0.05));
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const [prev, setPrev] = useState<{playing: boolean; pos: number}>({playing: false, pos: 0});
  const acc = useRef(0); // Länge der angehaltenen Strecken
  const segStart = useRef(since ?? Date.now());
  const pausedRef = useRef(false);
  const dot = useRef(new Animated.Value(1)).current;
  const done = useRef(false);
  const handedOver = useRef(false);

  const finish = async (send: boolean) => {
    if (done.current) {
      return;
    }
    done.current = true;
    await audio.stop();
    if (!send) {
      await recorder.cancel();
      onCancel();
      return;
    }
    setBusy(true);
    const r = await recorder.stop();
    if (r) {
      onSend(r.data, r.ms);
    } else {
      onCancel(); // zu kurz
    }
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  if (control) {
    control.current = cmd => {
      if (cmd === 'lock') {
        handedOver.current = true; // Aufnahme nicht verwerfen, die normale Leiste macht weiter
      } else {
        finishRef.current(cmd);
      }
    };
  }

  const pause = async () => {
    if (pausedRef.current || busy || done.current) {
      return;
    }
    pausedRef.current = true;
    setPaused(true);
    const total = await recorder.pause();
    acc.current = total >= 0 ? total : acc.current + Date.now() - segStart.current;
    setMs(acc.current);
    setPrev({playing: false, pos: 0});
  };

  const resume = async () => {
    if (!pausedRef.current || busy || done.current || acc.current >= MAX_MS - 500) {
      return;
    }
    await audio.stop();
    if (await recorder.resume()) {
      segStart.current = Date.now();
      pausedRef.current = false;
      setPaused(false);
    }
  };

  const togglePreview = async () => {
    const s = await audio.status();
    if (s && s.id === PREVIEW_ID) {
      await audio.pause();
      return;
    }
    setBusy(true);
    const r = await recorder.preview();
    setBusy(false);
    if (r && pausedRef.current && !done.current) {
      await audio.play(r.data, PREVIEW_ID);
    }
  };

  useEffect(() => {
    const blink = Animated.loop(
      Animated.sequence([
        Animated.timing(dot, {toValue: 0.25, duration: 600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
        Animated.timing(dot, {toValue: 1, duration: 600, easing: Easing.inOut(Easing.sin), useNativeDriver: true}),
      ]),
    );
    blink.start();
    const timer = setInterval(async () => {
      if (pausedRef.current) {
        const s = await audio.status();
        setPrev(s && s.id === PREVIEW_ID ? {playing: s.playing, pos: s.pos} : {playing: false, pos: 0});
        return;
      }
      const v = acc.current + Date.now() - segStart.current;
      setMs(v);
      const l = await recorder.level();
      setLevels(list => [...list.slice(1), Math.max(0.05, Math.min(1, l * 2.2))]);
      if (v >= MAX_MS) {
        finishRef.current(true);
      }
    }, 150);
    return () => {
      blink.stop();
      clearInterval(timer);
      if (!done.current && !handedOver.current) {
        audio.stop();
        recorder.cancel(); // Bildschirm verlassen → Aufnahme verwerfen
      }
    };
  }, [dot]);

  if (hold) {
    return (
      <View style={[styles.box, styles.holdBox]}>
        <Animated.View style={[styles.dot, {opacity: dot}]} />
        <Text style={styles.time}>{clockOf(ms)}</Text>
        {busy ? (
          <ActivityIndicator color={accent} />
        ) : (
          <Text style={styles.hint} numberOfLines={1}>
            ‹ {t('Wischen zum Verwerfen')}
          </Text>
        )}
        <View style={[styles.levels, styles.holdLevels]}>
          {levels.slice(-10).map((l, i) => (
            <View key={i} style={[styles.bar, {height: 4 + l * 24, backgroundColor: accent}]} />
          ))}
        </View>
      </View>
    );
  }

  const prevDone = paused && ms ? Math.min(1, prev.pos / ms) : 0;
  return (
    <View style={[styles.row, {paddingBottom: bottom}]}>
      <Pressable style={styles.cancel} onPress={() => finish(false)} hitSlop={8} accessibilityLabel={t('Aufnahme verwerfen')}>
        {paused ? <TrashIcon size={20} color={colors.textPrimary} /> : <Text style={styles.cancelText}>✕</Text>}
      </Pressable>
      {paused ? (
        <View style={styles.box}>
          <Pressable
            onPress={togglePreview}
            hitSlop={8}
            style={[styles.miniPlay, {backgroundColor: accent}]}
            accessibilityLabel={prev.playing ? t('Pause') : t('Aufnahme anhören')}>
            {busy ? (
              <ActivityIndicator color="#0E0E0C" size="small" />
            ) : prev.playing ? (
              <View style={styles.pauseIcon}>
                <View style={[styles.pauseBar, styles.pauseBarSmall, {backgroundColor: '#0E0E0C'}]} />
                <View style={[styles.pauseBar, styles.pauseBarSmall, {backgroundColor: '#0E0E0C'}]} />
              </View>
            ) : (
              <PlayIcon size={13} color="#0E0E0C" />
            )}
          </Pressable>
          <View style={styles.levels}>
            {levels.map((l, i) => (
              <View
                key={i}
                style={[styles.bar, {height: 4 + l * 24, backgroundColor: i / levels.length < prevDone ? accent : colors.textMuted}]}
              />
            ))}
          </View>
          <Text style={[styles.time, styles.timeRight]}>{clockOf(prev.playing || prev.pos ? prev.pos : ms)}</Text>
          <Pressable
            onPress={resume}
            hitSlop={8}
            style={[styles.ring, styles.recRing]}
            accessibilityLabel={t('Weiter aufnehmen')}>
            <View style={styles.recDot} />
          </Pressable>
        </View>
      ) : (
        <View style={styles.box}>
          <Animated.View style={[styles.dot, {opacity: dot}]} />
          <Text style={styles.time}>{clockOf(ms)}</Text>
          <View style={styles.levels}>
            {levels.map((l, i) => (
              <View key={i} style={[styles.bar, {height: 4 + l * 24, backgroundColor: accent}]} />
            ))}
          </View>
          <Pressable onPress={pause} hitSlop={8} style={[styles.ring, {borderColor: accent}]} accessibilityLabel={t('Aufnahme anhalten')}>
            <View style={styles.pauseIcon}>
              <View style={[styles.pauseBar, {backgroundColor: accent}]} />
              <View style={[styles.pauseBar, {backgroundColor: accent}]} />
            </View>
          </Pressable>
        </View>
      )}
      <Pressable
        style={({pressed}) => [styles.send, {backgroundColor: accent}, pressed && styles.pressed]}
        onPress={() => finish(true)}
        disabled={busy && !paused}
        accessibilityLabel={t('Sprachnachricht senden')}>
        {busy && done.current ? <ActivityIndicator color="#0E0E0C" /> : <SendIcon size={22} color="#0E0E0C" />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8},
  cancel: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center'},
  cancelText: {color: colors.textPrimary, fontSize: 18},
  box: {flex: 1, height: 50, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 9},
  dot: {width: 10, height: 10, borderRadius: 5, backgroundColor: '#E23B3B'},
  time: {color: colors.textPrimary, fontFamily: monoFont, fontSize: 14, fontWeight: '700', minWidth: 38},
  timeRight: {color: colors.textSecondary, textAlign: 'right'},
  levels: {flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, height: 30, overflow: 'hidden'},
  bar: {width: 3, borderRadius: 1.5},
  holdBox: {marginRight: 8},
  holdLevels: {flex: 0, width: 50},
  hint: {flex: 1, color: colors.textMuted, fontSize: 13.5},
  ring: {width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center'},
  recRing: {borderColor: '#E23B3B'},
  recDot: {width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#E23B3B'},
  pauseIcon: {flexDirection: 'row', gap: 4},
  pauseBar: {width: 4, height: 13, borderRadius: 1},
  pauseBarSmall: {width: 3, height: 11},
  miniPlay: {width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center'},
  send: {width: 50, height: 50, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  pressed: {opacity: 0.85},
});
