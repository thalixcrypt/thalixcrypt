// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {dropJoin, famChange, famInvite, useHome} from '../home/homeStore';

// Jemand hat meinen Familien-Link geöffnet (31.12., Entwurf docs/entwuerfe/familie-link.png Bild 3): erst mein „Ja“ gibt Zugriff.
// Steht oben auf Zuhause, in den Chats und auf der Link-Seite; bleibt, bis ich entscheide.
export default function HomeJoinCards({onDone}: {onDone?: () => void}) {
  const {messenger, openChats} = useAppState();
  const {bot, joins} = useHome();
  if (!bot || !joins.length) {
    return null;
  }
  const yes = (u: string, r: 'fam' | 'msg', sec?: string) => {
    const s = famInvite(u, r, sec);
    famChange(s);
    messenger.sendHome(bot, {t: 'ha-fam-set', s});
    dropJoin(u);
    onDone?.();
  };
  const no = (u: string, known?: boolean) => {
    dropJoin(u);
    const chat = openChats.find(c => !c.groupId && c.partner?.toLowerCase() === u);
    if (!known && chat) {
      messenger.deleteContact(chat.id); // kam nur über diesen Link → auch als Kontakt weg
    }
  };
  return (
    <>
      {joins.map(j => (
        <View key={j.u} style={styles.card}>
          <Text style={styles.kicker}>{t('JEMAND MÖCHTE IN DEIN ZUHAUSE')}</Text>
          <Text style={styles.title}>{t('@{name} hat deinen Link geöffnet', {name: j.u})}</Text>
          <Text style={styles.text}>
            {t('Ist das die Person, die du eingeladen hast?')}{' '}
            {j.r === 'fam' ? t('Sie darf danach alles sehen und steuern, auch die Alarmanlage.') : t('Sie bekommt danach Alarm und Hinweise, kann aber nichts steuern.')}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => yes(j.u, j.r, j.s)} style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
            <Text style={styles.btnText}>{t('Ja, hereinlassen')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => no(j.u, j.known)} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
            <Text style={styles.btn2Text}>{j.known ? t('Nein, ablehnen') : t('Nein, ablehnen und Kontakt entfernen')}</Text>
          </Pressable>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginTop: 10, marginBottom: 6, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: '#5fa8ff', backgroundColor: colors.surfaceAlt},
  kicker: {color: colors.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 1},
  title: {color: colors.textPrimary, fontSize: 18, fontWeight: '800', marginTop: 5},
  text: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 5},
  btn: {minHeight: 48, borderRadius: 15, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  btnText: {color: colors.onNeon, fontSize: 15.5, fontWeight: '800'},
  btn2: {minHeight: 44, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 8, paddingHorizontal: 10},
  btn2Text: {color: colors.textPrimary, fontSize: 14, fontWeight: '700', textAlign: 'center'},
  pressed: {opacity: 0.8},
});
