// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {Platform, requireNativeComponent, View, type ViewProps} from 'react-native';

// Glas-Hintergrund (27.10.): iPhone ab iOS 26 echtes Liquid Glass, sonst Milchglas; Android weichgezeichnet
// (android/…/glass/GlassViewManager.kt, ios/cipher/Native/GlassView.swift – beide als ältere „View Manager“,
// die React Native über seine Interop-Schicht einbindet).
type Props = ViewProps & {dark: boolean; radius: number};
// Android ohne Weichzeichnen (17.12., User: „bei Android abschalten“): BlurView zeichnet den Bildschirm dahinter ständig neu und ließ
// dabei Seitenwechsel hängen – neue Seiten blieben abgedunkelt oder ganz schwarz (Test: mit Blur jeder 3. Wechsel, ohne 8/8 sauber).
// Vorher schon in der 32-Bit-Fassung (05.11.) aus. Statt Weichzeichnen eine fast deckende Fläche; iPhone unverändert.
const NO_BLUR = Platform.OS === 'android';
const Native = (Platform.OS === 'ios' || Platform.OS === 'android') && !NO_BLUR ? requireNativeComponent<Props>('ThxGlassView') : null;

export default function GlassView(props: Props) {
  return Native ? <Native {...props} pointerEvents="none" /> : <View style={[props.style, NO_BLUR && {backgroundColor: props.dark ? 'rgba(18,18,20,0.94)' : 'rgba(246,247,249,0.94)', borderRadius: props.radius}]} pointerEvents="none" />;
}
