// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass} from '../theme/colors';

// Dunkles Nachfrage-Fenster im cipher-Stil (statt des weißen Android-Standardfensters).
// Aufruf von überall: askConfirm({title, text, actions: [...]})

export type ConfirmAction = {label: string; style?: 'danger' | 'cancel' | 'default'; onPress?: () => void};
type Request = {title: string; text?: string; top?: React.ReactNode; actions: ConfirmAction[]; onDismiss?: () => void}; // top: z.B. Symbole über dem Titel (0.96) // onDismiss: ohne Knopf geschlossen (daneben getippt / Zurück)

let show: ((r: Request) => void) | null = null;

export function askConfirm(r: Request) {
  if (show) {
    show(r);
  }
}

export function ConfirmHost() {
  const insets = useSafeAreaInsets();
  const [req, setReq] = useState<Request | null>(null);
  useEffect(() => {
    show = setReq;
    return () => {
      show = null;
    };
  }, []);
  const close = () => setReq(null);
  const dismiss = () => {
    const d = req?.onDismiss;
    close();
    d?.();
  };
  return (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={dismiss}>
      <Pressable style={styles.dim} onPress={dismiss} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 22}]}>
        <View style={styles.grab} />
        {req?.top ? <View style={styles.top}>{req.top}</View> : null}
        <Text style={styles.title}>{req?.title}</Text>
        {req?.text ? <Text style={styles.text}>{req.text}</Text> : null}
        {req?.actions.map(a => (
          <Pressable
            key={a.label}
            onPress={() => {
              close();
              a.onPress?.();
            }}
            style={({pressed}) => [
              styles.btn,
              a.style === 'danger' && styles.danger,
              a.style === 'cancel' && styles.cancel,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.btnText, a.style === 'danger' && styles.dangerText]}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.65)'},
  top: {flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8, marginBottom: 4},
  sheet: {
    backgroundColor: isGlass ? colors.sheet : colors.card, // Hell/Dunkel: deckend (Karten sind dort halbdurchsichtig)
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  grab: {width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 16},
  title: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  text: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 6},
  btn: {
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cancel: {backgroundColor: 'transparent'},
  danger: {backgroundColor: colors.danger, borderColor: colors.danger},
  dangerText: {color: '#fff', fontWeight: '800'},
  btnText: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
});
