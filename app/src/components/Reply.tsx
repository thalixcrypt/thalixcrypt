// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Image, Pressable, StyleSheet, Animated, PanResponder, Vibration} from 'react-native';
import {colors} from '../theme/colors';
import type {Quote} from '../data/mockData';
import {photoUri} from '../lib/photo';
import {t} from '../lib/i18n';

// Antworten & Zitieren (0.40, User-Entwurf docs/entwuerfe/antworten.png)

// Nach rechts wischen → antworten. Senkrechtes Scrollen und langes Tippen bleiben unberührt.
// iPhone (21.10., User: „zitieren mit wischen nach rechts funktioniert nicht“): dort übernimmt sonst die Chatliste die
// Bewegung zum Scrollen und bricht das Wischen ab. Darum meldet der Baustein Beginn/Ende (onSwipe), die Liste schaltet
// währenddessen ihr Scrollen ab. Wird trotzdem abgebrochen, nachdem die Schwelle erreicht war, gilt es als Antworten.
const TRIGGER = 64;
export function SwipeToReply({
  onReply,
  children,
  enabled = true,
  onSwipe,
}: {
  onReply: () => void;
  children: React.ReactNode;
  enabled?: boolean;
  onSwipe?: (active: boolean) => void;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const fired = useRef(false);
  const cb = useRef(onReply);
  cb.current = onReply;
  const on = useRef(enabled); // aktueller Wert (der PanResponder wird nur einmal angelegt)
  on.current = enabled;
  const swipe = useRef(onSwipe);
  swipe.current = onSwipe;
  const end = (reply: boolean) => {
    if (reply && fired.current) {
      cb.current();
    }
    fired.current = false;
    swipe.current?.(false);
    Animated.spring(x, {toValue: 0, useNativeDriver: true, bounciness: 6}).start();
  };
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => on.current && g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderGrant: () => swipe.current?.(true),
      onPanResponderMove: (_e, g) => {
        const d = Math.max(0, Math.min(g.dx, 110));
        x.setValue(d);
        if (d >= TRIGGER && !fired.current) {
          fired.current = true;
          Vibration.vibrate(15);
        }
      },
      onPanResponderRelease: () => end(true),
      onPanResponderTerminate: () => end(true),
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;
  const iconOpacity = x.interpolate({inputRange: [0, TRIGGER], outputRange: [0, 1], extrapolate: 'clamp'});
  return (
    <View {...pan.panHandlers}>
      <Animated.Text style={[styles.swipeIcon, {opacity: iconOpacity}]}>↩</Animated.Text>
      <Animated.View style={{transform: [{translateX: x}]}}>{children}</Animated.View>
    </View>
  );
}

// Kleine Vorschau eines Fotos (aus dem verschlüsselten Speicher des Handys, wenn es im selben Chat liegt)
function Thumb({photo}: {photo?: {id: string; k: string}}) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (photo) {
      photoUri(photo.id, photo.k).then(u => alive && setUri(u));
    }
    return () => {
      alive = false;
    };
  }, [photo]);
  return uri ? <Image source={{uri}} style={styles.thumb} resizeMode="cover" /> : <View style={[styles.thumb, styles.thumbEmpty]} />;
}

// Zitat-Rahmen in einer Sprechblase (oder über dem Eingabefeld)
export function QuoteBox({
  quote,
  name,
  photo,
  mine,
  color,
  onPress,
}: {
  quote: Quote;
  name: string; // angezeigter Name (Spitzname / „Du“)
  photo?: {id: string; k: string}; // Foto im selben Chat → kleine Vorschau
  mine?: boolean; // in meiner (farbigen) Sprechblase
  color: string; // Farbe des Rahmens / Namens
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.quote, mine ? styles.quoteMine : styles.quoteTheirs, {borderLeftColor: mine ? 'rgba(14,14,12,0.7)' : color}]}>
      {quote.photo ? <Thumb photo={photo} /> : null}
      <View style={styles.quoteTexts}>
        <Text style={[styles.quoteName, {color: mine ? colors.onNeon : color}]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.quoteText, mine && styles.quoteTextMine]} numberOfLines={2}>
          {quote.text}
        </Text>
      </View>
    </Pressable>
  );
}

// Leiste über dem Eingabefeld: „Antwort auf …“ mit ✕
export function ReplyBar({quote, name, photo, color, onClose}: {quote: Quote; name: string; photo?: {id: string; k: string}; color: string; onClose: () => void}) {
  return (
    <View style={[styles.bar, {borderLeftColor: color}]}>
      {quote.photo ? <Thumb photo={photo} /> : null}
      <View style={styles.quoteTexts}>
        <Text style={[styles.barTitle, {color}]} numberOfLines={1}>
          {quote.id ? `Antwort auf ${name}` : `Zitat von ${name}`}
        </Text>
        <Text style={styles.barText} numberOfLines={1}>
          {quote.text}
        </Text>
      </View>
      <Pressable hitSlop={10} accessibilityLabel={t('Antwort abbrechen')} onPress={onClose}>
        <Text style={styles.barX}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  swipeIcon: {position: 'absolute', left: 14, top: '40%', color: colors.textMuted, fontSize: 20},
  quote: {flexDirection: 'row', alignItems: 'center', borderLeftWidth: 3, borderRadius: 9, paddingVertical: 5, paddingHorizontal: 8, marginBottom: 6, minWidth: 140},
  quoteMine: {backgroundColor: 'rgba(14,14,12,0.12)'},
  quoteTheirs: {backgroundColor: colors.cardAlt},
  quoteTexts: {flex: 1, minWidth: 0},
  quoteName: {fontSize: 12, fontWeight: '800'},
  quoteText: {color: colors.textSecondary, fontSize: 12.5, marginTop: 1},
  quoteTextMine: {color: 'rgba(14,14,12,0.75)'},
  thumb: {width: 40, height: 34, borderRadius: 6, marginRight: 8},
  thumbEmpty: {backgroundColor: colors.line},
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginTop: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: colors.surfaceAlt,
    borderLeftWidth: 3,
  },
  barTitle: {fontSize: 13, fontWeight: '800'},
  barText: {color: colors.textSecondary, fontSize: 13, marginTop: 1},
  barX: {color: colors.textSecondary, fontSize: 18, paddingHorizontal: 6},
});
