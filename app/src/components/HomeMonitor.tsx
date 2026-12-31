// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Überwachung intern (User 14.12., Entwurf docs/entwuerfe/zuhause-ueberwachung.png): Seite mit Gesamtstand, Internet
// (24 Stunden als Striche), WLAN (Funknetze der FRITZ!Box + Mesh-Würfel) und den überwachten Geräten; „Geräte auswählen“
// öffnet die Auswahl von unten. Geprüft wird im Zuhause-Add-on jede Minute, Meldung erst nach 3 Fehlversuchen.
import React, {useEffect, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Modal, ScrollView, Switch} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import {MON_FAILS, type MonDev, type MonSet, type MonSt, type MonView} from '../home/haMon';

const GREEN = '#5DD67A';
const ORANGE = '#FF9F43';
const RED = '#FF3B30';
const dot = (s: MonSt) => (s === 'ok' ? GREEN : s === 'slow' ? ORANGE : s === 'down' ? RED : colors.iconMuted);
const clock = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});
function dur(ms: number) {
  const min = Math.max(1, Math.round(ms / 60e3));
  return min < 120 ? t('{n} Min.', {n: min}) : min < 2880 ? t('{n} Std.', {n: Math.round(min / 60)}) : t('{n} Tagen', {n: Math.round(min / 1440)});
}

// Was gerade weg ist (für Kugel + Gesamtstand); Mesh-Würfel zählen nur, solange WLAN überwacht wird
export function monProblems(v: MonView | null): number {
  if (!v) {
    return 0;
  }
  const devs = v.devs.filter(d => d.w && (d.st === 'down' || (d.z && d.bat !== undefined && d.bat <= BAT_LOW)) && (d.g !== 'wlan' || v.wlan)).length;
  const bands = v.wlan ? (v.bands ?? []).filter(b => !b.on).length : 0;
  return devs + bands + (v.inet && v.net?.st === 'down' ? 1 : 0);
}

function Row({d}: {d: MonDev}) {
  const sub =
    d.st === 'down'
      ? t('weg seit {t} · {n}× geprüft', {t: clock(d.since ?? Date.now()), n: Math.max(MON_FAILS, d.f ?? MON_FAILS)})
      : d.st === 'unk'
        ? d.f
          ? t('keine Antwort · {n}× geprüft', {n: d.f})
          : t('noch nicht geprüft')
        : [d.ip, d.ms !== undefined ? (d.ms < 1 ? '< 1 ms' : `${d.ms} ms`) : '', d.st === 'slow' ? t('langsam') : ''].filter(Boolean).join(' · ');
  return (
    <View style={[styles.item, d.st === 'down' && styles.itemRed]}>
      <View style={[styles.dot, {backgroundColor: dot(d.st)}]} />
      <View style={{flex: 1}}>
        <Text style={styles.itemName} numberOfLines={1}>
          {d.n}
        </Text>
        <Text style={[styles.itemSub, d.st === 'down' && {color: RED}]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </View>
  );
}

// Funk-Geräte (25.12., Entwurf docs/entwuerfe/ueberwachung-funk.png): keine Adresse – Erreichbarkeit nach „zuletzt gemeldet“, Batterie rechts
const BAT_LOW = 20;
function ago(ms: number) {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60e3));
  return m < 1 ? t('gerade eben') : m < 120 ? t('vor {n} Min.', {n: m}) : t('vor {n} Std.', {n: Math.round(m / 60)});
}
function Battery({p, warn}: {p: number; warn: boolean}) {
  const c = warn ? ORANGE : GREEN;
  return (
    <View style={styles.batWrap}>
      <View style={[styles.bat, warn && {borderColor: ORANGE}]}>
        <View style={{width: `${Math.max(4, Math.min(100, p))}%`, height: '100%', backgroundColor: c, borderRadius: 1}} />
      </View>
      <View style={[styles.batTip, warn && {backgroundColor: ORANGE}]} />
      <Text style={[styles.batText, warn && {color: ORANGE}]}>{`${p} %`}</Text>
    </View>
  );
}
function ZigRow({d}: {d: MonDev}) {
  const low = d.bat !== undefined && d.bat <= BAT_LOW;
  const down = d.st === 'down';
  const sub = down
    ? d.id.startsWith('siren.')
      ? t('nicht erreichbar seit {t}', {t: clock(d.since ?? Date.now())})
      : t('seit {d} kein Messwert', {d: dur(Date.now() - (d.since ?? d.seen ?? Date.now()))})
    : low
      ? t('Batterie schwach – bald wechseln')
      : d.t !== undefined
        ? (d.seen ? t('Messwert {w}', {w: ago(d.seen)}) + ' · ' : '') + `${String(Math.round(d.t * 10) / 10).replace('.', ',')}°`
        : d.st === 'unk'
          ? t('noch nicht geprüft')
          : t('erreichbar') + (d.seen ? ' · ' + t('zuletzt gemeldet {w}', {w: ago(d.seen)}) : '');
  return (
    <View style={[styles.item, down ? styles.itemRed : low ? styles.itemOrange : null]}>
      <View style={[styles.dot, {backgroundColor: down ? RED : low ? ORANGE : dot(d.st)}]} />
      <View style={{flex: 1}}>
        <Text style={styles.itemName} numberOfLines={1}>
          {d.n}
        </Text>
        <Text style={[styles.itemSub, down ? {color: RED} : low ? {color: ORANGE} : null]} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {d.bat !== undefined ? <Battery p={d.bat} warn={low} /> : null}
    </View>
  );
}

