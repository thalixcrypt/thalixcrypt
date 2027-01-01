// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator, ScrollView, Linking, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import {colors} from '../theme/colors';
import {t, getLang} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {call} from '../state/serverApi';
import {notePaired, setHomeBot, useHome} from '../home/homeStore';
import {HouseIcon} from '../components/icons';
import {forgetProve, requireCheck, startProve, useProve} from '../home/homeProve';
import {openSupport} from '../lib/support';
import {askConfirm} from '../components/ConfirmSheet';
import type {HaItem, ScanItem} from '../home/haModel';
import {helpText} from './HomeScreen';
import {homeSetupUrl, openHelp} from '../lib/help';

type Props = NativeStackScreenProps<RootStackParamList, 'HomePair'>;

// Home Assistant verbinden per Tipp (18.11., User + Entwurf docs/entwuerfe/zuhause-landing.png Bild 5–7):
// Link aus der Mitteilung in Home Assistant (thalixcrypt://zuhause/<code> bzw. https://thalixcrypt.de/z/<code>) oder Code
// abtippen → Sicherheitsfrage → Server gibt dem Add-on meinen Namen, das Add-on legt <ich>_zuhause an und ist sofort Kontakt.
// Kein Kontakt annehmen, kein Bot auswählen: der Name kommt vom Server, darum wird genau dieser Kontakt das Zuhause.

const clean = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[01IO]/g, '');

