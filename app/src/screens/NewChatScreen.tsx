// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import HelpPill from '../components/HelpPill';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator, Keyboard} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import ScreenHeader from '../components/ScreenHeader';
import {LockLineIcon, GroupIcon, LinkIcon, QrIcon, ScanIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import type {StartResult} from '../messaging/useMessenger';
import {shareInviteLink, shareMyName, scanInviteCode} from '../lib/invite';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';
import Avatar from '../components/Avatar';

type Props = NativeStackScreenProps<RootStackParamList, 'NewChat'>;

// "+" → Kontakt hinzufügen (03.10., neu sortiert 0.72)
//  1. Username eingeben → Anfrage, die der andere annehmen oder ablehnen kann
//     (das Feld nimmt auch einen eingefügten Einladungslink)
//  2. Einladungslink teilen (SMS, WhatsApp, Mail …) – gilt einmal, 7 Tage
//  3. QR-Code zeigen, wenn man sich trifft · 4. QR-Code scannen (folgt mit Kamera-Baustein)
// Aus dem Geheimen Bereich geöffnet → alles landet im Geheimen Bereich.
// Dort stehen oben zusätzlich die bestehenden Kontakte: antippen = geheimer Chat, ohne neue Einladung (11.10.).

const INK = colors.onNeon;

const REASONS: Record<string, string> = {
  not_found: t('Diesen Username gibt es nicht. Genau so geschrieben?'),
  self: t('Das bist du selbst 🙂'),
  offline: t('Keine Verbindung zum Server. Bist du im WLAN?'),
  too_many: t('Zu viele Anfragen in kurzer Zeit. Bitte später nochmal.'),
  invite_invalid: t('Diese Einladung ist abgelaufen oder wurde schon benutzt.'),
  own_invite: t('Das ist deine eigene Einladung – schick sie einem Freund.'),
  error: t('Hat nicht geklappt. Bitte nochmal versuchen.'),
};

export default function NewChatScreen({route, navigation}: Props) {
  const secret = !!route.params?.secret;
  const area = secret ? 'secret' : 'open';
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {messenger, username, openChats} = useAppState();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<'' | 'request' | 'link'>('');
  const [note, setNote] = useState<{ok: boolean; text: string} | null>(null);

  // Kontakte, mit denen es noch keinen geheimen Chat gibt (nur im Geheimen Bereich anzeigen);
  // openChats statt realChats, damit Spitznamen, Farben und Profilbilder erscheinen (28.10.)
  const contacts = secret
    ? openChats.filter(
        c => c.partner && !c.pending &&
          !messenger.realChats.some(s => s.area === 'secret' && s.partner?.toLowerCase() === c.partner?.toLowerCase()),
      )
    : [];

  const openChat = (r: StartResult & {ok: true}) => {
    const chat = messenger.realChats.find(c => c.id === r.chatId);
    navigation.replace('Conversation', {
      chat: chat ?? {
        id: r.chatId,
        username: r.chatId.slice(2),
        partner: r.chatId.slice(2),
        initials: '',
        avatarBg: colors.avBg,
        avatarFg: colors.avFg,
        lastMessage: '',
        time: '',
        unread: 0,
        messages: [],
        pending: r.status === 'pending',
        area,
      },
      secret,
    });
  };

  const submit = async () => {
    const value = input.trim();
    if (!value || busy) {
      return;
    }
    Keyboard.dismiss();
    setBusy('request');
    setNote(null);
    const r = await messenger.startChat(value, area);
    setBusy('');
    if (!r.ok) {
      setNote({ok: false, text: REASONS[r.reason] ?? REASONS.error});
      return;
    }
    if (r.status === 'pending') {
      setNote({ok: true, text: t('Anfrage an @{name} ist raus. Sobald sie angenommen wird, könnt ihr schreiben.', {name: value.replace(/^@/, '')})});
      setInput('');
    } else {
      openChat(r);
    }
  };

  // QR-Code eines Freundes scannen (0.21) → Einladung öffnen
  const scanInvite = async () => {
    setNote(null);
    const r = await scanInviteCode();
    if (r && 'token' in r) {
      navigation.navigate('Invite', {token: r.token, home: r.home, s: r.s});
    } else if (r) {
      setNote({ok: false, text: r.error});
    }
  };

  const shareLink = async () => {
    setBusy('link');
    setNote(null);
    const ok = await shareInviteLink(messenger.createInvite, area);
    setBusy('');
    if (!ok) {
      setNote({ok: false, text: REASONS.offline});
    }
  };

  // Mit Kontakten geht „Neue Gruppe“; ohne ist sie nur ausgegraut sichtbar (0.72)
  const hasContacts = messenger.realChats.some(c => c.partner && !c.pending);

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <ScreenHeader title={secret ? t('Neuer Chat') : t('Kontakt hinzufügen')} onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]} keyboardShouldPersistTaps="handled">
        <HelpPill guide="kontakt" color={secret ? accent : undefined} style={{marginBottom: 14}} />
        {secret && (
          <View style={[styles.secretHint, {borderColor: accent + '66'}]}>
            <LockLineIcon size={15} color={accent} />
            <Text style={styles.secretHintText}>{t('Chats, die du hier startest, erscheinen nur im Geheimen Bereich.')}</Text>
          </View>
        )}

        {contacts.length > 0 && (
          <>
            <Text style={styles.section}>{t('DEINE KONTAKTE')}</Text>
            {contacts.map(c => (
              <Pressable
                key={c.id}
                style={({pressed}) => [styles.opt, pressed && styles.pressed]}
                onPress={() => openChat({ok: true, chatId: messenger.openWith(c.partner as string, 'secret'), status: 'connected'})}>
                <Avatar chat={c} size={42} radius={13} style={styles.avatarGap} />
                <View style={styles.optBody}>
                  <Text style={[styles.optTitle, c.nameColor ? {color: c.nameColor} : null]} numberOfLines={1}>
                    {c.handle && c.username !== c.handle ? c.username : '@' + c.partner}
                  </Text>
                  <Text style={styles.optText}>{t('Geheimen Chat starten – ohne neue Einladung')}</Text>
                </View>
                <LockLineIcon size={16} color={accent} />
              </Pressable>
            ))}
            <View style={{height: 18}} />
          </>
        )}

        {/* 0.72 (User-Entwurf docs/entwuerfe/kontakte-finden.png ②): Einladen zuerst, dann Username, dann QR, Gruppe zuletzt */}
        <Text style={styles.section}>{t('AM EINFACHSTEN')}</Text>
        <Pressable
          style={({pressed}) => [styles.opt, {backgroundColor: accent, borderColor: accent}, pressed && styles.pressed]}
          onPress={shareLink}
          disabled={!!busy}>
          <View style={[styles.optIcon, {backgroundColor: INK + '1F'}]}>
            {busy === 'link' ? <ActivityIndicator color={INK} /> : <LinkIcon color={INK} />}
          </View>
          <View style={styles.optBody}>
            <Text style={[styles.optTitle, {color: INK}]}>{t('Einladung schicken')}</Text>
            <Text style={[styles.optText, {color: INK + 'BB'}]}>{t('Link per WhatsApp, SMS, Mail – ein Tipp, fertig')}</Text>
          </View>
        </Pressable>

        <Text style={[styles.section, {marginTop: 18}]}>{t('USERNAME BEKANNT?')}</Text>
        <View style={styles.inputRow}>
          <Text style={[styles.at, {color: accent}]}>@</Text>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={v => {
              setInput(v);
              setNote(null);
            }}
            autoFocus={route.params?.focus === 'username'}
            placeholder={t('Username')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            returnKeyType="send"
            onSubmitEditing={submit}
          />
        </View>
        <Pressable
          onPress={submit}
          disabled={!input.trim() || !!busy}
          style={({pressed}) => [
            styles.primary,
            {backgroundColor: accent},
            (!input.trim() || !!busy) && styles.disabled,
            pressed && styles.pressed,
          ]}>
          {busy === 'request' ? <ActivityIndicator color={INK} /> : <Text style={styles.primaryText}>{t('Anfrage senden')}</Text>}
        </Pressable>
        {note ? <Text style={[styles.note, {color: note.ok ? accent : colors.warning}]}>{note.text}</Text> : null}

        <Text style={[styles.section, {marginTop: 22}]}>{t('IHR SEID ZUSAMMEN?')}</Text>
        <View style={styles.two}>
          <Pressable style={({pressed}) => [styles.half, pressed && styles.pressed]} onPress={() => navigation.navigate('InviteQr', {secret})}>
            <QrIcon size={26} color={accent} />
            <Text style={styles.halfText}>{t('Meinen Code zeigen')}</Text>
          </Pressable>
          <Pressable style={({pressed}) => [styles.half, pressed && styles.pressed]} onPress={scanInvite}>
            <ScanIcon size={26} color={accent} />
            <Text style={styles.halfText}>{t('Code scannen')}</Text>
          </Pressable>
        </View>

        <Text style={[styles.section, {marginTop: 22}]}>{t('GRUPPE')}</Text>
        <Pressable
          style={({pressed}) => [styles.opt, !hasContacts && styles.disabled, pressed && styles.pressed]}
          disabled={!hasContacts}
          onPress={() => navigation.navigate('NewGroup', {secret})}>
          <View style={[styles.optIcon, hasContacts && {backgroundColor: accent}]}>
            <GroupIcon size={21} color={hasContacts ? INK : accent} />
          </View>
          <View style={styles.optBody}>
            <Text style={styles.optTitle}>{t('Neue Gruppe')}</Text>
            <Text style={styles.optText}>{hasContacts ? t('Mit deinen Kontakten – du bist Admin') : t('Geht, sobald du Kontakte hast')}</Text>
          </View>
        </Pressable>

        <Pressable onPress={() => shareMyName(username)} hitSlop={8}>
          <Text style={styles.me}>
            {t('Du bist')} <Text style={styles.meName}>@{username}</Text> · <Text style={{color: accent, fontWeight: '800'}}>{t('Teilen')}</Text>
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  disabled: {opacity: 0.45},
  secretHint: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
    backgroundColor: colors.surface,
  },
  secretHintText: {flex: 1, color: colors.textOnSurface, fontSize: 13, marginLeft: 10, lineHeight: 18},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginBottom: 10},
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 56,
  },
  at: {fontSize: 20, fontWeight: '800', marginRight: 6},
  input: {flex: 1, color: colors.textPrimary, fontSize: 17},
  primary: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  primaryText: {color: INK, fontSize: 16, fontWeight: '800'},
  note: {fontSize: 13.5, lineHeight: 19, marginTop: 10, fontWeight: '600'},
  two: {flexDirection: 'row', gap: 10},
  half: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingVertical: 16,
  },
  halfText: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700', marginTop: 8},
  meName: {color: colors.textPrimary, fontWeight: '700'},
  opt: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 13,
  },
  optIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarGap: {marginRight: 12},
  optBody: {flex: 1},
  optTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  optText: {color: colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: 2},
  me: {color: colors.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 18},
});
