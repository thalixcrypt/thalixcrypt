// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Animated, Easing, PanResponder, Pressable, StyleSheet, Text, Vibration, View} from 'react-native';
import Svg, {Circle} from 'react-native-svg';
import {colors} from '../theme/colors';
import HeaderIconButton from './HeaderIconButton';
import SkullIcon from './SkullIcon';
import {CheckIcon} from './icons';
import {t} from '../lib/i18n';
import {setNavHidden} from '../navigation/navRef';

// Kill-Switch mit Countdown (abgestimmter Entwurf, Text-Vorschlag 3 "kurz & unauffaellig"):
// - jeder Tipp auf den Totenkopf zaehlt runter: 4, 3, 2, 1
// - seit 0.49 (User 15.10., Entwurf A docs/entwuerfe/killswitch-wischen.png): nach dem 4. Tipp loescht kein Tipp mehr,
//   sondern der Totenkopf muss auf einer roten Bahn ganz nach unten gezogen werden – schuetzt vor schnellem Loeschen
// - wer 5 Sekunden nicht weitertippt (beim Ziehen: 8 Sekunden nichts tut), bricht ab

export const KILL_SWITCH_TAPS = 4; // danach: ziehen
const ABORT_AFTER_MS = 5000;
const SWIPE_ABORT_MS = 8000;
const DONE_VISIBLE_MS = 1500;
const KNOB = 64;
const DONE_AT = 0.94; // so weit (Anteil der Bahn) muss gezogen werden

const RED = colors.dangerBright;
const DISC = 156;
const RING_R = 68;
const RING_W = 5;
const CIRC = 2 * Math.PI * RING_R;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Layout = {x: number; y: number; width: number; height: number};

type Options = {
  onWipe: () => void; // loescht wirklich alles
  onDone?: () => void; // wird aufgerufen, wenn die "Geloescht"-Anzeige verschwindet
};

/**
 * Liefert alles, was ein Bildschirm fuer den Kill-Switch braucht:
 * - containerRef: an die aeussere View des Bildschirms haengen
 * - buttonRef: an eine View um den Totenkopf-Knopf haengen
 * - onPress: an den Totenkopf-Knopf
 * - overlay: ganz am Ende des Bildschirms einfuegen (schwebt dann ueber allem)
 */
