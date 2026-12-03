// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, useWindowDimensions} from 'react-native';
import {colors, isGlass} from '../theme/colors';
import {BoltIcon} from './icons';
import {chatReplies} from '../lib/quickReplies';
import {t} from '../lib/i18n';

// Blitz im leeren Eingabefeld (User 31.10., Entwurf docs/entwuerfe/schnellantworten.png):
// nur das Symbol, ohne Rahmen. Tipp → Liste über der Eingabezeile, Tipp auf eine Antwort = sofort senden.
export default function QuickReplies({color, onSend}: {color: string; onSend: (text: string) => void}) {
  const btn = useRef<React.ComponentRef<typeof View>>(null);
  const {height} = useWindowDimensions();
  const [bottom, setBottom] = useState<number | null>(null); // Abstand der Liste vom unteren Rand

  const open = () => btn.current?.measureInWindow((_x, y) => setBottom(height - y + 14));
  const close = () => setBottom(null);

  return (
    <>
      <Pressable ref={btn} onPress={open} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Schnellantworten')} style={({pressed}) => [styles.bolt, pressed && styles.pressed]}>
        <BoltIcon size={21} color={color} />
      </Pressable>
      <Modal visible={bottom !== null} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.dim} onPress={close} />
        {bottom !== null ? (
          <View style={[styles.pop, {bottom}]}>
            <Text style={styles.head}>{t('SCHNELLANTWORTEN')}</Text>
            {chatReplies().map(r => (
              <Pressable
                key={r}
                onPress={() => {
                  close();
                  onSend(r);
                }}
                style={({pressed}) => [styles.item, pressed && styles.itemPressed]}>
                <Text style={styles.label}>{r}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bolt: {paddingLeft: 8, paddingVertical: 6, alignSelf: 'center'},
  pressed: {opacity: 0.6},
  dim: {...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.18)'},
  pop: {
    position: 'absolute',
    left: 10,
    right: 10,
    borderRadius: 22,
    paddingVertical: 6,
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 20,
    shadowOffset: {width: 0, height: 10},
    elevation: 12,
  },
  head: {color: colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 1.3, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6},
  item: {paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  itemPressed: {backgroundColor: colors.cardAlt},
  label: {color: colors.textPrimary, fontSize: 16},
});