export default function HomePairScreen({navigation, route}: Props) {
  const insets = useSafeAreaInsets();
  const {username, sessionToken, openChats, messenger} = useAppState();
  const {bot, st, scan, scanAt} = useHome();
  // 31.12.: das Feld zeigt genau das Getippte – automatisch gesetzte Bindestriche verschoben beim schnellen Tippen die Schreibmarke
  const [raw, setRaw] = useState(clean(route.params?.code ?? ''));
  const code = clean(raw).slice(0, 10);
  const prove = useProve();
  const [asked, setAsked] = useState<'l' | 'c' | null>(null); // wird der Schlüssel geprüft (Link bzw. die letzten 4 Zeichen)? null = älteres Add-on
  const [phase, setPhase] = useState<'ask' | 'busy' | 'done' | 'error'>('ask');
  const [err, setErr] = useState('');
  const [name, setName] = useState('');
  const [slow, setSlow] = useState(false);
  const started = useRef(0);
  const lang = getLang() === 'de' ? 'de' : 'en';
  const guess = name || username.toLowerCase().slice(0, 20) + (lang === 'de' ? '_zuhause' : '_home');
  const fromLink = !!route.params?.code;
  // Prüfung 25.12.: ein schon verbundenes Zuhause wird nicht stillschweigend ersetzt – erst Hinweis, zweiter Tipp verbindet
  const [replace, setReplace] = useState(false);

  // 31.12. (Entwurf docs/entwuerfe/zuhause-schluessel.png): der Server kennt nur die ersten 6 Zeichen, die letzten 4 prüfen den Schlüssel
  const complete = code.length === 6 || code.length === 10;
  const connect = async () => {
    if (!complete || !sessionToken) {
      return;
    }
    if (bot && !replace) {
      setReplace(true);
      return;
    }
    setPhase('busy');
    setErr('');
    const r = await call<{name: string}>('/api/pair/claim', {method: 'POST', body: JSON.stringify({code: code.slice(0, 6), lang})}, sessionToken);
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
    forgetProve();
    const how = route.params?.s ? 'l' : code.length === 10 ? 'c' : null;
    setAsked(how);
    if (how) {
      startProve(r.data.name, how, how === 'l' ? (route.params?.s as string) : code.slice(6));
    } else {
      // Prüfung 0.160: ohne Geheimnis (nur 6 Zeichen, Link ohne „#…“) nie still „verbunden“ melden – der Server könnte es
      // weggelassen haben. Dann zeigt Home Assistant einen eigenen Prüf-Code.
      requireCheck(r.data.name);
      navigation.replace('HomeCheck', {pair: true});
      return;
    }
    started.current = Date.now();
  };

  // Fortschritt: Kontakt da (Add-on hat sein Konto angelegt), Stand da (Schlüssel getauscht, Geräte geladen)
  const contact = !!name && openChats.some(c => c.partner?.toLowerCase() === name);
  const mine = !!asked && prove?.bot === name && prove.k === asked ? prove.st : null;
  const proved = mine === 'ok';
  const failed = mine === 'bad' || mine === 'many';
  const loaded = !!name && bot?.toLowerCase() === name && !!st && (!asked || proved);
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

  // Nach dem Verbinden gleich im Heimnetz suchen (19.12., User + Entwurf docs/entwuerfe/verbunden-scan.png):
  // der Neuling sieht sofort, dass es funktioniert und welche Geräte es bei ihm gibt.
  const [scanFrom, setScanFrom] = useState(0);
  const [, tick] = useState(0);
  useEffect(() => {
    if (phase !== 'done' || scanFrom || !name) {
      return;
    }
    setScanFrom(Date.now());
    messenger.sendHome(name, {t: 'ha-scan'});
  }, [phase, scanFrom, name, messenger]);
  const myScan = scanFrom && scanAt >= scanFrom ? scan : null;
  const scanning = !!scanFrom && (!myScan || myScan.running);
  useEffect(() => {
    if (!scanning) {
      return;
    }
    const iv = setInterval(() => tick(x => x + 1), 500);
    return () => clearInterval(iv);
  }, [scanning]);
  const scanSecs = scanFrom ? (Date.now() - scanFrom) / 1000 : 0;
  const scanSilent = !myScan && scanSecs > 15; // altes Add-on ohne Suche
  const chips = st ? summary(st.items) : [];

  const finish = () => navigation.reset({index: 1, routes: [{name: 'Chats'}, {name: 'Home', params: {tab: true}}]} as never);

  return (
    // „padding“ überschreibt den unteren Rand → der Rand sitzt auf der inneren Fläche
    <KeyboardAvoidingView behavior="padding" style={styles.flex}>
    <View style={[styles.container, {paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20}]}>
      <ThemeBg />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.orb}>
          {phase === 'done' ? <Text style={styles.check}>✓</Text> : failed ? <Text style={styles.check}>!</Text> : <HouseIcon size={44} color={colors.onNeon} />}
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
                  value={raw}
                  onChangeText={setRaw}
                  placeholder="K7F-29Q-M4XT"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={24} // Einfügen mit Leerzeichen/Sternchen aus der Mitteilung: 7 schnitt den Code ab (31.12.), gekürzt wird oben
                  returnKeyType="go"
                  onSubmitEditing={connect}
                />
                {code.length >= 6 && code.length < 10 ? <Text style={styles.codeHint}>{t('In Home Assistant stehen 10 Zeichen? Dann bitte alle eingeben, die letzten 4 prüfen den Schlüssel.')}</Text> : null}
              </>
            ) : null}
            <View style={styles.box}>
              <Text style={styles.boxText}>{t('Dein Zuhause heißt')}</Text>
              <Text style={styles.boxName}>{guess}</Text>
              <Text style={styles.boxSub}>{t('Du bist der Besitzer. Familie lädst du danach ein.')}</Text>
            </View>
            {replace && bot ? (
              <Text style={styles.warnNote}>
                {t('Du bist schon mit „{name}“ verbunden. Ist das ein anderes Zuhause, ersetzt es dein bisheriges. Tippe nochmal auf „Verbinden“, wenn du das willst.', {name: bot})}
              </Text>
            ) : null}
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </>
        ) : phase === 'busy' && failed ? (
          <>
            <Text style={styles.title}>{t('Nicht verbunden')}</Text>
            <View style={styles.bad}>
              <Text style={styles.badHead}>{t('Der Schlüssel passt nicht')}</Text>
              <Text style={styles.badText}>
                {asked === 'c'
                  ? t('Vielleicht hast du dich bei den letzten 4 Zeichen vertippt. Klappt es mit einem neuen Code wieder nicht, sitzt vielleicht jemand dazwischen. Dann stoppe das Add-on in Home Assistant und schreib uns.')
                  : t('Das ist nicht dein Home Assistant, oder jemand sitzt dazwischen. Hast du den Link gerade selbst in Home Assistant angetippt? Dann stoppe dort das Add-on und schreib uns.')}
              </Text>
            </View>
            <Text style={styles.intro}>{t('Prüfe es noch einmal mit einem neuen Code aus Home Assistant.')}</Text>
          </>
        ) : phase === 'busy' ? (
          <>
            <Text style={styles.title}>{t('Verbinde …')}</Text>
            <ActivityIndicator color={colors.neonGreen} style={{marginVertical: 14}} />
            <Row ok={!!name} text={t('Zuhause gefunden')} />
            <Row ok={contact} text={t('Schlüssel ausgetauscht (Ende-zu-Ende)')} />
            {asked ? <Row ok={proved} text={proved ? t('Schlüssel geprüft') : t('Schlüssel wird geprüft …')} sub={proved ? t('Es ist wirklich dein Home Assistant. Niemand sitzt dazwischen.') : undefined} /> : null}
            <Row ok={loaded} text={t('Geräte werden geladen …')} />
            {slow ? <Text style={styles.err}>{t('Dein Zuhause meldet sich noch nicht. Läuft das thalixcrypt-Add-on in Home Assistant? Du kannst hier warten oder später unter Zuhause nachsehen.')}</Text> : null}
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('Dein Zuhause ist verbunden')}</Text>
            <Text style={styles.intro}>
              {myScan && !myScan.running && myScan.items.length
                ? t('{n} Geräte im Heimnetz – {m} lassen sich steuern.', {n: myScan.count, m: myScan.items.length})
                : t('Es funktioniert – hier ist, was wir gefunden haben.')}
            </Text>
            <Text style={styles.sec}>{t('HOME ASSISTANT KENNT SCHON')}</Text>
            {chips.length ? (
              <View style={styles.chips}>
                {chips.map(c => (
                  <View key={c} style={styles.chip}>
                    <Text style={styles.chipText}>{c}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.hint}>
                  {t('Noch keine Geräte – das ist bei einem neuen Home Assistant normal. Unten siehst du, was wir in deinem Heimnetz gefunden haben. Tür- und Fenstersensoren brauchst du für die Alarmanlage.')}
                </Text>
              </View>
            )}
            {scanning && !scanSilent ? (
              <>
                <Text style={styles.sec}>{t('SUCHE IM HEIMNETZ …')}</Text>
                <View style={styles.card}>
                  <View style={styles.li}>
                    <ActivityIndicator color={colors.neonGreen} />
                    <View style={{flex: 1}}>
                      <Text style={styles.liName}>{(myScan?.count ?? 0) === 1 ? t('Bisher gefunden: 1 Gerät') : t('Bisher gefunden: {n} Geräte', {n: myScan?.count ?? 0})}</Text>
                      <Text style={styles.liSub}>{t('Geräte ohne Strom findet man nicht')}</Text>
                    </View>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, {width: `${Math.min(95, Math.round((scanSecs / 14) * 100))}%`}]} />
                  </View>
                </View>
              </>
            ) : null}
            {myScan && !myScan.running ? <ScanGroups items={myScan.items} onAdd={key => messenger.sendHome(name, {t: 'ha-add', key})} /> : null}
            {!chips.length ? (
              <Text style={styles.note2}>
                {t('So bekommst du mehr Geräte in Home Assistant: ')}
                <Text style={styles.link} onPress={() => openHelp('home-assistant')}>{t('Hilfe ›')}</Text>
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
      {phase === 'ask' || phase === 'error' ? (
        <>
          <Pressable onPress={connect} disabled={!complete} style={({pressed}) => [styles.btn, !complete && {opacity: 0.4}, pressed && {opacity: 0.85}]}>
            <Text style={styles.btnText}>{replace && bot ? t('Trotzdem verbinden') : t('Verbinden')}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.goBack()} style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]}>
            <Text style={styles.btn2Text}>{t('Abbrechen')}</Text>
          </Pressable>
          {fromLink ? null : (
            <Text style={styles.note}>
              {t('Noch kein Code? ')}
              <Text style={styles.link} onPress={() => Linking.openURL(homeSetupUrl(true))}>{t('Zur Anleitung')}</Text>
            </Text>
          )}
        </>
      ) : phase === 'busy' && failed ? (
        <>
          <Pressable onPress={() => navigation.replace('HomeCheck')} style={({pressed}) => [styles.btn, pressed && {opacity: 0.85}]}>
            <Text style={styles.btnText}>{t('Nochmal prüfen')}</Text>
          </Pressable>
          <Pressable onPress={() => openSupport(messenger, openChats, navigation as never, text => askConfirm({title: text, actions: [{label: t('OK')}]}))} style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]}>
            <Text style={styles.btn2Text}>{t('Support schreiben')}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={finish} style={({pressed}) => [phase === 'done' && !scanning ? styles.btn : styles.btn2, pressed && {opacity: 0.85}]}>
          <Text style={phase === 'done' && !scanning ? styles.btnText : styles.btn2Text}>
            {phase !== 'done' ? t('Später') : scanning ? t('Weiter zu meinem Zuhause') : t('Zu meinem Zuhause')}
          </Text>
        </Pressable>
      )}
    </View>
    </KeyboardAvoidingView>
  );
}

