// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect} from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {enableNotif, useNotifState} from '../lib/push';
import {firstStepsView, setFirstSteps, startAlarmDemo, useHome} from '../home/homeStore';
import {askConfirm} from './ConfirmSheet';

// „Deine ersten Schritte“ nach dem Verbinden (29.12.2026, User: Entwurf docs/entwuerfe/zuhause-erste-schritte.png „passt“;
// Anlass: Nutzer verbanden ihr Zuhause und kamen danach nicht wieder). Nur für den Besitzer, hakt sich selbst ab.
const GREEN = '#30D158';

export function useFirstSteps(me: string) {
  const h = useHome();
  const notif = useNotifState();
  return firstStepsView(h, (h.rules?.admin ?? h.fam?.owner) === me, notif);
}

export default function HomeFirstSteps({v, onFamily}: {v: NonNullable<ReturnType<typeof firstStepsView>>; onFamily: () => void}) {
  // einmal gezeigt = bleibt, auch wenn danach Familie dazukommt (dann hakt sich der Schritt ab)
  useEffect(() => setFirstSteps('on'), []);
  if (v.done === v.total) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{t('Alles eingerichtet')}</Text>
        <Text style={styles.sub}>{t('Dein Zuhause passt jetzt auf und meldet sich, wenn etwas ist.')}</Text>
        <Pressable onPress={() => setFirstSteps('off')} style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{t('Schließen')}</Text>
        </Pressable>
      </View>
    );
  }
  const tryAlarm = () =>
    askConfirm({
      title: t('Alarm ausprobieren'),
      text: t('Du siehst für 10 Sekunden den roten Alarm, genau wie bei einem Einbruch. Nur auf deinem Handy.\n\nIm Haus bleibt es still, und niemand sonst bekommt etwas.'),
      actions: [
        {label: t('Test starten'), onPress: () => setTimeout(startAlarmDemo, 450)}, // erst das Fenster zu, dann das Vollbild (iOS)
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>{t('Deine ersten Schritte')}</Text>
        <Pressable onPress={() => setFirstSteps('off')} hitSlop={14} accessibilityLabel={t('Ausblenden')}>
          <Text style={styles.x}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.sub}>{t('{n} von {m} erledigt', {n: v.done, m: v.total})}</Text>
      <Step ok title={t('Zuhause verbunden')} />
      {v.notif === null ? null : (
        <Step ok={v.notif} title={t('Benachrichtigungen einschalten')} sub={t('Sonst kommt kein Alarm an')} onPress={enableNotif} />
      )}
      <Step ok={v.alarm} title={t('Alarm ausprobieren')} sub={t('So sieht er auf deinem Handy aus')} onPress={tryAlarm} />
      <Step ok={v.family} title={t('Familie einladen')} sub={t('Alle bekommen den Alarm')} onPress={onFamily} />
    </View>
  );
}

function Step({ok, title, sub, onPress}: {ok: boolean; title: string; sub?: string; onPress?: () => void}) {
  return (
    <Pressable
      disabled={ok || !onPress}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{checked: ok}}
      style={({pressed}) => [styles.step, pressed && styles.pressed]}>
      <View style={[styles.dot, ok && styles.dotOk]}>{ok ? <Text style={styles.check}>✓</Text> : null}</View>
      <View style={{flex: 1}}>
        <Text style={[styles.name, ok && styles.nameOk]}>{title}</Text>
        {sub && !ok ? <Text style={styles.stepSub}>{sub}</Text> : null}
      </View>
      {ok ? null : <Text style={styles.chev}>›</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 16, marginBottom: 12},
  head: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  title: {color: colors.textPrimary, fontSize: 17.5, fontWeight: '900'},
  x: {color: colors.textMuted, fontSize: 19},
  sub: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 2, marginBottom: 6},
  step: {flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border},
  dot: {width: 25, height: 25, borderRadius: 13, borderWidth: 2, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center'},
  dotOk: {backgroundColor: GREEN, borderColor: GREEN},
  check: {color: '#06210e', fontSize: 14, fontWeight: '900'},
  name: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '800'},
  nameOk: {color: colors.textMuted, textDecorationLine: 'line-through'},
  stepSub: {color: colors.textSecondary, fontSize: 13, marginTop: 1},
  chev: {color: colors.textMuted, fontSize: 22},
  btn: {height: 42, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  btnText: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.75},
});
