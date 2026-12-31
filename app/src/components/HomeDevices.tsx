// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Fehlende Gerätearten im Zuhause (24.12., User: Entwurf docs/entwuerfe/geraetearten.png „Passt“):
// Thermostate (Klima-Seite + Fenster zum Einstellen), Rollläden (eigene Seite), Licht dimmen/Farbe (lange drücken), Türschloss.
// Befehle gehen als ha-cmd über den Bot; das Add-on prüft jeden gegen haServiceCall (nur erlaubte Werte, nur Geräte im Stand).
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, ScrollView, Pressable, PanResponder, Animated, Easing, Vibration, Dimensions} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {colors, isGlass} from '../theme/colors';
import {t, decimal} from '../lib/i18n';
import type {HaCmd, HaItem} from '../home/haModel';

const ORANGE = '#FF9F43';
const HOLD_MS = 3000;
const deg = (x: number) => `${decimal(Math.round(x * 10) / 10)}°`;

// ---------- Thermostate
const thermoSub = (i: HaItem) =>
  i.wo ? t('Fenster offen – pausiert') : i.st === 'off' ? t('Aus') : i.act === 'heating' ? t('heizt') : i.act === 'cooling' ? t('kühlt') : t('hält Temperatur');

export function ThermoGrid({list, onOpen, onHide}: {list: HaItem[]; onOpen: (i: HaItem) => void; onHide: (i: HaItem) => void}) {
  return (
    <View style={s.grid}>
      {list.map(i => {
        const heat = !i.wo && i.act === 'heating';
        return (
          <Pressable key={i.id} style={({pressed}) => [s.card, s.half, heat && s.heatCard, !!i.wo && s.woCard, pressed && s.pressed]} onPress={() => onOpen(i)} onLongPress={() => onHide(i)}>
            <Text style={s.label} numberOfLines={1}>
              {i.n}
            </Text>
            <Text style={s.big}>{i.t !== undefined ? deg(i.t) : '–'}</Text>
            {i.tt !== undefined && i.st !== 'off' ? <Text style={s.sub}>{t('Soll {t}', {t: deg(i.tt)})}</Text> : null}
            <Text style={[s.sub, heat && s.heatText, !!i.wo && s.woText]} numberOfLines={1}>
              {thermoSub(i)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const MODE_LABEL: Record<string, string> = {auto: 'Auto', heat: 'Heizen', cool: 'Kühlen', heat_cool: 'Heizen/Kühlen', off: 'Aus'};

export function ThermoSheet({item: i, onCmd, bottom, extra}: {item: HaItem; onCmd: (c: HaCmd) => void; bottom: number; extra?: React.ReactNode}) {
  const step = i.stp && i.stp > 0 ? i.stp : 0.5;
  const lo = i.mn ?? 5;
  const hi = i.mx ?? 30;
  const [want, setWant] = useState<number | null>(null); // eben gedrückt, noch nicht bestätigt
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shown = want ?? i.tt;
  useEffect(() => {
    if (want !== null && i.tt !== undefined && Math.abs(i.tt - want) < 0.01) {
      setWant(null); // Stand zeigt die neue Temperatur
    }
  }, [i.tt, want]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const bump = (d: number) => {
    const base = shown ?? i.t ?? 20;
    const v = Math.min(hi, Math.max(lo, Math.round((base + d * step) / step) * step));
    setWant(v);
    if (timer.current) clearTimeout(timer.current);
    // erst schicken, wenn man kurz nicht mehr drückt (sonst ein Befehl pro Tipp)
    timer.current = setTimeout(() => onCmd({d: 'climate', sv: 'set_temperature', e: i.id, x: v}), 900);
  };
  const modes = (i.hm ?? '').split(',').filter(Boolean);
  const off = i.st === 'off';
  return (
    <View style={s.sheet}>
      <View style={s.grab} />
      <ScrollView style={s.flex0} contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <Text style={s.title}>{i.n}</Text>
        {extra}
        <Text style={[s.sub, !!i.wo && s.woText]}>
          {(i.t !== undefined ? t('Gemessen {t}', {t: deg(i.t)}) + ' · ' : '') + thermoSub(i)}
        </Text>
        {i.wo ? <Text style={[s.note, s.woText]}>{t('Das Thermostat hat ein offenes Fenster erkannt und heizt gerade nicht.')}</Text> : null}
        <View style={[s.setRow, off && s.dimmed]}>
          <Pressable style={({pressed}) => [s.round, pressed && s.pressed]} disabled={off} onPress={() => bump(-1)} hitSlop={10} accessibilityLabel={t('Kälter')}>
            <Text style={s.roundText}>−</Text>
          </Pressable>
          <View style={{alignItems: 'center', minWidth: 120}}>
            <Text style={s.setBig}>{shown !== undefined ? deg(shown) : '–'}</Text>
            <Text style={s.sub}>{want !== null ? t('wird eingestellt …') : t('eingestellt')}</Text>
          </View>
          <Pressable style={({pressed}) => [s.round, pressed && s.pressed]} disabled={off} onPress={() => bump(1)} hitSlop={10} accessibilityLabel={t('Wärmer')}>
            <Text style={s.roundText}>+</Text>
          </Pressable>
        </View>
        {modes.length > 1 ? (
          <>
            <Text style={s.sec}>{t('BETRIEBSART')}</Text>
            <View style={s.chips}>
              {modes.map(m => (
                <Pressable key={m} style={({pressed}) => [s.chip, i.st === m && s.chipOn, pressed && s.pressed]} onPress={() => i.st !== m && onCmd({d: 'climate', sv: 'set_hvac_mode', e: i.id, x: m})}>
                  <Text style={[s.chipText, i.st === m && s.chipTextOn]}>{t(MODE_LABEL[m] ?? m)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ---------- Schieberegler (Rollladen-Stellung, Helligkeit, warm/kalt): Tippen oder Ziehen, geschickt wird beim Loslassen
function Slider({value, onDone, colorsLR, fill = true}: {value: number; onDone: (v: number) => void; colorsLR?: [string, string]; fill?: boolean}) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const wRef = useRef(1);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const at = (x: number) => Math.min(100, Math.max(0, Math.round((x / wRef.current) * 100)));
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => setDrag(at(e.nativeEvent.locationX)),
      onPanResponderMove: e => setDrag(at(e.nativeEvent.locationX)),
      onPanResponderRelease: e => {
        const v = at(e.nativeEvent.locationX);
        setDrag(null);
        doneRef.current(v);
      },
      onPanResponderTerminate: () => setDrag(null),
    }),
  ).current;
  const v = drag ?? value;
  return (
    <View
      style={[s.track, colorsLR && {backgroundColor: 'transparent'}]}
      onLayout={e => {
        wRef.current = Math.max(1, e.nativeEvent.layout.width);
        setW(wRef.current);
      }}
      {...pan.panHandlers}>
      {colorsLR ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.lr, {backgroundImage: `linear-gradient(to right, ${colorsLR[0]}, ${colorsLR[1]})`}]} />
      ) : null}
      {fill ? <View pointerEvents="none" style={[s.trackFill, {width: `${v}%`}]} /> : null}
      <View pointerEvents="none" style={[s.knob, {left: Math.min(w - 30, Math.max(0, (v / 100) * w - 15))}]} />
      {drag !== null ? <Text style={s.trackVal} pointerEvents="none">{`${v} %`}</Text> : null}
    </View>
  );
}

// ---------- Rollläden
const coverSub = (i: HaItem) =>
  i.st === 'opening' ? t('fährt hoch …') : i.st === 'closing' ? t('fährt runter …') : i.pos !== undefined && i.pos > 0 && i.pos < 100 ? t('{n} % offen', {n: i.pos}) : i.st === 'closed' || i.pos === 0 ? t('zu') : t('auf');

export function CoverPage({list, onCmd, onHide, byRooms}: {list: HaItem[]; onCmd: (c: HaCmd) => void; onHide: (i: HaItem) => void; byRooms: (l: HaItem[], r: (l: HaItem[]) => React.ReactNode) => React.ReactNode}) {
  const all = (sv: string) => list.forEach(i => onCmd({d: 'cover', sv, e: i.id}));
  const row = (l: HaItem[]) => (
    <View style={s.card0}>
      {l.map(i => (
        <Pressable key={i.id} style={s.cvRow} onLongPress={() => onHide(i)}>
          <View style={s.cvHead}>
            <View style={{flex: 1}}>
              <Text style={s.liText} numberOfLines={1}>
                {i.n}
              </Text>
              <Text style={s.sub}>{coverSub(i)}</Text>
            </View>
            {[
              {sv: 'open_cover', l: '▲', a: t('Auf')},
              ...(i.cf?.includes('s') ? [{sv: 'stop_cover', l: '■', a: t('Stopp')}] : []),
              {sv: 'close_cover', l: '▼', a: t('Zu')},
            ].map(b => (
              <Pressable key={b.sv} style={({pressed}) => [s.cvBtn, pressed && s.pressed]} onPress={() => onCmd({d: 'cover', sv: b.sv, e: i.id})} hitSlop={4} accessibilityLabel={b.a}>
                <Text style={s.cvBtnText}>{b.l}</Text>
              </Pressable>
            ))}
          </View>
          {i.cf?.includes('p') && i.pos !== undefined ? <Slider value={i.pos} onDone={v => onCmd({d: 'cover', sv: 'set_cover_position', e: i.id, x: v})} /> : null}
        </Pressable>
      ))}
    </View>
  );
  return (
    <>
      {list.length > 1 ? (
        <View style={s.allRow}>
          <Pressable style={({pressed}) => [s.allBtn, pressed && s.pressed]} onPress={() => all('open_cover')}>
            <Text style={s.allText}>{'▲  ' + t('Alle auf')}</Text>
          </Pressable>
          <Pressable style={({pressed}) => [s.allBtn, pressed && s.pressed]} onPress={() => all('close_cover')}>
            <Text style={s.allText}>{'▼  ' + t('Alle zu')}</Text>
          </Pressable>
        </View>
      ) : null}
      {byRooms(list, row)}
      <Text style={s.hint}>{t('Ziehen am Balken = Stellung in Prozent (0 = zu, 100 = auf).')}</Text>
    </>
  );
}

// ---------- Licht dimmen / Farbe (lange auf die Lampe drücken)
const HUES = [0, 30, 55, 120, 180, 220, 270, 320];
export function LightSheet({item: i, onCmd, bottom, onHide, extra}: {item: HaItem; onCmd: (c: HaCmd) => void; bottom: number; onHide: () => void; extra?: React.ReactNode}) {
  const dom = i.id.split('.')[0]; // auch Steckdosen (Zeitplan, 24.12.)
  const on = i.st === 'on';
  const lf = i.lf ?? '';
  const k0 = i.ct0 ?? 2000;
  const k1 = i.ct1 ?? 6500;
  const ctPct = i.ct !== undefined ? Math.round(((i.ct - k0) / Math.max(1, k1 - k0)) * 100) : 50;
  return (
    <View style={s.sheet}>
      <View style={s.grab} />
      <ScrollView style={s.flex0} contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <View style={s.lHead}>
          <View style={{flex: 1}}>
            <Text style={s.title} numberOfLines={1}>
              {i.n}
            </Text>
            <Text style={s.sub}>{on ? (i.br !== undefined ? t('An · {n} %', {n: i.br}) : t('An')) : t('Aus')}</Text>
          </View>
          <Pressable style={[s.pwBig, on && s.pwBigOn]} onPress={() => onCmd({d: dom, sv: on ? 'turn_off' : 'turn_on', e: i.id})} accessibilityLabel={on ? t('Ausschalten') : t('Einschalten')}>
            {/* eigenes Symbol: das Zeichen ⏻ fehlt in der fetten Android-Schrift */}
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Path d="M12 3v9 M6.3 6.3a8 8 0 1 0 11.4 0" fill="none" stroke={on ? colors.onNeon : colors.accentText} strokeWidth={2.4} strokeLinecap="round" />
            </Svg>
          </Pressable>
        </View>
        {lf.includes('b') ? (
          <>
            <Text style={s.sec}>{t('HELLIGKEIT')}</Text>
            <Slider value={on ? i.br ?? 100 : 0} onDone={v => onCmd(v < 1 ? {d: 'light', sv: 'turn_off', e: i.id} : {d: 'light', sv: 'turn_on', e: i.id, x: `b${v}`})} />
          </>
        ) : null}
        {lf.includes('t') ? (
          <>
            <Text style={s.sec}>{t('WARM – KALT')}</Text>
            <Slider value={ctPct} fill={false} colorsLR={['#FFB15E', '#CFE6FF']} onDone={v => onCmd({d: 'light', sv: 'turn_on', e: i.id, x: `k${Math.round(k0 + ((k1 - k0) * v) / 100)}`})} />
          </>
        ) : null}
        {lf.includes('c') ? (
          <>
            <Text style={s.sec}>{t('FARBE')}</Text>
            <View style={s.chips}>
              {HUES.map(h => (
                <Pressable key={h} style={({pressed}) => [s.hue, {backgroundColor: `hsl(${h}, 90%, 55%)`}, pressed && s.pressed]} onPress={() => onCmd({d: 'light', sv: 'turn_on', e: i.id, x: `h${h}`})} accessibilityLabel={t('Farbe')} />
              ))}
            </View>
          </>
        ) : null}
        {!lf.includes('b') ? <Text style={s.note}>{dom === 'light' ? t('Diese Lampe kann nur an und aus.') : t('Dieses Gerät kann nur an und aus.')}</Text> : null}
        {extra}
        <Pressable onPress={onHide} hitSlop={8} style={s.hideLink}>
          <Text style={s.hideText}>{t('Nur bei mir ausblenden')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

// ---------- Türschloss: abschließen mit einem Tipp, aufschließen nur mit 3 Sek. halten (nur Familie sieht es)
function HoldUnlock({onFire}: {onFire: () => void}) {
  const fill = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  useEffect(() => () => {
    if (tick.current) clearInterval(tick.current);
  }, []);
  const stop = () => {
    if (tick.current) clearInterval(tick.current);
    tick.current = null;
    setLeft(0);
  };
  const start = () => {
    t0.current = Date.now();
    setLeft(3);
    tick.current = setInterval(() => setLeft(Math.max(1, Math.ceil((HOLD_MS - (Date.now() - t0.current)) / 1000))), 100);
    Vibration.vibrate(15);
    Animated.timing(fill, {toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (!finished) return;
      stop();
      Vibration.vibrate(80);
      onFire();
      Animated.timing(fill, {toValue: 0, duration: 400, delay: 500, useNativeDriver: false}).start();
    });
  };
  const cancel = () => {
    if (!tick.current) return;
    stop();
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 200, useNativeDriver: false}).start();
  };
  const width = fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']});
  return (
    <Pressable onPressIn={start} onPressOut={cancel} style={[s.lockBtn, s.unlockBtn]} accessibilityLabel={t('Aufschließen – 3 Sekunden halten')}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {width, backgroundColor: ORANGE + '55'}]} />
      <Text style={[s.lockBtnText, {color: ORANGE}]}>{left ? t('Halten … {n}', {n: left}) : t('Aufschließen · 3 Sek. halten')}</Text>
    </Pressable>
  );
}

export function LockList({list, onCmd, onHide}: {list: HaItem[]; onCmd: (c: HaCmd) => void; onHide: (i: HaItem) => void}) {
  return (
    <>
      {list.map(i => {
        const locked = i.st === 'locked';
        const busy = i.st === 'locking' || i.st === 'unlocking';
        const bad = i.st === 'jammed';
        return (
          <Pressable key={i.id} style={[s.card, s.lockCard, !locked && !busy && s.woCard, bad && s.badCard]} onLongPress={() => onHide(i)}>
            <View style={s.lHead}>
              <Text style={s.lockIcon}>{locked ? '🔒' : '🔓'}</Text>
              <View style={{flex: 1}}>
                <Text style={s.liText} numberOfLines={1}>
                  {(i.a ? i.a + ' · ' : '') + i.n}
                </Text>
                <Text style={[s.sub, !locked && !busy && s.woText, bad && s.badText]}>
                  {bad ? t('Schloss klemmt – bitte nachsehen') : i.st === 'locking' ? t('schließt ab …') : i.st === 'unlocking' ? t('schließt auf …') : locked ? t('abgeschlossen') : t('offen')}
                </Text>
              </View>
            </View>
            {busy ? null : locked ? (
              <HoldUnlock onFire={() => onCmd({d: 'lock', sv: 'unlock', e: i.id})} />
            ) : (
              <Pressable style={({pressed}) => [s.lockBtn, s.lockGo, pressed && s.pressed]} onPress={() => onCmd({d: 'lock', sv: 'lock', e: i.id})}>
                <Text style={[s.lockBtnText, s.onNeon]}>{t('Abschließen')}</Text>
              </Pressable>
            )}
          </Pressable>
        );
      })}
    </>
  );
}

const s = StyleSheet.create({
  grid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9},
  half: {width: '48.6%'},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 12},
  card0: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, overflow: 'hidden'},
  heatCard: {borderColor: colors.accentText, borderWidth: 1.5},
  heatText: {color: colors.accentText, fontWeight: '800'},
  woCard: {borderColor: ORANGE, borderWidth: 1.5},
  woText: {color: ORANGE, fontWeight: '800'},
  badCard: {borderColor: '#ff6b5b', borderWidth: 1.5},
  badText: {color: '#ff8a7a', fontWeight: '800'},
  label: {color: colors.textSecondary, fontSize: 12.5},
  big: {color: colors.textPrimary, fontSize: 30, fontWeight: '800', letterSpacing: -0.5, marginTop: 3},
  sub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  note: {color: colors.textSecondary, fontSize: 13.5, marginTop: 10, lineHeight: 19},
  pressed: {opacity: 0.7},
  dimmed: {opacity: 0.4},
  flex0: {flexGrow: 0},
  // Android: Prozent-Höhe in Modals rechnet falsch (23.12.) → feste Höhe
  sheet: {maxHeight: Dimensions.get('window').height * 0.88, backgroundColor: isGlass ? colors.sheet : colors.surfaceAlt, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 20, marginBottom: 9},
  setRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22, marginTop: 22},
  round: {width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderColor: colors.accentText, alignItems: 'center', justifyContent: 'center'},
  roundText: {color: colors.accentText, fontSize: 30, fontWeight: '700', marginTop: -2},
  setBig: {color: colors.textPrimary, fontSize: 44, fontWeight: '900', letterSpacing: -1},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16},
  chipOn: {backgroundColor: colors.neonGreen, borderColor: colors.accentText},
  chipText: {color: colors.textPrimary, fontWeight: '700', fontSize: 14},
  chipTextOn: {color: colors.onNeon},
  track: {height: 34, borderRadius: 17, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', justifyContent: 'center', marginTop: 10},
  lr: {borderRadius: 17},
  trackFill: {position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.neonGreen + '66'},
  knob: {position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: '#fff', top: 1, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)'},
  trackVal: {alignSelf: 'center', color: colors.textPrimary, fontWeight: '800', fontSize: 13},
  liText: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  cvRow: {paddingVertical: 11, paddingHorizontal: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  cvHead: {flexDirection: 'row', alignItems: 'center', gap: 8},
  cvBtn: {width: 42, height: 38, borderRadius: 12, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  cvBtnText: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  allRow: {flexDirection: 'row', gap: 9, marginBottom: 10},
  allBtn: {flex: 1, borderWidth: 1.5, borderColor: colors.accentText, borderRadius: 14, paddingVertical: 11, alignItems: 'center'},
  allText: {color: colors.accentText, fontWeight: '800', fontSize: 14.5},
  hint: {color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 12},
  lHead: {flexDirection: 'row', alignItems: 'center', gap: 12},
  pwBig: {width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: colors.accentText, alignItems: 'center', justifyContent: 'center'},
  pwBigOn: {backgroundColor: colors.neonGreen},
  onNeon: {color: colors.onNeon},
  hue: {width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)'},
  hideLink: {alignSelf: 'center', marginTop: 22},
  hideText: {color: colors.textSecondary, fontSize: 13.5, textDecorationLine: 'underline'},
  lockCard: {marginBottom: 9},
  lockIcon: {fontSize: 24},
  lockBtn: {marginTop: 12, borderRadius: 14, paddingVertical: 12, alignItems: 'center', overflow: 'hidden'},
  lockGo: {backgroundColor: colors.neonGreen},
  unlockBtn: {borderWidth: 1.5, borderColor: ORANGE},
  lockBtnText: {fontWeight: '800', fontSize: 14.5},
});
