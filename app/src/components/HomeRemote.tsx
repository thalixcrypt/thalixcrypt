// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {createContext, useContext, useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, StyleSheet, Pressable, Modal, ScrollView, KeyboardAvoidingView} from 'react-native';
import Svg, {Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Rect as SvgRect, Stop} from 'react-native-svg';
import {t} from '../lib/i18n';
import {optik} from '../theme/colors';
import {canSend, MAX_CUSTOM, ONKYO_ALWAYS, RC_DEV_NAME, RC_KEY_NAME, type RcDev, type RcKey, type RcView} from '../home/haRemote';

// Zuhause – Fernbedienung (03.11., User-Entwurf docs/entwuerfe/zuhause-fernbedienung-4.png).
// Seite 1 nach der Zeichnung des Users, Seite 2 seltene Tasten + eigene Tasten. Tipp = senden, lange drücken = (neu) anlernen.

const RED = '#ff5a47';

// Gehäuse-Rahmen um Seite 1 in der Form wie die Harmony des Users (05.11., Entwurf A docs/entwuerfe/zuhause-fernbedienung-harmony.png): oben abgerundet,
// in der Mitte am breitesten, leicht tailliert, unten schmal und rund. Gezeichnet in Entwurfsmaßen (viewBox), auf die Seite gestreckt.
const OUT = 10; // Rahmen darf seitlich 10 pt über den Inhalt hinausragen (ScrollView ist dafür 10 pt breiter, styles.scrollWide)
const HARMONY = 'M201 132 C292 132 340 140 346 180 C352 236 377 280 376 330 C375 410 359 500 360 552 C361 596 371 620 370 660 C369 716 352 760 346 786 C338 826 272 838 201 838 C130 838 64 826 56 786 C50 760 33 716 32 660 C31 620 41 596 42 552 C43 500 27 410 26 330 C25 280 50 236 56 180 C62 140 110 132 201 132 Z';
const RemoteCase = ({w, h}: {w: number; h: number}) =>
  w && h ? (
    <Svg pointerEvents="none" width={w + OUT * 2} height={h} viewBox="24 130 354 712" preserveAspectRatio="none" style={{position: 'absolute', left: -OUT, top: 0}}>
      {GLAS ? (
        // Glas (16.12., Entwurf des Users docs/entwuerfe/zuhause-fernbedienung-glas2.jpg): Gehäuse als gefüllte Rauchglas-Fläche mit heller Kante
        <>
          <Defs>
            <LinearGradient id="rcCase" x1="0" y1="0" x2="0.3" y2="1">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={0.11} />
              <Stop offset="0.5" stopColor="#aab4ff" stopOpacity={0.05} />
              <Stop offset="1" stopColor="#ffffff" stopOpacity={0.08} />
            </LinearGradient>
          </Defs>
          <Path d={HARMONY} fill="url(#rcCase)" stroke="rgba(255,255,255,0.24)" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
        </>
      ) : (
        <>
          <Path d={HARMONY} fill="none" stroke="#000" strokeOpacity={0.14} strokeWidth={6} vectorEffect="non-scaling-stroke" translateY={3} />
          <Path d={HARMONY} fill="none" stroke={optik === 'dunkel' ? 'rgba(255,255,255,0.55)' : '#000'} strokeWidth={optik === 'dunkel' ? 1.5 : 2} vectorEffect="non-scaling-stroke" />
        </>
      )}
    </Svg>
  ) : null;

// Symbol oben rechts auf der Zuhause-Startseite (User 05.11., Entwurf docs/entwuerfe/zuhause-fernbedienung-symbol.png:
// „B aber in der bunten Glaskugel“) – Neon-Linie der Fernbedienung in einer bunten Glaskugel.
export const RemoteGlobe = ({size = 52}: {size?: number}) => {
  const GL = DARK ? '#F5F5F7' : '#BDFC4D'; // Linie: Dark weiß
  const line = (w: number, c: string, o = 1) => (
    <>
      <Rect x={23} y={12} width={18} height={40} rx={7} fill="none" stroke={c} strokeOpacity={o} strokeWidth={w} />
      <Circle cx={32} cy={32} r={5.5} fill="none" stroke={c} strokeOpacity={o} strokeWidth={w} />
    </>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <RadialGradient id="rgB" cx="30%" cy="20%" r="85%">
          <Stop offset="0" stopColor={DARK ? '#9a9aa2' : '#9b6bff'} />
          <Stop offset="0.45" stopColor={DARK ? '#55555d' : '#2a6bff'} />
          <Stop offset="0.8" stopColor={DARK ? '#77777f' : '#ff4f7a'} />
          <Stop offset="1" stopColor={DARK ? '#3a3a40' : '#00b39b'} />
        </RadialGradient>
        <LinearGradient id="rgS" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <Stop offset="1" stopColor="#fff" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Circle cx={32} cy={32} r={30} fill="url(#rgB)" />
      <Circle cx={32} cy={32} r={29.5} fill="none" stroke="#fff" strokeOpacity={0.45} />
      <Rect x={23} y={12} width={18} height={40} rx={7} fill="#0b0b0f" fillOpacity={0.35} />
      {line(6, GL, 0.25)}
      {line(2.4, GL)}
      <Path d="M32 17.5v3.5M29.2 19.2a3.6 3.6 0 1 0 5.6 0" fill="none" stroke={GL} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={32} cy={32} r={1.6} fill={GL} />
      <Path d="M28 42.5h1M31.5 42.5h1M35 42.5h1M28 46.5h1M31.5 46.5h1M35 46.5h1" stroke={GL} strokeWidth={2.4} strokeLinecap="round" />
      <Ellipse cx={32} cy={15} rx={19} ry={10} fill="url(#rgS)" />
    </Svg>
  );
};
// Größen (User 03.11.: „zu gequetscht“ → größer, mehr Abstand, Fläche oben nutzen)
const KEY = 56; // Harmony-Form (05.11.): Tasten etwas kleiner, damit alles ins Gehäuse passt
const PAD = 176; // 05.11.: Kreis größer (User) // Ring, OK und Wippen kleiner (User 03.11., Entwurf zuhause-fernbedienung-3d.png „so passt es“)
const OK = 70;
// Platz, den Seite 1 mindestens braucht (iPhone 18 Pro: etwa 362 × 686) – darunter wird verkleinert
const FIT_W = 356;
const FIT_H = 680;
// Optik B „Glas“ (User 03.11., Entwurf docs/entwuerfe/zuhause-fernbedienung-optik.png): immer dunkel, mattes Glas auf farbigem Grund
// 05.11. (User): Fernbedienung folgt der Optik – Neon bunt, Dark schwarz/weiß/grau, Pure hell mit Neon-Akzent
const DARK = optik === 'dunkel' || optik === 'glas'; // Glas (14.12.): Tasten weiß wie Dark
const GLAS = optik === 'glas';
const PURE = optik === 'hell';
const G = PURE
  ? {bg: '#E9EBEF', glass: 'rgba(255,255,255,0.7)', line: 'rgba(0,0,0,0.14)', hi: 'rgba(255,255,255,0.9)', text: '#141418', sub: 'rgba(0,0,0,0.55)', neon: '#5E8C00', onNeon: '#0b0b0f', power: '#e5402f'}
  : {bg: GLAS ? '#090b14' : '#0b0b0f', glass: 'rgba(255,255,255,0.10)', line: 'rgba(255,255,255,0.18)', hi: 'rgba(255,255,255,0.34)', text: '#ffffff', sub: 'rgba(255,255,255,0.62)', neon: DARK ? '#F5F5F7' : '#BDFC4D', onNeon: '#0b0b0f', power: '#e5402f'};
