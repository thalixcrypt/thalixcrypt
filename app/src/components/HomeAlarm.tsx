// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Modal, Vibration, Animated, AccessibilityInfo, Linking} from 'react-native';
import Svg, {Defs, Pattern, Polygon, Rect} from 'react-native-svg';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {t, dateLocale, deviceRegion} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {useHome, ackHomeAlarm, closeHomeAlarm, type AlarmDone, DEMO_ALARM, DEMO_MS, endAlarmDemo} from '../home/homeStore';
import {navRef} from '../navigation/navRef';
import type {HomeAlarm} from '../home/haRules';
import {CodePad} from './HomeRules';

// Das Add-on schreibt „<Gerät> geöffnet“ auf Deutsch – hier in der App-Sprache anzeigen (30.11.)
// Titel kommen vom Add-on auf Deutsch (17.12.: auch Wasser/Rauch/Gas, vorher stand „Wasser:“ in der englischen App)
const alarmName = (n: string) => {
  let m = /^(.+) geöffnet$/.exec(n);
  if (m) return t('{n} geöffnet', {n: m[1]});
  m = /^Bewegung: (.+)$/.exec(n);
  if (m) return t('Bewegung: {name}', {name: m[1]});
  m = /^(Wasser|Rauchmelder|Gasmelder): (.+)$/.exec(n);
  if (m) {
    const name = m[2];
    return m[1] === 'Wasser' ? t('Wasser: {name}', {name}) : m[1] === 'Rauchmelder' ? t('Rauchmelder: {name}', {name}) : t('Gasmelder: {name}', {name});
  }
  return n === 'Alarmanlage ausgelöst' ? t('Alarmanlage ausgelöst') : n;
};

// Notfall vom Zuhause-Bot (03.11., Entwurf docs/entwuerfe/zuhause-meldungen.png Bild 4): Vollbild über allem,
// bis man „Ich kümmere mich“ / „Fehlalarm“ tippt oder Zuhause öffnet. Die anderen sehen, wer sich kümmert.

// User 18.11.: Einbruch-Alarm zeigt, ob die Anlage noch scharf ist – „kümmert sich“/Fehlalarm = pausiert (Sirene aus,
// Anlage bleibt scharf), Anlage ausgeschaltet = deaktiviert. Andere Notfälle (Wasser, Rauch …) wie bisher.
function doneText(d: AlarmDone, k: HomeAlarm['k'], name: string, what?: string): string {
  if (d.keep) {
    return t('🚨 {name} kümmert sich – die Sirene läuft weiter', {name});
  }
  if (d.off) {
    return what ? t('🔓 Alarm deaktiviert von {name}: {what}', {name, what}) : t('🔓 Alarm deaktiviert von {name}', {name});
  }
  if (k === 'alarm') {
    return d.how === 'me' ? t('⏸ Alarm pausiert – {name} kümmert sich', {name}) : t('⏸ Alarm pausiert – Fehlalarm laut {name}', {name});
  }
  if (what) {
    return d.how === 'me' ? t('✅ {name} kümmert sich: {what}', {name, what}) : t('✅ Fehlalarm laut {name}: {what}', {name, what});
  }
  return d.how === 'me' ? t('✅ {name} kümmert sich', {name}) : t('✅ Fehlalarm laut {name}', {name});
}

const when = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});

function useAck() {
  const {messenger, username} = useAppState();
  const {bot} = useHome();
  return (a: HomeAlarm, how: 'me' | 'false') => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-ack', id: a.id, how});
    }
    ackHomeAlarm(a.id, how, username.toLowerCase());
  };
}

