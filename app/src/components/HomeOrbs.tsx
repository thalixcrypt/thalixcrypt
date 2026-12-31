// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, StyleSheet, Pressable} from 'react-native';
import Svg, {Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop} from 'react-native-svg';
import {colors, optik, isGlas} from '../theme/colors';

// Zuhause-Startseite mit runden Knöpfen (User 06.11., Entwurf C docs/entwuerfe/zuhause-sensoren.png):
// jede Kugel sieht aus wie der Fernbedienungs-Knopf (RemoteGlobe) und folgt der Optik – Dark grau/weiß, sonst bunt mit Neon-Linie.

const DARK = optik === 'dunkel' || isGlas;
const LINE = DARK ? '#F5F5F7' : '#BDFC4D';

// Symbole im 24er-Raster, nur Linien
export const ORB_ICON = {
  window: 'M4 3h16v18H4z M12 3v18 M4 12h16',
  door: 'M6 21V4h12v17 M3 21h18 M14.5 12h.01',
  motion: 'M13 2.5a2 2 0 1 1 0 4 2 2 0 1 1 0-4z M9 21l2.5-6 2.5 2v4 M7 12l3-4h4l2 3 3 1 M10.5 8l-1 5 4 2',
  water: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z M9 15a3 3 0 0 0 3 3',
  light: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  music: 'M9 18V5l11-2v13 M6 15a3 3 0 1 1 0 6 3 3 0 1 1 0-6z M17 13a3 3 0 1 1 0 6 3 3 0 1 1 0-6z',
  net: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18z M3 12h18 M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  remote: 'M10 2h4a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3z M12 6.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 1 1 0-5z M10 15h.01 M14 15h.01 M10 18h.01 M14 18h.01',
  people: 'M9 4.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7z M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5 M17 6.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 1 1 0-5.2z M17 14.5c2.4.2 4 1.8 4.5 4.5',
  bell: 'M6 17v-6a6 6 0 0 1 12 0v6l1.5 2h-15z M10 21h4',
  search: 'M11 4.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 1 1 0-13z M16 16l5 5',
  alarm: 'M4 20h16 M6 20v-6a6 6 0 0 1 12 0v6 M12 3v2 M4.5 6.5l1.4 1.4 M19.5 6.5l-1.4 1.4',
  thermo: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z',
  cover: 'M4 3h16 M5 3v15 M19 3v15 M5 7h14 M5 11h14 M5 15h14 M12 18v3', // Rollladen (24.12.)
  lock: 'M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v10H5z M12 15v2', // Türschloss (24.12.)
  say: 'M3 10v4h3l7 4V6L6 10H3z M16.5 9a4 4 0 0 1 0 6 M19 6.5a7.5 7.5 0 0 1 0 11', // Durchsage (Megafon, 23.11.)
  tpl: 'M5 3h10l4 4v14H5z M15 3v4h4 M8 12h8 M8 16h5', // Vorlagen für Home Assistant (24.11.)
  rules: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18z M12 7v5l3.5 2', // Regeln: Zeitpläne + Tasten (24.12.)
  pulse: 'M2.5 12h4l2.5-6 3.5 12 2.5-8 2 4h4.5', // Überwachung intern (14.12.)
  zigbee: 'M12 13a1.5 1.5 0 1 1 0 3 1.5 1.5 0 1 1 0-3z M8.5 11.5a5 5 0 0 1 7 0 M5.5 8.5a9 9 0 0 1 13 0 M12 16v5', // Funk-Gerät koppeln (23.12.)
  ha: 'M3 11.5 12 3l9 8.5 M5.5 9.5V21h13V9.5 M12 11a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2z M12 14.2V21 M12 18l-3-2.5 M12 16.5l3-2', // Home Assistant (21.12., Haus mit Knoten)
};
export type OrbIcon = keyof typeof ORB_ICON;

