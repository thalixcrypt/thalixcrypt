// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, StyleSheet, Pressable} from 'react-native';
import {askConfirm} from './ConfirmSheet';
import {colors} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import {WX_INFO, wxKindOf, type HomeNote, type HomeWarn} from '../home/haRules';

// Meldungen-Liste (19.11., Entwurf docs/entwuerfe/zuhause-meldestufen.png Bild 3): alles, was das Zuhause gemeldet hat,
// neueste oben, nach Tagen. Farbe links = Wichtigkeit (rot Einbruch, orange Gefahr, blau Batterie, grün Alarmanlage, grau Hinweis).
const edge = (x: HomeNote) =>
  x.lv === 1 ? '#ff4d4d' : x.lv === 2 ? '#ff8c1a' : x.k === 'battery' || x.wx ? '#3b82f6' : x.k === 'arm' ? colors.neonGreen : colors.border;

const dayKey = (ms: number) => new Date(ms).toDateString();
function dayLabel(ms: number) {
  const today = new Date();
  const y = new Date(Date.now() - 86400e3);
  if (dayKey(ms) === today.toDateString()) {
    return t('HEUTE');
  }
  if (dayKey(ms) === y.toDateString()) {
    return t('GESTERN');
  }
  return new Date(ms).toLocaleDateString(dateLocale(), {weekday: 'long', day: '2-digit', month: '2-digit'}).toUpperCase();
}
const time = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});

// Gültigkeit einer amtlichen Warnung (06.12.): „heute 22:00 – morgen 10:00“, weiter weg mit Datum
export function warnSpan(w: HomeWarn): string {
  const day = (ms: number) => {
    if (dayKey(ms) === new Date().toDateString()) {
      return t('heute');
    }
    if (dayKey(ms) === new Date(Date.now() + 86400e3).toDateString()) {
      return t('morgen');
    }
    return new Date(ms).toLocaleDateString(dateLocale(), {weekday: 'short', day: '2-digit', month: '2-digit'});
  };
  const at = (ms: number) => `${day(ms)} ${time(ms)}`;
  return w.from && w.till ? `${at(w.from)} – ${at(w.till)}` : w.till ? t('bis {time}', {time: at(w.till)}) : w.from ? t('ab {time}', {time: at(w.from)}) : '';
}
// Farbe der Stufe (DWD 1 gelb … 4 violett, NINA Minor … Extreme)
export const WARN_LEVEL: Record<number, {c: string; n: string}> = {1: {c: '#ffd21f', n: 'GELB'}, 2: {c: '#ff9f1a', n: 'ORANGE'}, 3: {c: '#ff4d3d', n: 'ROT'}, 4: {c: '#b04de0', n: 'VIOLETT'}};

export function NotesPage({notes, me, nameOf, onRules}: {notes: HomeNote[] | null; me: string; nameOf: (u: string) => string; onRules: () => void}) {
  const who = (u: string) => (u === me ? t('dir') : nameOf(u)); // „erledigt von dir“, „Fehlalarm laut dir“
  const sub = (x: HomeNote) => {
    if (x.done) {
      if (x.done.keep) {
        return x.done.by === me ? t('Du kümmerst dich – Sirene läuft weiter') : t('{name} kümmert sich – Sirene läuft weiter', {name: nameOf(x.done.by)});
      }
      if (x.done.off) {
        return t('Alarm deaktiviert von {name}', {name: who(x.done.by)});
      }
      if (x.done.how === 'me' && x.lv !== 2) {
        return x.done.by === me ? t('Du kümmerst dich') : t('{name} kümmert sich', {name: nameOf(x.done.by)});
      }
      return x.done.how === 'me' ? t('erledigt von {name}', {name: who(x.done.by)}) : t('Fehlalarm laut {name}', {name: who(x.done.by)});
    }
    if (x.wx) {
      return [warnSpan(x.wx), x.wx.src].filter(Boolean).join(' · ');
    }
    if (x.lv < 3) {
      return t('noch kümmert sich niemand');
    }
    return x.d ?? '';
  };
  let last = '';
  return (
    <View>
      {notes === null ? <Text style={styles.empty}>{t('Wird geladen …')}</Text> : null}
      {notes && !notes.length ? <Text style={styles.empty}>{t('Noch keine Meldungen. Hier landet alles, was dein Zuhause meldet – Hinweise ohne Ton, Alarme mit.')}</Text> : null}
      {(notes ?? []).map(x => {
        const head = dayKey(x.at) !== last ? dayLabel(x.at) : null;
        last = dayKey(x.at);
        const s = sub(x);
        return (
          <View key={x.id}>
            {head ? <Text style={styles.sec}>{head}</Text> : null}
            <View style={[styles.row, {borderLeftColor: edge(x)}]}>
              <View style={{flex: 1}}>
                <Text style={styles.n}>{x.n}</Text>
                {s ? <Text style={[styles.d, x.lv < 3 && !x.done && {color: x.lv === 1 ? '#ff6b6b' : '#ff8c1a'}]}>{s}</Text> : null}
              </View>
              <Text style={styles.t}>{time(x.at)}</Text>
            </View>
          </View>
        );
      })}
      <Pressable onPress={onRules} hitSlop={8} style={({pressed}) => [styles.rules, pressed && {opacity: 0.7}]}>
        <Text style={styles.rulesText}>{t('Wer bekommt was? Einstellen ›')}</Text>
      </Pressable>
    </View>
  );
}

