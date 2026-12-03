// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import Svg, {Circle, G, Path} from 'react-native-svg';
import {colors} from '../theme/colors';

// Orbit-Schlüssel (Vorlage assets-design/icon-vorlage-680.png) als SVG nachgezeichnet – scharf in jeder Größe,
// ohne Bilddatei. Startseite beim ersten Öffnen (User 31.10., Entwurf docs/entwuerfe/start-login.png).
const LIME = '#D2FE63';

export default function OrbitKey({size = 300}: {size?: number}) {
  const ring = colors.textPrimary;
  return (
    <Svg width={size} height={size} viewBox="0 0 680 680">
      <Circle cx={340} cy={340} r={320} stroke={ring} strokeOpacity={0.13} strokeWidth={3} fill="none" />
      <Circle cx={340} cy={340} r={240} stroke={LIME} strokeOpacity={0.45} strokeWidth={3} strokeDasharray="7 14" fill="none" />
      <Circle cx={340} cy={340} r={160} stroke={ring} strokeOpacity={0.2} strokeWidth={3} fill="none" />
      <Circle cx={340} cy={340} r={123} fill={LIME} fillOpacity={0.08} />
      <Circle cx={340} cy={340} r={87} fill={LIME} />
      {/* kleine Monde auf den Bahnen */}
      <G fill="none" stroke={ring} strokeOpacity={0.22} strokeWidth={3}>
        <Circle cx={340} cy={20} r={13} />
        <Circle cx={567} cy={256} r={20} />
        <Circle cx={455} cy={548} r={13} />
      </G>
      <Circle cx={199} cy={198} r={11} fill={LIME} fillOpacity={0.55} />
      <Circle cx={126} cy={448} r={16} fill={LIME} />
      {/* Schlüssel */}
      <G stroke="#0B0D0A" strokeWidth={9} strokeLinecap="round" fill="none">
        <Circle cx={325} cy={351} r={15} />
        <Path d="M337 339L372 306M352 325l10 10M362 315l10 10" />
      </G>
    </Svg>
  );
}
