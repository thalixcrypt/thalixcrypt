// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView, Image} from 'react-native';
import {photoUri} from '../lib/photo';
import type {FwdPhoto} from '../navigation/types';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import ScreenHeader from '../components/ScreenHeader';
import {CheckIcon, GroupIcon, LockLineIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'Forward'>;

// Weiterleiten (0.16, User 11.10.):
//  - aus dem Geheimen Bereich NUR in geheime Chats (nichts Geheimes landet im offenen Bereich)
//  - aus dem offenen Bereich in offene Chats; geheime Chats erst nach PIN (sonst sähe man sie im offenen Bereich)
//  - beim Empfänger steht "Weitergeleitet", aber nicht, von wem die Nachricht ursprünglich stammt

const INK = colors.onNeon;

export default function ForwardScreen({route, navigation}: Props) {
  const {text, secret, photo, photos, quote, fromChat} = route.params;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {openChats, secretChats, messenger} = useAppState();
  const [picked, setPicked] = useState<string[]>([]);

  const targets = (secret ? secretChats : openChats).filter(c => (c.partner || c.groupId) && !c.pending && c.id !== fromChat);
  // Zitieren (0.40): genau EIN Chat → dort mit Zitat-Rahmen über dem Eingabefeld weiterschreiben
  const toggle = (id: string) => {
    if (quote) {
      const c = targets.find(x => x.id === id);
      if (c) {
        navigation.replace('Conversation', {chat: c, secret, quote});
      }
      return;
    }
    setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  };

  const send = () => {
    if (!picked.length) {
      return;
    }
    if (photos?.length) {
      // mehrere Fotos (01.11.): nacheinander, damit die Reihenfolge im Ziel-Chat stimmt
      (async () => {
        for (const p of photos) {
          await messenger.forwardPhoto(picked, p);
        }
      })();
    } else if (photo) {
      messenger.forwardPhoto(picked, photo);
    } else {
      messenger.forwardMessage(picked, text);
    }
    navigation.goBack();
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <ScreenHeader title={quote ? t('Zitieren in …') : t('Weiterleiten')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]}>
        <View style={[styles.quote, {borderLeftColor: accent}, photos?.length ? styles.strip : null]}>
          {photos?.slice(0, 4).map(p => <Thumb key={p.src} p={p} />)}
          <Text style={[styles.quoteText, photos?.length ? styles.stripText : null]} numberOfLines={3}>
            {text}
          </Text>
        </View>
        <Text style={styles.section}>{secret ? t('GEHEIME CHATS') : 'CHATS'}</Text>
        {targets.length === 0 ? <Text style={styles.empty}>{t('Hier gibt es noch keine Chats.')}</Text> : null}
        {targets.map(c => {
          const on = picked.includes(c.id);
          return (
            <Pressable
              key={c.id}
              onPress={() => toggle(c.id)}
              style={({pressed}) => [styles.row, on && {borderColor: accent + '88'}, pressed && styles.pressed]}>
              <View style={[styles.avatar, {backgroundColor: c.avatarBg}]}>
                {c.groupId ? (
                  <GroupIcon size={20} color={c.avatarFg} />
                ) : (
                  <Text style={[styles.initials, {color: c.avatarFg}]}>{c.initials}</Text>
                )}
              </View>
              <Text style={styles.rowName} numberOfLines={1}>
                {c.groupId ? c.username : `@${c.username}`}
              </Text>
              {quote ? (
                <Text style={[styles.rowName, styles.go, {color: accent}]}>›</Text>
              ) : (
                <View style={[styles.check, on && {backgroundColor: accent, borderColor: accent}]}>
                  {on && <CheckIcon size={13} color={INK} strokeWidth={3.2} />}
                </View>
              )}
            </Pressable>
          );
        })}
        {!secret && (
          <Pressable
            style={({pressed}) => [styles.row, styles.secretRow, pressed && styles.pressed]}
            onPress={() => navigation.replace('Pin', {forwardText: text, forwardPhoto: photo, forwardPhotos: photos, forwardQuote: quote})}>
            <View style={[styles.avatar, {backgroundColor: colors.secretAccent}]}>
              <LockLineIcon size={18} color={INK} />
            </View>
            <Text style={styles.rowName}>{quote ? t('In geheimem Chat zitieren') : t('In geheime Chats weiterleiten')}</Text>
            <Text style={styles.pinHint}>PIN</Text>
          </Pressable>
        )}
        {quote ? null : (
        <Pressable
          onPress={send}
          style={({pressed}) => [styles.primary, {backgroundColor: accent}, !picked.length && styles.dimmed, pressed && styles.pressed]}>
          <Text style={styles.primaryText}>Weiterleiten{picked.length ? ` (${picked.length})` : ''}</Text>
        </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

// kleines Vorschaubild der gewählten Fotos (entschlüsselt nur im Arbeitsspeicher)
function Thumb({p}: {p: FwdPhoto}) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    photoUri(p.src, p.k).then(u => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [p.src, p.k]);
  return <View style={styles.thumb}>{uri ? <Image source={{uri}} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}</View>;
}

const styles = StyleSheet.create({
  strip: {flexDirection: 'row', alignItems: 'center', padding: 10},
  stripText: {marginLeft: 6, flexShrink: 1},
  thumb: {width: 44, height: 44, borderRadius: 8, marginRight: 7, overflow: 'hidden', backgroundColor: colors.card},
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  dimmed: {opacity: 0.45},
  quote: {backgroundColor: colors.surfaceAlt, borderLeftWidth: 3, borderRadius: 10, padding: 12},
  go: {flex: 0, fontSize: 24},
  quoteText: {color: colors.textSecondary, fontSize: 14.5, lineHeight: 20},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 22, marginBottom: 10},
  empty: {color: colors.textSecondary, fontSize: 13.5, marginBottom: 10},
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
  secretRow: {marginTop: 8, borderColor: colors.secretAccent + '55'},
  avatar: {width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  initials: {fontSize: 15, fontWeight: '800'},
  rowName: {flex: 1, color: colors.textPrimary, fontSize: 15.5, fontWeight: '700'},
  pinHint: {color: colors.secretAccent, fontSize: 12, fontWeight: '800'},
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 16},
  primaryText: {color: INK, fontSize: 16, fontWeight: '800'},
});
