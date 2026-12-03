// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useState} from 'react';
import {View, Text, Image, StyleSheet, StyleProp, ViewStyle, Pressable, Modal, useWindowDimensions} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useAvatar} from '../lib/avatars';
import {GroupIcon} from './icons';
import {colors, isMono} from '../theme/colors';
import {t} from '../lib/i18n';
import PatternFill from './PatternFill';

// Profil-Kästchen (0.37): Profilbild des Kontakts, sonst Initialen auf seiner Farbe.
// zoom (0.52, User 15.10.): Tipp auf ein vorhandenes Profilbild zeigt es groß (Tipp irgendwo = zu).
export default function Avatar({
  chat,
  size = 54,
  radius,
  style,
  zoom,
}: {
  chat: {initials: string; avatarBg: string; avatarFg: string; avatarFile?: string; avatarKey?: string; groupId?: string; isGroup?: boolean; username?: string; nameColor?: string; avatarPat?: number};
  size?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  zoom?: boolean;
}) {
  const uri = useAvatar(chat.avatarFile, chat.avatarKey);
  const r = radius ?? Math.round(size * 0.3);
  const [big, setBig] = useState(false);
  const box = (
    <View style={[styles.box, {width: size, height: size, borderRadius: r, backgroundColor: chat.avatarBg}, style]}>
      {!uri && chat.avatarPat ? <PatternFill color={chat.avatarBg} pat={chat.avatarPat} radius={r} /> : null}
      {uri ? (
        <>
          <Image source={{uri}} style={[StyleSheet.absoluteFill, {borderRadius: r}]} resizeMode="cover" />
          {isMono ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.gray, {borderRadius: r}]} /> : null}
        </>
      ) : chat.groupId ? (
        <GroupIcon size={Math.round(size * 0.42)} color={chat.avatarFg} />
      ) : (
        <Text style={[styles.initials, {color: chat.avatarFg, fontSize: Math.round(size * 0.33)}]}>{chat.initials}</Text>
      )}
    </View>
  );
  if (!zoom || !uri) {
    return box;
  }
  return (
    <>
      <Pressable onPress={() => setBig(true)} hitSlop={6} accessibilityLabel={t('Profilbild vergrößern')}>
        {box}
      </Pressable>
      <AvatarZoom uri={big ? uri : null} name={chat.username} color={chat.nameColor} onClose={() => setBig(false)} />
    </>
  );
}

function AvatarZoom({uri, name, color, onClose}: {uri: string | null; name?: string; color?: string; onClose: () => void}) {
  const {width, height} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const side = Math.min(width - 40, height * 0.6);
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.zoomBg, {paddingTop: insets.top, paddingBottom: insets.bottom}]} onPress={onClose} accessibilityLabel={t('Schließen')}>
        {uri ? (
          <View style={styles.isolate}>
            <Image source={{uri}} style={{width: side, height: side, borderRadius: 28}} resizeMode="cover" />
            {isMono ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.gray, {borderRadius: 28}]} /> : null}
          </View>
        ) : null}
        {name ? <Text style={[styles.zoomName, color ? {color} : null]}>{name}</Text> : null}
        <Text style={styles.zoomHint}>{t('Tippen zum Schließen')}</Text>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  box: {alignItems: 'center', justifyContent: 'center', overflow: 'hidden', isolation: 'isolate'},
  // Glas-Optik (0.78): graue Fläche mit Mischmodus „Sättigung“ nimmt dem Bild darunter die Farbe – das Original bleibt farbig
  gray: {backgroundColor: '#808080', mixBlendMode: 'saturation'},
  isolate: {isolation: 'isolate'},
  initials: {fontWeight: '800'},
  zoomBg: {flex: 1, backgroundColor: 'rgba(0,0,0,0.97)', alignItems: 'center', justifyContent: 'center'},
  zoomName: {color: colors.textPrimary, fontSize: 24, fontWeight: '800', marginTop: 22},
  zoomHint: {color: colors.textMuted, fontSize: 13, marginTop: 10},
});
