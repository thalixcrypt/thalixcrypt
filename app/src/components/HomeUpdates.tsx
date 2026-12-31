// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Bereich „Home Assistant“ im Zuhause (User 11.12., Entwurf docs/entwuerfe/zuhause-ha-bereich.png „Passt“, gebaut 21.12.):
// oben was geplant ist (mit Abbrechen), darunter alle Updates in 4 Stufen (Sicherheit · Wichtig · Add-ons · Geräte).
// Tipp auf ein Update → Fenster von unten: Sicherung vorher + wann (jetzt = 3 Sek. halten, heute Nacht 3:30, andere Zeit).
// Geräte, die Home Assistant nicht selbst aktualisieren kann (Pi-hole), zeigen stattdessen die Anleitung.
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, Pressable, Modal, Switch, Animated, Easing, Vibration} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import {openHelp} from '../lib/help';
import {HA_LINK, type Jump} from './HomeJump';
import {nextNight, UPD_ORDER, type UpdCat, type UpdItem, type UpdPlan, type UpdSet, type UpdView, type UpdWake} from '../home/haUpd';

const GREEN = '#5DD67A';
const ORANGE = '#FF9F43';
const RED = '#FF3B30';
const BLUE = '#4A90E2';
const HOLD_MS = 3000;
const CAT: Record<UpdCat, {n: string; c: string}> = {
  sec: {n: 'SICHERHEIT', c: RED},
  core: {n: 'WICHTIG', c: ORANGE},
  addon: {n: 'ADD-ONS', c: BLUE},
  dev: {n: 'GERÄTE', c: '#9a9aa2'},
};
const clock = (ms: number) => new Date(ms).toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});
// „heute 3:30“, „morgen 3:30“ oder Datum
function when(ms: number) {
  const d = new Date(ms);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 864e5);
  const c = clock(ms);
  if (d.getHours() < 6 && diff <= 1 && diff >= 0) {
    return t('heute Nacht {t}', {t: c});
  }
  return diff === 0 ? t('heute {t}', {t: c}) : diff === 1 ? t('morgen {t}', {t: c}) : `${d.toLocaleDateString(dateLocale(), {weekday: 'short', day: 'numeric', month: 'numeric'})} ${c}`;
}

const UNS_ICON: Record<string, string> = {camera: '📷', vacuum: '🧹', lawn_mower: '🌱', fan: '🌀', humidifier: '💧', water_heater: '♨️', valve: '🚰'};
const UNS_TEXT: Record<string, string> = {
  camera: 'Kameras kann die App noch nicht zeigen', vacuum: 'Saugroboter kommen später', lawn_mower: 'Mähroboter kommen später', fan: 'Ventilatoren kommen später',
  humidifier: 'Luftbefeuchter kommen später', water_heater: 'Warmwasser kommt später', valve: 'Ventile kommen später',
};

// Zahl + Farbe für die Kugel
export function updCount(v: UpdView | null): {n: number; sec: boolean} {
  // Meldungen von Home Assistant zählen nur, wenn sie ernst sind (Warnungen stehen oft lange da)
  const bad = (v?.iss ?? []).filter(i => i.s !== 'warn');
  return {n: (v?.items.length ?? 0) + bad.length, sec: !!v?.items.some(i => i.c === 'sec') || bad.some(i => i.s === 'crit')};
}

function Row({i, plan, onPress}: {i: UpdItem; plan?: UpdPlan; onPress: () => void}) {
  const red = i.c === 'sec';
  return (
    <Pressable style={({pressed}) => [styles.item, red && styles.itemRed, pressed && {opacity: 0.7}]} onPress={onPress}>
      <View style={{flex: 1}}>
        <Text style={styles.itemName} numberOfLines={1}>
          {i.n}
        </Text>
        <Text style={styles.itemSub} numberOfLines={1}>
          {i.iv ? `${i.iv} → ` : ''}
          <Text style={{color: ORANGE, fontWeight: '800'}}>{i.lv}</Text>
          {i.run ? ` · ${typeof i.pct === 'number' ? t('läuft · {p} %', {p: i.pct}) : t('läuft gerade')}` : plan ? ` · ${t('geplant {w}', {w: plan.run ? t('jetzt') : when(plan.at)})}` : !i.inst ? ` · ${t('von Hand')}` : ''}
        </Text>
      </View>
      <Text style={styles.chev}>›</Text>
    </Pressable>
  );
}