export function useKillSwitch({onWipe, onDone}: Options) {
  const containerRef = useRef<React.ComponentRef<typeof View>>(null);
  const buttonRef = useRef<React.ComponentRef<typeof View>>(null);
  const [taps, setTaps] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'counting' | 'swipe' | 'done'>('idle');
  // Glas-Leiste (oberste Ebene, 27.10.) darf nicht über dem Countdown liegen
  const busy = phase !== 'idle';
  useEffect(() => {
    if (!busy) {
      return;
    }
    setNavHidden(true);
    return () => setNavHidden(false);
  }, [busy]);
  const [trackH, setTrackH] = useState(0);
  const drag = useRef(new Animated.Value(0)).current; // 0 … trackLen
  const trackLenRef = useRef(0);
  const buzzRef = useRef(0); // zuletzt vibrierte Stufe (1–3)
  const [buttonLayout, setButtonLayout] = useState<Layout | null>(null);
  const abortTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progress = useRef(new Animated.Value(1)).current;
  const fade = useRef(new Animated.Value(0)).current;

  const clearAbort = () => {
    if (abortTimer.current) {
      clearTimeout(abortTimer.current);
      abortTimer.current = null;
    }
  };

  useEffect(() => clearAbort, []);

  const measureButton = () => {
    const btn = buttonRef.current;
    const box = containerRef.current;
    if (!btn || !box) {
      return;
    }
    btn.measureLayout(box, (x, y, width, height) => setButtonLayout({x, y, width, height}));
  };

  const hide = useCallback(
    (after?: () => void) => {
      Animated.timing(fade, {toValue: 0, duration: 180, useNativeDriver: true}).start(() => {
        setPhase('idle');
        setTaps(0);
        after?.();
      });
    },
    [fade],
  );

  const startSwipeTimer = () => {
    clearAbort();
    abortTimer.current = setTimeout(() => hide(), SWIPE_ABORT_MS);
  };

  const finish = () => {
    clearAbort();
    Vibration.vibrate([0, 90, 70, 260]); // harter Abschluss
    onWipe();
    setTaps(0);
    setPhase('done');
    progress.stopAnimation();
    setTimeout(() => hide(onDone), DONE_VISIBLE_MS);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const startSwipeTimerRef = useRef(startSwipeTimer);
  startSwipeTimerRef.current = startSwipeTimer;

  // Totenkopf auf der Bahn nach unten ziehen; loslassen vor dem Ziel → springt zurück
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        clearAbort();
        buzzRef.current = 0;
      },
      onPanResponderMove: (_e, g) => {
        const len = trackLenRef.current;
        const y = Math.max(0, Math.min(len, g.dy));
        drag.setValue(y);
        const step = len ? Math.floor((y / len) * 4) : 0; // bei ¼, ½, ¾ stärker vibrieren
        if (step > buzzRef.current && step < 4) {
          buzzRef.current = step;
          Vibration.vibrate(15 + step * 25);
        }
      },
      onPanResponderRelease: (_e, g) => {
        const len = trackLenRef.current;
        if (len && g.dy >= len * DONE_AT) {
          drag.setValue(len);
          finishRef.current();
          return;
        }
        Animated.spring(drag, {toValue: 0, useNativeDriver: false, friction: 6}).start();
        startSwipeTimerRef.current();
      },
      onPanResponderTerminate: () => {
        Animated.spring(drag, {toValue: 0, useNativeDriver: false, friction: 6}).start();
        startSwipeTimerRef.current();
      },
    }),
  ).current;

  const onPress = () => {
    if (phase === 'swipe' || phase === 'done') {
      return; // letzter Schritt nur noch durch Ziehen
    }
    clearAbort();
    const next = taps + 1;

    if (next >= KILL_SWITCH_TAPS) {
      setTaps(next);
      drag.setValue(0);
      setPhase('swipe');
      progress.stopAnimation();
      Vibration.vibrate(60);
      startSwipeTimer();
      return;
    }

    if (phase === 'idle') {
      measureButton();
      fade.setValue(0);
      Animated.timing(fade, {toValue: 1, duration: 150, useNativeDriver: true}).start();
    }
    setTaps(next);
    setPhase('counting');

    // Abbruch-Ring neu starten
    progress.stopAnimation();
    progress.setValue(1);
    Animated.timing(progress, {
      toValue: 0,
      duration: ABORT_AFTER_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
    abortTimer.current = setTimeout(() => hide(), ABORT_AFTER_MS);
  };

  const remaining = KILL_SWITCH_TAPS - taps; // 3, 2, 1 … danach Ziehen
  const lastWarning = false;

  const trackLen = Math.max(0, trackH - KNOB - 8);
  trackLenRef.current = trackLen;
  const swipeOverlay = (
    <View style={[StyleSheet.absoluteFill, styles.swipeBg]}>
      <View style={styles.stripe}>
        {Array.from({length: 24}).map((_, i) => (
          <View key={i} style={styles.stripeBar} />
        ))}
      </View>
      <Text style={styles.swipeTitle}>{t('LETZTER SCHRITT')}</Text>
      <Text style={styles.swipeText}>{t('Zum Löschen den Totenkopf ganz nach unten ziehen')}</Text>
      <View style={styles.trackWrap} onLayout={e => setTrackH(e.nativeEvent.layout.height)}>
        <View style={styles.track}>
          <Animated.View
            style={[styles.fill, {height: drag.interpolate({inputRange: [0, Math.max(1, trackLen)], outputRange: [KNOB / 2 + 4, trackH], extrapolate: 'clamp'})}]}
          />
          <View style={[styles.goal, {top: trackLen + 4}]}>
            <Text style={styles.goalText}>{t('LÖSCHEN')}</Text>
          </View>
          <Text style={[styles.chev, {top: trackLen * 0.55}]}>⌄{'\n'}⌄</Text>
        </View>
        <Animated.View style={[styles.knob, {transform: [{translateY: drag}]}]} {...pan.panHandlers}>
          <View style={styles.knobGlow} />
          <SkullIcon size={KNOB} radius={24} badge />
        </Animated.View>
      </View>
      <Text style={styles.swipeWarn}>{t('ALLE Nachrichten – bei dir und beim Gegenüber – unwiederbringlich!')}</Text>
      <Pressable onPress={() => hide()} hitSlop={10} style={styles.cancel} accessibilityLabel={t('Abbrechen')}>
        <Text style={styles.cancelText}>{t('Abbrechen · nichts tun = Abbruch nach 8 s')}</Text>
      </Pressable>
      <View style={[styles.stripe, styles.stripeBottom]}>
        {Array.from({length: 24}).map((_, i) => (
          <View key={i} style={styles.stripeBar} />
        ))}
      </View>
    </View>
  );

  const overlay =
    phase === 'idle' ? null : phase === 'swipe' ? (
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, {opacity: fade}]}>{swipeOverlay}</Animated.View>
    ) : (
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, {opacity: fade}]}>
        <View style={styles.center}>
          <View style={styles.disc}>
            {phase === 'counting' ? (
              <>
                <Svg width={DISC} height={DISC} style={StyleSheet.absoluteFill}>
                  <Circle
                    cx={DISC / 2}
                    cy={DISC / 2}
                    r={RING_R}
                    stroke="#2E1A1A"
                    strokeWidth={RING_W}
                    fill="none"
                  />
                  <AnimatedCircle
                    cx={DISC / 2}
                    cy={DISC / 2}
                    r={RING_R}
                    stroke={lastWarning ? RED : colors.danger}
                    strokeWidth={RING_W}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={`${CIRC} ${CIRC}`}
                    strokeDashoffset={progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [CIRC, 0],
                    })}
                    transform={`rotate(-90 ${DISC / 2} ${DISC / 2})`}
                  />
                </Svg>
                <Text style={[styles.number, lastWarning && styles.numberWarning]}>
                  {remaining}
                </Text>
              </>
            ) : (
              <CheckIcon size={64} color={colors.textSecondary} strokeWidth={2.2} />
            )}
          </View>
          <Text style={[styles.caption, lastWarning && styles.captionWarning]}>
            {phase === 'done'
              ? t('Gelöscht')
              : lastWarning
              ? t('Nächster Tipp löscht ALLE Nachrichten unwiederbringlich!')
              : // 26.10. (User: „sie verstehen nicht, dass der Totenkopf mehrfach gedrückt werden muss“) – zählt mit
                remaining === 1
                ? t('Noch 1× auf den Totenkopf tippen, um ALLE Nachrichten zu löschen')
                : t('Noch {n}× auf den Totenkopf tippen, um ALLE Nachrichten zu löschen', {n: remaining})}
          </Text>
        </View>

        {/* Totenkopf bleibt scharf und als einziges bedienbar */}
        {phase === 'counting' && buttonLayout && (
          <View
            style={[
              styles.buttonSlot,
              {
                left: buttonLayout.x,
                top: buttonLayout.y,
                width: buttonLayout.width,
                height: buttonLayout.height,
              },
            ]}>
            <View style={[styles.glow, {borderRadius: buttonLayout.width * 0.55}]} />
            <HeaderIconButton
              backgroundColor={colors.danger}
              size={buttonLayout.width}
              radius={buttonLayout.width * (22 / 54)}
              accessibilityLabel="Kill-Switch"
              onPress={onPress}>
              <SkullIcon size={buttonLayout.width} radius={buttonLayout.width * (22 / 54)} badge />
            </HeaderIconButton>
          </View>
        )}
      </Animated.View>
    );

  return {containerRef, buttonRef, onPress, overlay};
}

