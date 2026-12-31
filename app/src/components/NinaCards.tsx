// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors} from '../theme/colors';
import {t, dateLocale, deviceRegion, getLang} from '../lib/i18n';
import {askConfirm} from './ConfirmSheet';
import {markNinaRead, myKreisOf, setNinaAsked, useNinaAsked, useNinaPrefs, useNinaWarns, type NinaWarn} from '../lib/nina';

// NINA für alle (20.12., Entwurf docs/entwuerfe/nina-fuer-alle-2.png): oben in den Chats
// 1) einmalige Frage „Möchtest du NINA-Warnungen?“ mit kurzer Erklärung, 2) blaue Karte je gültiger Warnung.
const WARN_BLUE = '#4a90e2';
const OK_GREEN = '#3fae6a';

// NINA gibt es nur in Deutschland (29.12.: die Frage kam auch auf Handys mit US-Einstellung). Land Deutschland → fragen;
// Land unbekannt → nach Sprache. Wer in Deutschland ein anderes Land eingestellt hat, findet NINA in den Einstellungen.
const inGermany = () => {
  const r = deviceRegion();
  return r ? r === 'DE' : getLang() === 'de';
};

export function NinaInviteCard({onYes}: {onYes: () => void}) {
  const asked = useNinaAsked();
  const p = useNinaPrefs();
  if (asked || p.on || !inGermany()) {
    return null;
  }
  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>{t('NEU · AMTLICHE WARNUNGEN')}</Text>
      <Text style={styles.title}>{t('Möchtest du NINA-Warnungen?')}</Text>
      <Text style={styles.text}>
        {t('NINA ist die offizielle Warn-App des Bundes. Sie meldet Gefahren in deiner Nähe: Unwetter, Hochwasser, Großbrand, Ausfall der Trinkwasserversorgung, Bombenfund und mehr. Die Meldungen kommen von Feuerwehr, Behörden und Wetterdienst.')}
      </Text>
      <Text style={[styles.text, styles.gap]}>{t('Mit Ton, auch wenn die App zu ist.')}</Text>
      <View style={styles.btns}>
        <Pressable
          onPress={() => {
            setNinaAsked('yes');
            onYes();
          }}
          style={({pressed}) => [styles.btn, pressed && styles.pressed]}>
          <Text style={styles.btnText}>{t('Ja, aktivieren')}</Text>
        </Pressable>
        <Pressable onPress={() => setNinaAsked('no')} style={({pressed}) => [styles.btn2, pressed && styles.pressed]}>
          <Text style={styles.btn2Text}>{t('Nein danke')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const SOURCE: Record<string, string> = {MOWAS: 'Bevölkerungsschutz', DWD: 'Deutscher Wetterdienst', LHP: 'Hochwasserzentrale', KATWARN: 'KATWARN', BIWAPP: 'BIWAPP', POLICE: 'Polizei'};
const when = (ms: number) => (ms ? new Date(ms).toLocaleString(dateLocale(), {weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit'}) : '');

function NinaWarnCard({w}: {w: NinaWarn}) {
  const ok = w.mt === 'Cancel';
  const kreis = myKreisOf(w);
  const src = SOURCE[w.p] ? t(SOURCE[w.p]) : w.p;
  const kicker = `${ok ? t('ENTWARNUNG') : t('AMTLICHE WARNUNG')}${kreis ? ' · ' + kreis.toUpperCase() : ''}`;
  const since = when(w.sent);
  const more = () =>
    askConfirm({
      title: w.h,
      text: [
        [kreis, since && t('seit {t}', {t: since})].filter(Boolean).join(' · '),
        w.d,
        w.i ? `${t('Was du tun solltest:')}\n${w.i}` : '',
        `${t('Quelle')}: ${src} (NINA)`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      actions: [{label: t('Gelesen'), onPress: () => markNinaRead(w)}, {label: t('Schließen'), style: 'cancel'}],
    });
  const c = ok ? OK_GREEN : WARN_BLUE;
  return (
    <Pressable style={({pressed}) => [styles.warn, {borderColor: c, backgroundColor: c + '24'}, pressed && styles.pressed]} onPress={more}>
      <Text style={[styles.kicker, {color: ok ? '#8fe0ad' : '#9cc2ff'}]} numberOfLines={1}>
        {kicker}
      </Text>
      <Text style={styles.title} numberOfLines={3}>{w.h}</Text>
      {w.i && !ok ? (
        <Text style={styles.text} numberOfLines={2}>{w.i.split('\n')[0]}</Text>
      ) : w.d ? (
        <Text style={styles.text} numberOfLines={2}>{w.d.split('\n')[0]}</Text>
      ) : null}
      {since ? <Text style={styles.since}>{t('seit {t}', {t: since})}</Text> : null}
      <View style={styles.btns}>
        <Pressable onPress={more} style={({pressed}) => [styles.btn, pressed && styles.pressed]} hitSlop={4}>
          <Text style={styles.btnText}>{t('Mehr')}</Text>
        </Pressable>
        <Pressable onPress={() => markNinaRead(w)} style={({pressed}) => [styles.btn2, pressed && styles.pressed]} hitSlop={4}>
          <Text style={styles.btn2Text}>{t('Gelesen')}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

export function NinaWarnCards() {
  const list = useNinaWarns();
  return (
    <>
      {list.slice(0, 3).map(w => (
        <NinaWarnCard key={w.id + w.mt} w={w} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: {marginHorizontal: 16, marginBottom: 12, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: WARN_BLUE, backgroundColor: 'rgba(74,144,226,0.14)'},
  warn: {marginHorizontal: 16, marginBottom: 12, padding: 14, borderRadius: 20, borderWidth: 1.5},
  kicker: {color: '#9cc2ff', fontSize: 11, fontWeight: '900', letterSpacing: 1, marginBottom: 4},
  title: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '900', marginBottom: 4},
  text: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19},
  gap: {marginTop: 8},
  since: {color: colors.textPrimary, fontSize: 12.5, fontWeight: '700', marginTop: 6},
  btns: {flexDirection: 'row', gap: 8, marginTop: 12},
  btn: {flex: 1, height: 40, borderRadius: 13, backgroundColor: colors.textPrimary, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.background, fontSize: 14.5, fontWeight: '800'},
  btn2: {flex: 1, height: 40, borderRadius: 13, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'},
  btn2Text: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.8},
});