// Heimkommen bei scharfer Alarmanlage (19.12., Entwurf docs/entwuerfe/alarm-modi.png Bild 3): Eingangstür offen, noch kein
// Alarm – Countdown bis till, 3 Sek. halten schaltet die Anlage aus. Läuft die Zeit ab, schickt das Add-on den echten Alarm.
function EntryAlarm({alarm, family}: {alarm: HomeAlarm; family: boolean}) {
  const insets = useSafeAreaInsets();
  const {messenger} = useAppState();
  const {bot} = useHome();
  const [, tick] = useState(0);
  const [sent, setSent] = useState(false);
  const fill = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const iv = setInterval(() => tick(x => x + 1), 250);
    return () => clearInterval(iv);
  }, []);
  const left = Math.max(0, Math.ceil(((alarm.till ?? 0) - Date.now()) / 1000));
  useEffect(() => {
    if (left <= 0) {
      closeHomeAlarm();
    }
  }, [left]);
  const off = () => {
    if (bot) {
      messenger.sendHome(bot, {t: 'ha-arm', on: false});
      setTimeout(() => messenger.sendHome(bot, {t: 'ha-arm', on: false}), 4000); // Nachhol-Weg: einmal nachschicken
    }
    setSent(true);
  };
  const holdStart = () =>
    Animated.timing(fill, {toValue: 1, duration: 3000, useNativeDriver: false}).start(({finished}) => {
      if (finished) {
        Vibration.vibrate(60);
        off();
      }
    });
  const holdEnd = () => {
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 150, useNativeDriver: false}).start();
  };
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={closeHomeAlarm}>
      <View style={[styles.full, styles.entryBg, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24}]}>
        <Text style={styles.entryKicker}>{t('ALARMANLAGE · HEIMKOMMEN')}</Text>
        <Text style={styles.entryTitle}>{alarmName(alarm.n)}</Text>
        <Text style={styles.entryLbl}>{sent ? t('Schaltet aus …') : t('Alarm in')}</Text>
        <Text style={styles.entryCount}>{`0:${String(left).padStart(2, '0')}`}</Text>
        {family ? (
          <Pressable onPressIn={sent ? undefined : holdStart} onPressOut={holdEnd} style={styles.entryBtn} accessibilityLabel={t('Alarmanlage ausschalten, 3 Sekunden halten')}>
            <Animated.View style={[styles.entryFill, {width: fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']})}]} />
            <Text style={styles.entryBtnText}>{t('Ausschalten')}</Text>
            <Text style={styles.entryBtnSub}>{t('3 Sek. halten')}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.entryNote}>{t('Ausschalten geht auch mit einem Knopf zu Hause über Home Assistant. Schaltet niemand aus, kommt der Alarm an alle und die Sirene geht los.')}</Text>
        <Pressable onPress={closeHomeAlarm} hitSlop={10}>
          <Text style={styles.link}>{t('Schließen')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

// Meldestufen (19.11., Entwurf docs/entwuerfe/zuhause-meldestufen.png): Stufe 1 (Einbruch) = Vollbild rot gestreift, blinkt,
// „Ich kümmere mich“ / „Fehlalarm“ / 112; Stufe 2 (Wasser, Rauch: hal.lv 2) = orange Karte über der App, „Erledigt“ / „Später“
// Android: das Modal-Fenster wächst nach dem ersten Zeichnen bis unter die Navigationsleiste, „100%“ blieb aber auf der
// alten Höhe (unten ~150 px ohne Streifen) → echte Größe messen und neu zeichnen
function Stripes() {
  const [size, setSize] = useState({w: 0, h: 0});
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={e => setSize({w: Math.ceil(e.nativeEvent.layout.width), h: Math.ceil(e.nativeEvent.layout.height)})}>
      {size.h ? (
        <Svg key={size.w + 'x' + size.h} width={size.w} height={size.h}>
          <Defs>
            {/* schräge Streifen ohne patternTransform (iOS zeichnete damit Zacken): Kachel 52×52, Band zwischen x−y = 0 und 26 */}
            <Pattern id="halStripes" patternUnits="userSpaceOnUse" width={52} height={52}>
              <Rect x={0} y={0} width={52} height={52} fill="#a30f0f" />
              <Polygon points="0,0 26,0 52,26 52,52" fill="#d01818" />
              <Polygon points="0,26 26,52 0,52" fill="#d01818" />
            </Pattern>
          </Defs>
          <Rect x={0} y={0} width={size.w} height={size.h} fill="url(#halStripes)" />
        </Svg>
      ) : null}
    </View>
  );
}

function useBlink(on: boolean) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) {
      return;
    }
    let stop = false;
    let anim: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      if (stop || reduce) {
        return;
      }
      anim = Animated.loop(Animated.sequence([Animated.timing(v, {toValue: 1, duration: 450, useNativeDriver: true}), Animated.timing(v, {toValue: 0, duration: 450, useNativeDriver: true})]));
      anim.start();
    });
    return () => {
      stop = true;
      anim?.stop();
    };
  }, [on, v]);
  return v;
}

