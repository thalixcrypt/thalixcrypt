// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {Platform, requireNativeComponent, View, type ViewProps} from 'react-native';
import {APP_EXTRA} from '../state/appVersion';

// Glas-Hintergrund (27.10.): iPhone ab iOS 26 echtes Liquid Glass, sonst Milchglas; Android weichgezeichnet
// (android/…/glass/GlassViewManager.kt, ios/cipher/Native/GlassView.swift – beide als ältere „View Manager“,
// die React Native über seine Interop-Schicht einbindet).
type Props = ViewProps & {dark: boolean; radius: number};
// 32-Bit-Fassung (Redmi 9A, 05.11.): Weichzeichnen ist für den schwachen Grafikchip zu viel → dort nur dunkle Fläche
const NO_BLUR = Platform.OS === 'android' && !!APP_EXTRA;
const Native = (Platform.OS === 'ios' || Platform.OS === 'android') && !NO_BLUR ? requireNativeComponent<Props>('ThxGlassView') : null;

export default function GlassView(props: Props) {
  return Native ? <Native {...props} pointerEvents="none" /> : <View style={[props.style, NO_BLUR && {backgroundColor: 'rgba(18,18,20,0.94)', borderRadius: props.radius}]} pointerEvents="none" />;
}
