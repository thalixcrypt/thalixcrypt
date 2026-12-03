// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, ScrollView, Linking} from 'react-native';
import {colors, isGlass} from '../theme/colors';
import {setNavHidden} from '../navigation/navRef';
import {t} from '../lib/i18n';

// Fertige Vorlagen für Home Assistant (24.11., User: Entwurf docs/entwuerfe/zuhause-vorlagen.png – wer keine Hilfe beim
// Einrichten hat, soll Knöpfe und Automationen trotzdem einrichten können). Die Blueprints liegen auf thalixcrypt.de/blueprints/ (server/web/blueprints);
// „In Home Assistant öffnen“ geht über my.home-assistant.io (fragt beim ersten Mal nach der Adresse von Home Assistant).
const TEMPLATES: {icon: string; n: string; p: string; f: string}[] = [
  {icon: '🛡', n: 'Alarmanlage per Knopf', p: 'Ein Funkknopf schaltet die Alarmanlage an bzw. aus.', f: 'thalixcrypt-alarm-knopf'},
  {icon: '📢', n: 'Durchsage „gehört“ per Knopf', p: 'Knopf drücken = die laufende Durchsage wurde gehört.', f: 'thalixcrypt-durchsage-gehoert'},
  {icon: '💬', n: 'Nachricht aufs Handy, wenn …', p: 'Irgendein Ereignis in Home Assistant schickt dir eine Nachricht.', f: 'thalixcrypt-nachricht'},
  {icon: '🔄', n: 'Selbstheilung bei WLAN-Ausfall', p: 'Ist der Router 10 Min. nicht erreichbar, startet Home Assistant neu.', f: 'thalixcrypt-selbstheilung'},
];
const importUrl = (f: string) =>
  'https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=' + encodeURIComponent(`https://thalixcrypt.de/blueprints/${f}.yaml`);

export function TemplatesSheet({open, bottom, onClose}: {open: boolean; bottom: number; onClose: () => void}) {
  useEffect(() => {
    if (!open) {
      return;
    }
    setNavHidden(true); // die Glas-Leiste liegt sonst über dem Fenster
    return () => setNavHidden(false);
  }, [open]);
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose} />
      <View style={[styles.sheet, {paddingBottom: bottom + 18}]}>
        <View style={styles.grab} />
        <ScrollView>
          <Text style={styles.title}>{t('Vorlagen')}</Text>
          <Text style={styles.sub}>{t('Fertige Bausteine für Home Assistant – Knopf oder Sensor auswählen, speichern, fertig.')}</Text>
          {TEMPLATES.map(x => (
            <View key={x.f} style={styles.tp}>
              <Text style={styles.tpTitle}>{x.icon + '  ' + t(x.n)}</Text>
              <Text style={styles.tpText}>{t(x.p)}</Text>
              <Pressable style={({pressed}) => [styles.btn, pressed && styles.pressed]} onPress={() => Linking.openURL(importUrl(x.f)).catch(() => {})}>
                <Text style={styles.btnText}>{t('In Home Assistant öffnen')}</Text>
              </Pressable>
            </View>
          ))}
          <Text style={styles.note}>{t('Beim ersten Mal fragt die Seite nach der Adresse deines Home Assistant (z. B. http://homeassistant.local:8123).')}</Text>
          <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={onClose}>
            <Text style={styles.ghostText}>{t('Fertig')}</Text>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  sheet: {backgroundColor: isGlass ? colors.sheet : colors.card, maxHeight: '88%', // deckend wie die anderen Fenster
    borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 4, marginBottom: 12, lineHeight: 18},
  tp: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 15, padding: 12, marginBottom: 8},
  tpTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  tpText: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginTop: 3, marginBottom: 10},
  btn: {height: 40, borderRadius: 12, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 14, fontWeight: '800'},
  note: {color: colors.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6},
  ghost: {height: 46, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  ghostText: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.7},
});
