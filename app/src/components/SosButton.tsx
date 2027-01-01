// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import HelpPill from './HelpPill';
import {Animated, Easing, Linking, Modal, Pressable, StatusBar, StyleSheet, Text, Vibration, View} from 'react-native';
import Svg, {Circle} from 'react-native-svg';
import {useNavigation} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {useAppState} from '../state/AppState';
import {currentFix, mapLink, accText, type Fix} from '../lib/location';
import {t} from '../lib/i18n';
import {emNumbers} from '../lib/emergency';
import {firstTip} from './FirstTip';

// SOS-Notruf (26.10., User, Entwurf docs/entwuerfe/sos.png): 2 s festhalten → 5 s Countdown mit großem „Abbrechen“ →
// Notruf mit Standort Ende-zu-Ende an die Notfall-Kontakte. Kurzes Tippen zeigt nur, wie es geht. Ohne Kontakte → Einrichtung.
export const SOS_ORANGE = '#FF8A1F';
const HOLD_MS = 2000;
const COUNT_S = 5;
const SIZE = 54;
const RING = 64;
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export default function SosButton() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {messenger, openChats, secretChats} = useAppState();
  const insets = useSafeAreaInsets();
  const contacts = messenger.sosContacts;
  // Anzeigename wie in der Chatliste (Spitzname oder echter Username), nicht der kleingeschriebene Schlüssel
  const names = contacts.map(c => [...openChats, ...secretChats].find(x => !x.isGroup && x.partner?.toLowerCase() === c)?.username || c);
  const progress = useRef(new Animated.Value(0)).current;
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hint, setHint] = useState('');
  const [counting, setCounting] = useState(false);
  const btnRef = useRef<React.ComponentRef<typeof View>>(null);
  const skipTap = useRef(false); // erster Tipp zeigte die Erklärung → kein Hinweis/keine Einrichtung hinterher

  const showHint = (s: string) => {
    setHint(s);
    setTimeout(() => setHint(h => (h === s ? '' : h)), 3500);
  };
  const pressIn = () => {
    if (firstTip('sos', btnRef)) {
      skipTap.current = true;
      return;
    }
    if (!contacts.length) {
      return;
    }
    progress.setValue(0);
    Animated.timing(progress, {toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false}).start();
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      Vibration.vibrate(80);
      progress.setValue(0);
      setCounting(true);
    }, HOLD_MS);
  };
  const pressOut = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
      progress.stopAnimation();
      Animated.timing(progress, {toValue: 0, duration: 150, useNativeDriver: false}).start();
    }
  };
  const tap = () => {
    if (skipTap.current) {
      skipTap.current = false;
      return;
    }
    if (!contacts.length) {
      navigation.navigate('SosSetup');
    } else if (!counting) {
      showHint(t('Zum Auslösen 2 Sekunden festhalten – Notruf an {names} mit deinem Standort.', {names: names.join(', ')}));
    }
  };

  const circ = 2 * Math.PI * ((RING - 6) / 2);
  return (
    <View>
      <Pressable
        ref={btnRef}
        onPressIn={pressIn}
        onPressOut={pressOut}
        onPress={tap}
        accessibilityRole="button"
        accessibilityLabel={contacts.length ? t('SOS-Notruf: 2 Sekunden festhalten') : t('SOS-Notruf einrichten')}
        style={({pressed}) => [styles.btn, !contacts.length && styles.btnOff, pressed && styles.pressed]}>
        <Text style={styles.label}>SOS</Text>
      </Pressable>
      <Svg width={RING} height={RING} style={styles.ring} pointerEvents="none">
        <AnimatedCircle
          cx={RING / 2}
          cy={RING / 2}
          r={(RING - 6) / 2}
          stroke={SOS_ORANGE}
          strokeWidth={4}
          fill="none"
          strokeLinecap="round"
          strokeOpacity={progress.interpolate({inputRange: [0, 0.02, 1], outputRange: [0, 1, 1]})}
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={progress.interpolate({inputRange: [0, 1], outputRange: [circ, 0]})}
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
        />
      </Svg>
      {/* eigenes Fenster, sonst verdeckt die Chatliste den Hinweis */}
      <Modal visible={!!hint} transparent animationType="fade" onRequestClose={() => setHint('')}>
        <Pressable style={[styles.hintWrap, {paddingTop: insets.top + 70}]} onPress={() => setHint('')}>
          <View style={styles.hint}>
            <Text style={styles.hintTitle}>{t('SOS-Notruf')}</Text>
            <Text style={styles.hintText}>{hint}</Text>
            <HelpPill guide="sos" color="#FF9A3C" style={{marginTop: 12}} />
          </View>
        </Pressable>
      </Modal>
      <SosCountdown visible={counting} names={names} onClose={() => setCounting(false)} />
    </View>
  );
}

