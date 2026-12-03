// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Image, Pressable, StyleSheet} from 'react-native';
import {monoFont} from '../theme/colors';
import {t} from '../lib/i18n';
import {ProgressRing} from './ProgressRing';
import type {PrepVideo} from '../lib/videoQueue';

// Platzhalter für ein Video, das nach der Auswahl noch vorbereitet wird (0.124, Entwurf docs/entwuerfe/video-fortschritt.png)
export function VideoPrepBubble({v, accent, onCancel}: {v: PrepVideo; accent: string; onCancel: () => void}) {
  const label = v.stage === 'wait' ? t('Wartet …') : v.stage === 'load' ? t('Wird aus iCloud geholt') : t('Wird vorbereitet');
  const showPct = v.stage !== 'wait' && v.pct > 0;
  return (
    <View style={[styles.box, {borderColor: accent}]}>
      {v.thumb ? <Image source={{uri: 'data:image/jpeg;base64,' + v.thumb}} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={4} /> : null}
      <View style={styles.shade} />
      <ProgressRing pct={v.stage === 'wait' ? -1 : v.pct} color={accent} dashed={v.stage === 'load' && v.pct <= 0} />
      {showPct ? <Text style={styles.pct}>{v.pct} %</Text> : null}
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={onCancel} hitSlop={10} style={styles.x} accessibilityLabel={t('Video nicht senden')}>
        <Text style={styles.xText}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignSelf: 'flex-end',
    width: 220,
    height: 150,
    borderRadius: 16,
    borderWidth: 3,
    overflow: 'hidden',
    backgroundColor: '#1b1d19',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  shade: {position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)'},
  pct: {color: '#fff', fontWeight: '800', fontFamily: monoFont, fontSize: 13.5, marginTop: 6},
  label: {color: '#ddd', fontSize: 12.5, marginTop: 3},
  x: {position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center'},
  xText: {color: '#fff', fontSize: 15, fontWeight: '700'},
});
