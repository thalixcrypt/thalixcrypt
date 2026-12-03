// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, Modal, Platform, NativeModules, findNodeHandle} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import {colors, isGlass} from '../theme/colors';
import {t} from '../lib/i18n';

// „Teil kopieren“ (24.11., User: langer Klick → alles oder nur ein Teil, dann zwei Striche für Anfang und Ende).
// Der Text steht in einem Feld ohne Tastatur, anfangs ganz markiert → die Griffe des Handys stehen an Anfang und Ende
// und lassen sich ziehen. „Kopieren“ nimmt genau den markierten Teil. Ändern lässt sich der Text nicht (value fest).
export default function TextPickSheet({text, onClose, onCopied}: {text: string | null; onClose: () => void; onCopied: (msg: string) => void}) {
  const insets = useSafeAreaInsets();
  const [sel, setSel] = useState({start: 0, end: 0});
  const [forced, setForced] = useState<{start: number; end: number} | undefined>(undefined);
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (text == null) {
      return;
    }
    const all = {start: 0, end: text.length};
    setSel(all);
    setForced(all);
    // Fokus erst, wenn das Fenster steht – sonst erscheinen die Griffe nicht; danach Auswahl freigeben
    const a = setTimeout(() => {
      ref.current?.focus();
      // Android: Griffe sofort zeigen (nativ „Alles auswählen“), iPhone zeigt sie bei der Auswahl von selbst
      const tag = findNodeHandle(ref.current);
      if (Platform.OS === 'android' && tag != null) {
        NativeModules.Photo?.selectWithHandles?.(tag);
      }
    }, Platform.OS === 'ios' ? 350 : 250);
    const b = setTimeout(() => setForced(undefined), Platform.OS === 'ios' ? 500 : 300);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [text]);

  if (text == null) {
    return null;
  }
  const part = text.slice(Math.min(sel.start, sel.end), Math.max(sel.start, sel.end));
  const copy = () => {
    if (!part) {
      return;
    }
    Clipboard.setString(part);
    onCopied(t('Kopiert'));
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 16}]}>
        <View style={styles.head}>
          <Text style={styles.title}>{t('Teil kopieren')}</Text>
          <Pressable hitSlop={10} onPress={onClose}>
            <Text style={styles.done}>{t('Fertig')}</Text>
          </Pressable>
        </View>
        <Text style={styles.hint}>{t('Ziehe die beiden Striche an Anfang und Ende des Teils, den du brauchst.')}</Text>
        <TextInput
          ref={ref}
          style={styles.text}
          value={text}
          multiline
          scrollEnabled
          showSoftInputOnFocus={false}
          caretHidden
          selection={forced}
          onSelectionChange={e => setSel(e.nativeEvent.selection)}
          onChangeText={() => {}}
          selectionColor={colors.neonGreen + '55'}
          {...(Platform.OS === 'android' ? {selectionHandleColor: colors.neonGreen, cursorColor: colors.neonGreen} : {})}
        />
        <Pressable onPress={copy} disabled={!part} style={({pressed}) => [styles.btn, !part && styles.off, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{part ? t('Markierten Teil kopieren ({n} Zeichen)', {n: part.length}) : t('Nichts markiert')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  sheet: {
    maxHeight: '75%',
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  title: {color: colors.textPrimary, fontSize: 17, fontWeight: '800'},
  done: {color: colors.accentText, fontSize: 15, fontWeight: '700'},
  hint: {color: colors.textSecondary, fontSize: 13, marginTop: 4, marginBottom: 10, lineHeight: 18},
  text: {color: colors.textPrimary, fontSize: 16, lineHeight: 23, paddingVertical: 4, paddingHorizontal: 14, marginBottom: 14, textAlignVertical: 'top', minHeight: 60, flexShrink: 1},
  btn: {marginTop: 14, height: 48, borderRadius: 16, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 15, fontWeight: '800'},
  off: {opacity: 0.4},
  pressed: {opacity: 0.75},
});
