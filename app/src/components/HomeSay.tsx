// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useMemo, useRef, useState} from 'react';
import HelpPill from './HelpPill';
import {View, Text, Pressable, StyleSheet, Modal, ActivityIndicator, Switch, TextInput, ScrollView, KeyboardAvoidingView} from 'react-native';
import Svg, {Path, Rect} from 'react-native-svg';
import {colors, isGlass, monoFont} from '../theme/colors';
import {setNavHidden} from '../navigation/navRef';
import {recorder, audio, micAllowed, clockOf} from '../lib/media';
import {t, dateLocale} from '../lib/i18n';
import {SAY_MAX_MS, SAY_ROUNDS, type RadioSet, type SayRadio, type SayStatus} from '../home/haSay';

// Durchsage nach Hause (23.11., User: Entwurf docs/entwuerfe/zuhause-durchsage.png „passt“):
// grünen Knopf gedrückt halten und sprechen (max. 30 s), loslassen = fertig → anhören, Radios wählen, senden.
// Die Karte oben auf Zuhause zeigt den Stand (Runde n von 3, gehört, niemand hat reagiert) mit Stopp.
const PREVIEW_ID = 'say-preview';
// letzte Aufnahme bleibt im Arbeitsspeicher, damit „Nochmal abspielen“ ohne neue Aufnahme geht (nie gespeichert)
let lastRec: {data: string; ms: number; radios?: string[]} | null = null;