// Optik „Neon-Glas“ (User 05.11., Entwurf B in docs/entwuerfe/zuhause-fernbedienung-glas.png): Tasten wie iPhone-Glas –
// durchscheinend, helle Lichtkante, oben ein Glanz (Shine); buntes Licht dahinter. Gedrückt sinkt die Taste ein.
const D3 = PURE
  ? {
      backgroundColor: 'transparent',
      backgroundImage: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.72) 55%, rgba(255,255,255,0.55) 100%)',
      borderColor: 'rgba(0,0,0,0.08)',
      borderTopColor: 'rgba(255,255,255,0.95)',
      boxShadow: 'inset 0px 1.5px 1px rgba(255,255,255,0.9), 0px 8px 18px rgba(0,0,0,0.13)',
    }
  : {
      backgroundColor: 'transparent',
      backgroundImage: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.08) 55%, rgba(255,255,255,0.04) 100%)',
      borderColor: 'rgba(255,255,255,0.18)',
      borderTopColor: 'rgba(255,255,255,0.42)',
      boxShadow: 'inset 0px 1.5px 1px rgba(255,255,255,0.55), inset 0px -1px 1px rgba(255,255,255,0.18), 0px 10px 24px rgba(0,0,0,0.3)',
    };
// leuchtende Taste (OK, gewähltes Gerät): Neon/Pure grün, Dark weiß
const NEON3D = DARK
  ? {
      backgroundImage: 'radial-gradient(ellipse at 30% 15%, rgba(255,255,255,0.98) 0%, rgba(235,235,240,0.94) 55%, rgba(190,190,198,0.94) 100%)',
      borderColor: 'rgba(255,255,255,0.6)',
      borderTopColor: 'rgba(255,255,255,0.9)',
      boxShadow: 'inset 0px 1.5px 1px rgba(255,255,255,0.9), 0px 0px 18px rgba(255,255,255,0.35), 0px 10px 22px rgba(0,0,0,0.3)',
    }
  : {
      backgroundImage: 'radial-gradient(ellipse at 30% 15%, rgba(230,255,170,0.97) 0%, rgba(189,252,77,0.9) 55%, rgba(130,200,30,0.9) 100%)',
      borderColor: 'rgba(255,255,255,0.55)',
      borderTopColor: 'rgba(255,255,255,0.8)',
      boxShadow: 'inset 0px 1.5px 1px rgba(255,255,255,0.9), 0px 0px 22px rgba(189,252,77,0.6), 0px 10px 22px rgba(0,0,0,0.3)',
    };
// Glanz oben auf jeder Glas-Taste (wie eine Glasperle)
const Shine = ({flat}: {flat?: boolean}) => <View pointerEvents="none" style={[styles.shine, flat && styles.shineFlat]} />;
// Hintergrund: vier farbige Lichtflecken (lila, türkis, pink, blau) auf fast Schwarz
// (Dark: graue Lichtflecken, Pure: zarte helle Farbflecken)
const BLOBS: [string, number, number, number][] = GLAS
  ? [['#27365f', 8, 10, 60], ['#4a1f2b', 96, 40, 50], ['#262158', 10, 78, 55], ['#141d36', 90, 98, 45]]
  : optik === 'dunkel'
  ? [['#6c6c76', 12, 12, 55], ['#4a4a52', 92, 38, 55], ['#5c5c64', 15, 76, 55], ['#3a3a42', 88, 96, 50]]
  : PURE
    ? [['#c9b6ff', 12, 12, 55], ['#a6eadf', 92, 38, 55], ['#ffc2d1', 15, 76, 55], ['#b7cdff', 88, 96, 50]]
    : [['#7a3cff', 12, 12, 55], ['#00b39b', 92, 38, 55], ['#ff4f7a', 15, 76, 55], ['#2a6bff', 88, 96, 50]];
const GlassBg = () => (
  <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
    <Defs>
      {BLOBS.map(([c, x, y, r], i) => (
        <RadialGradient key={i} id={'b' + i} cx={x} cy={y} r={r} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={c} stopOpacity="0.85" />
          <Stop offset="1" stopColor={c} stopOpacity="0" />
        </RadialGradient>
      ))}
    </Defs>
    <SvgRect x="0" y="0" width="100" height="100" fill={G.bg} />
    {BLOBS.map((_, i) => (
      <SvgRect key={i} x="0" y="0" width="100" height="100" fill={`url(#b${i})`} />
    ))}
  </Svg>
);
// SAT: diese eigenen Tasten stehen auf Seite 1 neben Stop (06.11.) und deshalb nicht noch einmal auf Seite 2
const SAT_P1 = [/tv\s*weitere/i, /aufn|^rec/i];
type Learn = {d: RcDev; k: string; n?: string; at: number; phase: 'ask' | 'wait' | 'ok' | 'fail'; again?: boolean};
let lastDev: RcDev | null = null; // zuletzt gewähltes Gerät (solange die App läuft)

