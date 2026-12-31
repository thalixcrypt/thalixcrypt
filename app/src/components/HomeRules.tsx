// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Modal, ScrollView, Animated, Easing, Vibration} from 'react-native';
import Svg, {ClipPath, Defs, LinearGradient as SvgGradient, Path, Rect, Stop} from 'react-native-svg';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass, isGlas} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import {askConfirm} from './ConfirmSheet';
import {GearIcon} from './icons';
import {ENTRY_OPTS, EXIT_OPTS, HOUSE_SOUND, RULE_INFO, RULE_LEVEL, RULE_ORDER, WX_DEFAULT, WX_INFO, WX_ORDER, hhmm, type AlarmCfg, type ArmMode, type HaRule, type HaRulesView, type RuleKind, type SndRes} from '../home/haRules';
import type {HaItem} from '../home/haModel';

// Zuhause (03.11.): Knopf für die Alarmanlage (Entwurf docs/entwuerfe/zuhause-alarmknopf.png) und die Seite
// „Benachrichtigungen“ (docs/entwuerfe/zuhause-meldungen.png). Gespeichert wird alles im Add-on.

const RED = '#ff5a47';
const timeOf = (ms: number) => {
  const d = new Date(ms);
  const sameDay = new Date().toDateString() === d.toDateString();
  return d.toLocaleString(dateLocale(), sameDay ? {hour: '2-digit', minute: '2-digit'} : {weekday: 'short', hour: '2-digit', minute: '2-digit'});
};

