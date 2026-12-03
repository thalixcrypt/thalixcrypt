// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Linking, AppState as RNAppState, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors} from '../theme/colors';
import {getLatestApp, DOWNLOAD_URL, LatestApp} from '../state/serverApi';
import {APP_BUILD} from '../state/appVersion';
import {t} from '../lib/i18n';
import {askConfirm} from './ConfirmSheet';
import {IS_PLAY, PLAY_URL} from '../lib/store';

// Hinweis "Neue Version verfügbar" (Testphase, nur Android).
// Fragt beim Start und beim Zurückkehren in die App den cipher-Server nach der neuesten Version.
// "Jetzt laden" öffnet den Download im Browser; danach tippt man auf die Datei und installiert sie.
// Seit 0.58 (User 16.10.): Der Hinweis kommt nur für Versionen, die allen angekündigt werden. Jede neuere Version
// gibt es trotzdem sofort über 3× schnell auf „pt“ im Namen oben in der Chatliste (checkQuietUpdate).
export async function checkQuietUpdate() {
  if (IS_PLAY) {
    Linking.openURL(PLAY_URL); // Google-Play-Fassung: Updates nur über Google Play
    return;
  }
  const r = await getLatestApp();
  if (!r.ok) {
    askConfirm({title: t('Keine Verbindung'), text: t('Der thalixcrypt-Server ist gerade nicht erreichbar.'), actions: [{label: t('OK'), style: 'cancel'}]});
    return;
  }
  const newest = r.data.latest ?? r.data;
  if (newest.build <= APP_BUILD) {
    askConfirm({
      title: t('Alles aktuell'),
      text: t('Du hast schon die neueste Version ({v}).', {v: newest.version}),
      actions: [{label: t('OK'), style: 'cancel'}],
    });
    return;
  }
  askConfirm({
    title: t('Version {v} ist da', {v: newest.version}),
    text: newest.notes || undefined,
    actions: [
      {label: t('Jetzt laden'), onPress: () => Linking.openURL(DOWNLOAD_URL)},
      {label: t('Später'), style: 'cancel'},
    ],
  });
}

export default function UpdateBanner() {
  const insets = useSafeAreaInsets();
  const [latest, setLatest] = useState<LatestApp | null>(null);
  const [dismissedBuild, setDismissedBuild] = useState(0);

  const check = useCallback(async () => {
    if (Platform.OS !== 'android' || IS_PLAY) {
      return;
    }
    const r = await getLatestApp();
    if (r.ok && r.data.build > APP_BUILD) {
      setLatest(r.data);
    }
  }, []);

  useEffect(() => {
    check();
    const sub = RNAppState.addEventListener('change', s => {
      if (s === 'active') {
        check();
      }
    });
    return () => sub.remove();
  }, [check]);

  if (!latest || latest.build <= dismissedBuild) {
    return null;
  }

  return (
    <View style={[styles.wrap, {top: insets.top + 8}]} pointerEvents="box-none">
      <View style={styles.card}>
        <View style={styles.texts}>
          <Text style={styles.title}>{t('Neue Version {v} verfügbar', {v: latest.version})}</Text>
          {latest.notes ? (
            <Text style={styles.notes} numberOfLines={2}>
              {latest.notes}
            </Text>
          ) : null}
        </View>
        <View style={styles.buttons}>
          <Pressable
            style={({pressed}) => [styles.btn, pressed && {opacity: 0.8}]}
            onPress={() => Linking.openURL(DOWNLOAD_URL)}
            accessibilityLabel={t('Neue Version jetzt laden')}>
            <Text style={styles.btnText}>{t('Jetzt laden')}</Text>
          </Pressable>
          <Pressable onPress={() => setDismissedBuild(latest.build)} hitSlop={8}>
            <Text style={styles.later}>{t('Später')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {position: 'absolute', left: 12, right: 12},
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.neonGreen + '88',
    borderRadius: 18,
    padding: 12,
    paddingLeft: 14,
    elevation: 12,
  },
  texts: {flex: 1, marginRight: 10},
  title: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '800'},
  notes: {color: colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: 2},
  buttons: {alignItems: 'center'},
  btn: {backgroundColor: colors.neonGreen, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9},
  btnText: {color: colors.onNeon, fontWeight: '800', fontSize: 13.5},
  later: {color: colors.textSecondary, fontSize: 12, marginTop: 7},
});
