// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import ScreenHeader from '../components/ScreenHeader';
import {LockLineIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {t} from '../lib/i18n';
import {noteHomeOwner, noteMySecret} from '../home/homeStore';
import {HouseIcon} from '../components/icons';

type Props = NativeStackScreenProps<RootStackParamList, 'Invite'>;

// Jemand hat einen Einladungslink geöffnet (oder den QR-Code gescannt) → kurz bestätigen.
const INK = colors.onNeon;

export default function InviteScreen({route, navigation}: Props) {
  const {token, home, s} = route.params; // home (31.12.): Familien-Link ins Zuhause
  const [joined, setJoined] = useState(''); // angenommen, wartet auf das Ja des Besitzers
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const [info, setInfo] = useState<{from: string; own: boolean; alreadyContacts: boolean} | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const used = useRef(false);
  useEffect(() => {
    if (used.current) {
      return; // schon angenommen (31.12.): erneutes Nachsehen meldete „schon benutzt“
    }
    let alive = true;
    const load = async (tries: number) => {
      const r = await messenger.inviteInfo(token);
      if (!alive) {
        return;
      }
      if (!r) {
        // Motor startet noch → kurz warten
        if (tries > 0) {
          setTimeout(() => load(tries - 1), 700);
        } else {
          setError(t('Keine Verbindung zum Server.'));
        }
        return;
      }
      if (r.ok) {
        setInfo(r.data);
      } else {
        setError(r.error === 'offline' ? t('Keine Verbindung zum Server.') : t('Diese Einladung ist abgelaufen oder wurde schon benutzt.'));
      }
    };
    load(8);
    return () => {
      alive = false;
    };
  }, [token, messenger]);

  const join = async () => {
    setBusy(true);
    used.current = true;
    const r = await messenger.acceptInvite(token, 'open');
    setBusy(false);
    if (!r.ok) {
      used.current = false;
      setError(t('Hat nicht geklappt – die Einladung ist vielleicht schon benutzt.'));
      return;
    }
    noteHomeOwner(info?.from ?? '');
    if (s && info) {
      noteMySecret(info.from, s, true); // damit weise ich mich gleich beim Zuhause aus
    }
    setJoined(info?.from ?? '');
  };

  const accept = async (area: 'open' | 'secret') => {
    setBusy(true);
    used.current = true;
    const r = await messenger.acceptInvite(token, area);
    setBusy(false);
    if (!r.ok) {
      used.current = false;
      setError(t('Hat nicht geklappt – die Einladung ist vielleicht schon benutzt.'));
      return;
    }
    const chat = messenger.realChats.find(c => c.id === r.chatId);
    navigation.replace('Conversation', {
      chat: chat ?? {
        id: r.chatId,
        username: info?.from ?? '',
        partner: info?.from,
        initials: (info?.from ?? '?').slice(0, 2).toUpperCase(),
        avatarBg: colors.avBg,
        avatarFg: colors.avFg,
        lastMessage: '',
        time: '',
        unread: 0,
        messages: [],
        area,
      },
      secret: area === 'secret',
    });
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6, paddingBottom: insets.bottom + 24}]}>
      <ThemeBg />
      <ScreenHeader title={t('Einladung')} onBack={() => navigation.goBack()} />
      <View style={styles.body}>
        {!info && !error && <ActivityIndicator color={colors.neonGreen} size="large" />}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {info && info.own && <Text style={styles.error}>{t('Das ist deine eigene Einladung – schick sie einem Freund.')}</Text>}
        {info && !info.own && home ? (
          <>
            <View style={styles.house}>
              <HouseIcon size={44} color={INK} />
            </View>
            <Text style={[styles.title, styles.center]}>{joined ? t('Fast geschafft') : t('Einladung in das Zuhause von {name}', {name: info.from})}</Text>
            <Text style={styles.text}>
              {joined
                ? t('{name} muss dich jetzt noch hereinlassen. Danach erscheint das Zuhause hier von selbst.', {name: joined})
                : t('Du bekommst Alarm und Meldungen des Hauses und kannst mit {name} schreiben. Was du steuern darfst, legt {name} fest.', {name: info.from})}
            </Text>
            <Pressable disabled={busy} style={({pressed}) => [styles.primary, pressed && styles.pressed]} onPress={joined ? () => navigation.goBack() : join}>
              {busy ? <ActivityIndicator color={INK} /> : <Text style={styles.primaryText}>{joined ? t('Verstanden') : t('Mitmachen')}</Text>}
            </Pressable>
            {joined ? null : (
              <>
                <Pressable onPress={() => navigation.goBack()}>
                  <Text style={styles.no}>{t('Nein danke')}</Text>
                </Pressable>
                <Text style={styles.small}>{t('Nur annehmen, wenn du {name} kennst und den Link erwartest.', {name: info.from})}</Text>
              </>
            )}
          </>
        ) : null}
        {info && !info.own && !home && (
          <>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{info.from.slice(0, 2).toUpperCase()}</Text>
            </View>
            <Text style={styles.title}>@{info.from}</Text>
            <Text style={styles.text}>
              {info.alreadyContacts ? t('Ihr seid schon verbunden.') : t('lädt dich zu einem privaten Chat ein.')}
            </Text>
            <Pressable
              disabled={busy}
              style={({pressed}) => [styles.primary, pressed && styles.pressed]}
              onPress={() => accept('open')}>
              {busy ? <ActivityIndicator color={INK} /> : <Text style={styles.primaryText}>{t('Annehmen & schreiben')}</Text>}
            </Pressable>
            <Pressable disabled={busy} style={styles.secretRow} onPress={() => accept('secret')}>
              <LockLineIcon size={14} color={colors.secretAccent} />
              <Text style={styles.secretText}>{t('Im Geheimen Bereich annehmen')}</Text>
            </Pressable>
            <Pressable onPress={() => navigation.goBack()}>
              <Text style={styles.no}>{t('Nein danke')}</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  body: {flex: 1, paddingHorizontal: 26, alignItems: 'center', justifyContent: 'center'},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  avatar: {width: 84, height: 84, borderRadius: 24, backgroundColor: colors.avBg, alignItems: 'center', justifyContent: 'center'},
  house: {width: 92, height: 92, borderRadius: 46, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  center: {textAlign: 'center'},
  small: {color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 18},
  avatarText: {color: colors.avFg, fontSize: 30, fontWeight: '800'},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '900', marginTop: 16},
  text: {color: colors.textSecondary, fontSize: 15, marginTop: 6, textAlign: 'center'},
  primary: {
    alignSelf: 'stretch',
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
  },
  primaryText: {color: INK, fontSize: 16, fontWeight: '800'},
  secretRow: {flexDirection: 'row', alignItems: 'center', marginTop: 16},
  secretText: {color: colors.secretAccent, fontSize: 14, fontWeight: '700', marginLeft: 6},
  no: {color: colors.textSecondary, fontSize: 14, marginTop: 18},
  error: {color: colors.warning, fontSize: 15, textAlign: 'center', lineHeight: 21},
});
