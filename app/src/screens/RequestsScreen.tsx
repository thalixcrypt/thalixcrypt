// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useState} from 'react';
import {isHomeInvite} from '../components/HomeInviteCard';
import {expectHome} from '../home/homeStore';
import {View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ScreenHeader from '../components/ScreenHeader';
import {LockLineIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {listTime} from '../lib/time';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'Requests'>;

// Kontaktanfragen (03.10.): annehmen (offen oder geheim), ablehnen, ablehnen + blockieren.
// Wer blockiert ist, merkt davon nichts – seine Anfragen kommen einfach nie mehr an.

const INK = colors.onNeon;
const initials = (n: string) => {
  const p = n.split(/[_.\s]+/).filter(Boolean);
  return (p.length >= 2 ? p[0][0] + p[1][0] : n.slice(0, 2)).toUpperCase();
};

export default function RequestsScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const [declining, setDeclining] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string>('');

  const accept = async (id: string, from: string, area: 'open' | 'secret') => {
    const req = messenger.incoming.find(r => r.id === id);
    if (!req) {
      return;
    }
    setBusy(id);
    if (isHomeInvite(req)) {
      expectHome(req.from); // Einladung in ein Zuhause (18.11.) – auch hier angenommen = mein Zuhause
    }
    const ok = await messenger.acceptRequest(req, area);
    setBusy(null);
    setDone(
      ok
        ? area === 'secret'
          ? t('@{name} ist jetzt im Geheimen Bereich.', {name: from})
          : t('@{name} angenommen – ihr könnt jetzt schreiben.', {name: from})
        : t('Hat nicht geklappt. Bist du online?'),
    );
  };

  const decline = async (id: string, from: string, block: boolean) => {
    setBusy(id);
    const ok = await messenger.declineRequest(id, block);
    setBusy(null);
    setDeclining(null);
    setDone(ok ? (block ? t('@{name} abgelehnt und blockiert.', {name: from}) : t('Anfrage von @{name} abgelehnt.', {name: from})) : t('Hat nicht geklappt.'));
  };

  const nothing = !messenger.incoming.length && !messenger.outgoing.length;

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <ScreenHeader title={t('Anfragen')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]}>
        <Text style={styles.intro}>{t('Niemand kann dir schreiben, bevor du annimmst. Ablehnen bekommt der andere nicht mitgeteilt.')}</Text>

        {done ? <Text style={styles.done}>{done}</Text> : null}

        {nothing && <Text style={styles.empty}>{t('Gerade keine offenen Anfragen.')}</Text>}

        {messenger.incoming.length > 0 && <Text style={styles.section}>{t('AN DICH')}</Text>}
        {messenger.incoming.map(r => (
          <View key={r.id} style={styles.card}>
            <View style={styles.top}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initials(r.from)}</Text>
              </View>
              <View style={{flex: 1}}>
                <Text style={styles.name}>@{r.from}</Text>
                <Text style={styles.sub}>{t('möchte mit dir schreiben')} · {listTime(r.created)}</Text>
              </View>
              {busy === r.id && <ActivityIndicator color={colors.neonGreen} />}
            </View>

            {declining === r.id ? (
              <>
                <View style={styles.row}>
                  <Pressable style={({pressed}) => [styles.btn, styles.grey, pressed && styles.pressed]} onPress={() => decline(r.id, r.from, false)}>
                    <Text style={styles.greyText}>{t('Nur ablehnen')}</Text>
                  </Pressable>
                  <Pressable style={({pressed}) => [styles.btn, styles.red, pressed && styles.pressed]} onPress={() => decline(r.id, r.from, true)}>
                    <Text style={styles.redText}>{t('+ Blockieren')}</Text>
                  </Pressable>
                </View>
                <Pressable onPress={() => setDeclining(null)}>
                  <Text style={styles.link}>{t('Doch nicht')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.row}>
                  <Pressable
                    style={({pressed}) => [styles.btn, {backgroundColor: colors.neonGreen}, pressed && styles.pressed]}
                    onPress={() => accept(r.id, r.from, 'open')}>
                    <Text style={styles.btnText}>{t('Annehmen')}</Text>
                  </Pressable>
                  <Pressable style={({pressed}) => [styles.btn, styles.grey, pressed && styles.pressed]} onPress={() => setDeclining(r.id)}>
                    <Text style={styles.greyText}>{t('Ablehnen')}</Text>
                  </Pressable>
                </View>
                <Pressable style={styles.secretRow} onPress={() => accept(r.id, r.from, 'secret')}>
                  <LockLineIcon size={14} color={colors.secretAccent} />
                  <Text style={styles.secretText}>{t('Im Geheimen Bereich annehmen')}</Text>
                </Pressable>
              </>
            )}
          </View>
        ))}

        {messenger.outgoing.length > 0 && <Text style={[styles.section, {marginTop: 22}]}>{t('VON DIR · WARTEN AUF ANTWORT')}</Text>}
        {messenger.outgoing.map(r => (
          <View key={r.id} style={[styles.card, styles.outCard]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials(r.to)}</Text>
            </View>
            <View style={{flex: 1}}>
              <Text style={styles.name}>@{r.to}</Text>
              <Text style={styles.sub}>gesendet {listTime(r.created)}</Text>
            </View>
            <Pressable onPress={() => decline(r.id, r.to, false)} hitSlop={8}>
              <Text style={styles.withdraw}>{t('Zurückziehen')}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 18, paddingTop: 4},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  intro: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginBottom: 16},
  done: {color: colors.neonGreen, fontSize: 14, fontWeight: '700', marginBottom: 14},
  empty: {color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: 30},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10},
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
  },
  outCard: {flexDirection: 'row', alignItems: 'center'},
  top: {flexDirection: 'row', alignItems: 'center'},
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: colors.avBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarText: {color: colors.avFg, fontSize: 16, fontWeight: '800'},
  name: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  sub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  row: {flexDirection: 'row', marginTop: 14},
  btn: {flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4},
  btnText: {color: INK, fontSize: 15, fontWeight: '800'},
  grey: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border},
  greyText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  red: {backgroundColor: colors.danger},
  redText: {color: '#fff', fontSize: 15, fontWeight: '800'},
  link: {color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 10},
  secretRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12},
  secretText: {color: colors.secretAccent, fontSize: 13, fontWeight: '700', marginLeft: 6},
  withdraw: {color: colors.textSecondary, fontSize: 13, fontWeight: '700'},
});
