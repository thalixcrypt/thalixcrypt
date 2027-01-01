// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, Linking} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {homeSetupUrl} from '../lib/help';
import {getFocus, useAreas} from '../lib/uiPrefs';
import {useHome, waitsForHome} from '../home/homeStore';

// Karte in den Chats (31.12., Entwurf docs/entwuerfe/ha-karte-chats.png): wer „Beides“ gewählt hat, landete in den Chats ohne
// Hinweis auf Home Assistant. Nur ohne verbundenes Zuhause; ✕ = kommt nicht wieder (das Haus unten bleibt).
const ui = createMMKV({id: 'cipher.ui'});
export function useHomeConnectCard(): [boolean, () => void] {
  const {bot} = useHome();
  const areas = useAreas();
  const [off, setOff] = useState(() => ui.getBoolean('homeConnectOff') === true);
  const hide = () => {
    ui.set('homeConnectOff', true);
    setOff(true);
  };
  return [!off && !bot && areas.home && getFocus() === 'all' && !waitsForHome(), hide];
}

export default function HomeConnectCard({onCode, onClose}: {onCode: () => void; onClose: () => void}) {
  return (
    <View style={styles.card}>
      <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel={t('Ausblenden')}>
        <Text style={styles.closeText}>✕</Text>
      </Pressable>
      <Text style={styles.kicker}>{t('DEIN ZUHAUSE')}</Text>
      <Text style={styles.title}>{t('Home Assistant verbinden')}</Text>
      <Text style={styles.text}>{t('Alarm, Meldungen, Licht und Heizung aufs Handy. Dauert etwa 5 Minuten.')}</Text>
      <Pressable accessibilityRole="button" onPress={() => Linking.openURL(homeSetupUrl(true)).catch(() => {})} style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
        <Text style={styles.btnText}>{t('So geht es')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCode} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
        <Text style={styles.btn2Text}>{t('Ich habe schon einen Code')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginTop: 10, marginBottom: 6, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: '#5fa8ff', backgroundColor: colors.surfaceAlt},
  close: {position: 'absolute', right: 14, top: 12, zIndex: 1},
  closeText: {color: colors.textSecondary, fontSize: 19},
  kicker: {color: colors.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 1},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '800', marginTop: 5, paddingRight: 24},
  text: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 4},
  btn: {minHeight: 48, borderRadius: 15, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  btnText: {color: colors.onNeon, fontSize: 15.5, fontWeight: '800'},
  btn2: {minHeight: 44, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  btn2Text: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
  pressed: {opacity: 0.8},
});