let seq = 0;
export function Orb({icon, size = 64, glow}: {icon: OrbIcon; size?: number; glow?: 'warn' | 'red'}) {
  const id = React.useMemo(() => `orb${++seq}`, []);
  const ring = glow === 'red' ? '#FF3B30' : glow === 'warn' ? '#FF9F43' : null;
  if (isGlas) {
    return <GlassTile icon={icon} size={size} ring={ring} />;
  }
  return (
    <View style={[{width: size, height: size, borderRadius: size / 2}, styles.shadow, ring && {borderWidth: 3, borderColor: ring, boxShadow: `0px 0px 14px ${ring}`}]}>
      <Svg width="100%" height="100%" viewBox="0 0 64 64">
        <Defs>
          <RadialGradient id={id + 'b'} cx="30%" cy="20%" r="85%">
            <Stop offset="0" stopColor={DARK ? '#9a9aa2' : '#9b6bff'} />
            <Stop offset="0.45" stopColor={DARK ? '#55555d' : '#2a6bff'} />
            <Stop offset="0.8" stopColor={DARK ? '#77777f' : '#ff4f7a'} />
            <Stop offset="1" stopColor={DARK ? '#3a3a40' : '#00b39b'} />
          </RadialGradient>
          <LinearGradient id={id + 's'} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#fff" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Circle cx={32} cy={32} r={30} fill={`url(#${id}b)`} />
        <Circle cx={32} cy={32} r={29.5} fill="none" stroke="#fff" strokeOpacity={0.45} />
        {/* Symbol: erst breit + blass (Leuchten), dann schmal */}
        <Path d={ORB_ICON[icon]} transform="translate(17 17) scale(1.25)" fill="none" stroke={LINE} strokeOpacity={0.25} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={ORB_ICON[icon]} transform="translate(17 17) scale(1.25)" fill="none" stroke={LINE} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        <Ellipse cx={32} cy={15} rx={19} ry={10} fill={`url(#${id}s)`} />
      </Svg>
    </View>
  );
}

// Kugel mit Beschriftung und kurzer Info darunter
// badge = kleine Zahl oben rechts (01.12., z. B. Updates bei Netzwerk), infoWarn = Info orange ohne leuchtende Kugel
export function OrbButton({icon, label, info, glow, size = 64, badge, infoWarn, onPress, onLongPress}: {
  icon: OrbIcon; label: string; info?: string; glow?: 'warn' | 'red'; size?: number; badge?: number; infoWarn?: boolean; onPress: () => void; onLongPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityLabel={label} style={({pressed}) => [styles.btn, pressed && {opacity: 0.6, transform: [{scale: 0.96}]}]}>
      <View>
        <Orb icon={icon} size={size} glow={glow} />
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {label}
      </Text>
      {info ? (
        <Text style={[styles.info, (glow === 'warn' || infoWarn) && styles.infoWarn, glow === 'red' && styles.infoRed]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {info}
        </Text>
      ) : null}
    </Pressable>
  );
}

// Optik Glas (14.12.): abgerundete Rauchglas-Kachel mit feiner Lichtkante und dünnem Linien-Symbol statt Kugel;
// kleine Knöpfe (Glocke, Lupe oben) bleiben rund
function GlassTile({icon, size, ring}: {icon: OrbIcon; size: number; ring: string | null}) {
  const r = size < 56 ? size / 2 : Math.round(size * 0.3);
  return (
    <View
      style={[
        styles.tile,
        {width: size, height: size, borderRadius: r},
        ring ? {borderColor: ring, boxShadow: `0px 0px 16px ${ring}, inset 0px 1px 0px rgba(255,255,255,0.22)`} : null,
      ]}>
      <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24">
        <Path d={ORB_ICON[icon]} fill="none" stroke="#E9EDFA" strokeOpacity={0.18} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={ORB_ICON[icon]} fill="none" stroke="#E9EDFA" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(185,200,255,0.24)',
    backgroundColor: 'transparent',
    backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.13) 0%, rgba(120,130,200,0.08) 45%, rgba(20,22,40,0.35) 100%)',
    boxShadow: 'inset 0px 1px 0px rgba(255,255,255,0.22), 0px 10px 22px rgba(0,0,0,0.45)',
  },
  shadow: {boxShadow: '0px 6px 14px rgba(0,0,0,0.4)'},
  btn: {width: '25%', alignItems: 'center', paddingHorizontal: 2},
  label: {color: colors.textPrimary, fontSize: 12.5, fontWeight: '800', marginTop: 7, textAlign: 'center'},
  info: {color: colors.textSecondary, fontSize: 11, marginTop: 1, textAlign: 'center'},
  infoWarn: {color: '#FF9F43', fontWeight: '800'},
  infoRed: {color: '#FF3B30', fontWeight: '800'},
  badge: {position: 'absolute', top: -3, right: -5, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  badgeText: {color: colors.onNeon, fontSize: 11, fontWeight: '900'},
});