// ---------- Alarmanlage: Ein- und Ausschalten nur mit 3 s halten (User 03.11.), beim Einschalten vorher Hinweis, wenn etwas offen ist
const HOLD_MS = 3000;
function useArm(item: HaItem, openNow: HaItem[], me: string, nameOf: (u: string) => string, onArm: (on: boolean, m?: ArmMode, code?: string) => void, failed = 0) {
  const on = item.st === 'on';
  const [pending, setPending] = useState<{on: boolean; at: number; m?: ArmMode; code?: string} | null>(null);
  // Alarmo (24.12.): will es einen Code, erst das Ziffernfeld – der Code bleibt nur bis zur Antwort im Speicher
  const [codeFor, setCodeFor] = useState<{on: boolean; m?: ArmMode} | null>(null);
  const alarmo = item.via === 'alarmo';
  const fill = useRef(new Animated.Value(0)).current;
  const armRef = useRef(onArm);
  armRef.current = onArm;
  const openRef = useRef(openNow); // aktueller Stand, wenn die Nachfrage erst nach der Modus-Wahl kommt
  openRef.current = openNow;
  // Antwort abwarten; bleibt sie aus, einmal nachschicken (Nachhol-Weg), nach 20 s aufgeben
  useEffect(() => {
    if (!pending) {
      return;
    }
    if (pending.on === on) {
      setPending(null);
      return;
    }
    // mit Code nicht nachschicken – war er falsch, käme die Fehlermeldung doppelt
    const again = pending.code ? undefined : setTimeout(() => armRef.current(pending.on, pending.m), 6000);
    const giveUp = setTimeout(() => setPending(null), 20000);
    return () => {
      clearTimeout(again);
      clearTimeout(giveUp);
    };
  }, [pending, on]);
  // Alarmo hat abgelehnt (z. B. Code falsch): nicht weiter „…“ zeigen
  useEffect(() => {
    if (failed) {
      setPending(null);
    }
  }, [failed]);
  const go = (next: boolean, m?: ArmMode, code?: string) => {
    if (alarmo && !code && (item.code ?? 0) >= (next ? 2 : 1)) {
      setTimeout(() => setCodeFor({on: next, m}), 450); // iOS: nach einer Auswahl erst kurz warten
      return;
    }
    setPending({on: next, at: Date.now(), m, code});
    onArm(next, m, code);
  };
  const submitCode = (code: string) => {
    const c = codeFor;
    setCodeFor(null);
    if (c) {
      go(c.on, c.m, code);
    }
  };
  // 19.12. (Entwurf docs/entwuerfe/alarm-modi.png): gibt es Bewegungsmelder (mo), erst fragen: Nacht oder Abwesend
  const arm = () => {
    if (alarmo) {
      // nur die Modi, die Alarmo kann (Abwesend / Zuhause / Nacht)
      const ms = (item.ams ?? 'away').split(',') as ArmMode[];
      if (ms.length === 1) {
        checkOpen(ms[0]);
        return;
      }
      const lab: Record<string, string> = {away: t('🚶 Abwesend'), home: t('🏠 Zuhause'), night: t('🌙 Nacht')};
      askConfirm({
        title: t('Wie scharf schalten?'),
        text: t('Alarmo-Modus wählen.'),
        actions: [...ms.map(m => ({label: lab[m], onPress: () => setTimeout(() => checkOpen(m), 450)})), {label: t('Abbrechen'), style: 'cancel' as const}],
      });
      return;
    }
    if (!item.mo) {
      checkOpen();
      return;
    }
    askConfirm({
      title: t('Wie scharf schalten?'),
      text: t('🌙 Nacht: Du bist zu Hause. Türen und Fenster lösen aus, Bewegungsmelder nicht.') + '\n\n' + t('🚶 Abwesend: Niemand ist zu Hause. Türen, Fenster und Bewegungsmelder lösen aus – mit Zeit zum Rausgehen.'),
      actions: [
        {label: t('🌙 Nacht'), onPress: () => setTimeout(() => checkOpen('night'), 450)}, // iOS: zweites Fenster erst nach dem ersten
        {label: t('🚶 Abwesend'), onPress: () => setTimeout(() => checkOpen('away'), 450)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  };
  const checkOpen = (m?: ArmMode) => {
    const open = openRef.current;
    if (open.length) {
      askConfirm({
        title: t('Noch offen'),
        text: open.map(i => (i.a ? `${i.a} ${i.n}` : i.n)).join('\n') + '\n\n' + t('Offene Fenster und Türen lösen keinen Alarm aus, solange sie offen bleiben.'),
        actions: [
          {label: t('Trotzdem einschalten'), onPress: () => go(true, m)},
          {label: t('Abbrechen'), style: 'cancel'},
        ],
      });
    } else {
      go(true, m);
    }
  };
  const holdStart = () => {
    Animated.timing(fill, {toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (finished) {
        fill.setValue(0);
        Vibration.vibrate(60);
        if (on) {
          go(false);
        } else {
          arm();
        }
      }
    });
  };
  const holdEnd = () => {
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 150, useNativeDriver: false}).start();
  };
  const who = !item.v ? '' : item.v === me ? t('dir') : nameOf(item.v);
  const since = item.since ? timeOf(item.since) : '';
  const busy = !!pending && pending.on !== on;
  // Zeit zum Rausgehen bzw. Ausschalten läuft (Add-on ab 1.24.0): jede Sekunde neu zeichnen
  const [, tick] = useState(0);
  const counting = on && !!item.till && item.till > Date.now();
  useEffect(() => {
    if (!counting) {
      return;
    }
    const iv = setInterval(() => tick(x => x + 1), 1000);
    return () => clearInterval(iv);
  }, [counting]);
  const left = counting ? Math.max(0, Math.ceil(((item.till as number) - Date.now()) / 1000)) : 0;
  return {on, busy, fill, holdStart, holdEnd, who, since, left, codeFor, submitCode, cancelCode: () => setCodeFor(null)};
}
export function ArmButton({item, openNow, me, nameOf, onArm}: {item: HaItem; openNow: HaItem[]; me: string; nameOf: (u: string) => string; onArm: (on: boolean, m?: ArmMode) => void}) {
  const {on, busy, fill, holdStart, holdEnd, who, since} = useArm(item, openNow, me, nameOf, onArm);
  if (on) {
    return (
      <Pressable onPressIn={busy ? undefined : holdStart} onPressOut={holdEnd} style={[styles.arm, styles.armOn]} accessibilityLabel={t('Alarmanlage ausschalten, 3 Sekunden halten')}>
        <Animated.View style={[styles.armFill, {width: fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']})}]} />
        <Text style={styles.armIcon}>🔒</Text>
        <View style={{flex: 1}}>
          <Text style={[styles.armTitle, {color: '#ff8a7a'}]}>{busy ? t('Schaltet aus …') : t('Alarmanlage AN')}</Text>
          <Text style={styles.armSubOn}>{[since && t('seit {t}', {t: since}), who && t('von {name}', {name: who})].filter(Boolean).join(' · ')}</Text>
          <Text style={styles.armSubOn}>{t('Zum Ausschalten 3 Sek. halten')}</Text>
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPressIn={busy ? undefined : holdStart} onPressOut={holdEnd} style={[styles.arm, styles.armOff]} accessibilityLabel={t('Alarmanlage einschalten, 3 Sekunden halten')}>
      <Animated.View style={[styles.armFill, styles.armFillOff, {width: fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']})}]} />
      <Text style={styles.armIcon}>🔓</Text>
      <View style={{flex: 1}}>
        <Text style={[styles.armTitle, {color: colors.accentText}]}>{busy ? t('Schaltet ein …') : t('Alarmanlage einschalten')}</Text>
        <Text style={styles.armSub}>{since && who ? t('aus · zuletzt aus {t} von {name}', {t: since, name: who}) : t('aus')}</Text>
        <Text style={styles.armSub}>{t('Zum Einschalten 3 Sek. halten')}</Text>
      </View>
    </Pressable>
  );
}

// Alarm-Knopf der Startseite als Schild (User 06.11., Entwurf C docs/entwuerfe/alarm-knopf.png, ohne Symbol: „ALARM“ + „OFF“/„ACTIVE“):
// aus = dunkelrot, an = knallig rot und leuchtend; beim Halten füllt sich das Schild von unten
const SHIELD = 'M48 4 L88 18 V52 C88 78 70 96 48 106 C26 96 8 78 8 52 V18 Z';
// readOnly (18.11.): „Nur Meldungen“ sieht den Zustand, kann aber nicht schalten
export function ArmShield({item, openNow, me, nameOf, onArm, readOnly, failed}: {item: HaItem; openNow: HaItem[]; me: string; nameOf: (u: string) => string; onArm: (on: boolean, m?: ArmMode, code?: string) => void; readOnly?: boolean; failed?: number}) {
  const {on, busy, fill, holdStart, holdEnd, left, codeFor, submitCode, cancelCode} = useArm(item, openNow, me, nameOf, onArm, failed);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const [p, setP] = useState(0);
  useEffect(() => {
    const id = fill.addListener(({value}) => setP(value));
    return () => fill.removeListener(id);
  }, [fill]);
  return (
    <Pressable
      disabled={readOnly}
      onPressIn={busy || readOnly ? undefined : holdStart}
      onPressOut={readOnly ? undefined : holdEnd}
      accessibilityLabel={on ? t('Alarmanlage ausschalten, 3 Sekunden halten') : t('Alarmanlage einschalten, 3 Sekunden halten')}
      style={styles.shield}>
      <Svg width={116} height={130} viewBox="-10 -10 116 130" style={styles.shSvg}>
        <Defs>
          <SvgGradient id="shOff" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={isGlas ? '#5a1e2c' : '#5c3537'} stopOpacity={isGlas ? 0.75 : 1} />
            <Stop offset="1" stopColor={isGlas ? '#2a0d18' : '#36201f'} stopOpacity={isGlas ? 0.75 : 1} />
          </SvgGradient>
          <SvgGradient id="shOn" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ff5547" />
            <Stop offset="1" stopColor="#b8000b" />
          </SvgGradient>
          <ClipPath id="shClip">
            <Path d={SHIELD} />
          </ClipPath>
        </Defs>
        {on ? (
          <>
            {/* Leuchten: mehrere größere, blasse Schilde dahinter */}
            <Path d={SHIELD} fill="#ff2a1f" opacity={0.18} transform="translate(48 55) scale(1.16) translate(-48 -55)" />
            <Path d={SHIELD} fill="#ff2a1f" opacity={0.22} transform="translate(48 55) scale(1.08) translate(-48 -55)" />
          </>
        ) : isGlas ? (
          <>
            {/* Glas (14.12.): Neon-Kontur leuchtet auch im Aus-Zustand */}
            <Path d={SHIELD} fill="none" stroke="#ff4a44" strokeOpacity={0.16} strokeWidth={9} />
            <Path d={SHIELD} fill="none" stroke="#ff4a44" strokeOpacity={0.28} strokeWidth={5} />
          </>
        ) : null}
        <Path d={SHIELD} fill={on ? 'url(#shOn)' : 'url(#shOff)'} stroke={on ? 'rgba(255,255,255,0.5)' : isGlas ? '#ff6a62' : 'rgba(255,120,110,0.55)'} strokeWidth={isGlas && !on ? 2 : 1.5} />
        <Path d="M48 9 L83 21 V34 C60 30 36 30 13 34 V21 Z" fill="#fff" opacity={on ? 0.25 : 0.08} />
        {p > 0 ? <Rect x={0} y={110 - 110 * p} width={96} height={110 * p} fill="#fff" opacity={0.3} clipPath="url(#shClip)" /> : null}
      </Svg>
      <Text style={[styles.shTitle, !on && styles.shOffText]}>ALARM</Text>
      <Text style={[styles.shState, !on && styles.shOffText]}>{busy ? '…' : left ? clock : on ? 'ACTIVE' : 'OFF'}</Text>
      {/* 19.12.: Modus bzw. was gerade läuft (Zeit zum Rausgehen / Eingangstür offen) */}
      {on && (item.am || left) ? <Text style={styles.shMode}>{left ? (item.ent ? t('Tür offen') : t('Rausgehen')) : item.am === 'away' ? t('ABWESEND') : item.am === 'home' ? t('ZUHAUSE') : t('NACHT')}</Text> : null}
      {readOnly ? null : <Text style={styles.shSub}>{t('3 Sek. halten')}</Text>}
      {item.via === 'alarmo' ? <Text style={styles.shVia}>{t('ÜBER ALARMO')}</Text> : null}
      <Modal visible={!!codeFor} transparent animationType="slide" onRequestClose={cancelCode}>
        <Pressable style={styles.dim} onPress={cancelCode} />
        {codeFor ? (
          <View style={styles.sheet}>
            <CodePad title={codeFor.on ? t('Code für Alarmo – scharf schalten') : t('Code für Alarmo – ausschalten')} onDone={submitCode} onCancel={cancelCode} />
          </View>
        ) : null}
      </Modal>
    </Pressable>
  );
}

// ---------- Übersicht der Regeln
// house (25.12., Entwurf docs/entwuerfe/alarm-im-haus.png): was im Haus mitspielt (Radios aus der Durchsage-Liste, Sirenen aus dem Stand)
export type HouseDevs = {radios: string[]; sirens: string[]; snd: {k: RuleKind; at: number; res?: SndRes} | null; onTest: (k: RuleKind) => void};
export function RulesPage({view, me, nameOf: nameOf0, doors, motions = [], house, onSave}: {view: HaRulesView | null; me: string; nameOf: (u: string) => string; doors: HaItem[]; motions?: HaItem[]; house?: HouseDevs; onSave: (rules: HaRule[], ac?: AlarmCfg) => void}) {
  const nameOf = (u: string) => (u === me ? t('Du') : nameOf0(u));
  const [edit, setEdit] = useState<HaRule | null>(null);
  const [acOpen, setAcOpen] = useState(false);
  const [saving, setSaving] = useState<{v: number; rules: HaRule[]; ac?: AlarmCfg} | null>(null);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const newer = !!view && !!saving && view.v > saving.v;
  // gespeichert, sobald eine neuere Fassung vom Bot kommt; sonst nach 6 s noch einmal schicken
  useEffect(() => {
    if (!saving) {
      return;
    }
    if (newer) {
      setSaving(null);
      return;
    }
    const again = setTimeout(() => saveRef.current(saving.rules, saving.ac), 6000);
    const giveUp = setTimeout(() => setSaving(null), 20000);
    return () => {
      clearTimeout(again);
      clearTimeout(giveUp);
    };
  }, [saving, newer]);
  if (!view) {
    return <Text style={styles.wait}>{t('Lade Benachrichtigungen …')}</Text>;
  }
  const admin = view.admin === me;
  const save = (r: HaRule) => {
    const rules = view.rules.map(x => (x.k === r.k ? r : x));
    setSaving({v: view.v, rules});
    onSave(rules);
    setEdit(null);
  };
  const saveAc = (ac: AlarmCfg) => {
    setSaving({v: view.v, rules: view.rules, ac: {...ac, set: 1}});
    onSave(view.rules, {...ac, set: 1});
    setAcOpen(false);
  };
  const ac = view.ac;
  const acSub = ac && !ac.set
    ? t('Noch nicht eingerichtet – Türen lösen sofort aus')
    : ac
    ? [
        ac.exit ? t('{n} s zum Rausgehen', {n: ac.exit}) : t('sofort scharf'),
        ac.entry && ac.entryIds.length ? t('{n} s zum Ausschalten', {n: ac.entry}) : t('ohne Zeit zum Ausschalten'),
      ].join(' · ')
    : '';
  const names = (u: string[]) => (u.length === view.people.length && u.length > 1 ? [t('alle')] : u.map(nameOf));
  const row = (r: HaRule) => {
    const info = RULE_INFO[r.k];
    const none = view.has && !view.has.includes(r.k);
    const sub =
      r.k === 'door_night'
        ? `${hhmm(r.from ?? 1320)} – ${hhmm(r.till ?? 360)}` + (r.ids?.length ? ' · ' + r.ids.map(id => doors.find(d => d.id === id)?.n || id).join(', ') : ' · ' + t('alle Türen'))
        : r.k === 'window_open'
          ? t('nach {n} Min.', {n: r.min ?? 15})
          : r.k === 'weather'
            ? (r.w ?? WX_DEFAULT).map(w => t(WX_INFO[w].n)).join(' · ') || t('keine Art ausgewählt')
            : r.k === 'disaster'
              ? t('Mit Ton als orange Karte')
              : '';
    const canOpen = admin || !r.e;
    return (
      <Pressable key={r.k} style={({pressed}) => [styles.li, pressed && canOpen && {opacity: 0.7}]} onPress={() => (canOpen ? setEdit(r) : askConfirm({title: t(info.n), text: t('Notfälle kann nur {name} ändern.', {name: nameOf(view.admin)}), actions: [{label: t('OK')}]}))}>
        <View style={{flex: 1}}>
          <Text style={[styles.liTitle, none && styles.muted]}>{info.icon + '  ' + t(info.n)}</Text>
          {sub ? <Text style={styles.liSub}>{sub}</Text> : null}
          {house && HOUSE_SOUND.includes(r.k) && r.snd !== false && !none ? (
            <View style={styles.loudTag}>
              <Text style={styles.loudText}>🔊</Text>
              <Text style={styles.loudText} numberOfLines={1}>
                {t('Auch im Haus laut')}
              </Text>
            </View>
          ) : null}
          {none ? <Text style={styles.liSub}>{r.k === 'weather' || r.k === 'disaster' ? t('in Home Assistant noch nicht eingerichtet') : t('noch kein passendes Gerät')}</Text> : null}
          <View style={styles.who}>
            {r.u.length ? (
              names(r.u).map(n => (
                <Text key={n} style={styles.av}>
                  {n}
                </Text>
              ))
            ) : (
              <Text style={styles.liSub}>{t('niemand')}</Text>
            )}
          </View>
        </View>
        <Text style={styles.chev}>{canOpen ? '›' : '🔒'}</Text>
      </Pressable>
    );
  };
  // „Tür nachts geöffnet“ abgeschaltet (User 18.11.): Türen nur bei scharfer Alarmanlage
  const ordered = RULE_ORDER.filter(k => k !== 'door_night').map(k => view.rules.find(r => r.k === k)).filter((r): r is HaRule => !!r);
  return (
    <>
      {saving ? <Text style={styles.saving}>{t('Speichert …')}</Text> : null}
      {/* Meldestufen (19.11., Entwurf docs/entwuerfe/zuhause-meldestufen.png): die Stufe hängt fest am Vorfall */}
      <Text style={[styles.sec, {color: '#ff6b5a'}]}>{t('STUFE 1 · ALARM – VOLLBILD, LAUT, AUCH BEI STUMM')}</Text>
      <View style={[styles.list, styles.listRed]}>
        {ordered.filter(r => RULE_LEVEL[r.k] === 1).map(row)}
        {/* 19.12. (Entwurf docs/entwuerfe/alarm-modi.png Bild 4): Zeiten + Sensoren der Alarmanlage, nur Verwalter, Add-on ab 1.24.0 */}
        {ac && admin ? (
          <Pressable style={({pressed}) => [styles.li, pressed && {opacity: 0.7}]} onPress={() => setAcOpen(true)}>
            <View style={{flex: 1}}>
              <Text style={styles.liTitle}>{'⏱  ' + t('Alarmanlage: Zeiten & Sensoren')}</Text>
              <Text style={styles.liSub}>{acSub}</Text>
            </View>
            <Text style={styles.chev}>›</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={[styles.sec, {color: '#ff8c1a'}]}>{t('STUFE 2 · GEFAHR – ORANGE KARTE, NORMALER TON')}</Text>
      <View style={[styles.list, styles.listOrange]}>{ordered.filter(r => RULE_LEVEL[r.k] === 2).map(row)}</View>
      <Text style={styles.sec}>{t('STUFE 3 · HINWEIS – OHNE TON, NUR IN DEN MELDUNGEN')}</Text>
      <View style={styles.list}>{ordered.filter(r => RULE_LEVEL[r.k] === 3).map(row)}</View>
      <Text style={styles.hint}>
        {admin
          ? t('Stufe 1 klingelt laut wie ein Anruf und wiederholt sich alle 2 Minuten, bis jemand „Ich kümmere mich“ tippt. Stufe 2 erinnert alle 10 Minuten, bis jemand „Erledigt“ tippt. Hinweise stehen nur in den Meldungen (Glocke oben auf der Zuhause-Seite).')
          : t('Bei Hinweisen kannst du dich selbst an- und abmelden. Alles andere stellt {name} ein.', {name: nameOf(view.admin)})}
      </Text>
      <Modal visible={acOpen} transparent animationType="slide" onRequestClose={() => setAcOpen(false)}>
        <Pressable style={styles.dim} onPress={() => setAcOpen(false)} />
        {acOpen && ac ? <AlarmCfgSheet cfg={ac} doors={doors} motions={motions} onSave={saveAc} /> : null}
      </Modal>
      <Modal visible={!!edit} transparent animationType="slide" onRequestClose={() => setEdit(null)}>
        <Pressable style={styles.dim} onPress={() => setEdit(null)} />
        {edit ? <RuleSheet rule={edit} view={view} me={me} admin={admin} nameOf={nameOf} doors={doors} house={house} onSave={save} /> : null}
      </Modal>
    </>
  );
}

// Ziffernfeld für den Code von Alarmo (24.12.): auch im Vollbild-Alarm (dort ohne eigenes Fenster, iOS: kein zweites Modal)
export function CodePad({title, onDone, onCancel, light}: {title: string; onDone: (code: string) => void; onCancel: () => void; light?: boolean}) {
  const [code, setCode] = useState('');
  const insets = useSafeAreaInsets();
  const key = (k: string) => (k === '⌫' ? setCode(c => c.slice(0, -1)) : setCode(c => (c.length < 12 ? c + k : c)));
  const tc = light ? '#fff' : colors.textPrimary;
  return (
    <View style={{paddingBottom: light ? 0 : insets.bottom + 16}}>
      <Text style={[styles.padTitle, {color: tc}]}>{title}</Text>
      <Text style={[styles.padDots, {color: tc}]}>{code ? '●'.repeat(code.length) : ' '}</Text>
      <View style={styles.padGrid}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) =>
          k ? (
            <Pressable key={i} onPress={() => key(k)} style={({pressed}) => [styles.padKey, light && styles.padKeyLight, pressed && {opacity: 0.6}]}>
              <Text style={[styles.padKeyText, {color: tc}]}>{k}</Text>
            </Pressable>
          ) : (
            <View key={i} style={[styles.padKey, styles.padKeyEmpty]} />
          ),
        )}
      </View>
      <Pressable disabled={!code} onPress={() => onDone(code)} style={({pressed}) => [styles.padGo, !code && {opacity: 0.45}, pressed && {opacity: 0.7}]}>
        <Text style={styles.padGoText}>{t('Bestätigen')}</Text>
      </Pressable>
      <Pressable onPress={onCancel} hitSlop={8}>
        <Text style={[styles.padCancel, {color: tc}]}>{t('Abbrechen')}</Text>
      </Pressable>
    </View>
  );
}

// Zahnrad direkt links neben dem Alarm-Schild (User 24.12.: „die Einstellung muss neben das Alarmschild“, gleicher Knopf wie oben
// auf der Chat-Seite): öffnet „Zeiten & Sensoren“. Nur der Verwalter, nur mit Add-on ab 1.24.0 (view.ac).
// Gespeichert ist es, sobald eine neuere Fassung der Regeln kommt; sonst nach 6 s noch einmal schicken (Nachhol-Weg wie RulesPage).
export function AlarmCfgButton({view, me, doors, motions, onSave}: {view: HaRulesView | null; me: string; doors: HaItem[]; motions: HaItem[]; onSave: (rules: HaRule[], ac: AlarmCfg) => void}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<{v: number; rules: HaRule[]; ac: AlarmCfg} | null>(null);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const newer = !!view && !!saving && view.v > saving.v;
  useEffect(() => {
    if (!saving || newer) {
      setSaving(null);
      return;
    }
    const again = setTimeout(() => saveRef.current(saving.rules, saving.ac), 6000);
    const giveUp = setTimeout(() => setSaving(null), 20000);
    return () => {
      clearTimeout(again);
      clearTimeout(giveUp);
    };
  }, [saving, newer]);
  if (!view?.ac || view.admin !== me) {
    return null;
  }
  const ac = view.ac;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={14} accessibilityRole="button" accessibilityLabel={t('Alarmanlage: Zeiten & Sensoren')} style={({pressed}) => [styles.gearBox, pressed && styles.gearPressed]}>
        <GearIcon size={13} color={GEAR_BAR} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.dim} onPress={() => setOpen(false)} />
        {open ? (
          <AlarmCfgSheet
            cfg={ac}
            doors={doors}
            motions={motions}
            onSave={c => {
              const next = {...c, set: 1 as const};
              setSaving({v: view.v, rules: view.rules, ac: next});
              onSave(view.rules, next);
              setOpen(false);
            }}
          />
        ) : null}
      </Modal>
    </>
  );
}
// wie HeaderMenu: Glas-Optiken Kästchen in Akzentfarbe, Neon dunkler Knopf mit grünem Zahnrad
const GEAR_BG = colors.glass ? colors.neonGreen : colors.surface;
const GEAR_BAR = colors.glass ? colors.onNeon : colors.neonGreen;

// Einstellungen der Alarmanlage (19.12.): Zeit zum Rausgehen („Abwesend“), Zeit zum Ausschalten + welche Türen sie bekommen,
// welche Bewegungsmelder bei „Abwesend“ mitzählen (Haustiere!)
function AlarmCfgSheet({cfg, doors, motions, onSave}: {cfg: AlarmCfg; doors: HaItem[]; motions: HaItem[]; onSave: (c: AlarmCfg) => void}) {
  const [c, setC] = useState<AlarmCfg>(cfg);
  const insets = useSafeAreaInsets();
  const seg = (opts: number[], val: number, set: (n: number) => void) => (
    <View style={styles.chips}>
      {opts.map(n => (
        <Pressable key={n} onPress={() => set(n)} style={[styles.chip, val === n && styles.chipOn]}>
          <Text style={[styles.chipText, val === n && styles.chipTextOn]}>{n === 0 ? t('Aus') : n >= 120 ? t('{n} Min.', {n: n / 60}) : n + ' s'}</Text>
        </Pressable>
      ))}
    </View>
  );
  const tog = (key: 'entryIds' | 'motionOff', id: string) => setC(x => ({...x, [key]: x[key].includes(id) ? x[key].filter(y => y !== id) : [...x[key], id]}));
  const sw = (on: boolean, red?: boolean) => (
    <View style={[styles.sw, red && styles.swRed, on && styles.swOn]}>
      <View style={[styles.swKnob, on && styles.swKnobOn]} />
    </View>
  );
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView contentContainerStyle={{paddingBottom: insets.bottom + 24}} bounces={false}>
        <Text style={styles.sheetTitle}>{'⏱  ' + t('Alarmanlage')}</Text>
        <Text style={styles.lbl}>{t('ZEIT ZUM RAUSGEHEN (ABWESEND)')}</Text>
        {seg(EXIT_OPTS, c.exit, n => setC(x => ({...x, exit: n})))}
        <Text style={styles.lbl}>{t('ZEIT ZUM AUSSCHALTEN BEIM HEIMKOMMEN')}</Text>
        {seg(ENTRY_OPTS, c.entry, n => setC(x => ({...x, entry: n})))}
        {c.entry ? (
          <>
            <Text style={styles.cfgHint}>{t('Nur Türen mit Haken geben Zeit zum Ausschalten. Alle anderen Türen und Fenster lösen sofort aus.')}</Text>
            {doors.length ? (
              doors.map(d => (
                <Pressable key={d.id} style={styles.cfgRow} onPress={() => tog('entryIds', d.id)}>
                  <Text style={styles.cfgName}>{'🚪  ' + d.n}</Text>
                  {sw(c.entryIds.includes(d.id))}
                </Pressable>
              ))
            ) : (
              <Text style={styles.liSub}>{t('Noch keine Tür eingerichtet.')}</Text>
            )}
          </>
        ) : null}
        {motions.length ? (
          <>
            <Text style={styles.lbl}>{t('BEWEGUNGSMELDER')}</Text>
            <Text style={styles.cfgHint}>{t('Gilt nur bei „Abwesend“. Bei „Nacht“ löst Bewegung nie Alarm aus.')}</Text>
            {motions.map(d => (
              <Pressable key={d.id} style={styles.cfgRow} onPress={() => tog('motionOff', d.id)}>
                <Text style={styles.cfgName}>{'🏃  ' + t('{name} löst Alarm aus', {name: d.n})}</Text>
                {sw(!c.motionOff.includes(d.id), true)}
              </Pressable>
            ))}
            <Text style={styles.cfgHint}>{t('Grün = ja, Rot = nein. Haustier zu Hause? Melder in seinem Raum auf Rot stellen.')}</Text>
          </>
        ) : null}
        <Pressable style={({pressed}) => [styles.save, pressed && {opacity: 0.85}]} onPress={() => onSave(c)}>
          <Text style={styles.saveText}>{t('Speichern')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function RuleSheet({rule, view, me, admin, nameOf, doors, house, onSave}: {rule: HaRule; view: HaRulesView; me: string; admin: boolean; nameOf: (u: string) => string; doors: HaItem[]; house?: HouseDevs; onSave: (r: HaRule) => void}) {
  const [r, setR] = useState<HaRule>(rule);
  const insets = useSafeAreaInsets();
  const info = RULE_INFO[r.k];
  const toggle = (u: string) => setR(x => ({...x, u: x.u.includes(u) ? x.u.filter(y => y !== u) : [...x.u, u]}));
  const step = (k: 'from' | 'till', d: number) => setR(x => ({...x, [k]: ((x[k] ?? (k === 'from' ? 1320 : 360)) + d + 1440) % 1440}));
  const allDoors = !r.ids?.length;
  const doorOn = (id: string) => allDoors || !!r.ids?.includes(id);
  const toggleDoor = (id: string) =>
    setR(x => {
      const cur = x.ids?.length ? x.ids : doors.map(d => d.id);
      const next = cur.includes(id) ? cur.filter(y => y !== id) : [...cur, id];
      return {...x, ids: next.length === doors.length ? [] : next};
    });
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView contentContainerStyle={{paddingBottom: insets.bottom + 24}} bounces={false}>
        <Text style={styles.sheetTitle}>{info.icon + '  ' + t(info.n)}</Text>
        <Text style={styles.lbl}>{t('WER BEKOMMT DIE MELDUNG?')}</Text>
        <View style={styles.chips}>
          {view.people.map(u => {
            const on = r.u.includes(u);
            const can = admin || u === me;
            return (
              <Pressable key={u} disabled={!can} onPress={() => toggle(u)} style={[styles.chip, on && styles.chipOn, !can && {opacity: 0.45}]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{nameOf(u)}</Text>
              </Pressable>
            );
          })}
        </View>
        {admin && r.k === 'door_night' ? (
          <>
            <Text style={styles.lbl}>{t('WANN?')}</Text>
            <View style={styles.time}>
              {(['from', 'till'] as const).map(k => (
                <View key={k} style={styles.timeBox}>
                  <Text style={styles.liSub}>{k === 'from' ? t('von') : t('bis')}</Text>
                  <View style={styles.timeRow}>
                    <Pressable hitSlop={8} onPress={() => step(k, -30)} style={styles.stepBtn}>
                      <Text style={styles.stepText}>−</Text>
                    </Pressable>
                    <Text style={styles.timeVal}>{hhmm(r[k] ?? (k === 'from' ? 1320 : 360))}</Text>
                    <Pressable hitSlop={8} onPress={() => step(k, 30)} style={styles.stepBtn}>
                      <Text style={styles.stepText}>+</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
            <Text style={styles.lbl}>{t('WELCHE TÜREN?')}</Text>
            {doors.length ? (
              <View style={styles.list}>
                {doors.map(d => (
                  <Pressable key={d.id} style={styles.li} onPress={() => toggleDoor(d.id)}>
                    <Text style={[styles.liTitle, {flex: 1}]}>{d.a ? `${d.a} · ${d.n}` : d.n}</Text>
                    <Text style={[styles.check, !doorOn(d.id) && {color: colors.iconMuted}]}>{doorOn(d.id) ? '✓' : '○'}</Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.liSub}>{t('Noch keine Türsensoren in Home Assistant – sobald welche da sind, gelten alle Türen.')}</Text>
            )}
          </>
        ) : null}
        {admin && r.k === 'weather' ? (
          <>
            {/* Wetterwarnung (06.12., Entwurf docs/entwuerfe/zuhause-wetterwarnung.png Bild 3): welche Arten gemeldet werden */}
            <Text style={styles.lbl}>{t('WELCHE WARNUNGEN?')}</Text>
            <View style={styles.list}>
              {WX_ORDER.map(w => {
                const on = (r.w ?? WX_DEFAULT).includes(w);
                return (
                  <Pressable key={w} style={styles.li} onPress={() => setR(x => {
                    const cur = x.w ?? WX_DEFAULT;
                    return {...x, w: WX_ORDER.filter(y => (y === w ? !on : cur.includes(y)))};
                  })}>
                    <Text style={[styles.liTitle, {flex: 1}]}>{WX_INFO[w].icon + '  ' + t(WX_INFO[w].n)}</Text>
                    <Text style={[styles.check, !on && {color: colors.iconMuted}]}>{on ? '✓' : '○'}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.segHint}>{t('Amtliche Warnungen des Deutschen Wetterdienstes für deinen Ort. Immer ohne Ton.')}</Text>
          </>
        ) : null}
        {r.k === 'disaster' ? (
          <Text style={styles.segHint}>{t('Amtliche Warnungen (NINA) für deinen Ort – zum Beispiel Großbrand, Hochwasser oder Bombenfund. Jede Warnung kommt mit Ton als orange Karte.')}</Text>
        ) : null}
        {admin && r.k === 'window_open' ? (
          <>
            <Text style={styles.lbl}>{t('MELDEN NACH')}</Text>
            <View style={styles.chips}>
              {[5, 15, 30, 60].map(n => (
                <Pressable key={n} onPress={() => setR(x => ({...x, min: n}))} style={[styles.chip, r.min === n && styles.chipOn]}>
                  <Text style={[styles.chipText, r.min === n && styles.chipTextOn]}>{t('{n} Min.', {n})}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        {house && HOUSE_SOUND.includes(r.k) ? <HouseSection r={r} admin={admin} house={house} onToggle={() => setR(x => ({...x, snd: x.snd === false ? undefined : false}))} /> : null}
        <Pressable style={({pressed}) => [styles.save, pressed && {opacity: 0.8}]} onPress={() => onSave(r)}>
          <Text style={styles.saveText}>{t('Speichern')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

// „Im Haus“ im Regel-Fenster (25.12.): Schalter „Auch im Haus laut“ (nur Verwalter) + Probealarm 3 Sek. leise
const HOUSE_TEXT: Partial<Record<RuleKind, string>> = {
  alarm: 'Radios und Sirene spielen den Einbruch-Ton, bis sich jemand kümmert oder die Alarmanlage ausgeschaltet wird – auch nachts, auch wenn alle Handys lautlos sind.',
  water: 'Radios und Sirene spielen den Wasser-Ton, bis sich jemand kümmert oder der Melder wieder trocken ist – auch nachts, auch wenn alle Handys lautlos sind.',
  smoke: 'Radios und Sirene spielen den Feuer-Ton, bis sich jemand kümmert oder der Melder wieder Ruhe gibt – auch nachts, auch wenn alle Handys lautlos sind.',
};
function HouseSection({r, admin, house, onToggle}: {r: HaRule; admin: boolean; house: HouseDevs; onToggle: () => void}) {
  const on = r.snd !== false;
  const [now, setNow] = useState(Date.now());
  const snd = house.snd?.k === r.k ? house.snd : null;
  const waiting = !!snd && !snd.res && now - snd.at < 15000;
  useEffect(() => {
    if (!snd || snd.res) {
      return;
    }
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [snd]);
  const devs = [...house.radios.map(n => '📻 ' + n), ...house.sirens.map(n => '🚨 ' + n)];
  const res = snd?.res;
  const resText = !snd
    ? ''
    : waiting
      ? t('Spielt …')
      : !res
        ? t('Keine Antwort vom Zuhause – bitte nochmal tippen.')
        : res.deny
          ? t('Den Probealarm darf nur der Verwalter auslösen.')
          : res.busy
            ? t('Gerade läuft ein echter Alarm – kein Probealarm.')
            : res.ok.length
              ? t('Gespielt auf: {list}', {list: res.ok.join(', ')}) + (res.no.length ? '\n' + t('Nicht erreicht: {list}', {list: res.no.join(', ')}) : '')
              : t('Nichts hat gespielt. Radios und Sirene prüfen (Strom, WLAN).');
  return (
    <>
      <Text style={styles.lbl}>{t('IM HAUS')}</Text>
      <Pressable disabled={!admin} onPress={onToggle} style={[styles.houseBox, !admin && {opacity: 0.6}]}>
        <View style={{flex: 1}}>
          <Text style={styles.liTitle}>{t('Auch im Haus laut')}</Text>
          <Text style={styles.liSub}>{t(HOUSE_TEXT[r.k] ?? '')}</Text>
          <Text style={styles.houseDevs}>{devs.length ? devs.join(' · ') : t('Noch kein Radio und keine Sirene gefunden.')}</Text>
        </View>
        <View style={[styles.sw, on && styles.swOn, {marginLeft: 10}]}>
          <View style={[styles.swKnob, on && styles.swKnobOn]} />
        </View>
      </Pressable>
      {!admin ? <Text style={styles.segHint}>{t('Ändern kann nur der Verwalter.')}</Text> : null}
      {admin && devs.length ? (
        <View style={[styles.houseBox, {marginTop: 8}]}>
          <View style={{flex: 1}}>
            <Text style={styles.liTitle}>{t('Probealarm')}</Text>
            <Text style={styles.liSub}>{t('3 Sek. leise über Radios und Sirene. So prüfst du, ob alles im Haus mitspielt.')}</Text>
            {resText ? <Text style={[styles.houseDevs, res && !res.ok.length && !waiting && {color: '#ff9128'}]}>{resText}</Text> : null}
          </View>
          <Pressable disabled={waiting} onPress={() => house.onTest(r.k)} style={({pressed}) => [styles.testBtn, (pressed || waiting) && {opacity: 0.6}]}>
            <Text style={styles.testText}>{t('Testen')}</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Rahmen am View statt am Text (Android schnitt das letzte Wort ab, wenn der Text selbst den Rahmen trug)
  loudTag: {flexDirection: 'row', gap: 5, alignSelf: 'flex-start', marginTop: 5, borderWidth: 1, borderColor: 'rgba(255,145,40,0.55)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2},
  loudText: {color: '#ffc07a', fontSize: 11.5, fontWeight: '800'},
  houseBox: {flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 12},
  houseDevs: {color: colors.textPrimary, fontSize: 12.5, marginTop: 6, lineHeight: 18},
  testBtn: {marginLeft: 10, borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9},
  testText: {color: colors.textPrimary, fontWeight: '800', fontSize: 14},
  shVia: {position: 'absolute', bottom: -18, alignSelf: 'center', color: colors.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 1.2},
  padTitle: {fontSize: 17, fontWeight: '800', textAlign: 'center', marginTop: 4},
  padDots: {fontSize: 22, letterSpacing: 6, textAlign: 'center', marginVertical: 12, minHeight: 30},
  padGrid: {flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10},
  padKey: {width: '31%', borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingVertical: 13, alignItems: 'center'},
  padKeyLight: {borderColor: 'rgba(255,255,255,0.6)', paddingVertical: 8}, // im Vollbild-Alarm kompakter
  padKeyEmpty: {borderWidth: 0},
  padKeyText: {fontSize: 22, fontWeight: '700'},
  padGo: {marginTop: 16, borderRadius: 14, backgroundColor: colors.neonGreen, paddingVertical: 14, alignItems: 'center'},
  padGoText: {color: colors.onNeon, fontSize: 16, fontWeight: '900'},
  padCancel: {textAlign: 'center', fontSize: 15, fontWeight: '700', marginTop: 14},
  gearBox: {width: 19, height: 19, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: GEAR_BG, borderWidth: 1, borderColor: GEAR_BAR},
  gearPressed: {opacity: 0.7, transform: [{scale: 0.95}]},
  shield: {width: 96, height: 110, alignItems: 'center', justifyContent: 'center', paddingBottom: 10},
  shSvg: {position: 'absolute', left: -10, top: -10},
  shTitle: {color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 1.5},
  shState: {color: '#fff', fontSize: 15, fontWeight: '900', letterSpacing: 1.5, marginTop: -1},
  shOffText: {color: '#ffb3aa'},
  shSub: {color: 'rgba(255,255,255,0.75)', fontSize: 8.5, fontWeight: '700', marginTop: 2},
  shMode: {color: '#fff', fontSize: 9.5, fontWeight: '900', letterSpacing: 1, marginTop: 1},
  arm: {flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 20, padding: 16, borderWidth: 2, marginBottom: 6, overflow: 'hidden'},
  armOff: {backgroundColor: colors.surface, borderColor: colors.accentText},
  armOn: {backgroundColor: '#3a120e', borderColor: RED},
  armFill: {position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,90,71,0.35)'},
  armFillOff: {backgroundColor: 'rgba(189,252,77,0.25)'},
  armIcon: {fontSize: 28},
  armTitle: {fontSize: 18, fontWeight: '900'},
  armSub: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  armSubOn: {color: '#f0c9c3', fontSize: 13, marginTop: 2},
  wait: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 30},
  saving: {color: colors.accentText, fontSize: 13, fontWeight: '700', marginTop: 4},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 16, marginBottom: 7, marginHorizontal: 2},
  list: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 16, overflow: 'hidden'},
  listRed: {borderColor: '#5a2620', backgroundColor: 'rgba(90,20,14,0.25)'},
  listOrange: {borderColor: '#6a4010', backgroundColor: 'rgba(255,140,26,0.10)'},
  li: {flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 10},
  liTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  liSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 3},
  muted: {opacity: 0.55},
  who: {flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6},
  av: {fontSize: 12, fontWeight: '800', color: colors.textPrimary, backgroundColor: colors.surfaceAlt, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9, overflow: 'hidden'},
  chev: {color: colors.textSecondary, fontSize: 20, fontWeight: '600'},
  hint: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 14, marginHorizontal: 2},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  sheet: {maxHeight: '88%', backgroundColor: isGlass ? colors.sheet : colors.card /* deckend wie HomeSay (06.12.: Liste schien durch) */, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  sheetTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  lbl: {color: colors.textSecondary, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginTop: 18, marginBottom: 8},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line},
  chipOn: {backgroundColor: colors.neonGreen, borderColor: colors.accentText},
  chipText: {color: colors.textPrimary, fontSize: 14, fontWeight: '800'},
  chipTextOn: {color: colors.onNeon},
  seg: {flexDirection: 'row', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 3},
  segBtn: {flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 11},
  segOn: {backgroundColor: colors.neonGreen},
  segRed: {backgroundColor: '#ff4d3d'},
  segText: {color: colors.textPrimary, fontWeight: '800', fontSize: 14},
  segHint: {color: colors.textSecondary, fontSize: 12.5, marginTop: 7, lineHeight: 17},
  time: {flexDirection: 'row', gap: 9},
  timeBox: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 10},
  timeRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4},
  timeVal: {color: colors.textPrimary, fontSize: 20, fontWeight: '900'},
  stepBtn: {width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center'},
  stepText: {color: colors.accentText, fontSize: 20, fontWeight: '800'},
  check: {color: colors.accentText, fontSize: 17, fontWeight: '900'},
  save: {marginTop: 22, backgroundColor: colors.neonGreen, borderRadius: 14, paddingVertical: 14, alignItems: 'center'},
  saveText: {color: colors.onNeon, fontWeight: '900', fontSize: 15.5},
  cfgHint: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginBottom: 6},
  cfgRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line},
  cfgName: {flex: 1, color: colors.textPrimary, fontSize: 15},
  sw: {width: 44, height: 26, borderRadius: 13, backgroundColor: colors.line, padding: 3},
  swOn: {backgroundColor: '#4CC777'},
  swRed: {backgroundColor: '#FF453A'},
  swKnob: {width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff'},
  swKnobOn: {alignSelf: 'flex-end'},
});
