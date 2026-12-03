// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useMemo, useRef, useState} from 'react';
import {View, Text, Image, Pressable, StyleSheet, PanResponder, LayoutChangeEvent, ActivityIndicator, GestureResponderEvent} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Defs, Mask, Rect, Circle} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import {ChevronLeftIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {cropPhoto} from '../lib/photo';
import {AVATAR_SIDE} from '../lib/avatars';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'AvatarCrop'>;

// Profilbild zuschneiden (0.41, User-Entwurf docs/entwuerfe/zuschnitt-farben.png):
// Bild im Kreis mit einem Finger verschieben, mit zwei Fingern zoomen. Verschickt wird nur der Ausschnitt.
const MAX_ZOOM = 5;

export default function AvatarCropScreen({navigation, route}: Props) {
  const {data, w: iw, h: ih, contact, group} = route.params; // group (04.11.): Gruppenbild, Chat-ID
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const [box, setBox] = useState({w: 0, h: 0});
  const [view, setView] = useState({zoom: 1, tx: 0, ty: 0});
  const [busy, setBusy] = useState(false);
  const uri = useMemo(() => 'data:image/jpeg;base64,' + data, [data]);

  const D = Math.max(0, Math.min(box.w, box.h) - 48); // Kreis-Durchmesser
  const base = D ? Math.max(D / iw, D / ih) : 1; // kleinste Größe: Kreis ist ganz bedeckt
  const clamp = (zoom: number, tx: number, ty: number) => {
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
    const s = base * z;
    const mx = Math.max(0, (iw * s - D) / 2);
    const my = Math.max(0, (ih * s - D) / 2);
    return {zoom: z, tx: Math.min(mx, Math.max(-mx, tx)), ty: Math.min(my, Math.max(-my, ty))};
  };

  // Gesten: Start-Werte merken, bei Wechsel 1↔2 Finger neu ansetzen
  const g = useRef({fingers: 0, dist: 0, x: 0, y: 0, start: {zoom: 1, tx: 0, ty: 0}});
  const viewRef = useRef(view);
  viewRef.current = view;
  const clampRef = useRef(clamp);
  clampRef.current = clamp;
  const begin = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches;
    g.current.fingers = t.length;
    g.current.start = viewRef.current;
    if (t.length >= 2) {
      g.current.dist = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
      g.current.x = (t[0].pageX + t[1].pageX) / 2;
      g.current.y = (t[0].pageY + t[1].pageY) / 2;
    } else if (t.length === 1) {
      g.current.x = t[0].pageX;
      g.current.y = t[0].pageY;
    }
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: begin,
      onPanResponderMove: e => {
        const t = e.nativeEvent.touches;
        if (t.length !== g.current.fingers) {
          begin(e);
          return;
        }
        const st = g.current.start;
        if (t.length >= 2) {
          const dist = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
          const cx = (t[0].pageX + t[1].pageX) / 2;
          const cy = (t[0].pageY + t[1].pageY) / 2;
          const k = g.current.dist ? dist / g.current.dist : 1;
          setView(clampRef.current(st.zoom * k, st.tx * k + (cx - g.current.x), st.ty * k + (cy - g.current.y)));
        } else if (t.length === 1) {
          setView(clampRef.current(st.zoom, st.tx + (t[0].pageX - g.current.x), st.ty + (t[0].pageY - g.current.y)));
        }
      },
      onPanResponderRelease: () => {
        g.current.fingers = 0;
      },
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => setBox({w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height});

  const s = base * view.zoom;
  const dispW = iw * s;
  const dispH = ih * s;

  const accept = async () => {
    if (!D || busy) {
      return;
    }
    setBusy(true);
    // Ausschnitt in Bildpunkten des Originals
    const size = D / s;
    const x = (dispW / 2 - D / 2 - view.tx) / s;
    const y = (dispH / 2 - D / 2 - view.ty) / s;
    const out = await cropPhoto(data, x, y, size, AVATAR_SIDE);
    if (out) {
      await (group ? messenger.setGroupPic(group, out) : contact ? messenger.setContactPic(contact, out) : messenger.setMyAvatar(out));
      navigation.goBack();
    } else {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6, paddingBottom: insets.bottom + 16}]}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{group ? t('Gruppenbild zuschneiden') : t('Profilbild zuschneiden')}</Text>
      </View>

      <View style={styles.area} onLayout={onLayout} {...pan.panHandlers}>
        {D ? (
          <>
            <Image
              source={{uri}}
              style={{
                position: 'absolute',
                width: dispW,
                height: dispH,
                left: box.w / 2 - dispW / 2 + view.tx,
                top: box.h / 2 - dispH / 2 + view.ty,
              }}
            />
            <Svg width={box.w} height={box.h} style={StyleSheet.absoluteFill} pointerEvents="none">
              <Defs>
                <Mask id="hole">
                  <Rect width={box.w} height={box.h} fill="#fff" />
                  <Circle cx={box.w / 2} cy={box.h / 2} r={D / 2} fill="#000" />
                </Mask>
              </Defs>
              <Rect width={box.w} height={box.h} fill="rgba(0,0,0,0.62)" mask="url(#hole)" />
              <Circle cx={box.w / 2} cy={box.h / 2} r={D / 2} stroke={colors.neonGreen} strokeWidth={2} fill="none" />
            </Svg>
          </>
        ) : null}
      </View>

      <Text style={styles.hint}>{t('Mit zwei Fingern zoomen · mit einem Finger verschieben')}</Text>
      <View style={styles.buttons}>
        <Pressable style={({pressed}) => [styles.btn, styles.cancel, pressed && styles.pressed]} onPress={() => navigation.goBack()}>
          <Text style={styles.cancelText}>{t('Abbrechen')}</Text>
        </Pressable>
        <Pressable style={({pressed}) => [styles.btn, styles.ok, pressed && styles.pressed]} onPress={accept} disabled={busy}>
          {busy ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.okText}>{t('Übernehmen')}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  top: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, marginBottom: 12},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  area: {flex: 1, overflow: 'hidden', backgroundColor: '#000'},
  hint: {color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginTop: 14, marginHorizontal: 24},
  buttons: {flexDirection: 'row', gap: 12, paddingHorizontal: 18, marginTop: 16},
  btn: {flex: 1, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center'},
  cancel: {backgroundColor: colors.surfaceAlt},
  cancelText: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  ok: {backgroundColor: colors.neonGreen},
  okText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.85},
});
