// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {HouseIcon} from './icons';
import {expectHome} from '../home/homeStore';
import type {IncomingRequest} from '../messaging/transport';

// Einladung in ein Zuhause (18.11., Entwurf docs/entwuerfe/zuhause-familie.png Bild 4): Kontaktanfrage von <besitzer>_zuhause
// bzw. _home. Solche Namen vergibt nur der Server beim Verbinden (0.35.0), darum ist es wirklich ein Zuhause.
// „Annehmen“ = Kontakt annehmen; der erste Stand dieses Zuhauses macht es dann zu meinem Zuhause (homeStore.expectHome).
export const HOME_NAME = /_(zuhause|home)\d{0,2}$/i;
export const isHomeInvite = (r: IncomingRequest) => HOME_NAME.test(r.from);

type Props = {req: IncomingRequest; onAccept: (r: IncomingRequest) => Promise<boolean>; onDecline: (r: IncomingRequest) => void; onDone: () => void};

export default function HomeInviteCard({req, onAccept, onDecline, onDone}: Props) {
  const [busy, setBusy] = useState(false);
  const owner = req.from.replace(HOME_NAME, '');
  const accept = async () => {
    setBusy(true);
    expectHome(req.from);
    const ok = await onAccept(req);
    setBusy(false);
    if (ok) {
      onDone();
    }
  };
  return (
    <View style={styles.card}>
      <View style={styles.orb}>
        <HouseIcon size={30} color={colors.onNeon} />
      </View>
      <Text style={styles.title}>{t('{name} lädt dich in sein Zuhause ein', {name: owner})}</Text>
      <Text style={styles.text}>{t('Du siehst dann, was das Haus meldet – Türen, Fenster, Alarm. Was du steuern darfst, legt {name} fest.', {name: owner})}</Text>
      <Text style={styles.code}>{req.from}</Text>
      <Pressable disabled={busy} onPress={accept} style={({pressed}) => [styles.btn, (pressed || busy) && {opacity: 0.8}]}>
        <Text style={styles.btnText}>{busy ? t('Einen Moment …') : t('Annehmen')}</Text>
      </Pressable>
      <Pressable disabled={busy} onPress={() => onDecline(req)} style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]}>
        <Text style={styles.btn2Text}>{t('Ablehnen')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 12, padding: 16, borderRadius: 22, borderWidth: 1.5, borderColor: colors.neonGreen + '66', backgroundColor: colors.surfaceAlt},
  orb: {width: 58, height: 58, borderRadius: 29, backgroundColor: colors.neonGreen, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 10},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '900', textAlign: 'center', lineHeight: 24},
  text: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, textAlign: 'center', marginTop: 6},
  code: {color: colors.accentText, fontSize: 12.5, fontWeight: '700', textAlign: 'center', marginTop: 6},
  btn: {height: 48, borderRadius: 15, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  btnText: {color: colors.onNeon, fontSize: 15, fontWeight: '800'},
  btn2: {height: 42, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  btn2Text: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
});