// Blaue Karte oben auf Zuhause (06.12., Entwurf docs/entwuerfe/zuhause-wetterwarnung.png Bild 2): eine je gültiger Warnung
export function HomeWarnCard({x, onRead}: {x: HomeNote; onRead: () => void}) {
  const w = x.wx ?? {};
  const wk = x.k === 'weather' ? wxKindOf(x.n) : null;
  const icon = wk ? WX_INFO[wk].icon : '📢';
  const title = x.k === 'weather' ? x.n.replace(/^Wetterwarnung:\s*/, '') : x.n;
  const lvl = w.c ? WARN_LEVEL[w.c] : undefined;
  const when = warnSpan(w);
  const short = (w.tx ?? '').split(/\n/)[0];
  const src = x.k === 'weather' ? t('Amtliche Warnung · Deutscher Wetterdienst') : w.src ? t('Amtliche Warnung · {src}', {src: w.src}) : t('Amtliche Warnung');
  const more = () =>
    askConfirm({
      title: `${icon} ${title}`,
      text: [when, w.tx, src].filter(Boolean).join('\n\n'),
      actions: [{label: t('Gelesen'), onPress: onRead}, {label: t('Schließen'), style: 'cancel'}],
    });
  return (
    <Pressable style={({pressed}) => [styles.warn, pressed && {opacity: 0.85}]} onPress={more}>
      <View style={styles.warnHead}>
        <Text style={styles.warnTitle} numberOfLines={2}>{`${icon}  ${title}`}</Text>
        {lvl ? <Text style={[styles.warnLv, {backgroundColor: lvl.c}]}>{t(lvl.n)}</Text> : null}
      </View>
      {short ? <Text style={styles.warnText} numberOfLines={3}>{short}</Text> : null}
      {when ? <Text style={styles.warnWhen}>{when}</Text> : null}
      <Text style={styles.warnSrc}>{src}</Text>
      <View style={styles.warnBtns}>
        <Pressable style={({pressed}) => [styles.warnBtn, pressed && {opacity: 0.7}]} onPress={onRead} hitSlop={4}>
          <Text style={styles.warnBtnText}>{t('Gelesen')}</Text>
        </Pressable>
        <Pressable style={({pressed}) => [styles.warnBtn, pressed && {opacity: 0.7}]} onPress={more} hitSlop={4}>
          <Text style={styles.warnBtnText}>{t('Mehr ›')}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

const WARN_BLUE = '#4a90e2';
const styles = StyleSheet.create({
  warn: {backgroundColor: 'rgba(74,144,226,0.14)', borderColor: WARN_BLUE, borderWidth: 1.5, borderRadius: 20, padding: 14, marginBottom: 10},
  warnHead: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
  warnTitle: {flex: 1, color: colors.textPrimary, fontSize: 16.5, fontWeight: '900'},
  warnLv: {color: '#1a1000', fontSize: 10.5, fontWeight: '900', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden', letterSpacing: 0.5},
  warnText: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 6},
  warnWhen: {color: colors.textPrimary, fontSize: 13.5, fontWeight: '800', marginTop: 6},
  warnSrc: {color: colors.textSecondary, fontSize: 11.5, marginTop: 6},
  warnBtns: {flexDirection: 'row', gap: 8, marginTop: 11},
  warnBtn: {flex: 1, height: 38, borderRadius: 11, backgroundColor: 'rgba(74,144,226,0.22)', alignItems: 'center', justifyContent: 'center'},
  warnBtnText: {color: colors.textPrimary, fontSize: 13.5, fontWeight: '800'},
  empty: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 14, marginHorizontal: 4},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 14, marginBottom: 7, marginHorizontal: 2},
  row: {flexDirection: 'row', gap: 10, backgroundColor: colors.surfaceAlt, borderRadius: 14, borderLeftWidth: 4, paddingVertical: 11, paddingHorizontal: 12, marginBottom: 8},
  n: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  d: {color: colors.textSecondary, fontSize: 13, marginTop: 3, lineHeight: 18},
  t: {color: colors.textSecondary, fontSize: 12, fontWeight: '600'},
  rules: {alignSelf: 'center', marginTop: 18, paddingVertical: 8},
  rulesText: {color: colors.accentText, fontSize: 14, fontWeight: '800'},
});