const ic = (d: string, fill = false) => (
  <Svg width={24} height={24} viewBox="0 0 24 24" fill={fill ? G.text : 'none'} stroke={fill ? 'none' : G.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
    <Path d={d} />
  </Svg>
);
const ICON: Partial<Record<string, React.ReactNode>> = {
  mute: ic('M4 9h4l5-4v14l-5-4H4z M17 9l4 6 M21 9l-4 6'),
  back: ic('M9 14 4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3'),
  home: ic('M3 11 12 4l9 7 M5 10v10h14V10'),
  menu: ic('M4 7h16 M4 12h16 M4 17h16'),
  source: ic('M3 5h18v11H3z M8 20h8 M12 16v4 M10 8l3 2.5-3 2.5'),
  rew: ic('M11 6v12l-8-6zM20 6v12l-8-6z', true),
  pause: ic('M7 5h4v14H7zM14 5h4v14h-4z', true),
  play: ic('M8 5v14l11-7z', true),
  stop: ic('M6 6h12v12H6z', true),
  ff: ic('M4 6v12l8-6zM13 6v12l8-6z', true),
};

// Glas (16.12.): innere Scheibe im Kreis mit feinen Ringen und vier Diagonalen wie im Entwurf des Users
function PadDisc({P, O}: {P: number; O: number}) {
  const c = P / 2;
  const R = P * 0.41;
  const a = O / 2 + 6;
  const d = (k: number) => k * Math.SQRT1_2;
  return (
    <Svg pointerEvents="none" width={P} height={P} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="pdF" cx="40%" cy="30%" r="75%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.2} />
          <Stop offset="1" stopColor="#ffffff" stopOpacity={0.06} />
        </RadialGradient>
      </Defs>
      <Circle cx={c} cy={c} r={R} fill="url(#pdF)" stroke="rgba(255,255,255,0.28)" strokeWidth={1} />
      {[0.55, 0.68, 0.81].map(q => (
        <Circle key={q} cx={c} cy={c} r={R * q + a * (1 - q)} fill="none" stroke="#ffffff" strokeOpacity={0.06} strokeWidth={1} />
      ))}
      {[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => (
        <Path key={`${x}${y}`} d={`M${c + x * d(a)} ${c + y * d(a)} L${c + x * d(R)} ${c + y * d(R)}`} stroke="#ffffff" strokeOpacity={0.16} strokeWidth={1} />
      ))}
    </Svg>
  );
}

// Tasten als feste Bausteine außerhalb von RemoteSheet (23.12.): vorher wurden sie bei jeder Aktualisierung neu angelegt –
// kam während des Drückens ein neuer Stand, ging der Tipp verloren. Was sie brauchen, kommt über RcCtx.
type RcApi = {press: (k: string) => void; hold: (k: string) => void; ready: (k: string) => boolean; label: (k: string) => string; z: (n: number) => number};
const RcCtx = createContext<RcApi>({press: () => {}, hold: () => {}, ready: () => false, label: k => k, z: n => n});

// eine runde Taste; hitSlop: auch knapp daneben zählt (User 23.12.: immer die ganze Fläche)
function K({k, size, label, children, style}: {k: string; size?: number; label?: string; children?: React.ReactNode; style?: object}) {
  const rc = useContext(RcCtx);
  const sz = size ?? rc.z(KEY);
  return (
    <Pressable
      onPress={() => rc.press(k)}
      onLongPress={() => rc.hold(k)}
      delayLongPress={600}
      hitSlop={rc.z(14)}
      accessibilityLabel={rc.label(k)}
      style={({pressed}) => [styles.key, {width: sz, height: sz, borderRadius: sz / 2}, !rc.ready(k) && styles.unready, pressed && styles.keyDown, style]}>
      <Shine />
      {children ?? <Text style={styles.keyText}>{label ?? rc.label(k)}</Text>}
    </Pressable>
  );
}
function Rect4({k, label, color, third}: {k: string; label?: string; color?: string; third?: boolean}) {
  const rc = useContext(RcCtx);
  return (
    <Pressable onPress={() => rc.press(k)} onLongPress={() => rc.hold(k)} delayLongPress={600} hitSlop={4} accessibilityLabel={rc.label(k)}
      style={({pressed}) => [styles.rect, third && styles.third, color ? [styles.color, {backgroundColor: color}] : null, !rc.ready(k) && styles.unready, pressed && styles.keyDown]}>
      <Shine flat />
      {label !== undefined ? <Text style={[styles.rectText, third && styles.numText]} numberOfLines={1}>{label}</Text> : null}
    </Pressable>
  );
}
function MedK({k, style, children}: {k: string; style: object | object[]; children?: React.ReactNode}) {
  const rc = useContext(RcCtx);
  return (
    <Pressable onPress={() => rc.press(k)} onLongPress={() => rc.hold(k)} delayLongPress={600} hitSlop={rc.z(8)} accessibilityLabel={rc.label(k)}
      style={({pressed}) => [styles.key, style, !rc.ready(k) && styles.unready, pressed && styles.keyDown]}>
      <Shine flat />
      {children ?? ICON[k]}
    </Pressable>
  );
}
// längliche Glas-Taste wie bei der Harmony (Seite 2); Farbtasten = dunkles Glas mit leuchtendem Farbstrich (User 05.11., Entwurf B)
function Pill({k, label, color}: {k: string; label?: string; color?: string}) {
  const rc = useContext(RcCtx);
  return (
    <Pressable onPress={() => rc.press(k)} onLongPress={() => rc.hold(k)} delayLongPress={600} hitSlop={4} accessibilityLabel={rc.label(k)}
      style={({pressed}) => [styles.key, color ? styles.pillColor : styles.pill, !rc.ready(k) && styles.unready, pressed && styles.keyDown]}>
      <Shine flat />
      {color ? <View style={[styles.stripe, {backgroundColor: color, boxShadow: `0px 0px 8px ${color}`}]} /> : <Text style={styles.pillText} numberOfLines={1}>{label}</Text>}
    </Pressable>
  );
}
// Taste mit zwei Hälften (oben/unten) als EINE Fläche: welche Hälfte, ergibt sich aus der Tipp-Stelle (User 23.12.: immer die ganze Fläche)
function Split({keys, h, style, children}: {keys: [string, string]; h: number; style: object | object[]; children: (sel: string | null) => React.ReactNode}) {
  const rc = useContext(RcCtx);
  const [sel, setSel] = useState<string | null>(null);
  const ref = useRef<string | null>(null);
  return (
    <Pressable
      style={style}
      onPressIn={e => {
        ref.current = keys[e.nativeEvent.locationY < h / 2 ? 0 : 1];
        setSel(ref.current);
      }}
      onPressOut={() => setSel(null)}
      onPress={() => ref.current && rc.press(ref.current)}
      onLongPress={() => ref.current && rc.hold(ref.current)}
      delayLongPress={600}
      accessibilityLabel={keys.map(rc.label).join(' / ')}>
      <View pointerEvents="none" style={styles.fill}>
        {children(sel)}
      </View>
    </Pressable>
  );
}
function Rocker({up, down, label}: {up: string; down: string; label: string}) {
  const rc = useContext(RcCtx);
  const {z} = rc;
  return (
    <Split keys={[up, down]} h={z(132)} style={[styles.rocker, {width: z(46), height: z(132), borderRadius: z(23)}]}>
      {sel => (
        <>
          <Shine flat />
          {[up, down].map((k, i) => (
            <View key={k} style={[styles.rockHalf, !rc.ready(k) && styles.unready, sel === k && styles.rockDown]}>
              <Text style={styles.rockSign}>{i ? '−' : '+'}</Text>
            </View>
          ))}
          <Text style={[styles.rockLabel, {top: z(59)}]}>{label}</Text>
        </>
      )}
    </Split>
  );
}
function PlayPause() {
  const rc = useContext(RcCtx);
  const {z} = rc;
  return (
    <Split keys={['play', 'pause']} h={z(96)} style={[styles.key, styles.medMid, {width: z(56), height: z(96), borderRadius: z(18)}]}>
      {sel => (
        <>
          <Shine flat />
          {(['play', 'pause'] as const).map(k => (
            <View key={k} style={[styles.medHalf, !rc.ready(k) && styles.unready, sel === k && styles.rockDown]}>
              {ICON[k]}
            </View>
          ))}
          <View style={styles.medLine} />
        </>
      )}
    </Split>
  );
}

export function RemoteSheet({view, open, bottom, onClose, onKey, onLearn, onDel, onAsk}: {
  view: RcView; open: boolean; bottom: number; onClose: () => void;
  onKey: (d: RcDev, k: string) => void; onLearn: (d: RcDev, k: string, n?: string) => void; onDel: (d: RcDev, k: string) => void; onAsk: () => void;
}) {
  const first = (['sat', 'tv', 'onkyo'] as RcDev[]).find(d => view.devs[d]) ?? 'tv';
  const [dev, setDevState] = useState<RcDev>(lastDev && view.devs[lastDev] ? lastDev : first);
  const [page, setPage] = useState(0);
  const [caseS, setCaseS] = useState({w: 0, h: 0});
  // Kleine Bildschirme (Redmi 9A, 05.11.): Tasten von Seite 1 kleiner rechnen, damit alles ins Gehäuse passt
  // (Verkleinern per transform zeichnete Android dort gar nicht). vp = sichtbarer Bereich der Seite.
  const [vp, setVp] = useState({w: 0, h: 0});
  const f = vp.w > 0 && vp.h > 0 ? Math.max(0.6, Math.min(1, (vp.w - OUT * 2) / FIT_W, vp.h / FIT_H)) : 1;
  const z = (n: number) => Math.round(n * f);
  const P = z(PAD);
  const [padDir, setPadDir] = useState<string | null>(null);
  const padDirRef = useRef<string | null>(null);
  const O = z(OK);
  const [num, setNum] = useState(false);
  const [learn, setLearn] = useState<Learn | null>(null);
  const [name, setName] = useState<string | null>(null); // eigene Taste: Name eingeben
  const [note, setNote] = useState('');
  // eigene Taste entfernen (06.11.): sofort ausblenden; steht sie in der nächsten Antwort noch drin, nochmal schicken (Nachhol-Weg, max. 3×)
  const [dels, setDels] = useState<{d: RcDev; k: string; n: number}[]>([]);
  const [, tick] = useState(0);
  const askRef = useRef(onAsk);
  askRef.current = onAsk;
  const setDev = (d: RcDev) => {
    lastDev = d;
    setDevState(d);
  };
  const say = (s: string) => setNote(s);
  useEffect(() => {
    if (!note) {
      return;
    }
    const x = setTimeout(() => setNote(''), 3500);
    return () => clearTimeout(x);
  }, [note]);
  useEffect(() => {
    if (!open) {
      setLearn(null);
      setName(null);
      setNum(false);
      setPage(0);
    }
  }, [open]);
  // Antwort aufs Anlernen: kommt mit dem nächsten Stand (res); bleibt sie aus, einmal nachfragen (Nachhol-Weg), dann aufgeben
  const res = view.res;
  useEffect(() => {
    if (learn?.phase === 'wait' && res && res.at > learn.at && res.d === learn.d && res.k === learn.k) {
      setLearn({...learn, phase: res.ok ? 'ok' : 'fail'});
    }
  }, [res, learn]);
  useEffect(() => {
    if (learn?.phase !== 'wait') {
      return;
    }
    const iv = setInterval(() => tick(x => x + 1), 1000);
    const again = setTimeout(() => askRef.current(), 45e3);
    const giveUp = setTimeout(() => setLearn(l => (l && l.phase === 'wait' ? {...l, phase: 'fail'} : l)), 60e3);
    return () => {
      clearInterval(iv);
      clearTimeout(again);
      clearTimeout(giveUp);
    };
  }, [learn?.phase, learn?.at]);

  useEffect(() => {
    setDels(list => {
      const left = list.filter(x => (view.x[x.d] ?? []).some(c => c.k === x.k));
      left.filter(x => x.n < 3).forEach(x => onDel(x.d, x.k));
      return left.map(x => ({...x, n: x.n + 1})).filter(x => x.n <= 3);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  const delKey = (d: RcDev, k: string) => {
    setDels(list => [...list.filter(x => x.d !== d || x.k !== k), {d, k, n: 0}]);
    onDel(d, k);
    setLearn(null);
  };
  const custom = (view.x[dev] ?? []).filter(c => !dels.some(x => x.d === dev && x.k === c.k));
  const keyName = (k: string, d = dev) => (view.x[d] ?? []).find(c => c.k === k)?.n ?? (RC_KEY_NAME[k as RcKey] ? t(RC_KEY_NAME[k as RcKey]) : k);
  const target = (k: string): RcDev => (ONKYO_ALWAYS.includes(k) && view.devs.onkyo ? 'onkyo' : dev);
  const press = (k: string) => {
    const d = target(k);
    if (!view.devs[d]) {
      return say(d === 'firetv' ? t('Fire TV kommt im nächsten Schritt.') : t('Dieses Gerät kennt Home Assistant noch nicht.'));
    }
    if (canSend(view, d, k)) {
      return onKey(d, k);
    }
    if (!view.bl) {
      return say(t('Diese Taste geht bei diesem Gerät nicht.'));
    }
    setLearn({d, k, at: Date.now(), phase: 'ask'});
  };
  const hold = (k: string) => {
    const d = target(k);
    if (!view.devs[d]) {
      return press(k);
    }
    if (!view.bl) {
      return say(t('Zum Anlernen braucht es den BroadLink.'));
    }
    setLearn({d, k, at: Date.now(), phase: 'ask', again: true});
  };
  const startLearn = (l: Learn) => {
    const at = Date.now();
    setLearn({...l, at, phase: 'wait'});
    onLearn(l.d, l.k, l.n);
  };
  const addCustom = () => {
    const used = new Set(custom.map(c => c.k));
    const k = Array.from({length: MAX_CUSTOM}, (_, i) => `x${i + 1}`).find(x => !used.has(x));
    if (!k) {
      return say(t('Mehr eigene Tasten gehen nicht.'));
    }
    if (!view.bl) {
      return say(t('Zum Anlernen braucht es den BroadLink.'));
    }
    setName('');
  };
  const ready = (k: string) => canSend(view, target(k), k);

  // Pfeile nur Anzeige; getippt wird auf die ganze Scheibe, die Richtung ergibt sich aus der Lage zur Mitte
  // (User 23.12.: man musste den Pfeil genau treffen)
  const Arrow = ({k, style, sym}: {k: string; style: object; sym: string}) => (
    <View pointerEvents="none" style={[styles.arrow, style, !ready(k) && styles.unready, padDir === k && styles.keyDown]}>
      {GLAS ? (
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={G.text} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          <Path d={{'▲': 'M6 15l6-6 6 6', '▼': 'M6 9l6 6 6-6', '◀': 'M15 6l-6 6 6 6', '▶': 'M9 6l6 6-6 6'}[sym] ?? ''} />
        </Svg>
      ) : (
        <Text style={styles.arrowText}>{sym}</Text>
      )}
    </View>
  );
  const dirAt = (x: number, y: number) => {
    const dx = x - P / 2;
    const dy = y - P / 2;
    if (Math.hypot(dx, dy) > P / 2 + 6) {
      return null; // Ecke außerhalb des Kreises
    }
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  };

  const devName = (d: RcDev) => (d === 'tv' ? 'TV' : d === 'sat' ? 'SAT' : t(RC_DEV_NAME[d]));
  // eigene Taste (nach Name gesucht) als kleine Pille auf Seite 1; fehlt sie, bleibt der Platz leer, damit Stop mittig bleibt
  const satX = (re: RegExp, label: string, rec?: boolean) => {
    const c = custom.find(x => re.test(x.n));
    const st = {width: z(62), height: z(30), borderRadius: z(15), marginTop: 6};
    if (!c) {
      return <View style={st} />;
    }
    return (
      <MedK k={c.k} style={[styles.satX, st]}>
        {rec ? <View style={styles.recDot} /> : null}
        <Text style={styles.satXText} numberOfLines={1}>{label}</Text>
      </MedK>
    );
  };
  // Seite 1 in der Form der Harmony des Users (05.11., Entwurf A docs/entwuerfe/zuhause-fernbedienung-harmony.png)
  const page1 = (
    <View style={[styles.page1, {paddingTop: z(14)}]} onLayout={e => setCaseS({w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height})}>
      <RemoteCase w={caseS.w} h={caseS.h} />
      <View style={styles.powerRow}>
        <K k="power" size={z(60)} style={DARK ? undefined : styles.power}>
          <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke={DARK ? RED : '#ffffff'} strokeWidth={2.4} strokeLinecap="round">
            <Path d="M12 3v8 M6.3 6.8a8 8 0 1 0 11.4 0" />
          </Svg>
        </K>
        <K k="mute" size={z(44)}>{ICON.mute}</K>
      </View>
      <View style={[styles.devGrid, {width: z(232), gap: z(10)}]}>
        {(['tv', 'onkyo', 'sat', 'firetv'] as RcDev[]).map(d => (
          <Pressable key={d} hitSlop={z(5)} onPress={() => (view.devs[d] ? setDev(d) : say(d === 'firetv' ? t('Fire TV kommt im nächsten Schritt.') : t('Dieses Gerät kennt Home Assistant noch nicht.')))}
            style={[styles.key, styles.dev, {width: z(110), height: z(36), borderRadius: z(18)}, dev === d && styles.devOn, !view.devs[d] && styles.unready]}>
            <Shine flat />
            <Text style={[styles.devText, dev === d && {color: G.onNeon}]} numberOfLines={1}>{devName(d)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.row, {gap: z(32)}]}>
        <K k="back">{ICON.back}<Text style={styles.small}>{t('Zurück')}</Text></K>
        {/* Onkyo: an diesen Stellen Eingang CBL (SAT-Receiver) und TV (User 03.11.) */}
        {dev === 'onkyo' ? <K k="in_cbl" label="CBL" /> : <K k="home">{ICON.home}<Text style={styles.small}>Home</Text></K>}
        {dev === 'onkyo' ? <K k="in_tv" label="TV" /> : <K k="input"><Text style={styles.cblText} numberOfLines={1}>CBL/TV</Text></K>}
      </View>
      <View style={[styles.padArea, {gap: z(30), marginVertical: z(14)}]}>
        <Rocker up="volup" down="voldn" label={t('LAUT')} />
        <View style={[styles.pad, {width: P, height: P, borderRadius: P / 2}]}>
          {GLAS ? <PadDisc P={P} O={O} /> : <Shine />}
          <Arrow k="up" sym="▲" style={{top: 4, left: (P - 40) / 2}} />
          <Arrow k="down" sym="▼" style={{bottom: 4, left: (P - 40) / 2}} />
          <Arrow k="left" sym="◀" style={{left: 4, top: (P - 40) / 2}} />
          <Arrow k="right" sym="▶" style={{right: 4, top: (P - 40) / 2}} />
          <Pressable
            style={StyleSheet.absoluteFill}
            onPressIn={e => {
              padDirRef.current = dirAt(e.nativeEvent.locationX, e.nativeEvent.locationY);
              setPadDir(padDirRef.current);
            }}
            onPressOut={() => setPadDir(null)}
            onPress={() => padDirRef.current && press(padDirRef.current)}
            onLongPress={() => padDirRef.current && hold(padDirRef.current)}
            delayLongPress={600}
            accessibilityLabel={t('Pfeiltasten')}
          />
          <Pressable onPress={() => press('ok')} onLongPress={() => hold('ok')} delayLongPress={600} accessibilityLabel="OK"
            style={({pressed}) => [styles.ok, {left: (P - O) / 2 - 1, top: (P - O) / 2 - 1, width: O, height: O, borderRadius: O / 2}, !ready('ok') && {opacity: 0.55}, pressed && styles.keyDown]}>
            <Shine />
            <Text style={styles.okText}>OK</Text>
          </Pressable>
        </View>
        <Rocker up="chup" down="chdn" label={t('PROG')} />
      </View>
      <View style={[styles.row, {gap: z(32)}]}>
        {/* Fernseher: an dieser Stelle „Source“ statt „Menü“ (User 03.11.) */}
        {dev === 'tv' ? (
          <K k="source">{ICON.source}<Text style={styles.small}>{'Source'}</Text></K>
        ) : (
          <K k="menu">{ICON.menu}<Text style={styles.small}>{t('Menü')}</Text></K>
        )}
        <Pressable onPress={() => setNum(true)} style={({pressed}) => [styles.key, {width: z(KEY), height: z(KEY), borderRadius: z(KEY) / 2}, pressed && styles.keyDown]}>
          <Shine />
          <Text style={[styles.keyText, {fontSize: 17}]}>123</Text>
        </Pressable>
        <Pressable onPress={() => say(t('Text eingeben geht, sobald der Fire TV eingebunden ist.'))} style={({pressed}) => [styles.key, {width: z(KEY), height: z(KEY), borderRadius: z(KEY) / 2}, styles.unready, pressed && styles.keyDown]}>
          <Shine />
          <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={G.text} strokeWidth={2} strokeLinecap="round">
            <Rect x={2.5} y={6} width={19} height={12} rx={2} />
            <Path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M8 14h8" />
          </Svg>
          <Text style={styles.small}>ABC</Text>
        </Pressable>
      </View>
      {/* Abspieltasten wie bei der Harmony: Mitte hoch (Abspielen/Pause), links/rechts Spulen, darunter Stop */}
      <View style={[styles.medArea, {gap: z(18)}]}>
        <MedK k="rew" style={[styles.medSide, {width: z(62), height: z(38), borderRadius: z(19)}]} />
        <PlayPause />
        <MedK k="ff" style={[styles.medSide, {width: z(62), height: z(38), borderRadius: z(19)}]} />
      </View>
      {/* SAT: eigene Tasten „tv weitere“ (heißt hier TV2) und „Aufnahme“ links/rechts neben Stop (User 06.11., Entwurf A docs/entwuerfe/sat-tasten.png) */}
      <View style={[styles.medArea, {gap: z(18)}]}>
        {dev === 'sat' ? satX(SAT_P1[0], 'TV2') : null}
        <MedK k="stop" style={[styles.medStop, {width: z(58), height: z(30), borderRadius: z(15)}]} />
        {dev === 'sat' ? satX(SAT_P1[1], 'REC', true) : null}
      </View>
    </View>
  );

  // Seite 2 im selben Harmony-Gehäuse (05.11., Entwurf B docs/entwuerfe/zuhause-fernbedienung-seite2.png)
  const page2 = (
    <View style={[styles.page1, styles.page2]} onLayout={e => setCaseS({w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height})}>
      <RemoteCase w={caseS.w} h={caseS.h} />
      <Text style={styles.lab}>{t('PROGRAMM')}</Text>
      <View style={styles.pillGrid}>
        <Pill k="epg" label="EPG" />
        <Pill k="info" label="Info" />
        <Pill k="text" label={t('Text')} />
        <Pill k="exit" label="Exit" />
      </View>
      <Text style={styles.lab}>{t('FARBTASTEN')}</Text>
      <View style={styles.colorRow}>
        <Pill k="red" color="#ff4b3e" />
        <Pill k="green" color="#3fd65a" />
        <Pill k="yellow" color="#ffd23a" />
        <Pill k="blue" color="#3d7dff" />
      </View>
      <Text style={styles.lab}>{t('WEITERE')}</Text>
      <View style={styles.pillGrid}>
        <Pill k="list" label={t('Liste')} />
        <Pill k="source" label={t('Quelle')} />
      </View>
      <Text style={styles.lab}>{t('EIGENE TASTEN')}</Text>
      <View style={styles.pillGrid}>
        {custom.filter(c => !(dev === 'sat' && SAT_P1.some(re => re.test(c.n)))).map(c => (
          <Pill key={c.k} k={c.k} label={c.n} />
        ))}
      </View>
      {custom.length < MAX_CUSTOM ? (
        <Pressable onPress={addCustom} style={({pressed}) => [styles.addPill, pressed && styles.keyDown]}>
          <Text style={styles.addText}>{t('+ eigene Taste')}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const back = () => (learn || name !== null || num ? (setLearn(null), setName(null), setNum(false)) : onClose());
  const remain = learn?.phase === 'wait' ? Math.max(0, 30 - Math.floor((Date.now() - learn.at) / 1000)) : 0;
  const overlay = learn ? (
    <View style={styles.learn}>
      <Text style={styles.learnIcon}>📡</Text>
      {learn.phase === 'ask' ? (
        <>
          <Text style={styles.learnTitle}>{learn.again ? t('„{key}“ neu anlernen?', {key: keyName(learn.k, learn.d)}) : t('„{key}“ ist noch nicht angelernt', {key: keyName(learn.k, learn.d)})}</Text>
          <Text style={styles.learnText}>
            {t('Für {dev}: Du hältst gleich die Original-Fernbedienung auf den BroadLink und drückst einmal diese Taste.', {dev: t(RC_DEV_NAME[learn.d])})}
          </Text>
          <Pressable style={[styles.btn, styles.btnOn]} onPress={() => startLearn(learn)}>
            <Text style={[styles.btnText, {color: G.onNeon}]}>{t('Jetzt anlernen')}</Text>
          </Pressable>
          {learn.again && /^x[1-8]$/.test(learn.k) ? (
            <Pressable style={styles.btn} onPress={() => delKey(learn.d, learn.k)}>
              <Text style={[styles.btnText, {color: RED}]}>{t('Taste entfernen')}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.btn} onPress={() => setLearn(null)}>
            <Text style={styles.btnText}>{t('Abbrechen')}</Text>
          </Pressable>
        </>
      ) : learn.phase === 'wait' ? (
        <>
          <Text style={styles.learnTitle}>{t('Jetzt die Taste drücken')}</Text>
          <Text style={styles.learnText}>
            {t('Halte die Original-Fernbedienung vom {dev} auf den BroadLink und drücke einmal „{key}“.', {dev: t(RC_DEV_NAME[learn.d]), key: keyName(learn.k, learn.d)})}
          </Text>
          <View style={styles.bar}>
            <View style={[styles.barFill, {width: `${(remain / 30) * 100}%`}]} />
          </View>
          <Text style={styles.count}>{remain > 0 ? t('noch {n} Sekunden', {n: remain}) : t('Warte auf Antwort …')}</Text>
          <Pressable style={styles.btn} onPress={() => setLearn(null)}>
            <Text style={styles.btnText}>{t('Abbrechen')}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={[styles.learnTitle, {color: learn.phase === 'ok' ? '#7fe0a0' : RED}]}>
            {learn.phase === 'ok' ? t('„{key}“ gelernt', {key: keyName(learn.k, learn.d)}) : t('Hat nicht geklappt')}
          </Text>
          <Text style={styles.learnText}>
            {learn.phase === 'ok' ? t('Probier die Taste gleich aus. Wenn sie nicht stimmt: lange drücken und neu anlernen.') : t('Es kam kein Signal an. Halte die Fernbedienung näher an den BroadLink und versuch es noch einmal.')}
          </Text>
          {learn.phase === 'fail' ? (
            <Pressable style={[styles.btn, styles.btnOn]} onPress={() => startLearn(learn)}>
              <Text style={[styles.btnText, {color: G.onNeon}]}>{t('Nochmal')}</Text>
            </Pressable>
          ) : null}
          <Pressable style={styles.btn} onPress={() => setLearn(null)}>
            <Text style={styles.btnText}>{t('Fertig')}</Text>
          </Pressable>
        </>
      )}
    </View>
  ) : name !== null ? (
    <View style={styles.learn}>
      <Text style={styles.learnTitle}>{t('Eigene Taste für {dev}', {dev: t(RC_DEV_NAME[dev])})}</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={t('Name, z. B. Radio')} placeholderTextColor={G.sub} maxLength={20} autoFocus />
      <Pressable
        style={[styles.btn, styles.btnOn, !name.trim() && {opacity: 0.4}]}
        disabled={!name.trim()}
        onPress={() => {
          const used = new Set(custom.map(c => c.k));
          const k = Array.from({length: MAX_CUSTOM}, (_, i) => `x${i + 1}`).find(x => !used.has(x)) as string;
          setName(null);
          startLearn({d: dev, k, n: name.trim(), at: Date.now(), phase: 'ask'});
        }}>
        <Text style={[styles.btnText, {color: G.onNeon}]}>{t('Weiter zum Anlernen')}</Text>
      </Pressable>
      <Pressable style={styles.btn} onPress={() => setName(null)}>
        <Text style={styles.btnText}>{t('Abbrechen')}</Text>
      </Pressable>
    </View>
  ) : num ? (
    <View style={styles.learn}>
      <Text style={styles.learnTitle}>{t('Zahlen · {dev}', {dev: t(RC_DEV_NAME[dev])})}</Text>
      <View style={styles.numGrid}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((k, i) =>
          k ? <Rect4 key={k} k={k} label={k} third /> : <View key={'e' + i} style={[styles.rect, styles.third, {opacity: 0}]} />,
        )}
        <Pressable onPress={() => setNum(false)} style={({pressed}) => [styles.rect, styles.third, pressed && styles.keyDown]}>
          <Text style={[styles.rectText, {color: G.neon}]}>{t('Fertig')}</Text>
        </Pressable>
      </View>
    </View>
  ) : null;

  const rc: RcApi = {press, hold, ready, label: k => keyName(k, target(k)), z};
  return (
    <RcCtx.Provider value={rc}>
      <Modal visible={open} transparent animationType="slide" onRequestClose={back}>
        {/* Tastatur schiebt das Fenster hoch (Name der eigenen Taste war verdeckt, User 04.12.) */}
        <KeyboardAvoidingView style={styles.kav} behavior="height">
          <Pressable style={styles.dim} onPress={back} />
          {/* Fernbedienung fast bildschirmhoch; Zahlen/Anlernen nur so hoch wie nötig (User 03.11.) */}
          <View style={[styles.sheet, !overlay && styles.full, {paddingBottom: bottom + 12}]}>
            <GlassBg />
            <View style={styles.grab} />
            {/* grüne Zurück-Taste (User 03.11., Entwurf docs/entwuerfe/zuhause-fernbedienung-zurueck.png): schließt erst Zahlen/Anlernen, dann die Fernbedienung */}
            <View style={styles.head}>
              <Pressable onPress={back} hitSlop={10} accessibilityLabel={t('Zurück')} style={({pressed}) => [styles.backBtn, GLAS && styles.backGlas, pressed && styles.keyDown]}>
                <Shine />
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={GLAS ? G.text : G.onNeon} strokeWidth={GLAS ? 2.4 : 3} strokeLinecap="round" strokeLinejoin="round">
                  <Path d="M15 5l-7 7 7 7" />
                </Svg>
              </Pressable>
              <Text style={styles.title} numberOfLines={1}>
                {t('Fernbedienung')} · {t(RC_DEV_NAME[dev])}
              </Text>
            </View>
            <ScrollView style={[styles.scrollWide, overlay ? null : styles.grow]} onLayout={e => !overlay && setVp({w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height})} bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scrollPad, overlay ? null : styles.grow]}>
              {overlay ?? (page ? page2 : page1)}
            </ScrollView>
            {note ? <Text style={styles.note}>{note}</Text> : null}
            {!overlay ? (
              <View style={styles.foot}>
                <Pressable hitSlop={10} onPress={() => setPage(0)} style={{opacity: page ? 1 : 0}} disabled={!page}>
                  <Text style={[styles.more, GLAS && styles.moreGlas]}>‹ {t('Zurück')}</Text>
                </Pressable>
                <View style={styles.dots}>
                  <View style={[styles.dot, !page && (GLAS ? styles.dotOnGlas : styles.dotOn)]} />
                  <View style={[styles.dot, !!page && (GLAS ? styles.dotOnGlas : styles.dotOn)]} />
                </View>
                <Pressable hitSlop={10} onPress={() => setPage(1)} style={{opacity: page ? 0 : 1}} disabled={!!page}>
                  <Text style={[styles.more, GLAS && styles.moreGlas]}>{t('Mehr')} ›</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </RcCtx.Provider>
  );
}

const styles = StyleSheet.create({
  pressed: {opacity: 0.7},
  kav: {flex: 1},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  full: {height: '95%'},
  grow: {flexGrow: 1},
  scrollWide: {marginHorizontal: -OUT},
  scrollPad: {paddingHorizontal: OUT},
  sheet: {maxHeight: '95%', backgroundColor: G.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingHorizontal: 18, borderTopWidth: 1, borderColor: G.line, overflow: 'hidden'},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: PURE ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.3)', alignSelf: 'center', marginBottom: 8},
  head: {height: 46, justifyContent: 'center', marginBottom: 4},
  backGlas: {...D3},
  moreGlas: {color: G.sub},
  dotOnGlas: {backgroundColor: G.text},
  backBtn: {position: 'absolute', left: 0, top: 1, width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', ...NEON3D},
  title: {color: G.sub, fontSize: 15, fontWeight: '700', textAlign: 'center', marginHorizontal: 52},
  key: {borderWidth: 1, alignItems: 'center', justifyContent: 'center', ...D3},
  keyDown: {transform: [{translateY: 3}], boxShadow: '0px 2px 4px rgba(0,0,0,0.5), inset 0px 3px 6px rgba(0,0,0,0.4)'},
  unready: {opacity: 0.45},
  keyText: {color: G.text, fontWeight: '800', fontSize: 14},
  cblText: {color: G.text, fontWeight: '800', fontSize: 12.5},
  small: {color: G.sub, fontSize: 10.5, fontWeight: '700', marginTop: 1},
  page1: {flexGrow: 1, justifyContent: 'space-evenly', paddingTop: 14, paddingBottom: 10}, // Platz im Gehäuse oben/unten (05.11.)
  powerRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 26, marginVertical: 4},
  power: {backgroundImage: 'radial-gradient(ellipse at 30% 15%, rgba(255,150,140,0.97) 0%, rgba(255,70,55,0.9) 60%, rgba(190,30,20,0.92) 100%)', borderColor: 'rgba(255,255,255,0.5)', borderTopColor: 'rgba(255,255,255,0.8)', boxShadow: 'inset 0px 1.5px 1px rgba(255,255,255,0.8), 0px 0px 26px rgba(255,70,55,0.6), 0px 10px 24px rgba(0,0,0,0.3)'},
  shine: {position: 'absolute', left: '14%', right: '14%', top: '5%', height: '42%', borderRadius: 999, backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 100%)'},
  shineFlat: {left: '8%', right: '8%', top: 3, height: '30%', borderRadius: 20},
  row: {flexDirection: 'row', justifyContent: 'center', gap: 32, marginVertical: 6},
  devGrid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, width: 232, alignSelf: 'center', marginVertical: 4},
  dev: {width: 110, height: 36, borderRadius: 18, paddingHorizontal: 4},
  devOn: {...NEON3D},
  devText: {color: G.text, fontWeight: '800', fontSize: 13, textAlign: 'center'},
  medArea: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, marginTop: 0},
  medSide: {width: 62, height: 38, borderRadius: 19},
  medMid: {width: 56, height: 96, borderRadius: 18, overflow: 'hidden'},
  fill: {flex: 1, alignSelf: 'stretch'},
  medHalf: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  medLine: {position: 'absolute', left: 12, right: 12, top: '50%', height: 1, backgroundColor: G.line},
  medStop: {width: 58, height: 30, borderRadius: 15, alignSelf: 'center', marginTop: 6},
  satX: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5},
  satXText: {color: G.text, fontSize: 12, fontWeight: '800'},
  recDot: {width: 9, height: 9, borderRadius: 5, backgroundColor: '#ff3045', boxShadow: '0px 0px 5px #ff3045'},
  padArea: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 30, marginVertical: 14},
  pad: {width: PAD, height: PAD, borderRadius: PAD / 2, borderWidth: 1, ...D3},
  arrow: {position: 'absolute', width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 24},
  arrowText: {color: G.text, fontSize: 17},
  ok: {position: 'absolute', left: (PAD - OK) / 2 - 1, top: (PAD - OK) / 2 - 1, width: OK, height: OK, borderRadius: OK / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', ...NEON3D},
  okText: {color: G.onNeon, fontWeight: '900', fontSize: 16},
  rocker: {width: 46, height: 132, borderRadius: 23, borderWidth: 1, ...D3},
  rockHalf: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  rockDown: {transform: [{translateY: 2}], opacity: 0.6},
  rockSign: {color: G.text, fontSize: 22, fontWeight: '300'},
  rockLabel: {position: 'absolute', top: 59, left: 0, right: 0, textAlign: 'center', color: G.sub, fontSize: 9.5, fontWeight: '800'},
  lab: {color: G.sub, fontSize: 10.5, fontWeight: '800', letterSpacing: 2, marginTop: 18, marginBottom: 10, textAlign: 'center'},
  page2: {justifyContent: 'flex-start', paddingTop: 26},
  pillGrid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, width: 252, alignSelf: 'center'},
  pill: {width: 120, height: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 8},
  pillText: {color: G.text, fontWeight: '800', fontSize: 14},
  pillColor: {width: 54, height: 30, borderRadius: 15, borderWidth: 1},
  stripe: {width: 26, height: 6, borderRadius: 3},
  colorRow: {flexDirection: 'row', justifyContent: 'center', gap: 6},
  addPill: {width: 248, height: 42, borderRadius: 21, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#ff9f43', alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 8},
  rect: {flexGrow: 1, flexBasis: '40%', height: 52, borderRadius: 16, borderWidth: 1, ...D3, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6},
  color: {flexBasis: 0, paddingHorizontal: 0},
  // Zahlentasten (User 03.11.: „wieder klein, mit Schatten cooler“): kleiner, kräftigerer 3D-Schatten, oben Glanzkante
  third: {
    flexBasis: '26%', flexGrow: 0, width: '26%', height: 42, borderRadius: 21, borderTopColor: 'rgba(255,255,255,0.6)',
    backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.10) 45%, rgba(255,255,255,0.02) 100%)',
    boxShadow: '0px 10px 18px rgba(0,0,0,0.7), 0px 3px 4px rgba(0,0,0,0.55), inset 0px -4px 8px rgba(0,0,0,0.45), inset 0px 2px 3px rgba(255,255,255,0.3)',
  },
  numText: {fontSize: 18},
  rectText: {color: G.text, fontWeight: '800', fontSize: 15.5},
  addText: {color: '#ff9f43', fontWeight: '800', fontSize: 13},
  numGrid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16, marginTop: 14, marginBottom: 10, paddingHorizontal: 22},
  foot: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, paddingHorizontal: 2},
  more: {color: G.neon, fontWeight: '800', fontSize: 14},
  dots: {flexDirection: 'row', gap: 7, alignItems: 'center'},
  dot: {width: 7, height: 7, borderRadius: 4, backgroundColor: G.line},
  dotOn: {width: 18, backgroundColor: G.neon},
  note: {color: '#FFB066', fontSize: 13.5, textAlign: 'center', marginTop: 6},
  learn: {alignItems: 'stretch', paddingVertical: 12},
  learnIcon: {fontSize: 46, textAlign: 'center'},
  learnTitle: {color: G.text, fontSize: 19, fontWeight: '900', textAlign: 'center', marginTop: 8},
  learnText: {color: G.sub, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 8, marginBottom: 6},
  bar: {height: 8, borderRadius: 4, backgroundColor: G.line, marginTop: 14, marginHorizontal: 10, overflow: 'hidden'},
  barFill: {height: '100%', backgroundColor: G.neon},
  count: {color: G.sub, fontSize: 13, textAlign: 'center', marginTop: 6},
  btn: {marginTop: 12, borderRadius: 14, paddingVertical: 13, alignItems: 'center', borderWidth: 1.5, borderColor: G.line},
  btnOn: {...NEON3D},
  btnText: {color: G.text, fontWeight: '800', fontSize: 15},
  input: {marginTop: 14, borderRadius: 12, borderWidth: 1, borderColor: G.line, backgroundColor: G.glass, color: G.text, fontSize: 16, paddingHorizontal: 12, paddingVertical: 11},
});
