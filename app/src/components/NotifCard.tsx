// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {enableNotif, notifLater, useNotifCard} from '../lib/push';
import {useHome} from '../home/homeStore';

// Benachrichtigungen erlauben (20.12., Entwurf docs/entwuerfe/benachrichtigung-erlauben.png): gefragt wird erst hier,
// nicht mehr mitten in der Einrichtung. Grün = noch nicht gefragt, orange = abgelehnt → Einstellungen der App.
const GREEN = '#4CC777';
const ORANGE = '#ff9128';
const RED = '#FF453A'; // 25.12. (Entwurf docs/entwuerfe/neue-nutzer.png): verbundenes Zuhause, Benachrichtigungen aus = kein Alarm

export default function NotifCard({style}: {style?: object}) {
  const st = useNotifCard();
  const home = !!useHome().bot;
  if (!st) {
    return null;
  }
  const off = st === 'off';
  const c = off ? (home ? RED : ORANGE) : GREEN;
  return (
    // key: beim Wechsel grün → orange neu aufbauen (Android ließ sonst den alten Text stehen)
    <View key={st} style={[styles.card, {borderColor: c, backgroundColor: c + '24'}, style]}>
      <Text style={[styles.kicker, {color: off ? (home ? '#ff8a80' : '#ffc07a') : '#8fe0ad'}]}>{off ? t('BENACHRICHTIGUNGEN SIND AUS') : t('EIN SCHRITT NOCH')}</Text>
      <Text style={styles.title}>
        {off
          ? home
            ? t('Ohne Benachrichtigungen bekommst du keinen Alarm')
            : t('Du verpasst Nachrichten und Alarme')
          : home
            ? t('Benachrichtigungen für Alarme einschalten')
            : t('Benachrichtigungen einschalten?')}
      </Text>
      {off ? (
        <>
          <Text style={styles.text}>
            {home
              ? t('Wenn bei dir eingebrochen wird oder Wasser ausläuft, merkt dein Handy davon nichts. So schaltest du sie ein:')
              : t('thalixcrypt darf dir keine Benachrichtigungen schicken. So schaltest du sie ein:')}
          </Text>
          <Text style={styles.text}>{'• ' + t('„Einstellungen öffnen“ tippen')}</Text>
          <Text style={styles.text}>{'• ' + t('„Benachrichtigungen“ einschalten')}</Text>
        </>
      ) : (
        <Text style={styles.text}>
          {home
            ? t('Damit dein Handy dich weckt, wenn dein Zuhause Alarm schlägt. Die Benachrichtigung verrät nie, was passiert ist – nur, dass du nachsehen sollst.')
            : t('Sonst merkst du nicht, wenn dir jemand schreibt oder dein Zuhause Alarm schlägt. Die Benachrichtigung verrät nie, von wem oder was – nur „Neue Nachricht“.')}
        </Text>
      )}
      <View style={styles.btns}>
        <Pressable onPress={enableNotif} style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{off ? t('Einstellungen öffnen') : t('Einschalten')}</Text>
        </Pressable>
        <Pressable onPress={() => notifLater(home ? 1 : 7)} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
          <Text style={styles.btn2Text}>{home ? t('Morgen') : t('Später')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 12, padding: 14, borderRadius: 20, borderWidth: 1.5},
  kicker: {fontSize: 11, fontWeight: '900', letterSpacing: 1, marginBottom: 4},
  title: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '900', marginBottom: 4},
  text: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19},
  btns: {flexDirection: 'row', gap: 8, marginTop: 12},
  btn: {flex: 1, height: 40, borderRadius: 13, backgroundColor: colors.textPrimary, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.background, fontSize: 14.5, fontWeight: '800'},
  btn2: {flex: 1, height: 40, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'},
  btn2Text: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.8},
});
