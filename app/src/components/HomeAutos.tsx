// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Zeitpläne und Tasten-Regeln (24.12., User: Entwurf docs/entwuerfe/regeln.png „Passt so“).
// Das Add-on legt daraus Automationen in Home Assistant an („thalixcrypt: …“). Nur die Familie sieht und ändert sie.
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, ScrollView, Pressable, Switch, Dimensions} from 'react-native';
import {colors, isGlass} from '../theme/colors';
import {t, dateLocale} from '../lib/i18n';
import {AUTO_LEARN_S, btnParts, type AutoReq, type AutoTime, type AutoView, type BtnAct, type BtnRule, type BtnTrig, type Sched} from '../home/haAuto';
import {HA_LINK, type Jump} from './HomeJump';
import type {HaItem} from '../home/haModel';

// Regel an/aus: grün an, rot aus (User 24.12.)
const ONOFF = {trackColor: {true: '#30D158', false: '#FF453A'}, ios_backgroundColor: '#FF453A', thumbColor: '#FFFFFF'};

// „heute 18:00“, „gestern 07:30“ oder Datum
function ago(ms: number) {
  const d = new Date(ms);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 864e5);
  const c = d.toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});
  return diff === 0 ? t('heute {t}', {t: c}) : diff === 1 ? t('gestern {t}', {t: c}) : d.toLocaleDateString(dateLocale(), {day: 'numeric', month: 'numeric'});
}

const ORANGE = '#FF9F43';
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const newId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
// Geräte, die ein Zeitplan bzw. eine Taste schalten kann
export const autoTargets = (items: HaItem[]) => items.filter(i => /^(light|switch|input_boolean|fan)\./.test(i.id) && (i.k === 'light' || i.k === 'switch'));

// ---------- Texte
const pad = (n: number) => String(n).padStart(2, '0');
function timeText(x: AutoTime): string {
  if (x.k === 't') {
    return t('{t} Uhr', {t: x.t});
  }
  const ev = x.k === 'set' ? t('Sonnenuntergang') : t('Sonnenaufgang');
  if (!x.o) {
    return ev;
  }
  return t('{n} Min. {wann} {ev}', {n: Math.abs(x.o), wann: x.o < 0 ? t('vor') : t('nach'), ev});
}
function daysText(d: number[]): string {
  if (d.length === 7) {
    return t('täglich');
  }
  if (d.join() === '0,1,2,3,4') {
    return t('Mo–Fr');
  }
  if (d.join() === '5,6') {
    return t('Sa + So');
  }
  return d.map(n => t(DAYS[n])).join(', ');
}
export function schedText(s: Sched): string {
  return daysText(s.d) + ' · ' + t('an {x}', {x: timeText(s.on)}) + (s.off ? ' · ' + t('aus {x}', {x: timeText(s.off)}) : '') + (s.away ? ' · ' + t('nur wenn niemand da') : '');
}
export function trigText(x: BtnTrig): string {
  const p = btnParts(x);
  return (p.n ? t('Taste {n}', {n: p.n}) : p.btn) + ' · ' + t(p.press);
}
function actText(a: BtnAct): string {
  return a.k === 'toggle' ? t('{n} an/aus', {n: a.n}) : a.k === 'alloff' ? t('Alle Lichter aus') : a.on === true ? t('Alarmanlage scharf') : a.on === false ? t('Alarmanlage aus') : t('Alarmanlage an/aus');
}