export function SaySheet({open, radios: allRadios, bottom, onClose, onSend, onManage}: {
  open: boolean; radios: SayRadio[]; bottom: number; onClose: () => void; onSend: (data: string, ms: number, radios?: string[]) => Promise<boolean>; onManage: () => void;
}) {
  const radios = useMemo(() => allRadios.filter(r => !r.off), [allRadios]); // abgeschaltete spielen nicht mit (24.11.)
  const [rec, setRec] = useState<{data: string; ms: number} | null>(null);
  const [since, setSince] = useState(0); // Aufnahme läuft seit
  const [, tick] = useState(0);
  const [sel, setSel] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const holding = useRef(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setNavHidden(true); // die Glas-Leiste liegt sonst über dem Fenster
    return () => setNavHidden(false);
  }, [open]);
  useEffect(() => {
    if (open) {
      setRec(null);
      setErr('');
      setSel(radios.map(r => r.id));
    } else {
      audio.stop();
      if (holding.current) {
        holding.current = false;
        recorder.cancel();
        setSince(0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // neue Liste vom Zuhause: weggefallene Radios raus, neu dazugekommene angehakt (vorher blieb ein Radio, das erst
  // nach dem Öffnen gemeldet wurde, abgewählt – User 23.11.: „Radio Küche ist nicht eingebunden“)
  const known = useRef<string[]>(radios.map(r => r.id));
  useEffect(() => {
    const before = known.current;
    known.current = radios.map(r => r.id);
    setSel(s => [...s.filter(x => radios.some(r => r.id === x)), ...radios.map(r => r.id).filter(id => !before.includes(id) && !s.includes(id))]);
  }, [radios]);
  useEffect(() => {
    if (!since) {
      return;
    }
    const iv = setInterval(() => {
      tick(x => x + 1);
      if (Date.now() - since >= SAY_MAX_MS) {
        stop(); // 30 s erreicht → von selbst fertig
      }
    }, 250);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [since]);
  useEffect(() => {
    if (!playing) {
      return;
    }
    const iv = setInterval(async () => {
      const s = await audio.status();
      if (!s || s.id !== PREVIEW_ID || !s.playing) {
        setPlaying(false);
      }
    }, 400);
    return () => clearInterval(iv);
  }, [playing]);

  const start = async () => {
    if (holding.current || busy) {
      return;
    }
    holding.current = true;
    setErr('');
    await audio.stop();
    if (!(await micAllowed())) {
      holding.current = false;
      setErr(t('Ohne Mikrofon-Erlaubnis geht es nicht.'));
      return;
    }
    if (!holding.current) {
      return; // schon wieder losgelassen, während die Erlaubnis gefragt wurde
    }
    if (await recorder.start()) {
      setSince(Date.now());
    } else {
      holding.current = false;
      setErr(t('Aufnahme ging nicht.'));
    }
  };
  async function stop() {
    if (!holding.current) {
      return;
    }
    holding.current = false;
    setSince(0);
    const r = await recorder.stop();
    if (r && r.ms >= 700) {
      setRec(r);
    } else {
      setErr(t('Zu kurz – Knopf gedrückt halten und sprechen.'));
    }
  }
  const togglePlay = async () => {
    if (!rec) {
      return;
    }
    if (playing) {
      await audio.stop();
      setPlaying(false);
    } else if ((await audio.play(rec.data, PREVIEW_ID)) >= 0) {
      setPlaying(true);
    }
  };
  const send = async () => {
    if (!rec || busy || !sel.length) {
      return;
    }
    setBusy(true);
    await audio.stop();
    const only = sel.length < radios.length ? sel : undefined;
    const ok = await onSend(rec.data, rec.ms, only);
    setBusy(false);
    if (ok) {
      lastRec = {data: rec.data, ms: rec.ms, radios: only};
      onClose();
    } else {
      setErr(t('Senden ging nicht – bitte nochmal versuchen.'));
    }
  };
  const recMs = since ? Date.now() - since : 0;

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={() => !since && onClose()} />
      <View style={[styles.sheet, {paddingBottom: bottom + 18}]}>
        <View style={styles.grab} />
        <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}}>
          <Text style={[styles.title, {flexShrink: 1}]}>{t('Durchsage nach Hause')}</Text>
          <HelpPill guide="durchsage" />
        </View>
        {!rec ? (
          <>
            <Text style={styles.sub}>{t('Läuft auf den Radios zu Hause, mit Gong vorweg.')}</Text>
            <Pressable onPressIn={start} onPressOut={stop} accessibilityLabel={t('Gedrückt halten und sprechen')} style={styles.micWrap}>
              <View style={[styles.mic, since ? styles.micOn : null]}>
                <MicIcon />
              </View>
            </Pressable>
            <Text style={styles.timer}>
              {clockOf(recMs)}
              <Text style={styles.timerMax}>{' / ' + clockOf(SAY_MAX_MS)}</Text>
            </Text>
            <Text style={styles.hint}>{since ? t('Loslassen = fertig') : t('Gedrückt halten und sprechen')}</Text>
          </>
        ) : (
          <>
            <View style={styles.row}>
              <Pressable onPress={togglePlay} style={styles.play} accessibilityLabel={playing ? t('Anhalten') : t('Anhören')}>
                <Text style={styles.playText}>{playing ? '❚❚' : '▶'}</Text>
              </Pressable>
              <View style={styles.wave}>
                {WAVE.map((h, i) => (
                  <View key={i} style={[styles.bar, {height: h}]} />
                ))}
              </View>
              <Text style={styles.dur}>{clockOf(rec.ms)}</Text>
            </View>
            {radios.length > 1 ? (
              <>
                <Text style={styles.sec}>{t('ABSPIELEN AUF')}</Text>
                {radios.map(r => {
                  const on = sel.includes(r.id);
                  return (
                    <Pressable key={r.id} style={styles.row} onPress={() => setSel(s => (on ? s.filter(x => x !== r.id) : [...s, r.id]))}>
                      <Text style={styles.radio} numberOfLines={1}>{r.n}</Text>
                      <View style={[styles.ck, on && styles.ckOn]}>{on ? <Text style={styles.ckText}>✓</Text> : null}</View>
                    </Pressable>
                  );
                })}
              </>
            ) : null}
            <Text style={styles.note}>{t('{n}-mal hintereinander – bis jemand bestätigt. Nachts (22–7 Uhr) leiser.', {n: SAY_ROUNDS})}</Text>
            <Pressable style={({pressed}) => [styles.btn, (!sel.length || busy) && styles.off, pressed && styles.pressed]} onPress={send}>
              {busy ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.btnText}>{t('Durchsage senden')}</Text>}
            </Pressable>
            <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={() => (audio.stop(), setPlaying(false), setRec(null))}>
              <Text style={styles.ghostText}>{t('Nochmal aufnehmen')}</Text>
            </Pressable>
          </>
        )}
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {!radios.length ? <Text style={styles.err}>{t('Kein Radio spielt mit – unter „Radios verwalten“ einschalten.')}</Text> : null}
        <Pressable onPress={onManage} hitSlop={8} style={styles.manage}>
          <Text style={styles.manageText}>{t('Radios verwalten') + ' ›'}</Text>
        </Pressable>
        {!rec ? (
          <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={onClose}>
            <Text style={styles.ghostText}>{t('Abbrechen')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Modal>
  );
}

// Radios verwalten (24.11., User: Entwurf docs/entwuerfe/zuhause-selbst-einrichten.png – jeder soll ohne Hilfe zurechtkommen):
// Schalter = spielt Durchsage + Alarm-Töne mit, Stift = umbenennen (Name wird im Radio gespeichert), „Neu suchen“.
export function RadioSheet({open, radios, bottom, onClose, onSet}: {
  open: boolean; radios: SayRadio[]; bottom: number; onClose: () => void; onSet: (r: RadioSet) => void;
}) {
  const [edit, setEdit] = useState<SayRadio | null>(null);
  const [name, setName] = useState('');
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    if (!open) {
      return;
    }
    setNavHidden(true);
    return () => setNavHidden(false);
  }, [open]);
  useEffect(() => {
    if (!open) {
      setEdit(null);
    }
  }, [open]);
  useEffect(() => {
    setFinding(false); // neue Liste ist da
  }, [radios]);
  const find = () => {
    setFinding(true);
    onSet({ip: '0.0.0.0', find: true}); // Adresse egal: nur neu suchen
    setTimeout(() => setFinding(false), 15000);
  };
  const save = () => {
    const n = name.replace(/[\u0000-\u001f<>&]/g, '').trim().slice(0, 32);
    if (edit && n && n !== edit.n) {
      onSet({ip: edit.id, n});
    }
    setEdit(null);
  };
  const back = () => (edit ? setEdit(null) : onClose());
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={back}>
      <KeyboardAvoidingView style={styles.flex} behavior="height">
        <Pressable style={styles.dim} onPress={back} />
        <View style={[styles.sheet, {paddingBottom: bottom + 18, maxHeight: '86%'}]}>
          <View style={styles.grab} />
          {edit ? (
            <>
              <Text style={styles.title}>{t('Radio umbenennen')}</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                autoFocus
                maxLength={32}
                returnKeyType="done"
                onSubmitEditing={save}
                placeholder={t('z. B. Radio Küche')}
                placeholderTextColor={colors.textMuted}
              />
              <Text style={styles.note}>{t('Höchstens 32 Zeichen. Wird im Radio gespeichert.')}</Text>
              <Pressable style={({pressed}) => [styles.btn, !name.trim() && styles.off, pressed && styles.pressed]} onPress={save}>
                <Text style={styles.btnText}>{t('Speichern')}</Text>
              </Pressable>
              <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={() => setEdit(null)}>
                <Text style={styles.ghostText}>{t('Abbrechen')}</Text>
              </Pressable>
            </>
          ) : (
            <ScrollView>
              <Text style={styles.title}>{t('Radios')}</Text>
              <Text style={styles.sub}>{t('Spielen Durchsagen und Alarm-Töne ab.')}</Text>
              <View style={{height: 8}} />
              {radios.map(r => (
                <View key={r.id} style={[styles.rRow, r.off && {opacity: 0.5}]}>
                  <Pressable style={styles.flex} onPress={() => (setName(r.n), setEdit(r))} accessibilityLabel={t('Radio umbenennen')}>
                    <Text style={styles.radio} numberOfLines={1}>
                      {r.n + '  '}
                      <Text style={styles.pen}>✎</Text>
                    </Text>
                    <Text style={styles.rSub}>{(r.off ? t('spielt nicht mit') : r.sb ? t('Standby') : t('an')) + ' · ' + r.id}</Text>
                  </Pressable>
                  <Switch
                    value={!r.off}
                    onValueChange={v => onSet({ip: r.id, on: v})}
                    trackColor={{false: colors.line, true: colors.neonGreen}}
                    thumbColor={r.off ? colors.textMuted : colors.onNeon}
                  />
                </View>
              ))}
              <Text style={styles.note}>{t('Gefunden werden Internetradios mit Frontier-Chip (z. B. Kenwood, Hama, Medion, Roberts, Technisat) im selben WLAN wie Home Assistant.')}</Text>
              <View style={styles.warnBox}>
                <Text style={styles.warnTitle}>{radios.length ? t('Radio fehlt?') : t('Kein Radio gefunden')}</Text>
                <Text style={styles.warnText}>{t('Ist es eingeschaltet (Standby reicht) und im selben WLAN wie Home Assistant? Dann neu suchen.')}</Text>
              </View>
              <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={find} disabled={finding}>
                {finding ? <ActivityIndicator color={colors.textPrimary} /> : <Text style={styles.ghostText}>{t('Neu suchen')}</Text>}
              </Pressable>
              <Pressable style={({pressed}) => [styles.ghost, pressed && styles.pressed]} onPress={onClose}>
                <Text style={styles.ghostText}>{t('Fertig')}</Text>
              </Pressable>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Stand oben auf der Zuhause-Seite. Fertige Durchsagen bleiben 30 Min. stehen (oder bis ✕).
export function SayCard({s, radios, onStop, onAgain, onHide}: {
  s: SayStatus; radios: SayRadio[]; onStop: () => void; onAgain: (data: string, ms: number, radios?: string[]) => void; onHide: () => void;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (s.st !== 'run') {
      return;
    }
    const iv = setInterval(() => tick(x => x + 1), 1000);
    return () => clearInterval(iv);
  }, [s.st]);
  const names = (ids: string[]) => ids.map(id => radios.find(r => r.id === id)?.n || id).join(', ');
  const time = new Date(s.at).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});
  if (s.st === 'run') {
    const left = s.next ? Math.max(0, Math.round((s.next - Date.now()) / 1000)) : 0;
    const pct = s.next && s.round ? 1 - Math.min(1, left / 60) : s.round ? 1 : 0;
    return (
      <View style={[styles.card, styles.cardRun]}>
        <Text style={styles.tag}>{t('DURCHSAGE LÄUFT')}</Text>
        <Text style={styles.cardTitle}>{s.round ? t('Runde {n} von {m}', {n: s.round, m: s.of}) : t('Wird vorbereitet …')}</Text>
        <View style={styles.prog}>
          <View style={[styles.progIn, {width: `${Math.round(pct * 100)}%`}]} />
        </View>
        <Text style={styles.cardSub}>
          {[s.next && s.round ? t('Nächste Runde in {s} Sek.', {s: left}) : s.round ? t('Letzte Runde') : '', names(s.radios)].filter(Boolean).join(' · ')}
        </Text>
        <Pressable style={({pressed}) => [styles.stop, pressed && styles.pressed]} onPress={onStop}>
          <Text style={styles.stopText}>{'■ ' + t('Stopp')}</Text>
        </Pressable>
      </View>
    );
  }
  const heard = s.st === 'heard';
  const how =
    s.how === 'radio' ? t('Am {name} auf Standby gedrückt', {name: s.by || t('Radio')})
      : s.how === 'orb' ? t('Knopf zu Hause gedrückt')
        : s.how === 'msg' ? t('{name} hat dir geschrieben', {name: s.by || ''})
          : '';
  const title = heard ? '✓ ' + t('Gehört') : s.st === 'none' ? t('Niemand hat reagiert') : s.st === 'stop' ? t('Durchsage gestoppt') : t('Durchsage ging nicht');
  const sub = heard ? `${how} · ${time}` : s.st === 'none' ? t('{n}-mal abgespielt · {time}', {n: s.round || s.of, time}) : s.st === 'err' ? `${s.err ? t(s.err) : ''} · ${time}` : time;
  return (
    <View style={[styles.card, heard ? styles.cardOk : s.st === 'stop' ? null : styles.cardNo]}>
      <View style={styles.row}>
        <Text style={[styles.cardTitle, {flex: 1, color: heard ? colors.accentText : s.st === 'stop' ? colors.textPrimary : '#FF9F45'}]}>{title}</Text>
        <Pressable onPress={onHide} hitSlop={10} accessibilityLabel={t('Ausblenden')}>
          <Text style={styles.x}>✕</Text>
        </Pressable>
      </View>
      <Text style={styles.cardSub}>{sub}</Text>
      {(s.st === 'none' || s.st === 'err') && lastRec ? (
        <Pressable style={({pressed}) => [styles.ghost, {marginTop: 10}, pressed && styles.pressed]} onPress={() => lastRec && onAgain(lastRec.data, lastRec.ms, lastRec.radios)}>
          <Text style={styles.ghostText}>{t('Nochmal abspielen')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const WAVE = [10, 18, 26, 14, 30, 22, 12, 28, 20, 9, 24, 30, 16, 22, 11, 26, 18, 8, 20, 14, 9];

function MicIcon() {
  return (
    <Svg width={44} height={44} viewBox="0 0 24 24" fill="none" stroke={colors.onNeon} strokeWidth={2.3} strokeLinecap="round">
      <Rect x={9} y={3} width={6} height={11} rx={3} />
      <Path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.55)'},
  sheet: {backgroundColor: isGlass ? colors.sheet : colors.card, // deckend wie ConfirmSheet (Karten sind in Hell/Dunkel halbdurchsichtig)
    borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 4},
  micWrap: {alignSelf: 'center', marginTop: 22, marginBottom: 14},
  mic: {width: 112, height: 112, borderRadius: 56, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 0px 0px 14px rgba(189,252,77,0.13)'},
  micOn: {transform: [{scale: 1.08}], boxShadow: '0px 0px 0px 24px rgba(189,252,77,0.22)'},
  timer: {color: colors.textPrimary, fontFamily: monoFont, fontSize: 26, fontWeight: '800', textAlign: 'center'},
  timerMax: {color: colors.textSecondary, fontSize: 13},
  hint: {color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 6},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8},
  play: {width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  playText: {color: colors.accentText, fontSize: 15, fontWeight: '900'},
  wave: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 3, height: 34},
  bar: {width: 3, borderRadius: 2, backgroundColor: colors.neonGreen},
  dur: {color: colors.textSecondary, fontSize: 12.5},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 10},
  radio: {color: colors.textPrimary, fontSize: 15, fontWeight: '700', flex: 1},
  ck: {width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  ckOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  ckText: {color: colors.onNeon, fontWeight: '900', fontSize: 14},
  note: {color: colors.textSecondary, fontSize: 12.5, marginTop: 8, lineHeight: 18},
  btn: {height: 52, borderRadius: 16, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 14},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  off: {opacity: 0.45},
  ghost: {height: 46, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  ghostText: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  pressed: {opacity: 0.7},
  err: {color: '#FF9F43', fontSize: 13, textAlign: 'center', marginTop: 10},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14, marginBottom: 10},
  cardRun: {borderColor: 'rgba(189,252,77,0.45)', borderWidth: 1.5},
  cardOk: {borderColor: 'rgba(189,252,77,0.55)', borderWidth: 1.5},
  cardNo: {borderColor: 'rgba(255,159,69,0.55)', borderWidth: 1.5},
  tag: {color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.5},
  cardTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 4},
  cardSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 4, lineHeight: 17},
  prog: {height: 6, borderRadius: 3, backgroundColor: colors.line, marginTop: 10, overflow: 'hidden'},
  progIn: {height: '100%', backgroundColor: colors.neonGreen},
  stop: {height: 42, borderRadius: 12, backgroundColor: 'rgba(255,59,48,0.18)', alignItems: 'center', justifyContent: 'center', marginTop: 12},
  stopText: {color: '#FF8A80', fontSize: 14, fontWeight: '800'},
  x: {color: colors.textSecondary, fontSize: 16, fontWeight: '700'},
  flex: {flex: 1},
  manage: {alignSelf: 'center', marginTop: 12, paddingVertical: 4},
  manageText: {color: colors.accentText, fontSize: 13.5, fontWeight: '800'},
  rRow: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, marginBottom: 8},
  rSub: {color: colors.textSecondary, fontSize: 12, marginTop: 2},
  pen: {color: colors.accentText, fontSize: 13},
  input: {height: 48, borderRadius: 13, borderWidth: 1.5, borderColor: colors.neonGreen, color: colors.textPrimary, fontSize: 16, paddingHorizontal: 13, marginTop: 12},
  warnBox: {backgroundColor: 'rgba(255,159,69,0.12)', borderWidth: 1, borderColor: 'rgba(255,159,69,0.4)', borderRadius: 15, padding: 12, marginTop: 12},
  warnTitle: {color: '#FFB066', fontSize: 13.5, fontWeight: '800', marginBottom: 3},
  warnText: {color: colors.statusBar === 'dark-content' ? '#8A5200' : '#FFC27A', fontSize: 12.5, lineHeight: 18},
});