// Batterie-Gerät (23.12.): Add-on wartet auf einen Tastendruck – grüne Karte mit Countdown
function WakeCard({w}: {w: UpdWake}) {
  const left = Math.max(0, Math.round((w.till - Date.now()) / 1000));
  return (
    <View style={styles.wake}>
      <Text style={styles.wakeKick}>{t('JETZT EINE TASTE DRÜCKEN')}</Text>
      <Text style={styles.planName}>{w.n}</Text>
      <Text style={styles.planSub}>{t('Das Gerät hat eine Batterie und schläft. Drück kurz eine Taste daran, dann startet das Update.')}</Text>
      <Text style={styles.wakeTime}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
      <Text style={styles.planSub}>{t('Versuch {k} · alle 15 Sek.', {k: w.k})}</Text>
    </View>
  );
}

export function UpdatesPage({v, nameOf, onOpen, onCancel, onRetry, onJump}: {v: UpdView | null; nameOf: (u: string) => string; onOpen: (i: UpdItem) => void; onCancel: (p: UpdPlan) => void; onRetry?: (i: UpdItem) => void; onJump?: (j: Jump) => void}) {
  const [, tick] = useState(0);
  const waking = !!v?.wake;
  useEffect(() => {
    const id = setInterval(() => tick(x => x + 1), waking ? 1000 : 30000);
    return () => clearInterval(id);
  }, [waking]);
  if (!v) {
    return <Text style={styles.empty}>{t('Wird geladen …')}</Text>;
  }
  const ago = v.at ? Math.max(0, Math.round((Date.now() - v.at) / 60e3)) : -1;
  // während der Weckphase zeigt die grüne Karte schon alles
  const plans = v.plans.filter(p => p.id !== v.wake?.id).sort((a, b) => a.at - b.at);
  const pctOf = (id: string) => {
    const pct = v.items.find(i => i.id === id)?.pct;
    return typeof pct === 'number' ? t('LÄUFT GERADE · {p} %', {p: pct}) : t('LÄUFT GERADE');
  };
  // nur wenn der LETZTE Versuch für dieses Gerät am Schlafen scheiterte
  const retry = v.last.find(r => r.bat && !r.ok && Date.now() - r.at < 864e5 && v.last.find(x => x.id === r.id) === r);
  const retryItem = retry ? v.items.find(i => i.id === retry.id && !i.run && !v.plans.some(p => p.id === i.id)) : undefined;
  return (
    <View>
      {v.wake ? <WakeCard w={v.wake} /> : null}
      {retry && retryItem && onRetry ? (
        <View style={styles.fail}>
          <Text style={[styles.planKick, {color: RED}]}>{t('UPDATE HAT NICHT GEKLAPPT')}</Text>
          <Text style={styles.planName}>{t('{n} wurde nicht aktualisiert', {n: retry.n})}</Text>
          <Text style={styles.planSub}>{t('Das Gerät hat geschlafen – in den 5 Minuten wurde keine Taste gedrückt. Leg es bereit und versuch es nochmal.')}</Text>
          <Pressable style={[styles.go, {marginTop: 12}]} onPress={() => onRetry(retryItem)}>
            <Text style={styles.goText}>{t('Nochmal')}</Text>
          </Pressable>
          <Text style={styles.small}>{t('Eine Sicherung von vor weniger als 1 Std. wird nicht wiederholt.')}</Text>
        </View>
      ) : null}
      {plans.map(p => (
        <View key={p.id} style={styles.plan}>
          <Text style={styles.planKick}>{p.run ? pctOf(p.id) : t('GEPLANT · {w}', {w: when(p.at).toUpperCase()})}</Text>
          <Text style={styles.planName}>{`${p.n} ${p.lv}`}</Text>
          <Text style={styles.planSub}>
            {[p.bk ? t('mit Sicherung vorher') : t('ohne Sicherung'), p.by ? t('von {n}', {n: nameOf(p.by)}) : '', t('Ergebnis kommt als Meldung')].filter(Boolean).join(' · ')}
          </Text>
          {!p.run ? (
            <Pressable onPress={() => onCancel(p)} hitSlop={8} style={{alignSelf: 'flex-start', marginTop: 8}}>
              <Text style={styles.planCancel}>{t('Abbrechen')}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}

      {onJump && v.iss?.length ? (
        <>
          <Text style={[styles.sec, styles.secPlain]}>{t('BRAUCHT DICH · {n}', {n: v.iss.length})}</Text>
          {v.iss.map(i => (
            <Pressable
              key={i.d + i.id}
              style={({pressed}) => [styles.issue, i.s === 'crit' && styles.itemRed, pressed && {opacity: 0.7}]}
              onPress={() =>
                onJump({
                  title: i.n,
                  why: t('Das meldet Home Assistant selbst. Gelöst wird es dort unter „Reparaturen“.'),
                  steps: [t('Tippe unten – Home Assistant öffnet die Reparaturen.'), t('Tippe dort auf die Meldung und folge den Schritten.'), t('Danach zurück zu thalixcrypt wechseln.')],
                  url: HA_LINK.repairs,
                })
              }>
              <Text style={[styles.issueKick, i.s === 'crit' && {color: RED}]}>{t('MELDUNG VON HOME ASSISTANT')}</Text>
              <Text style={styles.itemName}>{i.n}</Text>
              <Text style={styles.issueLink}>{t('In Home Assistant lösen ›')}</Text>
            </Pressable>
          ))}
        </>
      ) : null}

      {onJump && v.uns?.length ? (
        <>
          <Text style={[styles.sec, styles.secPlain]}>{t('NOCH NICHT IN DER APP · {n}', {n: v.uns.length})}</Text>
          {v.uns.map(u => (
            <Pressable
              key={u.id}
              style={({pressed}) => [styles.item, pressed && {opacity: 0.7}]}
              onPress={() =>
                onJump({
                  title: u.n,
                  why: t('Diese Geräteart kann die App noch nicht zeigen. In Home Assistant kannst du es bedienen.'),
                  steps: [t('Tippe unten – Home Assistant öffnet die Liste aller Geräte.'), t('Suche dort nach „{n}“.', {n: u.n}), t('Danach zurück zu thalixcrypt wechseln.')],
                  url: HA_LINK.entities,
                })
              }>
              <Text style={styles.unsIcon}>{UNS_ICON[u.k] ?? '•'}</Text>
              <View style={{flex: 1}}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {u.n}
                </Text>
                <Text style={styles.itemSub}>{t(UNS_TEXT[u.k] ?? 'Kommt später in die App')}</Text>
              </View>
              <Text style={styles.jumpMark}>↗</Text>
            </Pressable>
          ))}
          <Text style={[styles.sec, styles.secPlain]}>{t('UPDATES')}</Text>
        </>
      ) : null}

      {!v.items.length ? (
        <View style={styles.ok}>
          <View style={[styles.okIcon, {backgroundColor: GREEN}]}>
            <Text style={styles.okIconText}>✓</Text>
          </View>
          <View style={{flex: 1}}>
            <Text style={styles.itemName}>{t('Alles aktuell')}</Text>
            <Text style={styles.itemSub}>{t('Home Assistant meldet keine Updates.')}</Text>
          </View>
        </View>
      ) : null}

      {UPD_ORDER.map(c => {
        const list = v.items.filter(i => i.c === c);
        if (!list.length) {
          return null;
        }
        return (
          <View key={c}>
            <View style={styles.secRow}>
              <View style={[styles.secDot, {backgroundColor: CAT[c].c}]} />
              <Text style={[styles.sec, {color: CAT[c].c}]}>{t(CAT[c].n)}</Text>
            </View>
            {list.map(i => (
              <Row key={i.id} i={i} plan={v.plans.find(p => p.id === i.id)} onPress={() => onOpen(i)} />
            ))}
          </View>
        );
      })}

      {v.last.length ? (
        <>
          <Text style={[styles.sec, {marginTop: 18}]}>{t('ZULETZT')}</Text>
          {v.last.slice(0, 5).map(r => (
            <View key={r.id + r.at} style={styles.lastRow}>
              <Text style={[styles.lastMark, {color: r.ok ? GREEN : RED}]}>{r.ok ? '✓' : '✗'}</Text>
              <Text style={styles.lastText} numberOfLines={2}>
                {`${r.n} ${r.to} · ${when(r.at)}${r.ok ? '' : ' · ' + (r.m || t('hat nicht geklappt'))}`}
              </Text>
            </View>
          ))}
        </>
      ) : null}

      <Text style={styles.foot}>{ago < 0 ? '' : ago < 2 ? t('Zuletzt geprüft: gerade eben') : t('Zuletzt geprüft: vor {n} Min.', {n: ago})}</Text>
    </View>
  );
}

// Knopf „Jetzt starten“: 3 Sekunden halten, füllt sich
function HoldNow({onFire}: {onFire: () => void}) {
  const fill = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  useEffect(
    () => () => {
      if (tickRef.current) {
        clearInterval(tickRef.current);
      }
    },
    [],
  );
  const stop = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
    }
    tickRef.current = null;
    setLeft(0);
  };
  const start = () => {
    t0.current = Date.now();
    setLeft(3);
    tickRef.current = setInterval(() => setLeft(Math.max(1, Math.ceil((HOLD_MS - (Date.now() - t0.current)) / 1000))), 100);
    Vibration.vibrate(15);
    Animated.timing(fill, {toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false}).start(({finished}) => {
      if (!finished) {
        return;
      }
      stop();
      Vibration.vibrate(80);
      onFire();
    });
  };
  const cancel = () => {
    if (!tickRef.current) {
      return;
    }
    stop();
    fill.stopAnimation();
    Animated.timing(fill, {toValue: 0, duration: 200, useNativeDriver: false}).start();
  };
  const width = fill.interpolate({inputRange: [0, 1], outputRange: ['0%', '100%']});
  return (
    <Pressable onPressIn={start} onPressOut={cancel} style={[styles.go, styles.goHold]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {width, backgroundColor: colors.neonGreen}]} />
      <Text style={[styles.goText, {color: colors.textPrimary}]}>{left ? t('Halten … {n}', {n: left}) : t('Zum Starten 3 Sek. halten')}</Text>
    </Pressable>
  );
}

type When = 'now' | 'night' | 'other';
// Fenster von unten: ein Update einplanen
export function UpdateSheet({item, plan, onClose, onSet}: {item: UpdItem | null; plan?: UpdPlan; onClose: () => void; onSet: (s: UpdSet) => void}) {
  const insets = useSafeAreaInsets();
  const [bk, setBk] = useState(true);
  const [w, setW] = useState<When>('night');
  const [day, setDay] = useState(0); // andere Zeit: 0 heute, 1 morgen, 2 übermorgen
  const [hm, setHm] = useState(22 * 60); // Minuten ab Mitternacht, in 30-Min.-Schritten
  useEffect(() => {
    if (item) {
      setBk(plan ? plan.bk : true);
      setW('night');
      setDay(0);
      setHm(22 * 60);
    }
  }, [item, plan]);
  if (!item) {
    return null;
  }
  const sec = item.c === 'sec';
  const other = () => {
    const d = new Date();
    d.setDate(d.getDate() + day);
    d.setHours(Math.floor(hm / 60), hm % 60, 0, 0);
    return d.getTime();
  };
  const at = w === 'night' ? nextNight() : w === 'other' ? other() : 0;
  const past = w === 'other' && at <= Date.now() + 60e3;
  const bat = !!item.bat;
  const big = item.id === 'update.home_assistant_core_update' || item.id === 'update.home_assistant_operating_system_update' || item.id === 'update.home_assistant_supervisor_update';
  const chip = (k: When, title: string, sub: string) => (
    <Pressable key={k} style={[styles.chip, w === k && styles.chipOn]} onPress={() => setW(k)}>
      <Text style={styles.chipText}>{title}</Text>
      <Text style={styles.chipSub}>{sub}</Text>
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.shade} onPress={onClose} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 14}]}>
        <View style={styles.grab} />
        <Text style={styles.sheetTitle}>{`${item.n} ${item.lv}`}</Text>
        {item.iv ? <Text style={styles.sheetSub}>{t('Jetzt: {v}', {v: item.iv})}</Text> : null}
        {sec ? (
          <>
            <View style={styles.secBadge}>
              <Text style={styles.secBadgeText}>{t('SICHERHEIT')}</Text>
            </View>
            <Text style={styles.hint}>{t('Home Assistant empfiehlt dieses Update so schnell wie möglich – es schließt eine bekannte Sicherheitslücke.')}</Text>
          </>
        ) : null}

        {item.run ? (
          <Text style={[styles.hint, {marginTop: 14}]}>{t('Dieses Update läuft gerade. Das Ergebnis kommt als Meldung.')}</Text>
        ) : !item.inst ? (
          <>
            <Text style={[styles.hint, {marginTop: 14}]}>
              {item.help === 'pihole'
                ? t('Home Assistant kann Pi-hole nicht selbst aktualisieren. Das geht am Pi-hole mit dem Befehl „pihole -up“.')
                : t('Home Assistant kann dieses Gerät nicht selbst aktualisieren. Das Update machst du in der App oder auf der Seite des Herstellers.')}
            </Text>
            {item.help === 'pihole' ? (
              <Pressable onPress={() => openHelp('pihole-update')} hitSlop={8} style={{marginTop: 8}}>
                <Text style={styles.link}>{t('So geht’s ›')}</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.go, {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line}]} onPress={onClose}>
              <Text style={[styles.goText, {color: colors.textPrimary}]}>{t('OK')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.opt}>
              <View style={{flex: 1, paddingRight: 10}}>
                <Text style={styles.itemName}>{t('Sicherung vorher')}</Text>
                <Text style={styles.itemSub}>{t('Komplett-Sicherung in Home Assistant, ca. 2–10 Min.')}</Text>
              </View>
              <Switch value={bk} onValueChange={setBk} trackColor={{false: colors.line, true: colors.neonGreen + '88'}} thumbColor={bk ? colors.neonGreen : colors.iconMuted} />
            </View>
            {bat ? (
              <View style={styles.batHint}>
                <Text style={styles.batHintTitle}>{t('Gerät mit Batterie')}</Text>
                <Text style={styles.hint}>{t('Es schläft meistens und wacht nur auf, wenn du eine Taste drückst. Darum geht das Update nur jetzt: Nach der Sicherung sagen wir dir, wann du eine Taste drücken sollst. Halte das Gerät bereit.')}</Text>
              </View>
            ) : (
              <>
                <Text style={[styles.sec, {marginTop: 14}]}>{t('WANN?')}</Text>
                <View style={styles.chips}>
                  {chip('now', t('Jetzt'), t('3 Sek. halten'))}
                  {chip('night', t('Heute Nacht'), clock(nextNight()))}
                  {chip('other', t('Andere Zeit'), t('wählen'))}
                </View>
              </>
            )}
            {w === 'other' && !bat ? (
              <View style={styles.pickRow}>
                <View style={styles.chips}>
                  {[t('Heute'), t('Morgen'), t('Übermorgen')].map((n, i) => (
                    <Pressable key={n} style={[styles.chipSmall, day === i && styles.chipOn]} onPress={() => setDay(i)}>
                      <Text style={styles.chipText}>{n}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.timeRow}>
                  <Pressable style={styles.step} onPress={() => setHm(x => (x + 1410) % 1440)} hitSlop={6}>
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={[styles.time, past && {color: RED}]}>{`${String(Math.floor(hm / 60)).padStart(2, '0')}:${String(hm % 60).padStart(2, '0')}`}</Text>
                  <Pressable style={styles.step} onPress={() => setHm(x => (x + 30) % 1440)} hitSlop={6}>
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
            {w === 'now' || bat ? (
              <HoldNow onFire={() => (onSet({id: item.id, at: 0, bk}), onClose())} />
            ) : (
              <Pressable style={[styles.go, past && {opacity: 0.4}]} disabled={past} onPress={() => (onSet({id: item.id, at, bk}), onClose())}>
                <Text style={styles.goText}>{past ? t('Zeit liegt in der Vergangenheit') : t('Für {w} einplanen', {w: when(at)})}</Text>
              </Pressable>
            )}
            <Text style={styles.small}>
              {bat
                ? t('Das Update selbst dauert danach ca. 20 Min. – Gerät dabei liegen lassen.')
                : big
                ? t('Home Assistant ist dabei ca. 5–10 Min. weg – auch die Alarmanlage. Ergebnis kommt danach als Meldung.')
                : t('Das Ergebnis kommt danach als Meldung.')}
            </Text>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wake: {borderRadius: 18, borderWidth: 1.5, borderColor: GREEN, backgroundColor: 'rgba(93,214,122,0.12)', padding: 14, marginTop: 10, alignItems: 'center'},
  wakeKick: {color: GREEN, fontSize: 12, fontWeight: '900', letterSpacing: 1.2},
  wakeTime: {color: colors.textPrimary, fontSize: 34, fontWeight: '900', marginTop: 8},
  fail: {borderRadius: 18, borderWidth: 1.5, borderColor: RED, backgroundColor: 'rgba(255,59,48,0.08)', padding: 14, marginTop: 10},
  batHint: {borderRadius: 14, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)', padding: 12, marginTop: 14},
  batHintTitle: {color: ORANGE, fontSize: 13, fontWeight: '900'},
  plan: {borderRadius: 18, borderWidth: 1.5, borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.08)', padding: 14, marginTop: 10},
  planKick: {color: colors.accentText, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2},
  planName: {color: colors.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 4},
  planSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 3},
  planCancel: {color: colors.textPrimary, fontSize: 14, fontWeight: '800'},
  ok: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1.5, borderColor: GREEN, backgroundColor: 'rgba(93,214,122,0.08)', padding: 14, marginTop: 10},
  okIcon: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  okIconText: {color: '#111', fontSize: 20, fontWeight: '900'},
  secRow: {flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 16, marginBottom: 7, marginHorizontal: 2},
  secDot: {width: 9, height: 9, borderRadius: 5},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4},
  secPlain: {marginTop: 16, marginBottom: 7, marginHorizontal: 2},
  issue: {borderRadius: 16, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.09)', padding: 13, marginBottom: 8},
  issueKick: {color: ORANGE, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, marginBottom: 4},
  issueLink: {color: '#18BCF2', fontSize: 14, fontWeight: '800', marginTop: 7},
  unsIcon: {fontSize: 22, width: 30, textAlign: 'center'},
  jumpMark: {color: '#18BCF2', fontSize: 18, fontWeight: '800'},
  item: {flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 13, marginBottom: 7},
  itemRed: {borderColor: RED, backgroundColor: 'rgba(255,59,48,0.09)'},
  itemName: {color: colors.textPrimary, fontSize: 15, fontWeight: '700', flexShrink: 1},
  itemSub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 2},
  chev: {color: colors.textSecondary, fontSize: 22},
  lastRow: {flexDirection: 'row', gap: 8, paddingVertical: 4, marginHorizontal: 2},
  lastMark: {fontSize: 14, fontWeight: '900', width: 14},
  lastText: {color: colors.textSecondary, fontSize: 13, flex: 1},
  empty: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 10},
  foot: {color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', marginTop: 12},
  shade: {flex: 1, backgroundColor: 'rgba(0,0,0,0.5)'},
  sheet: {maxHeight: '88%', backgroundColor: isGlass ? colors.sheet : colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 12},
  sheetTitle: {color: colors.textPrimary, fontSize: 20, fontWeight: '800'},
  sheetSub: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  secBadge: {alignSelf: 'flex-start', backgroundColor: RED, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginTop: 10},
  secBadgeText: {color: '#fff', fontSize: 11.5, fontWeight: '900', letterSpacing: 1},
  hint: {color: colors.textPrimary, fontSize: 13.5, lineHeight: 19, marginTop: 8},
  link: {color: colors.accentText, fontSize: 14.5, fontWeight: '800'},
  opt: {flexDirection: 'row', alignItems: 'center', paddingVertical: 12, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line},
  chips: {flexDirection: 'row', gap: 8, marginTop: 6},
  chip: {flex: 1, alignItems: 'center', borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingVertical: 10},
  chipSmall: {flex: 1, alignItems: 'center', borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, paddingVertical: 8},
  chipOn: {borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.10)'},
  chipText: {color: colors.textPrimary, fontSize: 14, fontWeight: '800'},
  chipSub: {color: colors.textSecondary, fontSize: 12, marginTop: 2},
  pickRow: {marginTop: 6},
  timeRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 22, marginTop: 10},
  step: {width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  stepText: {color: colors.textPrimary, fontSize: 22, fontWeight: '800'},
  time: {color: colors.textPrimary, fontSize: 28, fontWeight: '900', minWidth: 90, textAlign: 'center'},
  go: {marginTop: 16, borderRadius: 14, backgroundColor: colors.neonGreen, paddingVertical: 14, alignItems: 'center', overflow: 'hidden'},
  goHold: {backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.neonGreen},
  goText: {color: colors.onNeon, fontSize: 16, fontWeight: '900'},
  small: {color: colors.textSecondary, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 10},
});
