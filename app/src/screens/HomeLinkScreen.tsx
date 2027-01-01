// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView, Share, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ThemeBg from '../components/ThemeBg';
import ScreenHeader from '../components/ScreenHeader';
import HomeJoinCards from '../components/HomeJoinCard';
import {useAppState} from '../state/AppState';
import {makeQr, qrPath} from '../lib/qr';
import {famSecret, noteHomeLink, useHome} from '../home/homeStore';
import type {FamRole} from '../home/haFamily';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeLink'>;

// Familie mit einem Link ins Zuhause (31.12., Entwurf docs/entwuerfe/familie-link.png Bild 1): Rolle wählen, Code zeigen oder
// Link schicken. Der Link gilt einmal und 24 Stunden; Zugriff gibt es erst, wenn der Besitzer bestätigt (HomeJoinCard).
export default function HomeLinkScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const [role, setRole] = useState<FamRole>('fam');
  const [link, setLink] = useState<{url: string; id: string; s?: string} | null>(null);
  const [failed, setFailed] = useState(false);
  const roleRef = useRef(role);
  roleRef.current = role;
  const {joins, fam} = useHome();
  const can = useRef(false); // ältere Add-ons können das Geheimnis nicht prüfen
  can.current = !!fam?.sk;

  const make = async () => {
    setFailed(false);
    const l = await messenger.createHomeInvite();
    if (l) {
      // Geheimnis hinter „#“: damit beweist die Person dem Zuhause später, dass sie es ist (homeFamKey.ts)
      const s = can.current ? famSecret() : undefined;
      noteHomeLink(l.id, roleRef.current, s);
      setLink(s ? {...l, url: l.url + '#' + s, s} : l);
    } else {
      setFailed(true);
    }
  };
  useEffect(() => {
    make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Link wurde benutzt und die Person abgelehnt → er gilt nicht mehr, frischen Code zeigen
  const waiting = useRef(joins.length);
  useEffect(() => {
    if (waiting.current > joins.length) {
      setLink(null);
      make();
    }
    waiting.current = joins.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joins.length]);
  const choose = (r: FamRole) => {
    setRole(r);
    if (link) {
      noteHomeLink(link.id, r, link.s); // gleicher Link, andere Rolle
    }
  };
  const grid = useMemo(() => (link ? makeQr(link.url) : null), [link]);
  const share = () =>
    link &&
    Share.share({
      message: t('Ich lade dich in mein Zuhause auf thalixcrypt ein: Alarm, Meldungen und Nachrichten auf deinem Handy, verschlüsselt. Tipp auf den Link (gilt einmal, 24 Stunden):\n{url}\n\nNoch keine App? Erst laden, dann den Link noch einmal öffnen.', {url: link.url}),
    }).catch(() => {});

  const opt = (r: FamRole, title: string, text: string) => (
    <Pressable key={r} accessibilityRole="radio" accessibilityState={{checked: role === r}} onPress={() => choose(r)} style={[styles.opt, role === r && styles.optOn]}>
      <View style={[styles.radio, role === r && styles.radioOn]}>{role === r ? <View style={styles.dot} /> : null}</View>
      <View style={styles.flex}>
        <Text style={styles.optTitle}>{title}</Text>
        <Text style={styles.optText}>{text}</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <ScreenHeader title={t('Neue Person')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]}>
        <View style={styles.join}>
          <HomeJoinCards onDone={() => navigation.goBack()} />
        </View>
        <Text style={styles.sec}>{t('WAS DARF DIE PERSON?')}</Text>
        {opt('fam', t('Familie'), t('sieht + steuert alles, auch Alarmanlage'))}
        {opt('msg', t('Nur Meldungen'), t('Alarm + Hinweise, steuert nichts'))}
        <View style={styles.qrBox}>
          {grid ? (
            <Svg width={QR} height={QR} viewBox={`-2 -2 ${grid.length + 4} ${grid.length + 4}`}>
              <Path d={qrPath(grid)} fill="#0A0B14" />
            </Svg>
          ) : (
            <View style={styles.qrWait}>{failed ? <Text style={styles.fail}>{t('Keine Verbindung zum Server')}</Text> : <ActivityIndicator color="#0A0B14" />}</View>
          )}
        </View>
        <Text style={styles.center}>{t('Mit der Handy-Kamera scannen lassen')}</Text>
        <Pressable accessibilityRole="button" disabled={!link && !failed} onPress={failed ? make : share} style={({pressed}) => [styles.btn, !link && !failed && styles.dim, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{failed ? t('Nochmal versuchen') : t('Link schicken')}</Text>
        </Pressable>
        <Text style={styles.hint}>{t('Gilt 24 Stunden und nur für eine Person. Du bestätigst am Ende noch einmal, vorher sieht niemand dein Zuhause.')}</Text>
      </ScrollView>
    </View>
  );
}

const QR = 216;
const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  content: {paddingHorizontal: 18, paddingTop: 6},
  join: {marginHorizontal: -16},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2, marginTop: 12, marginBottom: 2, marginHorizontal: 4},
  opt: {flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 13, marginTop: 8},
  optOn: {borderColor: colors.neonGreen},
  radio: {width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.textMuted, marginRight: 12, alignItems: 'center', justifyContent: 'center'},
  radioOn: {borderColor: colors.neonGreen},
  dot: {width: 10, height: 10, borderRadius: 5, backgroundColor: colors.neonGreen},
  optTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  optText: {color: colors.textSecondary, fontSize: 13, marginTop: 1},
  qrBox: {alignSelf: 'center', backgroundColor: '#fff', borderRadius: 20, padding: 12, marginTop: 20},
  qrWait: {width: QR, height: QR, alignItems: 'center', justifyContent: 'center'},
  fail: {color: '#8a1c1c', fontWeight: '700', textAlign: 'center'},
  center: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 10},
  btn: {minHeight: 50, borderRadius: 16, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 14},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  dim: {opacity: 0.4},
  pressed: {opacity: 0.8},
  hint: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 14, marginHorizontal: 4},
});
