// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import ScreenHeader from '../components/ScreenHeader';
import {PlusIcon} from '../components/icons';
import Avatar from '../components/Avatar';
import {groupPicFile} from '../lib/avatars';
import {pickPhoto, PHOTO_TEXTS} from '../lib/photo';
import {askConfirm} from '../components/ConfirmSheet';
import {askContactRequest} from '../lib/contactRequest';
import {useAppState} from '../state/AppState';
import {nameColor} from '../lib/nameColor';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'GroupInfo'>;

// Gruppen-Info (0.15): Mitglieder, Admins. Regeln (User 11.10.):
//  - Mitglieder hinzufügen nur Admins (nur eigene Kontakte); Ersteller ist Admin, kann weitere ernennen
//  - Admins können Mitglieder entfernen und die Gruppe für alle löschen
//  - Austreten kann jeder – die eigenen Nachrichten verschwinden dann bei allen

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const initials = (n: string) => {
  const p = n.split(/[_.\s]+/).filter(Boolean);
  return (p.length >= 2 ? p[0][0] + p[1][0] : n.slice(0, 2)).toUpperCase();
};

export default function GroupInfoScreen({route, navigation}: Props) {
  const {chatId, secret} = route.params;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {messenger, username, nameOf} = useAppState();
  const shown = (n: string) => (nameOf(n) !== n ? nameOf(n) : '@' + n); // Spitzname, sonst @Username (28.10.)
  const chat = messenger.realChats.find(c => c.id === chatId);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');

  if (!chat) {
    return (
      <View style={[styles.container, {paddingTop: insets.top + 6}]}>
        <ThemeBg />
        <ScreenHeader title={t('Gruppe')} onBack={() => navigation.goBack()} />
        <Text style={[styles.empty, styles.content]}>{t('Diese Gruppe gibt es nicht mehr oder du bist nicht mehr dabei.')}</Text>
      </View>
    );
  }
  const members = chat.members ?? [];
  const admins = chat.admins ?? [];
  const isAdmin = (n: string) => admins.some(a => same(a, n));
  const amAdmin = isAdmin(username);
  // Gruppenbild (User 04.11.): nur Admins setzen es, alle Mitglieder sehen es
  const gp = chat.groupId ? messenger.gpics[chat.groupId] : undefined;
  const hasPic = !!gp?.k && !gp.del;
  const pic = hasPic ? {avatarFile: groupPicFile(chat.groupId as string), avatarKey: gp?.k} : {};
  const choosePic = async () => {
    const r = await pickPhoto(false);
    if (r.status === 'ok') {
      navigation.navigate('AvatarCrop', {data: r.data, w: r.width, h: r.height, group: chat.id});
    } else if (r.status === 'denied' || r.status === 'unavailable') {
      setNote(PHOTO_TEXTS[r.status]);
    }
  };
  const changePic = () =>
    hasPic
      ? askConfirm({
          title: t('Gruppenbild'),
          text: t('Alle Mitglieder sehen das Bild.'),
          actions: [
            {label: t('Neues Bild wählen'), onPress: choosePic},
            {label: t('Bild entfernen'), style: 'danger', onPress: () => messenger.setGroupPic(chat.id, null)},
            {label: t('Abbrechen'), style: 'cancel'},
          ],
        })
      : choosePic();
  // Kontakte, die noch nicht in der Gruppe sind
  const candidates = [
    ...new Map(
      messenger.realChats
        .filter(c => c.partner && !c.pending && !members.some(m => same(m, c.partner as string)))
        .map(c => [(c.partner as string).toLowerCase(), c]),
    ).values(),
  ];

  const run = async (key: string, fn: () => Promise<boolean>, fail: string) => {
    setBusy(key);
    setNote('');
    const ok = await fn();
    setBusy('');
    if (!ok) {
      setNote(fail);
    }
  };

  // Mitglied, das noch kein Kontakt ist → Kontaktanfrage (User 04.11.: „sofort eine Anfrage schicken können“)
  const isContact = (n: string) => messenger.contacts.some(c => !!c.partner && same(c.partner, n));
  const request = (n: string) => askContactRequest(messenger, username, n, secret ? 'secret' : 'open', setNote, true);
  const memberActions = (n: string) => {
    if (same(n, username)) {
      return;
    }
    if (!amAdmin) {
      request(n);
      return;
    }
    askConfirm({
      title: `@${n}`,
      actions: [
        ...(isContact(n) ? [] : [{label: t('Kontaktanfrage senden'), onPress: () => setTimeout(() => request(n), 350)}]),
        ...(isAdmin(n)
          ? []
          : [{label: t('Zum Admin machen'), onPress: () => run(n, () => messenger.makeGroupAdmin(chat.id, n), t('Hat nicht geklappt.'))}]),
        {
          label: t('Aus Gruppe entfernen'),
          style: 'danger' as const,
          onPress: () => run(n, () => messenger.removeGroupMember(chat.id, n), t('Hat nicht geklappt.')),
        },
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  };

  const leave = () =>
    askConfirm({
      title: t('Gruppe verlassen?'),
      text: t('Die Gruppe verschwindet bei dir. Deine Nachrichten werden bei allen gelöscht.'),
      actions: [
        {
          label: t('Verlassen'),
          style: 'danger',
          onPress: () => {
            messenger.leaveGroup(chat.id);
            navigation.pop(2);
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const dissolve = () =>
    askConfirm({
      title: t('Gruppe für alle löschen?'),
      text: t('Die Gruppe und alle Nachrichten verschwinden bei allen Mitgliedern. Das lässt sich nicht rückgängig machen.'),
      actions: [
        {
          label: t('Für alle löschen'),
          style: 'danger',
          onPress: () => {
            messenger.deleteChat(chat.id);
            navigation.pop(2);
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <ScreenHeader title={t('Gruppen-Info')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]}>
        <View style={styles.top}>
          {amAdmin ? (
            <Pressable onPress={changePic} accessibilityLabel={t('Gruppenbild ändern')} style={({pressed}) => pressed && styles.pressed}>
              <Avatar chat={{...chat, ...pic}} size={76} radius={24} style={styles.bigAvatar} />
            </Pressable>
          ) : (
            <Avatar chat={{...chat, ...pic}} size={76} radius={24} style={styles.bigAvatar} zoom />
          )}
          <Text style={styles.name}>{chat.username}</Text>
          <Text style={styles.sub}>
            {members.length} Mitglieder{amAdmin ? t(' · du bist Admin') : ''}
          </Text>
          {amAdmin && (
            <Pressable onPress={changePic} hitSlop={8}>
              <Text style={[styles.picLink, {color: accent}]}>{hasPic ? t('Gruppenbild ändern') : t('Gruppenbild festlegen')}</Text>
            </Pressable>
          )}
        </View>

        {amAdmin && (
          <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => setAdding(a => !a)}>
            <View style={[styles.icon, {backgroundColor: accent}]}>
              <PlusIcon size={20} color="#0E0E0C" />
            </View>
            <Text style={[styles.rowName, {color: accent}]}>{t('Mitglied hinzufügen')}</Text>
          </Pressable>
        )}
        {adding &&
          (candidates.length === 0 ? (
            <Text style={styles.empty}>{t('Alle deine Kontakte sind schon in der Gruppe.')}</Text>
          ) : (
            candidates.map(c => (
              <Pressable
                key={c.id}
                style={({pressed}) => [styles.row, styles.indent, pressed && styles.pressed]}
                onPress={() =>
                  run(c.partner as string, () => messenger.addGroupMember(chat.id, c.partner as string), t('Hinzufügen hat nicht geklappt.'))
                }>
                <View style={[styles.icon, {backgroundColor: c.avatarBg}]}>
                  <Text style={[styles.initials, {color: c.avatarFg}]}>{initials(nameOf(c.partner as string))}</Text>
                </View>
                <Text style={styles.rowName} numberOfLines={1}>{shown(c.partner as string)}</Text>
                {busy === c.partner ? <ActivityIndicator color={accent} /> : <PlusIcon size={18} color={accent} />}
              </Pressable>
            ))
          ))}
        {note ? <Text style={styles.note}>{note}</Text> : null}

        <Text style={styles.section}>{t('MITGLIEDER')}</Text>
        {members.map(n => {
          const me = same(n, username);
          return (
            <Pressable
              key={n}
              disabled={me || (!amAdmin && isContact(n))}
              onPress={() => memberActions(n)}
              style={({pressed}) => [styles.row, pressed && styles.pressed]}>
              <View style={[styles.icon, styles.memberIcon]}>
                <Text style={[styles.initials, {color: nameColor(n)}]}>{me ? 'DU' : initials(nameOf(n))}</Text>
              </View>
              <Text style={styles.rowName} numberOfLines={1}>{me ? t('Du') : shown(n)}</Text>
              {busy === n ? (
                <ActivityIndicator color={accent} />
              ) : isAdmin(n) ? (
                <Text style={[styles.badge, {color: accent, borderColor: accent + '66'}]}>{t('Admin')}</Text>
              ) : amAdmin && !me ? (
                <Text style={styles.dots}>•••</Text>
              ) : !me && !isContact(n) ? (
                <Text style={[styles.badge, {color: accent, borderColor: accent + '66'}]}>
                  {messenger.outgoing.some(o => same(o.to, n)) ? t('Angefragt') : t('+ Kontakt')}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
        {amAdmin && <Text style={styles.small}>{t('Tipp auf ein Mitglied: zum Admin machen oder entfernen.')}</Text>}

        <Pressable style={({pressed}) => [styles.danger, pressed && styles.pressed]} onPress={leave}>
          <Text style={styles.dangerText}>{t('Gruppe verlassen')}</Text>
        </Pressable>
        {amAdmin && (
          <Pressable style={({pressed}) => [styles.danger, pressed && styles.pressed]} onPress={dissolve}>
            <Text style={styles.dangerText}>{t('Gruppe für alle löschen')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  top: {alignItems: 'center', marginBottom: 18},
  bigAvatar: {marginBottom: 10},
  picLink: {fontSize: 14, fontWeight: '700', marginTop: 8},
  name: {color: colors.textPrimary, fontSize: 22, fontWeight: '900'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 18, marginBottom: 10},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 11,
  },
  indent: {marginLeft: 18},
  icon: {width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  memberIcon: {backgroundColor: colors.cardAlt},
  initials: {fontSize: 14, fontWeight: '800'},
  rowName: {flex: 1, color: colors.textPrimary, fontSize: 15.5, fontWeight: '700'},
  badge: {fontSize: 11.5, fontWeight: '800', borderWidth: 1, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2},
  dots: {color: colors.textMuted, fontSize: 14, letterSpacing: 1},
  small: {color: colors.textMuted, fontSize: 12, marginTop: 2, marginBottom: 6},
  empty: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginLeft: 18, marginBottom: 8},
  note: {color: colors.warning, fontSize: 13, marginBottom: 8, fontWeight: '600'},
  danger: {
    marginTop: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.dangerBright + '55',
    paddingVertical: 15,
    alignItems: 'center',
  },
  dangerText: {color: colors.dangerBright, fontSize: 15.5, fontWeight: '800'},
});
