// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {Dimensions, Modal, Pressable, StyleSheet, Text, View} from 'react-native';
import {createMMKV} from 'react-native-mmkv';
import {openGuide, type Guide} from '../lib/help';
import {t} from '../lib/i18n';
import {HouseIcon, KeyIcon, NotesIcon} from './icons';
import SkullIcon from './SkullIcon';

// Erster Tipp (User 02.11., Entwurf docs/entwuerfe/erster-tipp.png): beim allerersten Tipp auf Totenkopf, SOS, Notizen,
// Tresor und Haus ein kleines schwarzes Fenster mit Pfeil zum Knopf – die Funktion startet dabei noch nicht.
// Gemerkt pro Installation (MMKV cipher.ui, tip_<key>), nicht pro Konto.
// 30.11. (User): gibt es eine Bildanleitung auf /hilfe, führt „So geht’s“ direkt dorthin (zurück über „Zurück zur App“).
const GUIDE: Partial<Record<TipKey, Guide>> = {kill: 'totenkopf', sos: 'sos', home: 'zuhause'};
export type TipKey = 'kill' | 'sos' | 'notes' | 'vault' | 'home';

const store = createMMKV({id: 'cipher.ui'});
const GREEN = '#BDFC4D';
const ORANGE = '#FF8A1F';
const W = 290;

type Anchor = {x: number; y: number; w: number; h: number};
type Req = {key: TipKey; at: Anchor};
let show: ((r: Req) => void) | null = null;

type Measurable = {measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void};

/** true = Fenster gezeigt, die eigentliche Funktion diesmal NICHT ausführen */
export function firstTip(key: TipKey, ref: {current: unknown}): boolean {
  if (store.getBoolean('tip_' + key) || !show) {
    return false;
  }
  store.set('tip_' + key, true);
  const node = ref.current as Measurable | null;
  const open = show;
  if (node?.measureInWindow) {
    node.measureInWindow((x, y, w, h) => open({key, at: {x, y, w, h}}));
  } else {
    const {width, height} = Dimensions.get('window');
    open({key, at: {x: width / 2, y: height / 2, w: 0, h: 0}});
  }
  return true;
}

function content(key: TipKey): {icon: React.ReactNode; title: string; text: string; color: string} {
  switch (key) {
    case 'kill':
      return {
        icon: <SkullIcon size={22} radius={6} />,
        title: t('Kill-Switch'),
        text: t('Notfall-Löschung: 4× tippen, dann den Totenkopf nach unten ziehen. Alle Nachrichten werden bei dir und deinen Kontakten gelöscht. Kontakte, Notizen und Tresor bleiben.'),
        color: GREEN,
      };
    case 'sos':
      return {
        icon: null,
        title: t('SOS-Notruf'),
        text: t('2 Sekunden festhalten: Nach 5 Sekunden Countdown bekommen deine Notfall-Kontakte eine Nachricht mit deinem Standort. Abbrechen geht jederzeit.'),
        color: ORANGE,
      };
    case 'notes':
      return {
        icon: <NotesIcon size={20} color={GREEN} />,
        title: t('Notizen'),
        text: t('Notizen und Einkaufslisten – verschlüsselt nur auf deinem Handy. Du kannst sie mit Kontakten teilen und gemeinsam bearbeiten.'),
        color: GREEN,
      };
    case 'vault':
      return {
        icon: <KeyIcon size={20} color={GREEN} />,
        title: t('Passwort-Tresor'),
        text: t('Deine Passwörter – verschlüsselt nur auf deinem Handy, geschützt mit eigenem Tresor-Passwort. Kopierte Passwörter werden nach 30 Sekunden gelöscht.'),
        color: GREEN,
      };
    default:
      return {
        icon: <HouseIcon size={20} color={GREEN} />,
        title: t('Zuhause'),
        text: t('Steuere dein Home Assistant: Licht, Musik, Fenster, Alarm. Ende-zu-Ende verschlüsselt – dafür brauchst du das thalixcrypt-Add-on.'),
        color: GREEN,
      };
  }
}

export function FirstTipHost() {
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    show = setReq;
    return () => {
      show = null;
    };
  }, []);
  if (!req) {
    return null;
  }
  const close = () => setReq(null);
  const {width, height} = Dimensions.get('window');
  const c = content(req.key);
  const cx = req.at.x + req.at.w / 2;
  const below = req.at.y + req.at.h / 2 < height / 2; // Knopf oben → Fenster darunter
  const left = Math.min(Math.max(cx - W / 2, 12), width - W - 12);
  const arrowLeft = Math.min(Math.max(cx - left - 9, 20), W - 38);
  const pos = below ? {top: req.at.y + req.at.h + 12} : {bottom: height - req.at.y + 12};
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
      <Pressable style={styles.dim} onPress={close} accessibilityLabel={t('Schließen')} />
      <View style={[styles.tip, pos, {left}]} accessibilityRole="alert">
        <View style={[styles.arrow, below ? styles.arrowUp : styles.arrowDown, {left: arrowLeft}]} />
        <View style={styles.head}>
          {c.icon}
          <Text style={[styles.title, {color: c.color}]}>{c.title}</Text>
        </View>
        <Text style={styles.text}>{c.text}</Text>
        <View style={styles.okRow}>
          {GUIDE[req.key] ? (
            <Pressable
              style={({pressed}) => [styles.more, pressed && styles.pressed]}
              onPress={() => {
                close();
                openGuide(GUIDE[req.key]!);
              }}
              accessibilityRole="link">
              <Text style={styles.moreText}>{t('Hilfe')} ›</Text>
            </Pressable>
          ) : null}
          <Pressable style={({pressed}) => [styles.ok, pressed && styles.pressed]} onPress={close} accessibilityRole="button">
            <Text style={styles.okText}>{t('Verstanden')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)'},
  tip: {
    position: 'absolute',
    width: W,
    backgroundColor: '#000',
    borderColor: '#3a3d36',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 15,
    shadowOffset: {width: 0, height: 10},
    elevation: 12,
  },
  arrow: {position: 'absolute', width: 16, height: 16, backgroundColor: '#000', borderColor: '#3a3d36', transform: [{rotate: '45deg'}]},
  arrowUp: {top: -9, borderLeftWidth: 1, borderTopWidth: 1},
  arrowDown: {bottom: -9, borderRightWidth: 1, borderBottomWidth: 1},
  head: {flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6},
  title: {fontSize: 16, fontWeight: '900'},
  text: {color: '#e4e6df', fontSize: 14, lineHeight: 20},
  okRow: {flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 6, marginTop: 10},
  more: {paddingHorizontal: 8, paddingVertical: 7, marginRight: 'auto'},
  moreText: {color: GREEN, fontWeight: '700', fontSize: 14},
  ok: {backgroundColor: GREEN, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 7},
  okText: {color: '#111', fontWeight: '800', fontSize: 14},
  pressed: {opacity: 0.7},
});
