// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Außenfühler statt Wettervorhersage (User 24.12., Entwurf docs/entwuerfe/aussenfuehler-2.png „Passt“):
// Zahnrad neben der Außen-Temperatur → Übersicht „Außen“: Messwert (bzw. orange Karte, wenn er schweigt), Vorhersage zum Vergleich,
// darunter die Wahl, welcher Fühler draußen hängt (gilt für die ganze Familie, ändern nur der Verwalter).
import React from 'react';
import {View, Text, StyleSheet, Pressable} from 'react-native';
import {colors} from '../theme/colors';
import {t, decimal} from '../lib/i18n';
import {GearIcon} from './icons';
import type {HaItem} from '../home/haModel';
import type {EditReq, EditView} from '../home/haEdit';

const ORANGE = '#FF9F43';
const deg = (x: number) => `${decimal(Math.round(x * 10) / 10)}°`;
const ago = (ms: number) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60e3));
  return m < 60 ? t('vor {n} Min.', {n: m}) : t('vor {n} Std.', {n: Math.round(m / 60)});
};
// „12 Min.“ bzw. „3 Std.“
const dur = (ms: number) => {
  const m = Math.max(1, Math.round((Date.now() - ms) / 60e3));
  return m < 60 ? t('{n} Min.', {n: m}) : t('{n} Std.', {n: Math.round(m / 60)});
};

// Kleines Zahnrad neben der Temperatur (gleicher Knopf wie am Alarm-Schild)
export function OutGear({onPress}: {onPress: () => void}) {
  return (
    <Pressable onPress={onPress} hitSlop={14} accessibilityRole="button" accessibilityLabel={t('Außen-Temperatur einstellen')} style={({pressed}) => [s.gear, pressed && s.pressed]}>
      <GearIcon size={15} color={colors.textSecondary} />
    </Pressable>
  );
}

// Was auf der Startseite bei „AUSSEN“ steht
export function outShown(out: HaItem | undefined, weather: HaItem | undefined): {t?: number; h?: number; tag?: 'm' | 'f'} {
  if (out?.st === 'on' && out.t !== undefined) {
    return {t: out.t, h: out.h, tag: 'm'};
  }
  return {t: weather?.t, ...(out ? {tag: 'f' as const} : {})};
}

export function OutTag({tag}: {tag: 'm' | 'f'}) {
  return (
    <View style={[s.tag, tag === 'm' ? s.tagM : s.tagF]}>
      <Text style={[s.tagText, {color: tag === 'm' ? colors.accentText : ORANGE}]}>{tag === 'm' ? t('GEMESSEN') : t('VORHERSAGE')}</Text>
    </View>
  );
}