// Kurzfassung des Stands: was Home Assistant schon kennt (Wetter allein zählt nicht als Gerät)
function summary(items: HaItem[]): string[] {
  const its = items.filter(i => i.g !== 'people' && !i.id.startsWith('thx.'));
  const n = (f: (i: HaItem) => boolean) => its.filter(f).length;
  const out: string[] = [];
  const add = (c: number, one: string, many: string) => c && out.push(c === 1 ? one : many.replace('{n}', String(c)));
  add(n(i => i.k === 'light'), '💡 ' + t('1 Lampe'), '💡 ' + t('{n} Lampen'));
  add(n(i => i.g === 'opening' && (i.k === 'door' || i.k === 'window' || i.k === 'opening')), '🚪 ' + t('1 Tür/Fenster'), '🚪 ' + t('{n} Türen & Fenster'));
  add(n(i => i.k === 'motion'), '🏃 ' + t('1 Bewegungsmelder'), '🏃 ' + t('{n} Bewegungsmelder'));
  add(n(i => i.k === 'water'), '💧 ' + t('1 Wassersensor'), '💧 ' + t('{n} Wassersensoren'));
  add(n(i => i.k === 'switch'), '🔌 ' + t('1 Steckdose'), '🔌 ' + t('{n} Steckdosen'));
  add(n(i => i.g === 'media'), '📺 ' + t('1 Gerät Musik & TV'), '📺 ' + t('{n} Geräte Musik & TV'));
  add(n(i => i.g === 'climate'), '🌡 ' + t('1 Klima-Fühler'), '🌡 ' + t('{n} Klima-Fühler'));
  add(n(i => i.g === 'alarm'), '🚨 ' + t('1 Alarm/Sirene'), '🚨 ' + t('{n} Alarm/Sirenen'));
  if (its.some(i => i.g === 'fritz')) {
    out.push('📶 FRITZ!Box');
  }
  if (its.some(i => i.k === 'pihole')) {
    out.push('🛡 Pi-hole');
  }
  const w = its.find(i => i.g === 'weather');
  if (out.length && w) {
    out.push('☀️ ' + t('Wetter') + (w.t !== undefined ? ' ' + Math.round(w.t) + '°' : ''));
  }
  return out;
}

