// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {SLOGAN} from '../lib/brand';
import {View, Text, Pressable, StyleSheet, ScrollView, Share, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import ScreenHeader from '../components/ScreenHeader';
import {useAppState} from '../state/AppState';
import {makeQr, qrPath} from '../lib/qr';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'InviteQr'>;

// Eigener Einladungs-QR-Code (03.10.) – ECHTER QR-Code mit dem Einladungslink.
// Der Freund scannt ihn mit seiner normalen Handy-Kamera → Einladungsseite → cipher öffnet sich.
// Sobald jemand darüber beitritt, zeigt die Seite das an.

const INK = colors.onNeon;

export default function InviteQrScreen({route, navigation}: Props) {
  const secret = !!route.params?.secret;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const [joined, setJoined] = useState<string | null>(null);

  const make = async () => {
    setUrl(null);
    setFailed(false);
    setJoined(null);
    known.current = new Set(messenger.realChats.map(c => c.id));
    const u = await messenger.createInvite(secret ? 'secret' : 'open');
    if (u) {
      setUrl(u);
    } else {
      setFailed(true);
    }
  };

  useEffect(() => {
    make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Neuer Kontakt, während der Code angezeigt wird → "verbunden"
  useEffect(() => {
    if (!url || !known.current || joined) {
      return;
    }
    const fresh = messenger.realChats.find(c => !known.current?.has(c.id) && !c.pending);
    if (fresh) {
      setJoined(fresh.id);
    }
  }, [messenger.realChats, url, joined]);

  const grid = useMemo(() => (url ? makeQr(url) : null), [url]);
  const joinedChat = joined ? messenger.realChats.find(c => c.id === joined) : null;

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <ScreenHeader title={t('Einladungs-Code')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]}>
        <Text style={styles.intro}>{t('Lass deinen Freund diesen Code mit der Handy-Kamera scannen. Danach seid ihr sofort verbunden – ohne Telefonnummer.')}</Text>

        <View style={[styles.qrBox, {backgroundColor: accent}]}>
          {grid ? (
            <Svg width={QR_SIZE} height={QR_SIZE} viewBox={`-2 -2 ${grid.length + 4} ${grid.length + 4}`}>
              <Path d={qrPath(grid)} fill={INK} />
            </Svg>
          ) : (
            <View style={styles.qrPlaceholder}>
              {failed ? <Text style={styles.fail}>{t('Keine Verbindung zum Server')}</Text> : <ActivityIndicator color={INK} />}
            </View>
          )}
        </View>

        {joinedChat ? (
          <View style={[styles.joined, {borderColor: accent}]}>
            <Text style={[styles.joinedTitle, {color: accent}]}>✓ @{joinedChat.username} ist jetzt verbunden</Text>
            <Pressable
              style={({pressed}) => [styles.primary, {backgroundColor: accent}, pressed && styles.pressed]}
              onPress={() => navigation.replace('Conversation', {chat: joinedChat, secret})}>
              <Text style={styles.primaryText}>{t('Chat öffnen')}</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.small}>{t('Gilt 7 Tage und nur für eine Person.')}</Text>
        )}

        <Pressable
          style={({pressed}) => [styles.secondary, pressed && styles.pressed]}
          disabled={!url}
          onPress={() => url && Share.share({message: `Lass uns auf thalixcrypt schreiben:\n${url}\n\nthalixcrypt – ${t(SLOGAN)}`}).catch(() => {})}>
          <Text style={styles.secondaryText}>{t('Stattdessen als Link schicken')}</Text>
        </Pressable>
        <Pressable style={({pressed}) => [styles.secondary, pressed && styles.pressed]} onPress={make}>
          <Text style={styles.secondaryText}>{t('Neuer Code')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const QR_SIZE = 230;

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 22, paddingTop: 4},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 20},
  qrBox: {alignSelf: 'center', padding: 14, borderRadius: 28, marginTop: 22},
  qrPlaceholder: {width: QR_SIZE, height: QR_SIZE, alignItems: 'center', justifyContent: 'center'},
  fail: {color: INK, fontWeight: '700'},
  small: {color: colors.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 14},
  joined: {borderWidth: 1, borderRadius: 18, padding: 14, marginTop: 18, backgroundColor: colors.surface},
  joinedTitle: {fontSize: 16, fontWeight: '800', textAlign: 'center'},
  primary: {height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  primaryText: {color: INK, fontSize: 16, fontWeight: '800'},
  secondary: {
    height: 52,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryText: {color: colors.textPrimary, fontSize: 15, fontWeight: '600'},
});