export function OutPage({out, weather, v, admin, onReq}: {out?: HaItem; weather?: HaItem; v: EditView | null; admin: boolean; onReq: (r: EditReq) => void}) {
  const cur = v?.out ?? 'auto';
  const fresh = out?.st === 'on' && out.t !== undefined;
  const wText = weather?.t !== undefined ? deg(weather.t) : '–';
  return (
    <View>
      {out && !fresh ? (
        <View style={s.warn}>
          <Text style={s.warnKick}>{t('AUSSENFÜHLER MELDET SICH NICHT')}</Text>
          <Text style={s.warnTitle}>{out.ts ? t('Seit {d} kein Messwert', {d: dur(out.ts)}) : t('Noch kein Messwert')}</Text>
          <Text style={s.warnSub}>{t('Batterie prüfen oder Fühler näher ans Haus. Solange zeigt die App die Wetter-Vorhersage.')}</Text>
        </View>
      ) : null}
      {fresh ? (
        <View style={[s.card, s.cardOn]}>
          <Text style={s.kick}>{t('{n} · GEMESSEN', {n: out!.n.toUpperCase()})}</Text>
          <Text style={s.big}>{deg(out!.t as number)}</Text>
          {out!.ts ? <Text style={s.sub}>{t('gemessen {w}', {w: ago(out!.ts)})}</Text> : null}
          <View style={s.row2}>
            {out!.h !== undefined ? (
              <View style={s.tile}>
                <Text style={s.tileLab}>{t('Luftfeuchtigkeit')}</Text>
                <Text style={s.tileVal}>{`${Math.round(out!.h)} %`}</Text>
              </View>
            ) : null}
            {out!.bat !== undefined ? (
              <View style={s.tile}>
                <Text style={s.tileLab}>{t('Batterie')}</Text>
                <Text style={[s.tileVal, out!.bat <= 20 && {color: ORANGE}]}>{`${out!.bat} %`}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[s.sub, {marginTop: 12}]}>{t('Wetter-Vorhersage: {t}', {t: wText})}</Text>
        </View>
      ) : (
        <View style={s.card}>
          <View style={s.labRow}>
            <Text style={s.lab}>{t('AUSSEN')}</Text>
            {out ? <OutTag tag="f" /> : null}
          </View>
          <Text style={s.big}>{wText}</Text>
          <Text style={s.sub}>{t('Wetter-Vorhersage')}</Text>
        </View>
      )}

      <Text style={s.sec}>{t('WELCHER FÜHLER HÄNGT DRAUSSEN?')}</Text>
      {(v?.outs ?? []).map(c => {
        const on = cur === c.id || (cur === 'auto' && out?.id === c.id);
        const sub = on && out && !fresh ? t('kein Messwert') : (c.t !== undefined ? deg(c.t) : '–') + (on && cur === 'auto' ? ' · ' + t('erkannt am Namen') : '');
        return <Choice key={c.id} on={on} title={c.n} sub={sub} disabled={!admin} onPress={() => onReq({a: 'out', id: c.id})} />;
      })}
      <Choice on={cur === 'none' || (cur === 'auto' && !out)} title={t('Nur Wetter-Vorhersage')} sub={t('kein Fühler draußen')} disabled={!admin} onPress={() => onReq({a: 'out', id: 'none'})} />
      {!v ? <Text style={s.foot}>{t('Wird geladen …')}</Text> : null}
      <Text style={s.foot}>{admin ? t('Gilt für die ganze Familie.') : t('Ändern kann nur der Verwalter des Zuhauses.')}</Text>
    </View>
  );
}

function Choice({on, title, sub, disabled, onPress}: {on: boolean; title: string; sub: string; disabled: boolean; onPress: () => void}) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={({pressed}) => [s.choice, pressed && s.pressed]}>
      <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.dot} /> : null}</View>
      <View style={{flex: 1}}>
        <Text style={s.choiceTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={s.sub}>{sub}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  gear: {width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginLeft: 10},
  pressed: {opacity: 0.7},
  tag: {borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 8},
  tagM: {backgroundColor: 'rgba(189,252,77,0.15)'},
  tagF: {backgroundColor: 'rgba(255,159,67,0.15)'},
  tagText: {fontSize: 10, fontWeight: '900', letterSpacing: 0.8},
  warn: {borderRadius: 18, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)', padding: 14, marginTop: 10},
  warnKick: {color: ORANGE, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2},
  warnTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 5},
  warnSub: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 4},
  card: {borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 16, marginTop: 10},
  cardOn: {borderWidth: 1.5, borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.08)'},
  kick: {color: colors.accentText, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2},
  labRow: {flexDirection: 'row', alignItems: 'center'},
  lab: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4},
  big: {color: colors.textPrimary, fontSize: 52, fontWeight: '900', letterSpacing: -1, marginTop: 2},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 2},
  row2: {flexDirection: 'row', gap: 10, marginTop: 12},
  tile: {flex: 1, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 12},
  tileLab: {color: colors.textPrimary, fontSize: 13.5, fontWeight: '700'},
  tileVal: {color: colors.textPrimary, fontSize: 22, fontWeight: '800', marginTop: 4},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 20, marginBottom: 8, marginHorizontal: 2},
  choice: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingVertical: 11, paddingHorizontal: 13, marginBottom: 8},
  radio: {width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  radioOn: {borderColor: colors.neonGreen},
  dot: {width: 11, height: 11, borderRadius: 6, backgroundColor: colors.neonGreen},
  choiceTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  foot: {color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 8},
});
