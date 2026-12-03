// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useMemo, useState} from 'react';
import {View, Text, Pressable, StyleSheet, FlatList} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors, monoFont} from '../theme/colors';
import {BOTTOM_NAV_SPACE} from '../components/BottomNav';
import SecretBanner from '../components/SecretBanner';
import {PhoneIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import Avatar from '../components/Avatar';
import {startCall} from '../calls/callManager';
import {listTime, clock} from '../lib/time';
import type {Chat} from '../data/mockData';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'Calls'>;

// Anrufliste (0.34): kommt aus den Anruf-Hinweisen in den Chats – kein eigener Speicher.
// Dadurch gelten dieselben Regeln: verschwindet mit dem Chat / nach der Chat-Zeit, und
// geheime Anrufe stehen nur in der Liste des Geheimen Bereichs.
type Entry = {id: string; chat: Chat; ts: number; out: boolean; missed: boolean; secs?: number};

export default function CallsScreen({navigation, route}: Props) {
  const secret = !!route.params?.secret;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {openChats, secretChats} = useAppState();
  const [toast, setToast] = useState('');

  const entries = useMemo(() => {
    const out: Entry[] = [];
    for (const c of secret ? secretChats : openChats) {
      if (!c.partner) {
        continue;
      }
      for (const m of c.messages) {
        if (m.call && m.ts) {
          out.push({id: m.id, chat: c, ts: m.ts, out: m.call.out, missed: !!m.call.missed, secs: m.call.secs});
        }
      }
    }
    return out.sort((a, b) => b.ts - a.ts).slice(0, 200);
  }, [secret, openChats, secretChats]);

  const call = async (c: Chat) => {
    const err = await startCall(c.partner as string, c.id, secret);
    if (err) {
      setToast(err);
      setTimeout(() => setToast(x => (x === err ? '' : x)), 3500);
    }
  };

  const detail = (e: Entry) => {
    const when = listTime(e.ts) === clock(e.ts) ? clock(e.ts) : `${listTime(e.ts)}, ${clock(e.ts)}`;
    const dur = e.secs ? ` · ${Math.floor(e.secs / 60)}:${String(e.secs % 60).padStart(2, '0')}` : '';
    return (e.missed ? t('Verpasst') : e.out ? (e.secs ? t('Ausgehend') : t('Nicht erreicht')) : e.secs ? t('Eingehend') : 'Abgelehnt') + ' · ' + when + dur;
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 10)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <Text style={styles.title}>{secret ? t('Geheime Anrufe') : t('Anrufe')}</Text>
      <FlatList
        data={entries}
        keyExtractor={e => e.id}
        contentContainerStyle={{paddingBottom: BOTTOM_NAV_SPACE + insets.bottom + 20}}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {t('Noch keine Anrufe. Anrufen kannst du im Chat oben über den Hörer – oder bei „Kontakte“.')}
          </Text>
        }
        renderItem={({item: e}) => (
          <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => navigation.navigate('Conversation', {chat: e.chat, secret})}>
            <Avatar chat={e.chat} size={46} radius={15} style={styles.avatarGap} zoom />
            <View style={styles.flex}>
              <Text style={[styles.name, e.chat.nameColor ? {color: e.chat.nameColor} : null, e.missed && {color: colors.dangerBright}]} numberOfLines={1}>
                {e.chat.handle ? e.chat.username : '@' + e.chat.username}
              </Text>
              <Text style={styles.sub}>
                {e.missed ? '↙ ' : e.out ? '↗ ' : '↙ '}
                {detail(e)}
              </Text>
            </View>
            <Pressable hitSlop={10} accessibilityLabel={t('Zurückrufen')} style={({pressed}) => [styles.callBtn, pressed && styles.pressed]} onPress={() => call(e.chat)}>
              <PhoneIcon size={21} color={accent} />
            </Pressable>
          </Pressable>
        )}
      />

      {toast ? (
        <View style={[styles.toast, {backgroundColor: accent, bottom: BOTTOM_NAV_SPACE + insets.bottom + 10}]} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  title: {color: colors.textPrimary, fontSize: 31, fontWeight: '800', letterSpacing: -0.8, paddingHorizontal: 16, marginTop: 6, marginBottom: 10},
  row: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10},
  pressed: {opacity: 0.75},
  avatar: {width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  initials: {fontSize: 16, fontWeight: '800'},
  avatarGap: {marginRight: 12},
  name: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 2, fontFamily: monoFont},
  callBtn: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  empty: {color: colors.textSecondary, textAlign: 'center', marginTop: 40, marginHorizontal: 40, lineHeight: 21},
  toast: {position: 'absolute', left: 16, right: 16, borderRadius: 16, padding: 14},
  toastText: {color: colors.onNeon, fontSize: 14, fontWeight: '700'},
});