export function MonitorPage({v, onPick}: {v: MonView | null; onPick: () => void}) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick(x => x + 1), 15000); // „zuletzt vor … s“ mitzählen
    return () => clearInterval(id);
  }, []);
  if (!v) {
    return <Text style={styles.empty}>{t('Wird geladen …')}</Text>;
  }
  const bad = monProblems(v);
  const watched = v.devs.filter(d => d.w);
  const mesh = watched.filter(d => d.g === 'wlan');
  const zig = watched.filter(d => d.z).sort((a, b) => Number(b.st === 'down') - Number(a.st === 'down'));
  const devs = watched.filter(d => d.g !== 'wlan' && !d.z).sort((a, b) => Number(b.st === 'down') - Number(a.st === 'down'));
  const ago = v.at ? Math.max(0, Math.round((Date.now() - v.at) / 1000)) : -1;
  const net = v.net;
  const hb = (net?.hb ?? '').padStart(48, '2').slice(-48);
  const lastOut = net?.outs.length ? net.outs[net.outs.length - 1] : null;
  return (
    <View>
      <View style={[styles.sum, bad ? styles.sumBad : null]}>
        <View style={[styles.sumIcon, {backgroundColor: bad ? ORANGE : GREEN}]}>
          <Text style={styles.sumIconText}>{bad ? '!' : '✓'}</Text>
        </View>
        <View style={{flex: 1}}>
          <Text style={styles.sumTitle}>{bad ? (bad === 1 ? t('1 Problem · Rest in Ordnung') : t('{n} Probleme', {n: bad})) : t('Alles in Ordnung')}</Text>
          <Text style={styles.sumSub}>
            {ago < 0 ? t('Erste Prüfung läuft …') : ago < 90 ? t('Jede Minute geprüft · zuletzt vor {n} s', {n: ago}) : t('Jede Minute geprüft · zuletzt vor {n} Min.', {n: Math.round(ago / 60)})}
          </Text>
        </View>
      </View>

      {zig.length ? (
        <>
          <Text style={styles.sec}>{t('FUNK-GERÄTE (ZIGBEE)')}</Text>
          {zig.map(d => (
            <ZigRow key={d.id} d={d} />
          ))}
        </>
      ) : null}

      {v.inet && net ? (
        <>
          <Text style={styles.sec}>{t('INTERNET')}</Text>
          <View style={[styles.card, net.st === 'down' && styles.itemRed]}>
            <View style={styles.cardHead}>
              <View style={[styles.dot, {backgroundColor: dot(net.st)}]} />
              <Text style={styles.itemName} numberOfLines={1}>
                {net.st === 'down' ? t('Weg seit {t}', {t: clock(net.since ?? Date.now())}) : net.since ? t('Verbunden seit {d}', {d: dur(Date.now() - net.since)}) : t('Verbunden')}
              </Text>
              {net.dn ? <Text style={styles.speed}>{`${net.dn} / ${net.up ?? '–'} Mbit/s`}</Text> : null}
            </View>
            <View style={styles.bars}>
              {hb.split('').map((c, i) => (
                <View key={i} style={[styles.bar, {backgroundColor: c === '1' ? RED : c === '0' ? GREEN : colors.line, opacity: c === '0' ? 0.7 : 1}]} />
              ))}
            </View>
            <View style={styles.barLegend}>
              <Text style={styles.legend}>{t('vor 24 Std.')}</Text>
              {lastOut ? <Text style={[styles.legend, {color: RED}]}>{`${clock(lastOut[0])} · ${dur((lastOut[1] || Date.now()) - lastOut[0] + 60e3)} ${t('weg')}`}</Text> : <Text style={styles.legend}>{t('kein Ausfall')}</Text>}
              <Text style={styles.legend}>{t('jetzt')}</Text>
            </View>
          </View>
        </>
      ) : null}

      {v.wlan && (v.bands?.length || mesh.length) ? (
        <>
          <Text style={styles.sec}>{t('WLAN')}</Text>
          {v.bands?.length ? (
            <View style={[styles.item, v.bands.some(b => !b.on) && styles.itemRed]}>
              <View style={[styles.dot, {backgroundColor: v.bands.every(b => b.on) ? GREEN : RED}]} />
              <View style={{flex: 1}}>
                <Text style={styles.itemName}>{t('FRITZ!Box-Funknetze')}</Text>
                <Text style={styles.itemSub} numberOfLines={2}>
                  {v.bands.map(b => `${b.n}: ${b.on ? t('an') : t('aus')}`).join(' · ')}
                </Text>
              </View>
            </View>
          ) : null}
          {mesh.map(d => (
            <Row key={d.id} d={d} />
          ))}
        </>
      ) : null}

      <Text style={styles.sec}>{t('GERÄTE · {n} ÜBERWACHT', {n: devs.length})}</Text>
      {devs.length ? devs.map(d => <Row key={d.id} d={d} />) : <Text style={styles.empty}>{t('Noch kein Gerät ausgewählt.')}</Text>}
      <Pressable style={({pressed}) => [styles.pick, pressed && {opacity: 0.6}]} onPress={onPick}>
        <Text style={styles.pickText}>{t('Geräte auswählen ›')}</Text>
      </Pressable>
      {zig.length ? <Text style={styles.foot}>{t('Funk-Geräte haben keine Adresse zum Anpingen – hier zählt, wann sie sich zuletzt gemeldet haben.')}</Text> : null}
      <Text style={styles.foot}>{t('Fällt etwas aus, wird noch zweimal nachgeprüft. Erst nach 3 Fehlversuchen (etwa 3 Minuten) kommt eine Meldung. Fällt das Internet aus, kommt die Meldung, sobald es zurück ist.')}</Text>
    </View>
  );
}

