// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import type {NativeStackNavigationProp} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors, isGlass} from '../theme/colors';
import {GearIcon, UserIcon, WarningIcon, InfoIcon} from './icons';
import {t} from '../lib/i18n';

// Menü-Knopf hinter dem Namen (neue Aufteilung, User 27.10. Variante B + Menü, Entwurf docs/entwuerfe/hamburger/entwurf.png):
// dunkles Kästchen mit drei Strichen, Tipp → kleines Menü darunter. Ersetzt das einsame Zahnrad.
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function HeaderMenu() {
  const navigation = useNavigation<Nav>();
  const btn = useRef<React.ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<number | null>(null) // Oberkante des Menüs;

  const open = () => btn.current?.measureInWindow((_x, y, _w, h) => setPos(y + h + 8));
  const close = () => setPos(null);
  // erst das Menü schließen, dann weiter (iOS: neues Fenster geht nicht auf, solange ein Modal schließt)
  const go = (f: () => void) => {
    close();
    setTimeout(f, 250);
  };

  const items = [
    {label: t('Einstellungen'), icon: <GearIcon size={17} color={colors.iconMuted} />, onPress: () => navigation.navigate('Profile')},
    {label: t('Profil & Profilbild'), icon: <UserIcon size={18} color={colors.iconMuted} />, onPress: () => navigation.navigate('Profile', {avatar: true})},
    {label: t('Problem melden'), icon: <WarningIcon size={17} color={colors.iconMuted} />, onPress: () => navigation.navigate('Feedback')},
    {label: t('Hilfe'), icon: <InfoIcon size={19} color={colors.iconMuted} />, onPress: () => navigation.navigate('Onboarding', {helpOnly: true})},
  ];

  return (
    <>
      <Pressable
        ref={btn}
        onPress={open}
        hitSlop={14}
        accessibilityRole="button"
        accessibilityLabel={t('Menü')}
        style={({pressed}) => [styles.box, pressed && styles.pressed]}>
        <GearIcon size={13} color={BAR} />
      </Pressable>
      <Modal visible={pos !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.dim} onPress={close} />
        {pos !== null ? (
          <View style={[styles.menu, {top: pos}]}>
            {items.map((it, i) => (
              <Pressable
                key={it.label}
                onPress={() => go(it.onPress)}
                style={({pressed}) => [styles.item, i > 0 && styles.sep, pressed && styles.itemPressed]}>
                <View style={styles.icon}>{it.icon}</View>
                <Text style={styles.label}>{it.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Modal>
    </>
  );
}

// Glas-Optiken: Kästchen in Akzentfarbe (Schwarz bzw. Weiß) wie das Schloss; Neon: dunkler Knopf mit grünen Strichen
const BOX_BG = colors.glass ? colors.neonGreen : colors.surface;
const BAR = colors.glass ? colors.onNeon : colors.neonGreen;

const styles = StyleSheet.create({
  box: {
    width: 19, // halb so groß (User 27.10.)
    height: 19,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BOX_BG,
    borderWidth: 1,
    borderColor: BAR, // Rahmen in Zahnrad-Farbe (User 30.10., Test)
  },
  pressed: {opacity: 0.7, transform: [{scale: 0.95}]},
  dim: {...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.18)'},
  menu: {
    position: 'absolute',
    left: 14, // links unter dem Namen
    width: 250,
    borderRadius: 18,
    paddingVertical: 6,
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: {width: 0, height: 10},
    elevation: 12,
  },
  item: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, height: 48},
  sep: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  itemPressed: {backgroundColor: colors.cardAlt},
  icon: {width: 22, alignItems: 'center', marginRight: 12},
  label: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '600'},
});
