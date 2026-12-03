// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, FlatList, StyleSheet, AppState as RNAppState} from 'react-native';
import {copySecret} from '../../lib/secureClipboard';
import {fileDialogOpen} from '../../lib/backupFile';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors, isMono} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {askConfirm} from '../../components/ConfirmSheet';
import HeaderIconButton from '../../components/HeaderIconButton';
import {DARK_BUTTON} from '../../components/ChatListLayout';
import {CopyIcon, MoreIcon} from '../../components/icons';
import {AreaShell, AreaIntro, areaStyles} from './AreaShell';
import type {PwEntry} from '../model';
import {t} from '../../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'Vault'>;

// Passwort-Tresor (0.24). Nur nach Tresor-PIN / Fingerabdruck. Verlässt man den Tresor oder geht die App in den
// Hintergrund, ist er wieder zu. Kopieren: Zwischenablage wird nach 30 s geleert (User-Entscheidung 11.10.).
const PALETTE: Array<[string, string]> = [
  [colors.avBg, colors.avFg],
  ['#2D1F16', '#E8B99A'],
  ['#26192B', '#D0A8E4'],
  [colors.avBg2, colors.avFg2],
  ['#2D2A1B', '#E7E0B6'],
];
const colorOf = (s: string): [string, string] => isMono ? [colors.avBg, colors.avFg] : PALETTE[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % PALETTE.length];

export default function VaultScreen({navigation, route}: Props) {
  const {notebook} = useAppState();
  const [toast, setToast] = useState('');

  // Tresor schließen beim Verlassen / im Hintergrund
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', s => {
      if (s !== 'active' && !fileDialogOpen()) {
        notebook.setVaultOpen(false);
      }
    });
    return () => {
      sub.remove();
      notebook.setVaultOpen(false);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!notebook.vaultOpen) {
      // nicht (mehr) entsperrt → alles über dem Tresor schließen und zur PIN
      navigation.navigate('Vault');
      navigation.replace('VaultLock', {tab: route.params?.tab});
    }
  }, [notebook.vaultOpen, navigation]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = (p: PwEntry) => {
    copySecret(p.password).catch(() => {});
    setToast(t('Passwort kopiert – wird in 30 s aus der Zwischenablage gelöscht'));
    setTimeout(() => setToast(''), 3000);
  };

  const menu = (p: PwEntry) =>
    askConfirm({
      title: `„${p.title || t('Ohne Titel')}“`,
      actions: [
        {label: 'Bearbeiten', onPress: () => navigation.navigate('VaultEdit', {id: p.id})},
        {
          label: t('Löschen'),
          style: 'danger',
          onPress: () =>
            askConfirm({
              title: t('Eintrag löschen?'),
              text: t('Er ist danach für immer weg (außer er steckt in einer Sicherung).'),
              actions: [
                {label: t('Löschen'), style: 'danger', onPress: () => notebook.deletePw(p.id)},
                {label: t('Abbrechen'), style: 'cancel'},
              ],
            }),
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const list = [...notebook.passwords].sort((a, b) => a.title.localeCompare(b.title, 'de'));

  return (
    <AreaShell
      label="PASSWORT-TRESOR"
      tab={route.params?.tab ? 'vault' : undefined}
      onBack={() => navigation.goBack()}
      onAdd={() => navigation.navigate('VaultEdit', {})}
      right={
        <HeaderIconButton
          {...DARK_BUTTON}
          size={46}
          radius={16}
          accessibilityLabel={t('Sicherung')}
          onPress={() =>
            askConfirm({
              title: 'Passwort-Tresor',
              actions: [
                {label: t('Sicherung erstellen / einspielen'), onPress: () => navigation.navigate('Backup')},
                {label: t('Tresor-Passwort ändern'), onPress: () => navigation.navigate('VaultLock', {change: true})},
                {label: t('Abbrechen'), style: 'cancel'},
              ],
            })
          }>
          <MoreIcon size={22} color={colors.neonGreen} />
        </HeaderIconButton>
      }>
      <FlatList
        data={list}
        keyExtractor={p => p.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={areaStyles.empty}>{route.params?.tab ? t('Noch keine Passwörter. Tipp oben auf + für einen neuen Eintrag.') : t('Noch keine Passwörter. Tipp unten auf + für einen neuen Eintrag.')}</Text>}
        ListFooterComponent={list.length ? <Text style={styles.hint}>{t('Kopieren: Zwischenablage wird nach 30 s geleert')}</Text> : undefined}
        renderItem={({item: p}) => {
          const [bg, fg] = colorOf(p.title || '?');
          return (
            <Pressable
              style={({pressed}) => [areaStyles.card, styles.row, pressed && styles.pressed]}
              onPress={() => navigation.navigate('VaultEdit', {id: p.id})}
              onLongPress={() => menu(p)}>
              <View style={[styles.avatar, {backgroundColor: bg}]}>
                <Text style={[styles.avatarText, {color: fg}]}>{(p.title || '?').slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={areaStyles.title} numberOfLines={1}>
                  {p.title || t('Ohne Titel')}
                </Text>
                <Text style={areaStyles.meta} numberOfLines={1}>
                  {p.user ? `${p.user} · ` : ''}••••••••
                </Text>
              </View>
              <Pressable onPress={() => copy(p)} hitSlop={12} accessibilityLabel={t('Passwort kopieren')} style={styles.copy}>
                <CopyIcon size={22} color={colors.neonGreen} />
              </Pressable>
            </Pressable>
          );
        }}
      />
      {toast ? <Text style={styles.toast}>{toast}</Text> : null}
      <AreaIntro visible={notebook.ready && !notebook.prefs.vaultIntro} area="vault" onDone={() => notebook.savePrefs({vaultIntro: true})} />
    </AreaShell>
  );
}

const styles = StyleSheet.create({
  list: {paddingHorizontal: 16, paddingTop: 6, paddingBottom: 120},
  row: {flexDirection: 'row', alignItems: 'center'},
  avatar: {width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  avatarText: {fontSize: 17, fontWeight: '800'},
  flex: {flex: 1},
  copy: {padding: 6},
  hint: {color: colors.textMuted, fontSize: 12, marginTop: 4},
  pressed: {opacity: 0.8},
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 110,
    backgroundColor: colors.card,
    color: colors.textPrimary,
    borderRadius: 14,
    padding: 12,
    textAlign: 'center',
    overflow: 'hidden',
  },
});