// ---------- Senden mit Nachhol-Weg: fragen, solange offen; Änderungen erneut, bis der Stand sie zeigt (max. 3)
type Out = {r: AutoReq; tries: number};
const shown = (v: AutoView | null, r: AutoReq) => {
  if (!v) {
    return false;
  }
  const all: (Sched | BtnRule)[] = [...v.sch, ...v.btn];
  if (r.a === 'sch' || r.a === 'btn') {
    const x = r.a === 'sch' ? r.s : r.b;
    return all.some(y => y.id === x.id && y.u >= x.u);
  }
  if (r.a === 'del') {
    return !all.some(y => y.id === r.id);
  }
  if (r.a === 'en') {
    return all.some(y => y.id === r.id && y.en === r.en);
  }
  return true;
};
export function useAutoSync(active: boolean, v: AutoView | null, send: (r: AutoReq) => void) {
  const out = useRef<Out[]>([]);
  const sendRef = useRef(send);
  sendRef.current = send;
  out.current = out.current.filter(o => !shown(v, o.r));
  useEffect(() => {
    if (!active) {
      return;
    }
    sendRef.current({a: 'req'});
    const id = setInterval(() => {
      const o = out.current.find(x => x.tries < 3);
      if (o) {
        o.tries++;
        sendRef.current(o.r);
      } else {
        sendRef.current({a: 'req'});
      }
    }, 3000);
    return () => clearInterval(id);
  }, [active]);
  return (r: AutoReq) => {
    if (r.a !== 'req' && r.a !== 'learn' && r.a !== 'stop') {
      out.current = [...out.current.filter(o => JSON.stringify(o.r) !== JSON.stringify(r)), {r, tries: 0}];
    }
    sendRef.current(r);
  };
}