const styles = StyleSheet.create({
  backdrop: {backgroundColor: 'rgba(0,0,0,0.92)', zIndex: 100, elevation: 100},
  center: {position: 'absolute', left: 0, right: 0, top: '46%', alignItems: 'center', marginTop: -DISC / 2},
  disc: {
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    backgroundColor: 'rgba(14,14,12,0.92)',
    borderWidth: 1,
    borderColor: '#282A26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {color: colors.textPrimary, fontSize: 74, fontWeight: '900', includeFontPadding: false},
  numberWarning: {color: RED},
  caption: {color: colors.textSecondary, fontSize: 16, fontWeight: '500', marginTop: 18, textAlign: 'center', paddingHorizontal: 40, lineHeight: 22},
  captionWarning: {color: RED},
  buttonSlot: {position: 'absolute', alignItems: 'center', justifyContent: 'center'},
  // letzter Schritt: Bahn zum Ziehen (0.49)
  swipeBg: {backgroundColor: '#000', alignItems: 'center', paddingTop: 0},
  stripe: {height: 26, alignSelf: 'stretch', flexDirection: 'row', overflow: 'hidden', backgroundColor: '#0E0E0C', marginTop: 44},
  stripeBottom: {position: 'absolute', left: 0, right: 0, bottom: 0, height: 14, marginTop: 0},
  stripeBar: {width: 14, height: 60, marginRight: 14, marginTop: -16, backgroundColor: '#ECFF00', transform: [{rotate: '45deg'}]},
  swipeTitle: {color: '#FF4B3E', fontSize: 24, fontWeight: '900', letterSpacing: 1, marginTop: 26},
  swipeText: {color: '#E6E6E6', fontSize: 15, textAlign: 'center', marginTop: 8, paddingHorizontal: 40, lineHeight: 21},
  trackWrap: {flex: 1, width: 110, alignItems: 'center', marginTop: 22, marginBottom: 16},
  track: {position: 'absolute', top: 0, bottom: 0, width: 86, borderRadius: 43, backgroundColor: '#1a0505', borderWidth: 2, borderColor: '#8E1C1F', overflow: 'hidden'},
  fill: {position: 'absolute', left: 0, right: 0, top: 0, backgroundColor: '#C4201A', shadowColor: '#ff2a1a', shadowOpacity: 1, shadowRadius: 20},
  goal: {position: 'absolute', alignSelf: 'center', width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 2, borderStyle: 'dashed', borderColor: '#FF6B5E', alignItems: 'center', justifyContent: 'center'},
  goalText: {color: '#FF6B5E', fontSize: 10, fontWeight: '900'},
  chev: {position: 'absolute', alignSelf: 'center', color: '#FF6B5E', fontSize: 22, lineHeight: 18, textAlign: 'center', opacity: 0.85},
  knob: {position: 'absolute', top: 4, width: KNOB, height: KNOB, alignItems: 'center', justifyContent: 'center'},
  knobGlow: {position: 'absolute', top: -8, left: -8, right: -8, bottom: -8, borderRadius: 34, backgroundColor: 'rgba(255,42,26,0.35)'},
  swipeWarn: {color: '#FF4B3E', fontSize: 14, fontWeight: '800', textAlign: 'center', paddingHorizontal: 36, lineHeight: 20},
  cancel: {paddingVertical: 12, marginBottom: 26},
  cancelText: {color: '#8d9088', fontSize: 13},
  glow: {
    position: 'absolute',
    top: -7,
    left: -7,
    right: -7,
    bottom: -7,
    backgroundColor: 'rgba(226,59,59,0.28)',
  },
});
