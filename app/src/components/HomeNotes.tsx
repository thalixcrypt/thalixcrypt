// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, StyleSheet, Pressable} from 'react-native';
import {colors} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import type {HomeNote} from '../home/haRules';

// Meldungen-Liste (19.11., Entwurf docs/entwuerfe/zuhause-meldestufen.png Bild 3): alles, was das Zuhause gemeldet hat,
// neueste oben, nach Tagen. Farbe links = Wichtigkeit (rot Einbruch, orange Gefahr, blau Batterie, grün Alarmanlage, grau Hinweis).
const edge = (x: HomeNote) =>
  x.lv === 1 ? '#ff4d4d' : x.lv === 2 ? '#ff8c1a' : x.k === 'battery' ? '#3b82f6' : x.k === 'arm' ? colors.neonGreen : colors.border;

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

const styles = StyleSheet.create({
  empty: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 14, marginHorizontal: 4},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 14, marginBottom: 7, marginHorizontal: 2},
  row: {flexDirection: 'row', gap: 10, backgroundColor: colors.surfaceAlt, borderRadius: 14, borderLeftWidth: 4, paddingVertical: 11, paddingHorizontal: 12, marginBottom: 8},
  n: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  d: {color: colors.textSecondary, fontSize: 13, marginTop: 3, lineHeight: 18},
  t: {color: colors.textSecondary, fontSize: 12, fontWeight: '600'},
  rules: {alignSelf: 'center', marginTop: 18, paddingVertical: 8},
  rulesText: {color: colors.accentText, fontSize: 14, fontWeight: '800'},
});