// ---------- Übersicht „Regeln“
export function AutosPage({v, onSched, onBtn, onEn, onHaOn, onJump}: {
  v: AutoView | null; onSched: (s: Sched | null) => void; onBtn: (b: BtnRule | null) => void; onEn: (id: string, en: boolean) => void;
  onHaOn?: (id: string, on: boolean) => void; onJump?: (j: Jump) => void;
}) {
  if (!v) {
    return <Text style={s.empty}>{t('Wird geladen …')}</Text>;
  }
  return (
    <View>
      {v.err ? <Text style={s.err}>{t(v.err)}</Text> : null}
      <Text style={s.sec}>{t('ZEITPLÄNE')}</Text>
      {v.sch.map(x => (
        <Pressable key={x.id} style={({pressed}) => [s.card, s.row, pressed && s.pressed]} onPress={() => onSched(x)}>
          <View style={[{flex: 1}, !x.en && s.dimmed]}>
            <Text style={s.name} numberOfLines={1}>
              {x.n}
            </Text>
            <Text style={s.sub}>{schedText(x)}</Text>
          </View>
          <Switch value={x.en} onValueChange={en => onEn(x.id, en)} {...ONOFF} />
        </Pressable>
      ))}
      <Pressable style={({pressed}) => [s.add, pressed && s.pressed]} onPress={() => onSched(null)}>
        <Text style={s.addText}>{t('+ Zeitplan hinzufügen')}</Text>
      </Pressable>
      <Text style={s.sec}>{t('TASTEN')}</Text>
      {v.btn.map(x => (
        <Pressable key={x.id} style={({pressed}) => [s.card, s.row, pressed && s.pressed]} onPress={() => onBtn(x)}>
          <View style={[{flex: 1}, !x.en && s.dimmed]}>
            <Text style={s.name} numberOfLines={1}>
              {x.dn + ' · ' + trigText({type: x.type, sub: x.sub})}
            </Text>
            <Text style={s.sub}>{actText(x.act)}</Text>
          </View>
          <Switch value={x.en} onValueChange={en => onEn(x.id, en)} {...ONOFF} />
        </Pressable>
      ))}
      <Pressable style={({pressed}) => [s.add, pressed && s.pressed]} onPress={() => onBtn(null)}>
        <Text style={s.addText}>{t('+ Taste belegen')}</Text>
      </Pressable>
      <Text style={s.hint}>{t('Jede Regel wird als Automation in Home Assistant gespeichert – sie läuft auch ohne Internet und ohne Handy.')}</Text>
      {v.ha?.length && onHaOn ? (
        <>
          <Text style={s.sec}>{t('IN HOME ASSISTANT GEBAUT · {n}', {n: v.ha.length})}</Text>
          {v.ha.map(x => (
            <View key={x.id} style={[s.card, s.row]}>
              <View style={[{flex: 1}, !x.on && s.dimmed]}>
                <Text style={s.name} numberOfLines={1}>
                  {x.n}
                </Text>
                <Text style={s.sub}>{(x.on ? t('an') : t('aus')) + (x.last ? ' · ' + t('zuletzt {w}', {w: ago(x.last)}) : '')}</Text>
              </View>
              <Switch value={x.on} onValueChange={on => onHaOn(x.id, on)} {...ONOFF} />
            </View>
          ))}
        </>
      ) : null}
      {onJump ? (
        <Pressable
          onPress={() =>
            onJump({
              title: t('Regeln in Home Assistant'),
              why: t('Hier kannst du Regeln nur an- und ausschalten. Ändern oder neue bauen geht in Home Assistant unter „Automationen“.'),
              steps: [t('Tippe unten – Home Assistant öffnet die Automationen.'), t('Regel antippen, ändern, speichern.'), t('Danach zurück zu thalixcrypt wechseln.')],
              url: HA_LINK.automations,
            })
          }
          hitSlop={8}
          style={{alignSelf: 'center', marginTop: 12}}>
          <Text style={s.jumpLink}>{t('Alle in Home Assistant bearbeiten ↗')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// Kurze Liste im Fenster eines Geräts (Licht/Steckdose)
export function SchedMini({list, onOpen, onEn}: {list: Sched[]; onOpen: (s: Sched | null) => void; onEn: (id: string, en: boolean) => void}) {
  return (
    <>
      <Text style={s.sec}>{t('ZEITPLAN')}</Text>
      {list.map(x => (
        <Pressable key={x.id} style={({pressed}) => [s.card, s.row, pressed && s.pressed]} onPress={() => onOpen(x)}>
          <Text style={[s.sub, {flex: 1, marginTop: 0}, !x.en && s.dimmed]}>{schedText(x)}</Text>
          <Switch value={x.en} onValueChange={en => onEn(x.id, en)} {...ONOFF} />
        </Pressable>
      ))}
      <Pressable style={({pressed}) => [s.add, pressed && s.pressed]} onPress={() => onOpen(null)}>
        <Text style={s.addText}>{t('+ Zeitplan hinzufügen')}</Text>
      </Pressable>
    </>
  );
}

// ---------- Zeitpunkt wählen: Uhrzeit oder Sonne ± Minuten
function TimePick({v, onChange}: {v: AutoTime; onChange: (x: AutoTime) => void}) {
  const [h, m] = v.k === 't' ? v.t.split(':').map(Number) : [0, 0];
  const tot = h * 60 + m;
  const setT = (x: number) => {
    const y = ((x % 1440) + 1440) % 1440;
    onChange({k: 't', t: pad(Math.floor(y / 60)) + ':' + pad(y % 60)});
  };
  return (
    <>
      <View style={s.chips}>
        {(['t', 'set', 'rise'] as const).map(k => (
          <Pressable
            key={k}
            style={[s.chip, v.k === k && s.chipOn]}
            onPress={() => onChange(k === 't' ? {k: 't', t: v.k === 't' ? v.t : '18:00'} : {k, o: v.k !== 't' ? v.o : 0})}>
            <Text style={[s.chipText, v.k === k && s.chipTextOn]}>{k === 't' ? t('Uhrzeit') : k === 'set' ? t('Sonnenuntergang') : t('Sonnenaufgang')}</Text>
          </Pressable>
        ))}
      </View>
      {v.k === 't' ? (
        <View style={s.stepRow}>
          <Step onDown={() => setT(tot - 60)} onUp={() => setT(tot + 60)} label={pad(h)} />
          <Text style={s.colon}>:</Text>
          <Step onDown={() => setT(Math.floor((tot - 1) / 15) * 15)} onUp={() => setT(Math.floor(tot / 15) * 15 + 15)} label={pad(m)} />
        </View>
      ) : (
        <View style={s.stepRow}>
          <Step onDown={() => onChange({k: v.k, o: Math.max(-180, v.o - 15)})} onUp={() => onChange({k: v.k, o: Math.min(180, v.o + 15)})} label={v.o ? `${v.o > 0 ? '+' : '−'}${Math.abs(v.o)}` : '±0'} />
          <Text style={s.stepUnit}>{t('Min.')}</Text>
        </View>
      )}
    </>
  );
}
function Step({onDown, onUp, label}: {onDown: () => void; onUp: () => void; label: string}) {
  return (
    <View style={s.step}>
      <Pressable style={({pressed}) => [s.stepBtn, pressed && s.pressed]} onPress={onDown} hitSlop={6} accessibilityLabel={t('weniger')}>
        <Text style={s.stepBtnText}>−</Text>
      </Pressable>
      <Text style={s.stepVal}>{label}</Text>
      <Pressable style={({pressed}) => [s.stepBtn, pressed && s.pressed]} onPress={onUp} hitSlop={6} accessibilityLabel={t('mehr')}>
        <Text style={s.stepBtnText}>+</Text>
      </Pressable>
    </View>
  );
}

// ---------- Zeitplan anlegen/ändern
export function SchedSheet({init, ent, targets, bottom, onSave, onDel}: {init: Sched | null; ent?: string; targets: HaItem[]; bottom: number; onSave: (s: Sched) => void; onDel: (id: string) => void}) {
  const [dev, setDev] = useState(init?.ent ?? ent ?? '');
  const [d, setD] = useState<number[]>(init?.d ?? [0, 1, 2, 3, 4, 5, 6]);
  const [on, setOn] = useState<AutoTime>(init?.on ?? {k: 'set', o: -30});
  const [off, setOff] = useState<AutoTime | null>(init ? init.off ?? null : {k: 't', t: '23:00'});
  const [away, setAway] = useState(!!init?.away);
  const item = targets.find(i => i.id === dev);
  const ok = !!item && d.length > 0;
  return (
    <View style={s.sheet}>
      <View style={s.grab} />
      <ScrollView style={s.flex0} contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <Text style={s.title}>{init ? t('Zeitplan ändern') : t('Zeitplan anlegen')}</Text>
        {!ent && !init ? (
          <>
            <Text style={s.sec}>{t('GERÄT')}</Text>
            <View style={s.chips}>
              {targets.map(i => (
                <Pressable key={i.id} style={[s.chip, dev === i.id && s.chipOn]} onPress={() => setDev(i.id)}>
                  <Text style={[s.chipText, dev === i.id && s.chipTextOn]} numberOfLines={1}>
                    {i.n}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!targets.length ? <Text style={s.note}>{t('Keine Lampe oder Steckdose gefunden.')}</Text> : null}
          </>
        ) : (
          <Text style={s.sub}>{item?.n ?? init?.n ?? ''}</Text>
        )}
        <Text style={s.sec}>{t('TAGE')}</Text>
        <View style={s.days}>
          {DAYS.map((x, n) => {
            const sel = d.includes(n);
            return (
              <Pressable key={x} style={[s.day, sel && s.chipOn]} onPress={() => setD(sel ? d.filter(y => y !== n) : [...d, n].sort())}>
                <Text style={[s.chipText, sel && s.chipTextOn]}>{t(x)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={s.sec}>{t('EINSCHALTEN')}</Text>
        <TimePick v={on} onChange={setOn} />
        <View style={[s.row, {marginTop: 20}]}>
          <Text style={[s.secInline, {flex: 1}]}>{t('AUSSCHALTEN')}</Text>
          <Switch value={!!off} onValueChange={x => setOff(x ? {k: 't', t: '23:00'} : null)} trackColor={{true: colors.neonGreen, false: colors.line}} />
        </View>
        {off ? <TimePick v={off} onChange={setOff} /> : <Text style={s.note}>{t('Bleibt an, bis jemand ausschaltet.')}</Text>}
        <View style={[s.card, s.row, {marginTop: 20}]}>
          <View style={{flex: 1}}>
            <Text style={s.name}>{t('Nur wenn niemand zu Hause ist')}</Text>
            <Text style={s.sub}>{t('Urlaubs-Licht: schaltet nur ein, wenn alle Handys weg sind.')}</Text>
          </View>
          <Switch value={away} onValueChange={setAway} trackColor={{true: colors.neonGreen, false: colors.line}} />
        </View>
        <Pressable
          style={({pressed}) => [s.save, !ok && s.dimmed, pressed && s.pressed]}
          disabled={!ok}
          onPress={() => item && onSave({id: init?.id ?? newId(), ent: item.id, n: item.n, d, on, ...(off ? {off} : {}), ...(away ? {away: true as const} : {}), en: init?.en ?? true, u: Date.now()})}>
          <Text style={s.saveText}>{t('Speichern')}</Text>
        </Pressable>
        {init ? (
          <Pressable onPress={() => onDel(init.id)} hitSlop={8} style={s.delLink}>
            <Text style={s.delText}>{t('Zeitplan löschen')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ---------- Taste belegen: Taste drücken → erkannt → was soll passieren?
export function BtnSheet({init, v, targets, hasAlarm, bottom, onLearn, onSave, onDel}: {
  init: BtnRule | null; v: AutoView | null; targets: HaItem[]; hasAlarm: boolean; bottom: number;
  onLearn: () => void; onSave: (b: BtnRule) => void; onDel: (id: string) => void;
}) {
  const got = v?.learn?.got;
  const dev = init ? {dev: init.dev, dn: init.dn, trig: [{type: init.type, sub: init.sub}]} : got;
  const [trig, setTrig] = useState<BtnTrig | null>(init ? {type: init.type, sub: init.sub} : null);
  const [act, setAct] = useState<BtnAct | null>(init?.act ?? null);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (got && !init) {
      setTrig(got.guess ?? null);
    }
  }, [got, init]);
  const learning = !init && !got && !!v?.learn && v.learn.left > 0;
  const quiet = !init && !got && asked && !learning; // Zeit um, nichts gehört
  const start = () => {
    setAsked(true);
    onLearn();
  };
  useEffect(() => {
    if (!init && !got) {
      start(); // gleich zuhören
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const acts: BtnAct[] = [...targets.map(i => ({k: 'toggle' as const, ent: i.id, n: i.n})), ...(hasAlarm ? [{k: 'arm' as const}] : []), {k: 'alloff' as const}];
  const same = (a: BtnAct, b: BtnAct | null) => !!b && a.k === b.k && (a.k !== 'toggle' || (b.k === 'toggle' && a.ent === b.ent));
  const ok = !!dev && !!trig && !!act;
  return (
    <View style={s.sheet}>
      <View style={s.grab} />
      <ScrollView style={s.flex0} contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <Text style={s.title}>{t('Taste belegen')}</Text>
        {learning || (!dev && !quiet) ? (
          <View style={s.wait}>
            <Text style={s.waitBig}>{t('Drück jetzt die Taste')}</Text>
            <Text style={s.sub}>{t('Ich höre zu … noch {n} s', {n: v?.learn?.left ?? AUTO_LEARN_S})}</Text>
          </View>
        ) : null}
        {quiet ? (
          <View style={s.wait}>
            <Text style={[s.waitBig, {color: ORANGE}]}>{t('Keine Taste gehört')}</Text>
            <Text style={s.note}>{t('Geht nur mit Funk-Tasten (Zigbee), die in Home Assistant eingebunden sind. Andere Knöpfe bitte direkt in Home Assistant einrichten.')}</Text>
            <Pressable style={({pressed}) => [s.add, pressed && s.pressed]} onPress={start}>
              <Text style={s.addText}>{t('Nochmal versuchen')}</Text>
            </Pressable>
          </View>
        ) : null}
        {dev ? (
          <>
            <View style={[s.card, s.found]}>
              <Text style={s.foundText}>{init && trig ? dev.dn + ' · ' + trigText(trig) : got?.guess && trig && trig.type === got.guess.type && trig.sub === got.guess.sub ? t('{n} · {b} erkannt', {n: dev.dn, b: trigText(trig)}) : dev.dn}</Text>
            </View>
            {!init ? (
              <>
                <Text style={s.sec}>{t('WELCHE TASTE?')}</Text>
                {!dev.trig.length ? <Text style={s.note}>{t('Home Assistant kennt für dieses Gerät keine Tasten. Bitte direkt in Home Assistant einrichten.')}</Text> : null}
                <View style={s.chips}>
                  {dev.trig.map(x => {
                    const sel = !!trig && trig.type === x.type && trig.sub === x.sub;
                    return (
                      <Pressable key={x.type + x.sub} style={[s.chip, sel && s.chipOn]} onPress={() => setTrig(x)}>
                        <Text style={[s.chipText, sel && s.chipTextOn]}>{trigText(x)}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            ) : null}
            <Text style={s.sec}>{t('WAS SOLL PASSIEREN?')}</Text>
            {acts.map(a => {
              const sel = same(a, act);
              return (
                <Pressable key={a.k + (a.k === 'toggle' ? a.ent : '')} style={({pressed}) => [s.card, s.row, sel && s.cardOn, pressed && s.pressed]} onPress={() => setAct(a.k === 'arm' ? {k: 'arm'} : a)}>
                  <Text style={[s.name, {flex: 1}]}>{actText(a)}</Text>
                  <View style={[s.radio, sel && s.radioOn]} />
                </Pressable>
              );
            })}
            <Pressable
              style={({pressed}) => [s.save, !ok && s.dimmed, pressed && s.pressed]}
              disabled={!ok}
              onPress={() => dev && trig && act && onSave({id: init?.id ?? newId(), dev: dev.dev, dn: dev.dn, type: trig.type, sub: trig.sub, act, en: init?.en ?? true, u: Date.now()})}>
              <Text style={s.saveText}>{t('Speichern')}</Text>
            </Pressable>
          </>
        ) : null}
        {init ? (
          <Pressable onPress={() => onDel(init.id)} hitSlop={8} style={s.delLink}>
            <Text style={s.delText}>{t('Regel löschen')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  empty: {color: colors.textSecondary, textAlign: 'center', marginTop: 30},
  err: {color: '#ff8a7a', fontWeight: '700', marginBottom: 6},
  sec: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4, marginTop: 20, marginBottom: 9},
  secInline: {color: colors.textSecondary, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.4},
  card: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 12, marginBottom: 8},
  cardOn: {borderColor: colors.accentText, borderWidth: 1.5},
  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  name: {color: colors.textPrimary, fontSize: 14.5, fontWeight: '700'},
  sub: {color: colors.textSecondary, fontSize: 12.5, marginTop: 3},
  note: {color: colors.textSecondary, fontSize: 13.5, marginTop: 10, lineHeight: 19},
  hint: {color: colors.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 16, lineHeight: 17},
  jumpLink: {color: '#18BCF2', fontSize: 14.5, fontWeight: '800'},
  dimmed: {opacity: 0.45},
  pressed: {opacity: 0.7},
  add: {borderWidth: 1.5, borderColor: colors.accentText, borderStyle: 'dashed', borderRadius: 14, paddingVertical: 12, alignItems: 'center', marginTop: 2},
  addText: {color: colors.accentText, fontWeight: '800', fontSize: 14.5},
  flex0: {flexGrow: 0},
  sheet: {maxHeight: Dimensions.get('window').height * 0.88, backgroundColor: isGlass ? colors.sheet : colors.surfaceAlt, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  title: {color: colors.textPrimary, fontSize: 19, fontWeight: '900', marginBottom: 2},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 14, maxWidth: '100%'},
  chipOn: {backgroundColor: colors.neonGreen, borderColor: colors.accentText},
  chipText: {color: colors.textPrimary, fontWeight: '700', fontSize: 14},
  chipTextOn: {color: colors.onNeon},
  days: {flexDirection: 'row', justifyContent: 'space-between'},
  day: {width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  stepRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 14},
  step: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepBtn: {width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: colors.accentText, alignItems: 'center', justifyContent: 'center'},
  stepBtnText: {color: colors.accentText, fontSize: 24, fontWeight: '700', marginTop: -2},
  stepVal: {color: colors.textPrimary, fontSize: 32, fontWeight: '900', minWidth: 58, textAlign: 'center'},
  stepUnit: {color: colors.textSecondary, fontSize: 15, fontWeight: '700'},
  colon: {color: colors.textPrimary, fontSize: 32, fontWeight: '900'},
  save: {backgroundColor: colors.neonGreen, borderRadius: 16, paddingVertical: 14, alignItems: 'center', marginTop: 22},
  saveText: {color: colors.onNeon, fontWeight: '900', fontSize: 16},
  delLink: {alignSelf: 'center', marginTop: 18},
  delText: {color: '#ff8a7a', fontSize: 14, fontWeight: '700'},
  wait: {alignItems: 'center', paddingVertical: 18},
  waitBig: {color: colors.textPrimary, fontSize: 20, fontWeight: '900', textAlign: 'center'},
  found: {borderColor: colors.accentText, borderWidth: 1.5, marginTop: 12},
  foundText: {color: colors.accentText, fontWeight: '800', fontSize: 15, textAlign: 'center'},
  radio: {width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.line},
  radioOn: {borderColor: colors.accentText, backgroundColor: colors.neonGreen},
});
