// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator, ScrollView, Linking} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import {t, getLang} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {call, SERVER_URL} from '../state/serverApi';
import {notePaired, setHomeBot, useHome} from '../home/homeStore';
import {HouseIcon} from '../components/icons';

type Props = NativeStackScreenProps<RootStackParamList, 'HomePair'>;

// Home Assistant verbinden per Tipp (18.11., User + Entwurf docs/entwuerfe/zuhause-landing.png Bild 5–7):
// Link aus der Mitteilung in Home Assistant (thalixcrypt://zuhause/<code> bzw. https://thalixcrypt.de/z/<code>) oder Code
// abtippen → Sicherheitsfrage → Server gibt dem Add-on meinen Namen, das Add-on legt <ich>_zuhause an und ist sofort Kontakt.
// Kein Kontakt annehmen, kein Bot auswählen: der Name kommt vom Server, darum wird genau dieser Kontakt das Zuhause.

const clean = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[01IO]/g, '');
export const GUIDE_URL = SERVER_URL.replace(/\/$/, '') + '/zuhause';

export default function HomePairScreen({navigation, route}: Props) {
  const insets = useSafeAreaInsets();
  const {username, sessionToken, openChats} = useAppState();
  const {bot, st} = useHome();
  const [code, setCode] = useState(clean(route.params?.code ?? ''));
  const [phase, setPhase] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [slow, setSlow] = useState(false);
  const started = useRef(0);
  const lang = getLang() === 'de' ? 'de' : 'en';
  const guess = name || username.toLowerCase().slice(0, 20) + (lang === 'de' ? '_zuhause' : '_home');
  const fromLink = !!route.params?.code;

  const connect = async () => {
    if (code.length !== 6 || !sessionToken) {
      return;
    }
    setPhase('busy');
    setErr('');
    const r = await call<{name: string}>('/api/pair/claim', {method: 'POST', body: JSON.stringify({code, lang})}, sessionToken);
    if (!r.ok) {
      setPhase('error');
      setErr(
        r.error === 'pair_unknown'
          ? t('Dieser Code ist abgelaufen oder falsch. In Home Assistant erscheint nach 30 Minuten automatisch ein neuer.')
          : r.error === 'pair_taken'
            ? t('Dieses Zuhause ist schon mit jemand anderem verbunden.')
            : r.error === 'offline'
              ? t('Der thalixcrypt-Server ist gerade nicht erreichbar.')
              : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'),
      );
      return;
    }
    setName(r.data.name);
    notePaired(r.data.name);
    setHomeBot(r.data.name);
    started.current = Date.now();
  };

  // Fortschritt: Kontakt da (Add-on hat sein Konto angelegt), Stand da (Schlüssel getauscht, Geräte geladen)
  const contact = !!name && openChats.some(c => c.partner?.toLowerCase() === name);
  const loaded = !!name && bot?.toLowerCase() === name && !!st;
  useEffect(() => {
    if (phase === 'busy' && loaded) {
      setPhase('done');
    }
  }, [phase, loaded]);
  useEffect(() => {
    if (phase !== 'busy' || !name) {
      return;
    }
    const tm = setTimeout(() => setSlow(true), 60000);
    return () => clearTimeout(tm);
  }, [phase, name]);

  const finish = () => navigation.reset({index: 1, routes: [{name: 'Chats'}, {name: 'Home', params: {tab: true}}]} as never);
  const count = st ? st.items.filter(i => i.g !== 'people').length : 0;

  return (
    <View style={[styles.container, {paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20}]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.orb}>
          {phase === 'done' ? <Text style={styles.check}>✓</Text> : <HouseIcon size={44} color={colors.onNeon} />}
        </View>
        {phase === 'ask' || phase === 'error' ? (
          <>
            <Text style={styles.title}>{t('Mit diesem Zuhause verbinden?')}</Text>
            <Text style={styles.intro}>{t('Dein Home Assistant möchte dir Meldungen schicken und sich von dir steuern lassen.')}</Text>
            {/* Sicherheitsprüfung 19.11.: ein fremder Verbinden-Link würde ein fremdes Gerät zu „deinem Zuhause“ machen */}
            <Text style={styles.warnNote}>{t('Nur bestätigen, wenn du gerade selbst in deinem Home Assistant auf „Verbinden“ getippt hast. Einen Code oder Link, den dir jemand schickt, nie bestätigen.')}</Text>
            {!fromLink || phase === 'error' ? (
              <>
                <Text style={styles.label}>{t('Code aus Home Assistant')}</Text>
                <TextInput
                  style={styles.input}
                  value={code.length > 3 ? code.slice(0, 3) + '-' + code.slice(3) : code}
                  onChangeText={v => setCode(clean(v).slice(0, 6))}
                  placeholder="K7F-29Q"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={7}
                />
              </>
            ) : null}
            <View style={styles.box}>
              <Text style={styles.boxText}>{t('Dein Zuhause heißt')}</Text>
              <Text style={styles.boxName}>{guess}</Text>
              <Text style={styles.boxSub}>{t('Du bist der Besitzer. Familie lädst du danach ein.')}</Text>
            </View>
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </>
        ) : phase === 'busy' ? (
          <>
            <Text style={styles.title}>{t('Verbinde …')}</Text>
            <ActivityIndicator color={colors.neonGreen} style={{marginVertical: 14}} />
            <Row ok={!!name} text={t('Zuhause gefunden')} />
            <Row ok={contact} text={t('Schlüssel ausgetauscht (Ende-zu-Ende)')} />
            <Row ok={loaded} text={t('Geräte werden geladen …')} />
            {slow ? <Text style={styles.err}>{t('Dein Zuhause meldet sich noch nicht. Läuft das thalixcrypt-Add-on in Home Assistant? Du kannst hier warten oder später unter Zuhause nachsehen.')}</Text> : null}
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('Dein Zuhause ist verbunden')}</Text>
            <Text style={styles.intro}>{t('Home Assistant hat {n} Geräte geschickt. Ab jetzt meldet sich dein Zuhause bei dir.', {n: count})}</Text>
          </>
        )}
      </ScrollView>
      {phase === 'ask' || phase === 'error' ? (
        <>
          <Pressable onPress={connect} disabled={code.length !== 6} style={({pressed}) => [styles.btn, code.length !== 6 && {opacity: 0.4}, pressed && {opacity: 0.85}]}>
            <Text style={styles.btnText}>{t('Verbinden')}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.goBack()} style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]}>
            <Text style={styles.btn2Text}>{t('Abbrechen')}</Text>
          </Pressable>
          {fromLink ? null : (
            <Text style={styles.note}>
              {t('Noch kein Code? ')}
              <Text style={styles.link} onPress={() => Linking.openURL(GUIDE_URL)}>{t('Zur Anleitung')}</Text>
            </Text>
          )}
        </>
      ) : (
        <Pressable onPress={finish} style={({pressed}) => [phase === 'done' ? styles.btn : styles.btn2, pressed && {opacity: 0.85}]}>
          <Text style={phase === 'done' ? styles.btnText : styles.btn2Text}>{phase === 'done' ? t('Zu meinem Zuhause') : t('Später')}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Row({ok, text}: {ok: boolean; text: string}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowMark, {color: ok ? colors.neonGreen : colors.textMuted}]}>{ok ? '✓' : '○'}</Text>
      <Text style={[styles.rowText, !ok && {color: colors.textSecondary}]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  warnNote: {color: colors.warning, fontSize: 13.5, lineHeight: 19, textAlign: 'center', marginTop: 10, fontWeight: '700'},
  container: {flex: 1, backgroundColor: colors.background, paddingHorizontal: 20},
  scroll: {paddingBottom: 20, alignItems: 'stretch'},
  orb: {width: 96, height: 96, borderRadius: 48, backgroundColor: colors.neonGreen, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 20, marginBottom: 22},
  check: {color: colors.onNeon, fontSize: 46, fontWeight: '900'},
  title: {color: colors.textPrimary, fontSize: 26, fontWeight: '900', lineHeight: 31, textAlign: 'center'},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 10, marginBottom: 18, textAlign: 'center'},
  label: {color: colors.textSecondary, fontSize: 13, marginBottom: 6},
  input: {height: 56, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary, fontSize: 24, fontWeight: '800', letterSpacing: 4, textAlign: 'center', marginBottom: 16},
  box: {backgroundColor: colors.surfaceAlt, borderRadius: 16, padding: 14},
  boxText: {color: colors.textSecondary, fontSize: 13},
  boxName: {color: colors.accentText, fontSize: 16, fontWeight: '800', marginVertical: 4},
  boxSub: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17},
  err: {color: colors.warning, fontSize: 13.5, lineHeight: 19, marginTop: 14, textAlign: 'center'},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6},
  rowMark: {fontSize: 17, fontWeight: '900', width: 20, textAlign: 'center'},
  rowText: {color: colors.textPrimary, fontSize: 15, flex: 1},
  btn: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  btn2: {height: 48, borderRadius: 16, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  btn2Text: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  note: {color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 12},
  link: {color: colors.accentText, textDecorationLine: 'underline'},
});
