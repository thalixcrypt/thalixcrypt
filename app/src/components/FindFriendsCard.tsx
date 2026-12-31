// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Pressable, StyleSheet, ActivityIndicator} from 'react-native';
import {colors} from '../theme/colors';
import {LinkIcon, AtIcon, QrIcon} from './icons';
import {t} from '../lib/i18n';

// Leere Chatliste (0.72, User-Entwurf docs/entwuerfe/kontakte-finden.png ①): statt eines kleinen grauen Satzes
// eine große Karte mit den drei Wegen zu Freunden + eigener Username zum Teilen.
const INK = colors.onNeon;

type Props = {
  username: string;
  busy: boolean;
  note?: string;
  onInvite: () => void;
  onUsername: () => void;
  onQr: () => void;
  onShareName: () => void;
  onClose?: () => void; // 25.12.: Karte über der Liste (nur Support/Zuhause da) – ✕ blendet 7 Tage aus
};

export default function FindFriendsCard({username, busy, note, onInvite, onUsername, onQr, onShareName, onClose}: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        {onClose ? (
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel={t('Ausblenden')}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.title, onClose && styles.titleX]}>{t('Mit wem willst du schreiben?')}</Text>
        <Text style={styles.text}>{t('thalixcrypt kennt dein Telefonbuch nicht – darum lädst du deine Freunde selbst ein.')}</Text>

        <Pressable onPress={onInvite} disabled={busy} style={({pressed}) => [styles.big, styles.prim, pressed && styles.pressed]}>
          <View style={[styles.ic, styles.icPrim]}>{busy ? <ActivityIndicator color={INK} /> : <LinkIcon color={INK} />}</View>
          <View style={styles.flex}>
            <Text style={[styles.bigTitle, {color: INK}]}>{t('Einladung schicken')}</Text>
            <Text style={[styles.bigText, {color: INK + 'BB'}]}>{t('per WhatsApp, SMS, Mail …')}</Text>
          </View>
        </Pressable>
        <Pressable onPress={onUsername} style={({pressed}) => [styles.big, pressed && styles.pressed]}>
          <View style={styles.ic}>
            <AtIcon color={colors.neonGreen} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.bigTitle}>{t('Username eingeben')}</Text>
            <Text style={styles.bigText}>{t('Du kennst den Namen schon?')}</Text>
          </View>
        </Pressable>
        <Pressable onPress={onQr} style={({pressed}) => [styles.big, pressed && styles.pressed]}>
          <View style={styles.ic}>
            <QrIcon color={colors.neonGreen} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.bigTitle}>{t('QR-Code')}</Text>
            <Text style={styles.bigText}>{t('Ihr steht nebeneinander')}</Text>
          </View>
        </Pressable>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>

      <Pressable onPress={onShareName} style={({pressed}) => [styles.me, pressed && styles.pressed]}>
        <Text style={styles.meText}>
          {t('Du bist')} <Text style={styles.meName}>@{username}</Text>
        </Text>
        <Text style={styles.meShare}>{t('Teilen')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6},
  card: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 22, padding: 18},
  title: {color: colors.textPrimary, fontSize: 22, fontWeight: '800', letterSpacing: -0.3},
  titleX: {paddingRight: 28},
  close: {position: 'absolute', right: 14, top: 12, zIndex: 1},
  closeText: {color: colors.textSecondary, fontSize: 20},
  text: {color: colors.textSecondary, fontSize: 14.5, lineHeight: 21, marginTop: 6, marginBottom: 6},
  big: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 13,
    marginTop: 10,
  },
  prim: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  ic: {width: 42, height: 42, borderRadius: 13, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center', marginRight: 13},
  icPrim: {backgroundColor: INK + '1F'},
  flex: {flex: 1},
  bigTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  bigText: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  note: {color: colors.warning, fontSize: 13, marginTop: 10, fontWeight: '600'},
  me: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  meText: {color: colors.textSecondary, fontSize: 14.5},
  meName: {color: colors.textPrimary, fontWeight: '700'},
  meShare: {color: colors.neonGreen, fontWeight: '800', fontSize: 14.5},
  pressed: {opacity: 0.85, transform: [{scale: 0.985}]},
});
