// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, Linking, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {t} from '../lib/i18n';
import {onUpdateRequired, updateRequired} from '../lib/updateGate';
import {APP_BUILD} from '../state/appVersion';
import {DOWNLOAD_URL} from '../state/serverApi';
import {IS_PLAY, PLAY_URL} from '../lib/store';
import OrbitKey from './OrbitKey';

// Pflicht-Update (0.140, User 03.12. „perfekt“, Entwurf docs/entwuerfe/pflicht-update.png): der Server hat eine Mindestversion
// festgelegt und diese App ist älter → Vollbild ohne Weiter/Zurück, nur der Knopf in den passenden Store.
const APPSTORE_URL = 'https://apps.apple.com/app/id6824839217';

export function UpdateRequiredHost() {
  const insets = useSafeAreaInsets();
  const [min, setMin] = useState(updateRequired());
  useEffect(() => onUpdateRequired(setMin), []);
  if (!min) {
    return null;
  }
  const ios = Platform.OS === 'ios';
  const label = ios ? t('Im Apple App Store aktualisieren') : IS_PLAY ? t('Bei Google Play aktualisieren') : t('Neue Version laden');
  const open = () => Linking.openURL(ios ? APPSTORE_URL : IS_PLAY ? PLAY_URL : DOWNLOAD_URL).catch(() => {});
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[styles.wrap, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24}]}>
        <View style={styles.middle}>
          <OrbitKey size={150} />
          <Text style={styles.title}>{t('Bitte aktualisieren')}</Text>
          <Text style={styles.text}>{t('Diese Version von thalixcrypt ist veraltet. Damit deine Nachrichten sicher bleiben, brauchst du die neue Version.')}</Text>
          <Text style={styles.ver}>{t('Deine Version 0.{a} · nötig ab 0.{b}', {a: APP_BUILD, b: min})}</Text>
        </View>
        <Pressable style={({pressed}) => [styles.btn, pressed && {opacity: 0.8}]} onPress={open} accessibilityRole="button">
          <Text style={styles.btnText}>{label}</Text>
        </Pressable>
        <Text style={styles.hint}>{t('Deine Chats, Kontakte und Einstellungen bleiben erhalten.')}</Text>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: {flex: 1, backgroundColor: '#0E0E0C', paddingHorizontal: 28},
  middle: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  title: {color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 18, marginBottom: 14, textAlign: 'center'},
  text: {color: '#CFD1CB', fontSize: 16, lineHeight: 23, textAlign: 'center', marginBottom: 12},
  ver: {color: '#8A8D86', fontSize: 13, textAlign: 'center'},
  btn: {backgroundColor: '#BDFC4D', borderRadius: 14, paddingVertical: 16, alignItems: 'center'},
  btnText: {color: '#0E0E0C', fontSize: 16, fontWeight: '800'},
  hint: {color: '#9A9D96', fontSize: 13, textAlign: 'center', marginTop: 14, lineHeight: 18},
});