// Probealarm aus „Deine ersten Schritte“ (29.12.): sieht aus wie der Einbruch-Alarm, schickt aber nichts und ruft niemanden an
function DemoAlarm({at}: {at: number}) {
  const insets = useSafeAreaInsets();
  const blink = useBlink(true);
  const [left, setLeft] = useState(Math.ceil(DEMO_MS / 1000));
  useEffect(() => {
    const iv = setInterval(() => {
      const ms = at + DEMO_MS - Date.now();
      if (ms <= 0) {
        endAlarmDemo();
      } else {
        setLeft(Math.ceil(ms / 1000));
      }
    }, 250);
    return () => clearInterval(iv);
  }, [at]);
  const region = deviceRegion();
  const call = region === 'US' || region === 'CA' ? t('📞 911 anrufen') : region === 'DE' ? t('📞 110 Polizei') : t('📞 112 anrufen');
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={endAlarmDemo}>
      <View style={[styles.full, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24}]}>
        <Stripes />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, {opacity: blink.interpolate({inputRange: [0, 1], outputRange: [0, 0.22]})}]} />
        <Text style={styles.demoTag}>{t('TEST · endet in {n} s', {n: left})}</Text>
        <View style={styles.ringOuter}>
          <View style={styles.ring}>
            <Text style={styles.big}>🚨</Text>
          </View>
        </View>
        <Text style={styles.title}>{t('EINBRUCH-ALARM')}</Text>
        <Text style={styles.sub}>{t('{n} geöffnet', {n: t('Haustür')})}</Text>
        <Text style={styles.time}>{t('{t} Uhr · Alarmanlage an', {t: when(at)})}</Text>
        <Pressable style={({pressed}) => [styles.btn, styles.btnW, pressed && styles.pressed]} onPress={endAlarmDemo}>
          <Text style={styles.btnWText}>{t('Ich kümmere mich')}</Text>
        </Pressable>
        <Pressable style={({pressed}) => [styles.btn, styles.btnO, pressed && styles.pressed]} onPress={endAlarmDemo}>
          <Text style={styles.btnOText}>{t('Fehlalarm – Sirene aus')}</Text>
        </Pressable>
        <View style={[styles.btn, styles.btnC, {opacity: 0.55}]}>
          <Text style={styles.btnCText}>{call}</Text>
        </View>
        <Text style={styles.note}>{t('Nur ein Test auf deinem Handy. Es wird niemand angerufen oder benachrichtigt.')}</Text>
        <Pressable onPress={endAlarmDemo} hitSlop={10}>
          <Text style={styles.link}>{t('Test beenden')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

export function HomeAlarmHost() {
  const insets = useSafeAreaInsets();
  const {alarm, fam, st, bot, err} = useHome();
  const {nameOf, username, messenger} = useAppState();
  // Alarmo mit Code (24.12.): „Fehlalarm“ schaltet Alarmo unscharf – dafür erst den Code (Ziffernfeld hier im Vollbild, kein zweites Fenster)
  const [codeOpen, setCodeOpen] = useState(false);
  // 31.12. (Prüfung 0.158): erst wenn Alarmo wirklich unscharf ist, endet der Alarm (das Zuhause meldet es) – bei falschem Code läuft er weiter
  const [codeAt, setCodeAt] = useState(0);
  const [codeMsg, setCodeMsg] = useState('');
  useEffect(() => {
    if (!codeAt) {
      return;
    }
    if (err?.e === 'cmd' && err.at >= codeAt) {
      setCodeAt(0);
      setCodeMsg(err.m === 'Code falsch' || err.m?.startsWith('Zu viele falsche Codes') ? t(err.m) : t('Befehl hat nicht geklappt'));
      return;
    }
    const tm = setTimeout(() => {
      setCodeAt(0);
      setCodeMsg(t('Keine Antwort – nochmal tippen'));
    }, 15e3);
    return () => clearTimeout(tm);
  }, [codeAt, err]);
  const alarmId = alarm?.id;
  useEffect(() => {
    setCodeAt(0);
    setCodeMsg('');
    setCodeOpen(false);
  }, [alarmId]);
  const ao = st?.items.find(i => i.id === 'thx.alarm' && i.via === 'alarmo');
  // „Nur Meldungen“ darf sich kümmern, aber keinen Fehlalarm melden (Sirene aus) – Sicherheitsprüfung 19.11.
  const family = fam?.list.find(m => m.u === username.toLowerCase())?.r !== 'msg';
  const ack = useAck();
  const lv2 = alarm?.lv === 2;
  const blink = useBlink(!!alarm && !lv2);
  useEffect(() => {
    if (alarm) {
      Vibration.vibrate(lv2 ? [0, 400, 200, 400] : [0, 600, 300, 600, 300, 600]);
    }
  }, [alarm, lv2]);
  if (!alarm) {
    return null;
  }
  if (alarm.id === DEMO_ALARM) {
    return <DemoAlarm at={alarm.at} />;
  }
  if (alarm.k === 'entry') {
    return <EntryAlarm alarm={alarm} family={family} />;
  }
  const openHome = () => {
    closeHomeAlarm();
    if (navRef.isReady()) {
      navRef.navigate('Home', {tab: true, start: Date.now()});
    }
  };
  if (lv2) {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={closeHomeAlarm}>
        <Pressable style={styles.dim} onPress={closeHomeAlarm} />
        <View style={[styles.warn, {top: insets.top + 14}]}>
          <Text style={styles.warnKicker}>{alarm.k === 'warn' ? t('AMTLICHE WARNUNG') : alarm.k === 'mon' ? t('ÜBERWACHUNG · 3× GEPRÜFT') : alarm.k === 'upd' ? t('HOME ASSISTANT · UPDATE') : t('GEFAHR IM HAUS')}</Text>
          <Text style={styles.warnTitle}>{'⚠️ ' + alarmName(alarm.n)}</Text>
          <Text style={styles.warnText}>{t('heute {t} Uhr', {t: when(alarm.at)})}</Text>
          {alarm.hs ? <Text style={styles.houseLine}>{'🔊 ' + t('Radios und Sirene laufen im Haus')}</Text> : null}
          <View style={styles.warnBtns}>
            <Pressable style={({pressed}) => [styles.warnBtn, pressed && styles.pressed]} onPress={() => ack(alarm, 'me')}>
              <Text style={styles.warnBtnText}>{t('Erledigt')}</Text>
            </Pressable>
            <Pressable style={({pressed}) => [styles.warnBtn, styles.warnBtnLight, pressed && styles.pressed]} onPress={closeHomeAlarm}>
              <Text style={[styles.warnBtnText, {color: '#1a0e00'}]}>{t('Später')}</Text>
            </Pressable>
          </View>
          <Pressable onPress={openHome} hitSlop={8}>
            <Text style={styles.warnLink}>{t('Zuhause öffnen')}</Text>
          </Pressable>
        </View>
      </Modal>
    );
  }
  const me = username.toLowerCase();
  const others = (alarm.to ?? []).filter(u => u !== me).map(nameOf);
  const burglar = alarm.k === 'alarm';
  // Notrufnummern nach Land des Handys: USA/Kanada 911, Deutschland bei Einbruch 110 + 112, sonst 112
  const region = deviceRegion();
  const nanp = region === 'US' || region === 'CA';
  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={closeHomeAlarm}>
      <View style={[styles.full, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24}]}>
        <Stripes />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, {opacity: blink.interpolate({inputRange: [0, 1], outputRange: [0, 0.22]})}]} />
        <View style={styles.ringOuter}>
          <View style={styles.ring}>
            <Text style={styles.big}>🚨</Text>
          </View>
        </View>
        <Text style={styles.title}>{burglar ? t('EINBRUCH-ALARM') : t('NOTFALL · ZUHAUSE')}</Text>
        <Text style={styles.sub}>{alarmName(alarm.n)}</Text>
        <Text style={styles.time}>{burglar ? t('{t} Uhr · Alarmanlage an', {t: when(alarm.at)}) : t('heute {t} Uhr', {t: when(alarm.at)})}</Text>
        {alarm.hs ? <Text style={[styles.time, {marginTop: 6}]}>{'🔊 ' + t('Radios und Sirene laufen im Haus')}</Text> : null}
        <Pressable style={({pressed}) => [styles.btn, styles.btnW, pressed && styles.pressed]} onPress={() => ack(alarm, 'me')}>
          <Text style={styles.btnWText}>{t('Ich kümmere mich')}</Text>
        </Pressable>
        {codeOpen && ao ? (
          <View style={styles.codeBox}>
            <CodePad
              light
              title={t('Code für Alarmo – ausschalten')}
              onCancel={() => setCodeOpen(false)}
              onDone={code => {
                setCodeOpen(false);
                if (bot) {
                  setCodeMsg('');
                  setCodeAt(Date.now());
                  messenger.sendHome(bot, {t: 'ha-arm', on: false, code});
                }
              }}
            />
          </View>
        ) : null}
        {codeAt || codeMsg ? <Text style={[styles.time, {marginTop: 8}]}>{codeAt ? t('Code wird geprüft …') : codeMsg}</Text> : null}
        {family && !codeOpen && !codeAt ? (
          <Pressable style={({pressed}) => [styles.btn, styles.btnO, pressed && styles.pressed]} onPress={() => (burglar && ao && (ao.code ?? 0) >= 1 ? setCodeOpen(true) : ack(alarm, 'false'))}>
            <Text style={styles.btnOText}>{burglar ? t('Fehlalarm – Sirene aus') : t('Fehlalarm')}</Text>
          </Pressable>
        ) : null}
        {/* 30.11. (Hinweis aus der Home-Assistant-Gruppe): bei Einbruch zuerst die Polizei (110), 112 daneben */}
        <View style={styles.callRow}>
          {nanp ? (
            <Pressable style={({pressed}) => [styles.btn, styles.btnC, styles.callBtn, pressed && styles.pressed]} onPress={() => Linking.openURL('tel:911')}>
              <Text style={styles.btnCText}>{t('📞 911 anrufen')}</Text>
            </Pressable>
          ) : null}
          {nanp ? null : burglar && region === 'DE' ? (
            <Pressable style={({pressed}) => [styles.btn, styles.btnC, styles.callBtn, pressed && styles.pressed]} onPress={() => Linking.openURL('tel:110')}>
              <Text style={styles.btnCText}>{t('📞 110 Polizei')}</Text>
            </Pressable>
          ) : null}
          {nanp ? null : (
            <Pressable style={({pressed}) => [styles.btn, styles.btnC, styles.callBtn, pressed && styles.pressed]} onPress={() => Linking.openURL('tel:112')}>
              <Text style={styles.btnCText}>{burglar && region === 'DE' ? t('📞 112 Notruf') : t('📞 112 anrufen')}</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.note}>{alarm.done?.keep ? doneText(alarm.done, alarm.k, nameOf(alarm.done.by)) : others.length ? t('Auch an: {names} · noch niemand reagiert', {names: others.join(', ')}) : t('Wer „Ich kümmere mich“ tippt, wird den anderen angezeigt.')}</Text>
        <Pressable onPress={openHome} hitSlop={10}>
          <Text style={styles.link}>{t('Zuhause öffnen')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

// Karte im Chat mit dem Zuhause-Bot. Erinnerungen und „erledigt“-Nachrichten als schmale Zeile.
export function HomeAlarmCard({hal, time}: {hal: HomeAlarm; time: string}) {
  const {done, acked} = useHome();
  const {nameOf, username} = useAppState();
  const ack = useAck();
  const d = hal.done ?? done[hal.id];
  const who = (u: string) => (u === username.toLowerCase() ? t('Du') : nameOf(u));
  if (hal.done) {
    return (
      <View style={styles.okLine}>
        <Text style={styles.okText}>
          {doneText(hal.done, hal.k, who(hal.done.by), hal.k === 'alarm' && !hal.done.off ? undefined : hal.n)}
        </Text>
        <Text style={styles.okTime}>{time}</Text>
      </View>
    );
  }
  if (hal.r) {
    return (
      <View style={styles.repLine}>
        <Text style={styles.repText}>{d ? t('🚨 Erinnerung {n}: {what}', {n: hal.r, what: alarmName(hal.n)}) : t('🚨 Erinnerung {n}: {what} – noch kümmert sich niemand', {n: hal.r, what: alarmName(hal.n)})}</Text>
        <Text style={styles.okTime}>{time}</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.cardKicker}>{hal.lv === 2 ? t('⚠️ GEFAHR · ZUHAUSE') : t('🚨 NOTFALL · ZUHAUSE')}</Text>
      <Text style={styles.cardTitle}>{alarmName(hal.n)}</Text>
      <Text style={styles.cardMeta}>{time}</Text>
      {d ? (
        <Text style={styles.cardDone}>{doneText(d, hal.k, who(d.by))}</Text>
      ) : acked[hal.id] ? null : (
        <View style={styles.cardBtns}>
          <Pressable style={({pressed}) => [styles.cardBtn, pressed && styles.pressed]} onPress={() => ack(hal, 'me')}>
            <Text style={styles.cardBtnText}>{hal.lv === 2 ? t('Erledigt') : t('Ich kümmere mich')}</Text>
          </Pressable>
          {hal.lv === 2 ? null : (
            <Pressable style={({pressed}) => [styles.cardBtn, styles.cardBtnGhost, pressed && styles.pressed]} onPress={() => ack(hal, 'false')}>
              <Text style={[styles.cardBtnText, {color: '#ff8a7a'}]}>{t('Fehlalarm')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  demoTag: {color: '#1a0e00', backgroundColor: '#fff', fontSize: 14, fontWeight: '900', letterSpacing: 0.6, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, overflow: 'hidden', alignSelf: 'center', marginBottom: 14},
  houseLine: {color: '#1a0e00', fontSize: 13.5, fontWeight: '700', marginTop: -4, marginBottom: 12, backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden'},
  codeBox: {alignSelf: 'stretch', marginHorizontal: 24, marginTop: 10, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 20, padding: 16},
  full: {flex: 1, backgroundColor: '#c01414', paddingHorizontal: 24, alignItems: 'stretch'},
  entryBg: {backgroundColor: '#d9822b'},
  entryKicker: {color: '#fff', fontSize: 13, fontWeight: '900', letterSpacing: 2, textAlign: 'center'},
  entryTitle: {color: '#fff', fontSize: 26, fontWeight: '900', textAlign: 'center', marginTop: 12},
  entryLbl: {color: '#fff', opacity: 0.9, fontSize: 15, textAlign: 'center', marginTop: 18},
  entryCount: {color: '#fff', fontSize: 84, fontWeight: '900', textAlign: 'center', fontVariant: ['tabular-nums']},
  entryBtn: {height: 76, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginTop: 18},
  entryFill: {position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(255,255,255,0.35)'},
  entryBtnText: {color: '#fff', fontSize: 20, fontWeight: '900'},
  entryBtnSub: {color: '#fff', fontSize: 12.5, fontWeight: '700', marginTop: 2},
  entryNote: {color: '#fff', fontSize: 13.5, lineHeight: 19, textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 14, padding: 12, marginTop: 22},
  flash: {backgroundColor: '#fff'},
  ringOuter: {alignSelf: 'center', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center'},
  ring: {width: 112, height: 112, borderRadius: 56, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center'},
  big: {fontSize: 56, textAlign: 'center'},
  title: {color: '#fff', fontSize: 32, fontWeight: '900', textAlign: 'center', marginTop: 22, lineHeight: 37, letterSpacing: 0.5},
  sub: {color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 8},
  time: {color: '#ffd6d6', fontSize: 14.5, textAlign: 'center', marginTop: 4, marginBottom: 22},
  btn: {borderRadius: 16, paddingVertical: 16, alignItems: 'center', marginTop: 10},
  btnW: {backgroundColor: '#fff'},
  btnWText: {color: '#b10f0f', fontWeight: '900', fontSize: 17},
  btnO: {backgroundColor: 'rgba(0,0,0,0.33)', borderWidth: 2, borderColor: 'rgba(255,255,255,0.55)'},
  btnOText: {color: '#fff', fontWeight: '900', fontSize: 17},
  btnC: {backgroundColor: '#000'},
  callRow: {flexDirection: 'row', gap: 10},
  callBtn: {flex: 1},
  btnCText: {color: '#fff', fontWeight: '900', fontSize: 17},
  note: {color: '#ffe2e2', fontSize: 13.5, textAlign: 'center', marginTop: 16, lineHeight: 19},
  link: {color: '#fff', fontSize: 14, fontWeight: '800', textAlign: 'center', marginTop: 14, textDecorationLine: 'underline'},
  dim: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(14,14,12,0.8)'},
  warn: {position: 'absolute', left: 12, right: 12, borderRadius: 22, backgroundColor: '#ff8c1a', padding: 16},
  warnKicker: {color: '#3a1d00', fontSize: 11.5, fontWeight: '900', letterSpacing: 1.5},
  warnTitle: {color: '#1a0e00', fontSize: 21, fontWeight: '900', marginTop: 4},
  warnText: {color: '#2a1600', fontSize: 13.5, marginTop: 4, marginBottom: 12},
  warnBtns: {flexDirection: 'row', gap: 8},
  warnBtn: {flex: 1, height: 44, borderRadius: 12, backgroundColor: '#1a0e00', alignItems: 'center', justifyContent: 'center'},
  warnBtnLight: {backgroundColor: 'rgba(255,255,255,0.55)'},
  warnBtnText: {color: '#ff8c1a', fontWeight: '900', fontSize: 14.5},
  warnLink: {color: '#1a0e00', fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 12, textDecorationLine: 'underline'},
  pressed: {opacity: 0.75},
  card: {alignSelf: 'stretch', backgroundColor: '#3a120e', borderWidth: 2, borderColor: '#ff5a47', borderRadius: 20, padding: 14, marginBottom: 10},
  cardKicker: {color: '#ff8a7a', fontWeight: '900', fontSize: 13, letterSpacing: 1},
  cardTitle: {color: '#fff', fontWeight: '900', fontSize: 19, marginTop: 5},
  cardMeta: {color: '#f0c9c3', fontSize: 13, marginTop: 4},
  cardDone: {color: '#a8f0bf', fontSize: 15, fontWeight: '700', marginTop: 10},
  cardBtns: {flexDirection: 'row', gap: 8, marginTop: 12},
  cardBtn: {flex: 1, backgroundColor: '#fff', borderRadius: 12, paddingVertical: 11, alignItems: 'center'},
  cardBtnGhost: {backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#ff5a47'},
  cardBtnText: {color: '#111', fontWeight: '800', fontSize: 14.5},
  okLine: {alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: '#13261a', borderWidth: 1.5, borderColor: '#4fd17a', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 10},
  okText: {color: '#a8f0bf', fontSize: 15, fontWeight: '600'},
  okTime: {color: '#9a9d96', fontSize: 11, textAlign: 'right', marginTop: 3},
  repLine: {alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: 'rgba(90,20,14,0.4)', borderWidth: 1, borderColor: '#6a2018', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10},
  repText: {color: '#ffb3a8', fontSize: 14, fontWeight: '600'},
});
