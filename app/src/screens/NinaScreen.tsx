// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, ScrollView, Switch, KeyboardAvoidingView, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ScreenHeader from '../components/ScreenHeader';
import ThemeBg from '../components/ThemeBg';
import {t} from '../lib/i18n';
import {isOwnServer} from '../lib/serverChoice';
import {kreiseOfPlz, kreisName, NINA_MAX_PLACES, setNinaAsked, setNinaPrefs, useNinaPrefs, type NinaCat} from '../lib/nina';

type Props = NativeStackScreenProps<RootStackParamList, 'Nina'>;

// NINA-Warnungen (20.12., Entwurf docs/entwuerfe/nina-fuer-alle-2.png Bild 2): Postleitzahl eingeben → Landkreis,
// bis zu 3 Orte, Arten wählen. Alles wird sofort gespeichert und bei Google abonniert; die PLZ verlässt das Handy nicht.
export default function NinaScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const p = useNinaPrefs();
  const [plz, setPlz] = useState('');
  const hits = plz.length === 5 ? kreiseOfPlz(plz) : [];

  const add = (k: string) => {
    if (!p.places.some(x => x.k === k)) {
      setNinaPrefs({...p, on: true, places: [...p.places, {plz, k}]});
    }
    setNinaAsked('yes');
    setPlz('');
  };
  const onPlz = (v: string) => {
    const s = v.replace(/\D/g, '').slice(0, 5);
    setPlz(s);
    const h = s.length === 5 ? kreiseOfPlz(s) : [];
    if (h.length === 1 && !p.places.some(x => x.k === h[0].k)) {
      setNinaPrefs({...p, on: true, places: [...p.places, {plz: s, k: h[0].k}]});
      setNinaAsked('yes');
      setPlz('');
    }
  };
  const cat = (c: NinaCat, label: string, sub?: string) => (
    <View style={styles.row} key={c}>
      <View style={styles.flex}>
        <Text style={styles.rowText}>{label}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
      <Switch
        value={p.cats[c]}
        onValueChange={v => setNinaPrefs({...p, cats: {...p.cats, [c]: v}})}
        trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
        thumbColor={p.cats[c] ? colors.neonGreen : colors.iconMuted}
      />
    </View>
  );
  const full = p.places.length >= NINA_MAX_PLACES;

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <ScreenHeader title={t('NINA-Warnungen')} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 110}]} keyboardShouldPersistTaps="handled">
          <View style={[styles.card, styles.row]}>
            <View style={styles.flex}>
              <Text style={styles.rowText}>{t('Warnungen bekommen')}</Text>
              <Text style={styles.rowSub}>{t('Mit Ton, auch wenn die App zu ist')}</Text>
            </View>
            <Switch
              value={p.on}
              onValueChange={v => setNinaPrefs({...p, on: v})}
              trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
              thumbColor={p.on ? colors.neonGreen : colors.iconMuted}
            />
          </View>

          <Text style={styles.sec}>{p.places.length ? t('MEINE ORTE') : t('DEINE POSTLEITZAHL')}</Text>
          {p.places.length ? (
            <View style={styles.card}>
              {p.places.map((x, i) => (
                <View key={x.k} style={[styles.row, i > 0 && styles.sep]}>
                  <View style={styles.flex}>
                    <Text style={styles.rowText}>{kreisName(x.k)}</Text>
                    <Text style={styles.rowSub}>{t('Postleitzahl {plz}', {plz: x.plz})}</Text>
                  </View>
                  <Pressable hitSlop={10} onPress={() => setNinaPrefs({...p, places: p.places.filter(y => y.k !== x.k)})} accessibilityLabel={t('Entfernen')}>
                    <Text style={styles.x}>✕</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}
          {!full ? (
            <>
              {p.places.length ? <Text style={styles.sec}>{t('WEITEREN ORT HINZUFÜGEN')}</Text> : null}
              <View style={styles.card}>
                <TextInput
                  value={plz}
                  onChangeText={onPlz}
                  keyboardType="number-pad"
                  maxLength={5}
                  placeholder={t('Postleitzahl, z. B. 10115')}
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.input, !plz && styles.inputEmpty]}
                  autoFocus={!p.places.length}
                />
              </View>
              {plz.length === 5 && !hits.length ? <Text style={styles.hint}>{t('Diese Postleitzahl kennen wir nicht.')}</Text> : null}
              {hits.length > 1 ? (
                <>
                  <Text style={styles.hint}>{t('Diese Postleitzahl liegt in mehreren Kreisen. Welcher ist deiner?')}</Text>
                  <View style={styles.card}>
                    {hits.map((h, i) => (
                      <Pressable key={h.k} onPress={() => add(h.k)} style={({pressed}) => [styles.row, i > 0 && styles.sep, pressed && styles.pressed]}>
                        <View style={styles.flex}>
                          <Text style={styles.rowText}>{h.name}</Text>
                          {h.ort ? <Text style={styles.rowSub}>{h.ort}</Text> : null}
                        </View>
                        <Text style={styles.chev}>›</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
            </>
          ) : null}

          <Text style={styles.sec}>{t('WAS SOLL KLINGELN?')}</Text>
          <View style={styles.card}>
            {cat('g', t('Gefahr und Notfall'), t('Trinkwasser, Großbrand, Bombe, Katastrophe'))}
            <View style={styles.sep}>{cat('h', t('Hochwasser'))}</View>
            <View style={styles.sep}>{cat('w', t('Unwetter (DWD)'), t('Sturm, Glätte, Gewitter'))}</View>
          </View>

          <Text style={styles.hint}>
            {t('Deine Postleitzahl bleibt auf deinem Handy. Unser Server kennt deinen Ort nicht. Nur Google (Benachrichtigungsdienst) sieht den Landkreis.')}
          </Text>
          {isOwnServer() ? (
            <Text style={styles.hint}>{t('Du nutzt einen eigenen Server. Die Liste der Warnungen holt die App trotzdem bei thalixcrypt.de – sie ist für alle gleich, dabei geht nur die Anfrage selbst raus, nie dein Ort.')}</Text>
          ) : null}
          <Text style={styles.small}>{t('Warnungen: NINA, Bundesamt für Bevölkerungsschutz. Postleitzahlen: GeoNames (CC BY 4.0).')}</Text>

          <Pressable onPress={() => navigation.goBack()} style={({pressed}) => [styles.done, pressed && styles.pressed]}>
            <Text style={styles.doneText}>{t('Fertig')}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  content: {paddingHorizontal: 16, paddingTop: 8},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.2, marginTop: 18, marginBottom: 7, marginHorizontal: 4},
  card: {backgroundColor: colors.surfaceAlt, borderRadius: 18, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 10},
  sep: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border},
  rowText: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '700'},
  rowSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  input: {color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: 3, paddingVertical: 12},
  inputEmpty: {fontSize: 16, fontWeight: '600', letterSpacing: 0},
  x: {color: colors.textSecondary, fontSize: 18, paddingHorizontal: 4},
  chev: {color: colors.textSecondary, fontSize: 22},
  hint: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 12, marginHorizontal: 4},
  small: {color: colors.textSecondary, fontSize: 11, lineHeight: 15, marginTop: 8, marginHorizontal: 4, opacity: 0.8},
  done: {height: 48, borderRadius: 16, backgroundColor: colors.textPrimary, alignItems: 'center', justifyContent: 'center', marginTop: 18},
  doneText: {color: colors.background, fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.75},
});
