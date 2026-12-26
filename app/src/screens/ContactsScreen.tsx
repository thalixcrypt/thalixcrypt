// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useMemo, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, FlatList, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import {BOTTOM_NAV_SPACE} from '../components/BottomNav';
import SecretBanner from '../components/SecretBanner';
import {askConfirm} from '../components/ConfirmSheet';
import {askMute, muteKeyOf, mutedUntil} from '../lib/mute';
import {askContactPic} from '../lib/contactPic';
import {confirmDeleteContact} from '../components/confirmDelete';
import {UserPlusIcon, ChevronLeftIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import Avatar from '../components/Avatar';
import {PersonSheet} from '../components/LookSheets';
import {startCall} from '../calls/callManager';
import type {Chat} from '../data/mockData';
import {askReport, reportMsgs} from '../components/ReportSheet';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'Contacts'>;

// Kontakt-Übersicht (0.34, User-Entwurf 12.10.): Silhouette in der Leiste unten.
// Gelöschte Chats (hidden, 06.12.) stehen hier weiter – der Kontakt bleibt ja.
// Offener Bereich: nur Kontakte mit offenem Chat – wer nur im Geheimen Bereich vorkommt, taucht hier NIE auf.
// Geheimer Bereich: entsprechend nur die geheimen Chats (lila).
export default function ContactsScreen({navigation, route}: Props) {
  const secret = !!route.params?.secret;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {openChats, secretChats, messenger} = useAppState();
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState('');
  const [edit, setEdit] = useState<Chat | null>(null); // Spitzname + Farbe ändern (0.37)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (secret ? secretChats : openChats)
      .filter(c => c.partner && !c.pending && (!q || c.username.toLowerCase().includes(q) || (c.partner as string).toLowerCase().includes(q)))
      .sort((a, b) => a.username.localeCompare(b.username, 'de', {sensitivity: 'base'}));
  }, [secret, openChats, secretChats, query]);
  const requests = secret ? [] : messenger.incoming;

  const show = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(x => (x === t ? '' : x)), 3500);
  };

  const open = (c: Chat) =>
    askConfirm({
      title: c.handle && c.handle !== c.username ? `${c.username} (@${c.handle})` : '@' + c.username,
      text: c.warning ? t('⚠ Schlüssel geändert – bitte neu prüfen') : c.verified ? t('✓ Verbindung geprüft') : t('Verbindung noch nicht geprüft'),
      actions: [
        {label: t('Namen & Farbe ändern'), onPress: () => setEdit(c)},
        {
          label: t('Profilbild ändern'),
          onPress: () =>
            askContactPic(c.username, c.partner as string, !!messenger.people[(c.partner as string).toLowerCase()]?.pic, navigation, messenger.setContactPic, show),
        },
        {label: t('Nachricht schreiben'), onPress: () => navigation.navigate('Conversation', {chat: c, secret})},
        {
          label: t('Anrufen'),
          onPress: async () => {
            const err = await startCall(c.partner as string, c.id, secret);
            if (err) {
              show(err);
            }
          },
        },
        {
          label: t('Videoanruf'),
          onPress: async () => {
            const err = await startCall(c.partner as string, c.id, secret, true);
            if (err) {
              show(err);
            }
          },
        },
        {label: t('Sicherheitsnummer'), onPress: () => navigation.navigate('SecurityNumber', {chat: c, secret})},
        {
          label: mutedUntil(messenger.mutes, muteKeyOf(c)) ? t('Stumm aufheben') : t('Stummschalten'),
          onPress: () => askMute(c.username, muteKeyOf(c), messenger.mutes, messenger.setMute),
        },
        {label: t('Kontakt löschen (für beide)'), style: 'danger', onPress: () => setTimeout(() => confirmDeleteContact(c, messenger.deleteContact), Platform.OS === 'ios' ? 450 : 0)},
        {label: t('Blockieren'), style: 'danger', onPress: () => confirmBlock(c)},
        {label: t('Melden …'), style: 'danger', onPress: () => askReport({user: c.partner as string, name: c.username, msgs: reportMsgs(c.messages)})},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  // Blockieren (0.57): Chat verschwindet für beide, neue Anfragen kommen nie mehr an
  const confirmBlock = (c: Chat) =>
    askConfirm({
      title: t('{name} blockieren?', {name: c.username}),
      text: t('Der Chat mit {name} verschwindet – bei dir UND bei {name}. Danach kann {name} dir keine Anfragen mehr schicken. {name} sieht nur, dass der Chat gelöscht wurde – nicht, dass du blockiert hast.', {name: c.username}),
      actions: [
        {
          label: t('Blockieren'),
          style: 'danger',
          onPress: async () => {
            const ok = await messenger.blockContact(c.partner as string);
            show(ok ? t('{name} ist blockiert.', {name: c.username}) : t('Der thalixcrypt-Server ist gerade nicht erreichbar.'));
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const status = (c: Chat) =>
    c.warning ? (
      <Text style={[styles.sub, {color: colors.warning}]}>{t('⚠ bitte neu prüfen')}</Text>
    ) : c.verified ? (
      <Text style={[styles.sub, {color: accent}]}>{t('✓ geprüft')}</Text>
    ) : (
      <Text style={styles.sub}>{t('noch nicht geprüft')}</Text>
    );

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 10)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      {/* Kontakte kommen aus dem +-Menü und haben keine eigene Leiste → Zurück-Pfeil (27.10.) */}
      <View style={styles.titleRow}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.title, styles.titleNew]}>{secret ? t('Geheime Kontakte') : t('Kontakte')}</Text>
      </View>
      {/* 0.72 (User-Entwurf docs/entwuerfe/kontakte-finden.png ③): großer Knopf oben statt kleinem Plus unten */}
      <Pressable
        onPress={() => navigation.navigate('NewChat', {secret})}
        style={({pressed}) => [styles.add, {backgroundColor: accent}, pressed && styles.pressed]}>
        <UserPlusIcon size={22} color={colors.onNeon} />
        <Text style={styles.addText}>{t('Kontakt hinzufügen')}</Text>
      </Pressable>
      <View style={styles.search}>
        <TextInput
          style={styles.searchInput}
          placeholder={t('Kontakt suchen')}
          placeholderTextColor={colors.textMuted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      <FlatList
        data={list}
        keyExtractor={c => c.id}
        contentContainerStyle={{paddingBottom: BOTTOM_NAV_SPACE + insets.bottom + 70}}
        ListHeaderComponent={
          <>
            {requests.length ? (
              <>
                <Text style={styles.section}>{t('ANFRAGEN')} · {requests.length}</Text>
                <Pressable style={styles.row} onPress={() => navigation.navigate('Requests')}>
                  <View style={[styles.avatar, {backgroundColor: colors.avBg}]}>
                    <Text style={[styles.initials, {color: colors.avFg}]}>{requests.length}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {requests.map(r => '@' + r.from).join(', ')}
                    </Text>
                    <Text style={styles.sub}>{t('möchte mit dir schreiben')}</Text>
                  </View>
                  <Text style={[styles.link, {color: accent}]}>{t('Ansehen ›')}</Text>
                </Pressable>
              </>
            ) : null}
            <Text style={styles.section}>
              {secret ? t('GEHEIME CHATS') : t('MEINE KONTAKTE')} · {list.length}
            </Text>
          </>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {query ? t('Kein Kontakt gefunden.') : secret ? t('Noch keine geheimen Chats.') : t('Noch keine Kontakte. Tipp unten rechts auf den grünen Knopf.')}
          </Text>
        }
        renderItem={({item: c}) => (
          <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => open(c)}>
            <Avatar chat={c} size={46} radius={15} style={styles.avatarGap} zoom />
            <View style={styles.flex}>
              <Text style={[styles.name, c.nameColor ? {color: c.nameColor} : null]} numberOfLines={1}>
                {c.handle ? c.username : '@' + c.username}
              </Text>
              {c.handle && c.handle !== c.username ? <Text style={styles.handle}>@{c.handle}</Text> : null}
              {status(c)}
            </View>
          </Pressable>
        )}
      />

      {toast ? (
        <View style={[styles.toast, {backgroundColor: accent, bottom: BOTTOM_NAV_SPACE + insets.bottom + 70}]} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      {edit?.partner ? (
        <PersonSheet
          visible
          handle={edit.partner}
          nick={messenger.people[edit.partner.toLowerCase()]?.nick}
          color={messenger.people[edit.partner.toLowerCase()]?.color}
          pat={messenger.people[edit.partner.toLowerCase()]?.pat}
          onSave={(nick, color, pat) => {
            messenger.setPerson(edit.partner as string, {nick: nick || undefined, color, pat, asked: true});
            setEdit(null);
          }}
          onClose={() => setEdit(null)}
        />
      ) : null}

    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  titleRow: {flexDirection: 'row', alignItems: 'center'},
  back: {paddingLeft: 12, paddingRight: 2, marginTop: 6, marginBottom: 12},
  titleNew: {paddingHorizontal: 6},
  title: {color: colors.textPrimary, fontSize: 31, fontWeight: '800', letterSpacing: -0.8, paddingHorizontal: 16, marginTop: 6, marginBottom: 12},
  search: {
    height: 44,
    marginHorizontal: 16,
    borderRadius: 15,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  searchInput: {color: colors.textPrimary, fontSize: 15, paddingVertical: 0},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '700', letterSpacing: 1.5, paddingHorizontal: 16, marginTop: 18, marginBottom: 6},
  row: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10},
  pressed: {opacity: 0.75},
  avatar: {width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  initials: {fontSize: 16, fontWeight: '800'},
  avatarGap: {marginRight: 12},
  handle: {color: colors.textMuted, fontSize: 12, marginTop: 1},
  name: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 2},
  link: {fontSize: 14, fontWeight: '800'},
  empty: {color: colors.textSecondary, textAlign: 'center', marginTop: 30, marginHorizontal: 40, lineHeight: 21},
  add: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54, marginHorizontal: 16, marginBottom: 12, borderRadius: 17},
  addText: {color: colors.onNeon, fontSize: 16.5, fontWeight: '800'},
  toast: {position: 'absolute', left: 16, right: 16, borderRadius: 16, padding: 14},
  toastText: {color: colors.onNeon, fontSize: 14, fontWeight: '700'},
});
