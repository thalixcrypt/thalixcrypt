// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useMemo, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, ActivityIndicator, Keyboard} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import ScreenHeader from '../components/ScreenHeader';
import {CheckIcon, GroupIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'NewGroup'>;

// "+" → Neue Gruppe (0.15, Entwurf vom 11.10. abgenommen)
//  Name eingeben, eigene Kontakte antippen, erstellen. Wer erstellt, ist Admin.
//  Aus dem Geheimen Bereich erstellt → die Gruppe liegt bei ALLEN Mitgliedern im Geheimen Bereich.

const INK = colors.onNeon;

export default function NewGroupScreen({route, navigation}: Props) {
  const secret = !!route.params?.secret;
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const insets = useSafeAreaInsets();
  const {messenger, nameOf} = useAppState();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // alle eigenen Kontakte (egal in welchem Bereich), jeder nur einmal
  const contacts = useMemo(() => {
    const seen = new Map<string, {name: string; initials: string; bg: string; fg: string}>();
    for (const c of messenger.realChats) {
      if (c.partner && !c.pending && !seen.has(c.partner.toLowerCase())) {
        seen.set(c.partner.toLowerCase(), {name: c.partner, initials: c.initials, bg: c.avatarBg, fg: c.avatarFg});
      }
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [messenger.realChats]);

  const toggle = (n: string) => setPicked(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n]));
  const ready = name.trim().length > 0 && picked.length > 0 && !busy;

  const create = async () => {
    if (!ready) {
      setError(!name.trim() ? t('Gib der Gruppe einen Namen.') : t('Wähle mindestens einen Kontakt aus.'));
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    setError('');
    const chat = await messenger.createGroup(name.trim(), picked, secret ? 'secret' : 'open');
    setBusy(false);
    if (!chat) {
      setError('Hat nicht geklappt. Bist du im WLAN?');
      return;
    }
    navigation.replace('Conversation', {chat, secret});
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}
      <ScreenHeader title={t('Neue Gruppe')} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]} keyboardShouldPersistTaps="handled">
        {secret && (
          <Text style={[styles.hint, {color: accent}]}>{t('Die Gruppe erscheint bei allen Mitgliedern nur im Geheimen Bereich.')}</Text>
        )}
        <View style={styles.inputRow}>
          <GroupIcon size={20} color={accent} />
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={t => {
              setName(t);
              setError('');
            }}
            placeholder={t('Gruppenname, z.B. Familie')}
            placeholderTextColor={colors.textMuted}
            maxLength={40}
            autoCorrect={false}
          />
        </View>

        <Text style={styles.section}>{t('DEINE KONTAKTE AUSWÄHLEN')}</Text>
        {contacts.length === 0 ? (
          <Text style={styles.empty}>{t('Du hast noch keine Kontakte. Lade zuerst Freunde ein.')}</Text>
        ) : (
          contacts.map(c => {
            const on = picked.includes(c.name);
            return (
              <Pressable
                key={c.name}
                onPress={() => {
                  toggle(c.name);
                  setError('');
                }}
                style={({pressed}) => [styles.row, on && {borderColor: accent + '88'}, pressed && styles.pressed]}>
                <View style={[styles.avatar, {backgroundColor: c.bg}]}>
                  <Text style={[styles.initials, {color: c.fg}]}>{c.initials}</Text>
                </View>
                <Text style={styles.rowName} numberOfLines={1}>{nameOf(c.name) !== c.name ? nameOf(c.name) : '@' + c.name}</Text>
                <View style={[styles.check, on && {backgroundColor: accent, borderColor: accent}]}>
                  {on && <CheckIcon size={13} color={INK} strokeWidth={3.2} />}
                </View>
              </Pressable>
            );
          })
        )}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          onPress={create}
          style={({pressed}) => [styles.primary, {backgroundColor: accent}, !ready && styles.dimmed, pressed && styles.pressed]}>
          {busy ? (
            <ActivityIndicator color={INK} />
          ) : (
            <Text style={styles.primaryText}>
              {t('Gruppe erstellen')}{picked.length ? ' (' + t('{n} ausgewählt', {n: picked.length}) + ')' : ''}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  dimmed: {opacity: 0.45},
  hint: {fontSize: 13, marginBottom: 14, lineHeight: 18},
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
  input: {flex: 1, color: colors.textPrimary, fontSize: 17, marginLeft: 10},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 24, marginBottom: 10},
  empty: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19},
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
  avatar: {width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  initials: {fontSize: 15, fontWeight: '800'},
  rowName: {flex: 1, color: colors.textPrimary, fontSize: 15.5, fontWeight: '700'},
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {color: colors.warning, fontSize: 13.5, marginTop: 12, fontWeight: '600'},
  primary: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 16},
  primaryText: {color: INK, fontSize: 16, fontWeight: '800'},
});