// Ergebnis der Suche wie unter der Lupe auf Zuhause: hinzufügen / braucht Passwort (Tipp = Anleitung) / schon da
function ScanGroups({items, onAdd}: {items: ScanItem[]; onAdd: (key: string) => void}) {
  const [adding, setAdding] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const groups: Array<[ScanItem['how'], string]> = [
    ['add', t('NEU – MIT EINEM TIPP HINZUFÜGEN')],
    ['pw', t('NEU – BRAUCHT EIN PASSWORT')],
    ['known', t('SCHON IN HOME ASSISTANT')],
  ];
  return (
    <>
      {groups.map(([how, label]) => {
        const list = items.filter(i => i.how === how);
        return list.length ? (
          <View key={how}>
            <Text style={styles.sec}>{label}</Text>
            <View style={styles.card}>
              {list.map((i, x) => {
                const h = open === i.key ? helpText(i) : null;
                return (
                  <View key={i.key} style={x > 0 && styles.liTop}>
                    <Pressable style={styles.li} disabled={how !== 'pw'} onPress={() => setOpen(open === i.key ? null : i.key)}>
                      <Text style={styles.liIcon}>{i.icon || '🔌'}</Text>
                      <View style={{flex: 1}}>
                        <Text style={styles.liName} numberOfLines={2}>{t(i.n)}</Text>
                        {i.sub ? <Text style={styles.liSub}>{t(i.sub)}</Text> : null}
                      </View>
                      {how === 'add' ? (
                        adding.includes(i.key) ? (
                          <Text style={styles.liSub}>{t('wird hinzugefügt …')}</Text>
                        ) : (
                          <Pressable
                            style={({pressed}) => [styles.add, pressed && {opacity: 0.8}]}
                            onPress={() => {
                              setAdding(a => [...a, i.key]);
                              onAdd(i.key);
                            }}>
                            <Text style={styles.addText}>{t('Hinzufügen')}</Text>
                          </Pressable>
                        )
                      ) : how === 'known' ? (
                        <Text style={styles.ok}>✓</Text>
                      ) : (
                        <Text style={styles.chev}>{h ? '⌄' : '›'}</Text>
                      )}
                    </Pressable>
                    {h ? (
                      <View style={styles.help}>
                        <Text style={styles.liSub}>{h.intro}</Text>
                        {h.steps.map((st2, n2) => (
                          <Text key={n2} style={styles.helpStep}>{n2 + 1 + '. ' + st2}</Text>
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null;
      })}
    </>
  );
}

function Row({ok, text, sub}: {ok: boolean; text: string; sub?: string}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowMark, {color: ok ? colors.neonGreen : colors.textMuted}]}>{ok ? '✓' : '○'}</Text>
      <View style={styles.rowBody}>
        <Text style={[styles.rowText, !ok && {color: colors.textSecondary}]}>{text}</Text>
        {sub ? <Text style={styles.liSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1, backgroundColor: colors.background},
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
  rowBody: {flex: 1},
  rowText: {color: colors.textPrimary, fontSize: 15},
  codeHint: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, textAlign: 'center', marginTop: -8, marginBottom: 14},
  bad: {borderWidth: 1.5, borderColor: '#FF453A', backgroundColor: 'rgba(255,69,58,0.14)', borderRadius: 16, padding: 16, marginTop: 16},
  badHead: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '800', marginBottom: 5},
  badText: {color: colors.textPrimary, fontSize: 14, lineHeight: 20},
  btn: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  btn2: {height: 48, borderRadius: 16, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  btn2Text: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  note: {color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 12},
  link: {color: colors.accentText, textDecorationLine: 'underline'},
  sec: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1, marginTop: 16, marginBottom: 7, marginLeft: 2},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  chip: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 5},
  chipText: {color: colors.textPrimary, fontSize: 13.5},
  card: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 2},
  hint: {color: colors.textSecondary, fontSize: 13, lineHeight: 19, paddingVertical: 10},
  li: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9},
  liTop: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border},
  liIcon: {fontSize: 19, width: 28, textAlign: 'center'},
  liName: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  liSub: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17},
  add: {backgroundColor: colors.neonGreen, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6},
  addText: {color: colors.onNeon, fontSize: 12.5, fontWeight: '800'},
  ok: {color: '#4CC777', fontSize: 17, fontWeight: '900'},
  chev: {color: colors.textMuted, fontSize: 18},
  help: {paddingLeft: 38, paddingBottom: 10, gap: 4},
  helpStep: {color: colors.textPrimary, fontSize: 13, lineHeight: 18},
  track: {height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 10},
  fill: {height: 5, borderRadius: 3, backgroundColor: colors.neonGreen},
  note2: {color: colors.textSecondary, fontSize: 12.5, marginTop: 14},
});