// Auswahl von unten: was überwacht wird + wie gemeldet wird; jede Änderung geht sofort raus
export function MonPickSheet({v, open, onClose, onSet}: {v: MonView | null; open: boolean; onClose: () => void; onSet: (s: Omit<MonSet, 'v'>) => void}) {
  const insets = useSafeAreaInsets();
  if (!v) {
    return null;
  }
  const w = v.devs.filter(d => d.w).map(d => d.id);
  const toggle = (id: string, on: boolean) => onSet({w: on ? [...w, id] : w.filter(x => x !== id)});
  const sw = (val: boolean, set: (x: boolean) => void) => <Switch value={val} onValueChange={set} trackColor={{false: colors.line, true: colors.neonGreen + '88'}} thumbColor={val ? colors.neonGreen : colors.iconMuted} />;
  const opt = (title: string, sub: string, val: boolean, set: (x: boolean) => void, key?: string) => (
    <View key={key} style={styles.opt}>
      <View style={{flex: 1, paddingRight: 10}}>
        <Text style={styles.itemName} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={styles.itemSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {sw(val, set)}
    </View>
  );
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.shade} onPress={onClose} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 14}]}>
        <View style={styles.grab} />
        <Text style={styles.sheetTitle}>{t('Was soll überwacht werden?')}</Text>
        <Text style={styles.sheetSub}>{t('Prüfen: jede Minute · Meldung nach 3 Fehlversuchen')}</Text>
        <ScrollView style={{marginTop: 8}}>
          {opt(t('Internet'), t('Meldung „war n Min. weg“, sobald es zurück ist'), v.inet, x => onSet({inet: x}))}
          {opt(t('WLAN + Mesh-Würfel'), t('Funknetz aus oder Würfel weg'), v.wlan, x => onSet({wlan: x}))}
          <Text style={styles.sec}>{t('MELDUNG')}</Text>
          <View style={styles.chips}>
            {[true, false].map(loud => (
              <Pressable key={String(loud)} style={[styles.chip, v.loud === loud && styles.chipOn]} onPress={() => onSet({loud})}>
                <Text style={styles.chipText}>{loud ? t('Orange Karte') : t('Nur Liste')}</Text>
                <Text style={styles.chipSub}>{loud ? t('mit Ton') : t('leise')}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.sec}>{t('GERÄTE')}</Text>
          <Text style={styles.hint}>{t('Nur Geräte anhaken, die immer an sein sollten. Fernseher und Handys schlafen oft – sonst gibt es Fehlalarm.')}</Text>
          {v.devs.map(d => opt(d.n, [d.ip, d.g === 'wlan' ? t('Mesh') : ''].filter(Boolean).join(' · '), d.w, x => toggle(d.id, x), d.id))}
        </ScrollView>
        <Pressable style={styles.done} onPress={onClose}>
          <Text style={styles.doneText}>{t('Fertig')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sum: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1.5, borderColor: GREEN, backgroundColor: 'rgba(93,214,122,0.08)', padding: 14, marginTop: 10},
  sumBad: {borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)'},
  sumIcon: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  sumIconText: {color: '#111', fontSize: 20, fontWeight: '900'},
  sumTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800'},
  sumSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 16, marginBottom: 7, marginHorizontal: 2},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 12},
  cardHead: {flexDirection: 'row', alignItems: 'center', gap: 10},
  speed: {color: colors.textSecondary, fontSize: 12.5},
  bars: {flexDirection: 'row', gap: 2, marginTop: 10},
  bar: {flex: 1, height: 16, borderRadius: 2},
  barLegend: {flexDirection: 'row', justifyContent: 'space-between', marginTop: 4},
  legend: {color: colors.textSecondary, fontSize: 10.5},
  item: {flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 7},
  itemRed: {borderColor: RED, backgroundColor: 'rgba(255,59,48,0.09)'},
  itemOrange: {borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)'},
  batWrap: {flexDirection: 'row', alignItems: 'center', marginLeft: 6},
  bat: {width: 24, height: 12, borderWidth: 2, borderColor: colors.textSecondary, borderRadius: 3, padding: 1},
  batTip: {width: 3, height: 6, backgroundColor: colors.textSecondary, borderRadius: 1, marginLeft: 1},
  batText: {color: colors.textPrimary, fontSize: 13, fontWeight: '800', marginLeft: 5},
  dot: {width: 11, height: 11, borderRadius: 6},
  itemName: {color: colors.textPrimary, fontSize: 15, fontWeight: '700', flexShrink: 1},
  itemSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  empty: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 10},
  pick: {alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16, marginTop: 4},
  pickText: {color: colors.accentText, fontSize: 15, fontWeight: '800'},
  foot: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, textAlign: 'center', marginTop: 6, marginHorizontal: 10},
  shade: {flex: 1, backgroundColor: 'rgba(0,0,0,0.5)'},
  sheet: {maxHeight: '86%', backgroundColor: isGlass ? colors.sheet : colors.card /* deckend wie HomeSay */, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 12},
  sheetTitle: {color: colors.textPrimary, fontSize: 20, fontWeight: '800'},
  sheetSub: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  opt: {flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line},
  chips: {flexDirection: 'row', gap: 8},
  chip: {flex: 1, alignItems: 'center', borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingVertical: 10},
  chipOn: {borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.10)'},
  chipText: {color: colors.textPrimary, fontSize: 14, fontWeight: '800'},
  chipSub: {color: colors.textSecondary, fontSize: 12, marginTop: 2},
  hint: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginBottom: 6},
  done: {marginTop: 12, borderRadius: 14, backgroundColor: colors.neonGreen, paddingVertical: 13, alignItems: 'center'},
  doneText: {color: colors.onNeon, fontSize: 16, fontWeight: '900'},
});
