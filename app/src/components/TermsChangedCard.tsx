// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t, getLang} from '../lib/i18n';
import {setTermsSeen, useTermsSeen} from '../lib/uiPrefs';
import legal from '../legal/rechtliches.json';

// Hinweis „Nutzungsbedingungen geändert“ oben in der Chatliste (24.11., Entwurf docs/entwuerfe/bedingungen-hinweis.png).
// Erscheint einmal, wenn sich legal.stand geändert hat; OK oder Lesen blendet ihn aus. Kurzfassung steht in rechtliches.json „neu“
// (Rechtstexte sind nur deutsch – in anderen Sprachen nur der allgemeine Satz).
export default function TermsChangedCard({onRead}: {onRead: () => void}) {
  const seen = useTermsSeen();
  if (seen === legal.stand) {
    return null;
  }
  const done = () => setTermsSeen(legal.stand);
  const points: string[] = getLang() === 'de' ? (legal as {neu?: string[]}).neu ?? [] : [];
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('Nutzungsbedingungen geändert')}</Text>
      <Text style={styles.text}>{points.length ? t('Stand {date}. Das ist neu:', {date: legal.stand}) : t('Stand {date}. Die Bedingungen (auf Deutsch) wurden ergänzt.', {date: legal.stand})}</Text>
      {points.map((p, i) => (
        <View key={i} style={styles.row}>
          <Text style={styles.dot}>•</Text>
          <Text style={[styles.text, styles.flex]}>{p}</Text>
        </View>
      ))}
      <View style={styles.btns}>
        <Pressable onPress={done} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
          <Text style={styles.btn2Text}>{t('OK')}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            done();
            onRead();
          }}
          style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{t('Lesen')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 12, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: colors.neonGreen + '66', backgroundColor: colors.surfaceAlt},
  title: {color: colors.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 4},
  text: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19},
  row: {flexDirection: 'row', marginTop: 4},
  dot: {color: colors.accentText, fontSize: 13.5, lineHeight: 19, width: 14},
  flex: {flex: 1},
  btns: {flexDirection: 'row', marginTop: 12},
  btn: {flex: 1, height: 42, borderRadius: 14, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginLeft: 8},
  btnText: {color: colors.onNeon, fontSize: 14.5, fontWeight: '800'},
  btn2: {flex: 1, height: 42, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'},
  btn2Text: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.75},
});
