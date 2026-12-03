// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {View, Text, TextInput, Pressable, ScrollView, StyleSheet} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {EyeIcon} from '../../components/icons';
import {AreaShell} from './AreaShell';
import {generatePassword, newId} from '../model';
import {t} from '../../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'VaultEdit'>;

// Passwort anlegen / ansehen / ändern (0.24)
export default function VaultEditScreen({route, navigation}: Props) {
  const {notebook} = useAppState();
  const insets = useSafeAreaInsets();
  const existing = notebook.passwords.find(p => p.id === route.params.id);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [user, setUser] = useState(existing?.user ?? '');
  const [password, setPassword] = useState(existing?.password ?? '');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [show, setShow] = useState(!existing);

  useEffect(() => {
    if (!notebook.vaultOpen) {
      navigation.goBack(); // Tresor wurde geschlossen (z.B. App im Hintergrund)
    }
  }, [notebook.vaultOpen, navigation]);

  const save = () => {
    notebook.savePw({id: existing?.id ?? newId(), title: title.trim(), user: user.trim(), password, url: url.trim(), note, updated: Date.now()});
    navigation.goBack();
  };
  const canSave = title.trim().length > 0 && password.length > 0;

  const field = (label: string, value: string, set: (v: string) => void, opts: {placeholder?: string; multiline?: boolean} = {}) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, opts.multiline && styles.multi]}
        value={value}
        onChangeText={set}
        placeholder={opts.placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={opts.multiline}
        importantForAutofill="no"
      />
    </View>
  );

  return (
    <AreaShell label="PASSWORT-TRESOR" onBack={() => navigation.goBack()}>
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{existing ? 'Eintrag' : t('Neuer Eintrag')}</Text>
        {field(t('Name'), title, setTitle, {placeholder: t('z.B. Amazon, Sparkasse, WLAN')})}
        {field(t('Benutzername / E-Mail'), user, setUser)}
        <View style={styles.field}>
          <Text style={styles.label}>{t('Passwort')}</Text>
          <View style={styles.pwRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoCorrect={false}
              importantForAutofill="no"
            />
            <Pressable onPress={() => setShow(s => !s)} hitSlop={10} style={styles.eye} accessibilityLabel={show ? t('Passwort verbergen') : t('Passwort zeigen')}>
              <EyeIcon size={22} color={show ? colors.neonGreen : colors.textSecondary} />
            </Pressable>
          </View>
          <Pressable
            onPress={() => {
              setPassword(generatePassword());
              setShow(true);
            }}>
            <Text style={styles.suggest}>{t('Sicheres Passwort vorschlagen')}</Text>
          </Pressable>
        </View>
        {field(t('Webseite (optional)'), url, setUrl)}
        {field(t('Notiz (optional)'), note, setNote, {multiline: true})}
        <Pressable style={[styles.primary, !canSave && styles.disabled]} disabled={!canSave} onPress={save}>
          <Text style={styles.primaryText}>{t('Speichern')}</Text>
        </Pressable>
      </ScrollView>
    </AreaShell>
  );
}

const styles = StyleSheet.create({
  content: {paddingHorizontal: 18},
  title: {color: colors.textPrimary, fontSize: 22, fontWeight: '900', marginBottom: 10},
  field: {marginBottom: 14},
  label: {color: colors.textSecondary, fontSize: 13, marginBottom: 6},
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    color: colors.textPrimary,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  multi: {minHeight: 90, textAlignVertical: 'top'},
  pwRow: {flexDirection: 'row', alignItems: 'center'},
  flex: {flex: 1},
  eye: {paddingHorizontal: 12},
  suggest: {color: colors.neonGreen, fontSize: 14, fontWeight: '700', marginTop: 8},
  primary: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  primaryText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  disabled: {opacity: 0.4},
});