function SosCountdown({visible, names, onClose}: {visible: boolean; names: string[]; onClose: () => void}) {
  const {messenger, username} = useAppState();
  const [left, setLeft] = useState(COUNT_S);
  const [fix, setFix] = useState<Fix | null | undefined>(undefined); // undefined = sucht noch
  const [sent, setSent] = useState(0);
  const fixRef = useRef<Promise<Fix | null> | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setLeft(COUNT_S);
    setFix(undefined);
    setSent(0);
    fixRef.current = currentFix(9000).then(f => {
      setFix(f);
      return f;
    });
    const iv = setInterval(() => setLeft(l => l - 1), 1000);
    return () => clearInterval(iv);
  }, [visible]);

  useEffect(() => {
    if (!visible || left > 0 || sent) {
      return;
    }
    // Zeit um: höchstens noch 4 s auf den Standort warten, dann ohne
    (async () => {
      const f = await Promise.race([fixRef.current ?? Promise.resolve(null), new Promise<null>(r => setTimeout(() => r(null), 4000))]);
      const n = messenger.sendSos(f ?? null, username, f ? mapLink(f.lat, f.lon) : null);
      Vibration.vibrate([0, 200, 120, 200]);
      setSent(n || -1);
      setTimeout(onClose, 2500);
    })();
  }, [visible, left, sent]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => {
        if (!sent) {
          onClose();
        }
      }}>
      <View style={styles.count}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.countTitle}>{sent ? t('🆘 Notruf gesendet') : t('🆘 Notruf wird gesendet')}</Text>
        <Text style={styles.countSub}>
          {t('an {names}', {names: names.join(', ')})}
          {'\n'}
          {fix === undefined ? t('Standort wird ermittelt …') : fix ? t('mit deinem Standort') + ' (' + accText(fix.acc) + ')' : t('Standort nicht verfügbar – Notruf geht trotzdem raus')}
        </Text>
        <View style={styles.numRing}>
          <Text style={styles.num}>{sent ? '✓' : Math.max(left, 0)}</Text>
        </View>
        {!sent ? (
          <Pressable style={({pressed}) => [styles.cancel, pressed && styles.pressed]} onPress={onClose} accessibilityRole="button">
            <Text style={styles.cancelText}>{t('Abbrechen')}</Text>
          </Pressable>
        ) : null}
        <Pressable style={({pressed}) => [styles.call, pressed && styles.pressed]} onPress={() => Linking.openURL('tel:' + emNumbers().call)} accessibilityRole="button">
          <Text style={styles.callText}>{t('📞 {nr} anrufen', {nr: emNumbers().call})}</Text>
        </Pressable>
        <Text style={styles.note}>{t('SOS benachrichtigt nur deine Notfall-Kontakte – nicht Polizei oder Rettungsdienst.')}</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  btn: {width: SIZE, height: SIZE, borderRadius: 22, backgroundColor: SOS_ORANGE, alignItems: 'center', justifyContent: 'center'},
  btnOff: {opacity: 0.55},
  pressed: {opacity: 0.8},
  label: {color: '#111', fontWeight: '900', fontSize: 16, letterSpacing: 0.5},
  ring: {position: 'absolute', left: (SIZE - RING) / 2, top: (SIZE - RING) / 2},
  hintWrap: {flex: 1, paddingHorizontal: 20, alignItems: 'flex-end'},
  hint: {maxWidth: 300, backgroundColor: '#2a1b0d', borderColor: SOS_ORANGE, borderWidth: 1.5, borderRadius: 16, padding: 14},
  hintTitle: {color: SOS_ORANGE, fontSize: 15, fontWeight: '900', marginBottom: 4},
  hintText: {color: '#ffd2a6', fontSize: 14.5, lineHeight: 20},
  count: {flex: 1, backgroundColor: '#1a0d03', alignItems: 'center', paddingTop: 110, paddingHorizontal: 24},
  countTitle: {color: '#fff', fontSize: 28, fontWeight: '900', textAlign: 'center'},
  countSub: {color: '#ffd2a6', fontSize: 16, textAlign: 'center', marginTop: 10, lineHeight: 22},
  numRing: {marginTop: 34, width: 180, height: 180, borderRadius: 90, borderWidth: 10, borderColor: SOS_ORANGE, alignItems: 'center', justifyContent: 'center'},
  num: {color: '#fff', fontSize: 88, fontWeight: '900'},
  cancel: {position: 'absolute', left: 24, right: 24, bottom: 150, backgroundColor: '#F2F2EE', borderRadius: 24, paddingVertical: 24, alignItems: 'center'},
  cancelText: {color: '#111', fontSize: 22, fontWeight: '900'},
  call: {position: 'absolute', left: 24, right: 24, bottom: 78, borderWidth: 2, borderColor: '#ffd2a6', borderRadius: 20, paddingVertical: 14, alignItems: 'center'},
  callText: {color: '#ffd2a6', fontSize: 17, fontWeight: '800'},
  note: {position: 'absolute', left: 24, right: 24, bottom: 36, color: '#b08a66', fontSize: 12.5, textAlign: 'center'},
});
