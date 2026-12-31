// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Geräte direkt in der App einrichten (User 23.12., Entwürfe docs/entwuerfe/geraet-koppeln.png + geraet-anmelden.png „Passt“).
// ZbPairSheet: Funk-Gerät koppeln (Kopplung läuft → gefunden → Name/Raum/Art → kurz testen).
// FlowSheet: Gerät mit Anmeldung – das Formular kommt von Home Assistant, die App zeichnet die Felder nach.
import React, {useEffect, useState} from 'react';
import {View, Text, StyleSheet, Pressable, ScrollView, TextInput, Switch, Linking, ActivityIndicator, Dimensions} from 'react-native';
import {colors, isGlass} from '../theme/colors';
import {t} from '../lib/i18n';
import EyeButton from './EyeButton';
import {ProgressRing} from './ProgressRing';
import {JumpHint, useBack} from './HomeJump';
import {ZB_OPENING, ZB_PAIR_S, type FlowField, type FlowVal, type FlowView, type ZbDev, type ZbKind, type ZbReq, type ZbView} from '../home/haSetup';

const ORANGE = '#FF9F43';
const GREEN = '#5DD67A';
const KIND: Record<ZbKind, string> = {
  door: 'Tür', window: 'Fenster', garage: 'Garage', opening: 'Sonstiges', motion: 'Bewegungsmelder', water: 'Wassersensor', smoke: 'Rauchmelder',
  button: 'Knopf', plug: 'Steckdose', light: 'Lampe', temp: 'Temperatur-Fühler', other: 'Funk-Gerät',
};
const TEST: Partial<Record<ZbKind, string>> = {
  door: 'Öffne die Tür einmal.', window: 'Öffne das Fenster einmal.', garage: 'Öffne das Tor einmal.', opening: 'Nimm den Magneten einmal ab.',
  motion: 'Wink einmal vor dem Bewegungsmelder.', water: 'Halte die Fühler kurz an ein feuchtes Tuch.', button: 'Drück den Knopf einmal.', plug: 'Drück die Taste an der Steckdose einmal.',
};
const kindTitle = (k: ZbKind) => (ZB_OPENING.includes(k) ? t('Tür-/Fenster-Kontakt') : t(KIND[k]));

// ---------- Funk-Gerät koppeln
export function ZbPairSheet({zb, zbAt, started, admin, entryIds, bottom, onReq, onEntry, onClose, onStick}: {
  zb: ZbView | null; zbAt: number; started: number; admin: boolean; entryIds: string[]; bottom: number;
  onReq: (r: ZbReq) => void; onEntry: (ent: string) => void; onClose: () => void; onStick?: () => void; // Zigbee-Stick einrichten (Punkt 6)
}) {
  const [, tick] = useState(0);
  const [cur, setCur] = useState<string | null>(null); // Gerät, das gerade eingerichtet wird
  const [name, setName] = useState('');
  const [area, setArea] = useState<string | null>(null);
  const [newArea, setNewArea] = useState<string | null>(null);
  const [kind, setKind] = useState<ZbKind | null>(null);
  const [saved, setSaved] = useState(0); // wann „Speichern“ getippt wurde
  const [hitBase, setHitBase] = useState(0); // letzte Meldung des Geräts beim Speichern (Test: kommt danach eine neue?)
  const [entryAsked, setEntryAsked] = useState(false);
  useEffect(() => {
    const iv = setInterval(() => tick(x => x + 1), 1000);
    return () => clearInterval(iv);
  }, []);
  const fresh = zb && zbAt >= started ? zb : null;
  // neue Geräte dieser Kopplung (das Add-on leert die Liste bei jeder neuen Kopplung)
  const found = fresh?.devs ?? [];
  const dev: ZbDev | undefined = found.find(d => d.id === cur) ?? found.find(d => !d.set);
  useEffect(() => {
    if (dev && dev.id !== cur) {
      setCur(dev.id);
      setName(dev.set ? dev.n : '');
      setArea(dev.area ?? null);
      setNewArea(null);
      setKind(ZB_OPENING.includes(dev.kind) ? (dev.kind === 'opening' ? 'door' : dev.kind) : null);
      setSaved(0);
      setEntryAsked(false);
    }
  }, [dev, cur]);
  const left = Math.max(0, Math.round(fresh?.left !== undefined ? fresh.left - (Date.now() - zbAt) / 1000 : ZB_PAIR_S - (Date.now() - started) / 1000));
  const silent = !fresh && Date.now() - started > 15000;

  const head = (title: string) => (
    <View style={styles.head}>
      <Text style={styles.sheetTitle}>{title}</Text>
    </View>
  );
  let body: React.ReactNode;
  if (silent) {
    body = (
      <>
        {head(t('Keine Antwort'))}
        <Text style={styles.text}>{t('Das Zuhause antwortet nicht. Ist in Home Assistant thalixcrypt 1.26.0 oder neuer installiert?')}</Text>
      </>
    );
  } else if (fresh?.err === 'nozha') {
    body = (
      <>
        {head(t('Kein Zigbee gefunden'))}
        <Text style={styles.text}>{t('Für Funk-Geräte braucht Home Assistant einen Zigbee-Stick und die Integration „Zigbee Home Automation“ (ZHA). Wer Zigbee2MQTT nutzt, koppelt vorerst weiter dort.')}</Text>
        {onStick ? (
          <Pressable onPress={onStick} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
            <Text style={styles.goText}>{t('Stick ist eingesteckt – einrichten')}</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (dev && !(dev.set && saved)) {
    // gefunden → einrichten
    const opening = ZB_OPENING.includes(dev.kind);
    const chosenArea = newArea !== null ? '' : area;
    const can = name.trim().length > 0 && (newArea === null || newArea.trim().length > 0);
    body = (
      <>
        <Text style={styles.ok}>{'✓ ' + t('GEFUNDEN')}</Text>
        <Text style={styles.foundTitle}>{kindTitle(dev.kind)}</Text>
        <Text style={styles.foundSub}>{[dev.maker, dev.model].filter(Boolean).join(' ') + (dev.bat !== undefined ? ' · ' + t('Batterie {n} %', {n: dev.bat}) : '')}</Text>
        <Text style={styles.fl}>{t('NAME')}</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder={opening ? t('z. B. Haustür') : t('z. B. Flur')} placeholderTextColor={colors.textSecondary} maxLength={40} />
        <Text style={styles.fl}>{t('RAUM')}</Text>
        <View style={styles.chips}>
          {(fresh?.areas ?? []).map(a => (
            <Pressable key={a.id} onPress={() => { setArea(a.id); setNewArea(null); }} style={[styles.chip, chosenArea === a.id && styles.chipOn]}>
              <Text style={[styles.chipText, chosenArea === a.id && styles.chipTextOn]}>{a.n}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setNewArea(newArea === null ? '' : null)} style={[styles.chip, newArea !== null && styles.chipOn]}>
            <Text style={[styles.chipText, newArea !== null && styles.chipTextOn]}>{t('+ Neuer Raum')}</Text>
          </Pressable>
        </View>
        {newArea !== null ? (
          <TextInput style={[styles.input, styles.mt8]} value={newArea} onChangeText={setNewArea} placeholder={t('Name des Raums')} placeholderTextColor={colors.textSecondary} maxLength={30} autoFocus />
        ) : null}
        {opening ? (
          <>
            <Text style={styles.fl}>{t('ART')}</Text>
            <View style={styles.chips}>
              {ZB_OPENING.map(k => (
                <Pressable key={k} onPress={() => setKind(k)} style={[styles.chip, kind === k && styles.chipOn]}>
                  <Text style={[styles.chipText, kind === k && styles.chipTextOn]}>{t(KIND[k])}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
        <Pressable
          disabled={!can || (!!saved && !dev.set)}
          onPress={() => {
            setSaved(Date.now());
            setHitBase(dev.hit ?? 0);
            onReq({a: 'set', id: dev.id, n: name.trim(), ...(newArea !== null ? {newArea: newArea.trim()} : area ? {area} : {}), ...(opening && kind ? {k: kind} : {})});
          }}
          style={({pressed}) => [styles.go, (!can || (!!saved && !dev.set)) && styles.dim, pressed && styles.pressed]}>
          {saved && !dev.set ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.goText}>{t('Speichern')}</Text>}
        </Pressable>
      </>
    );
  } else if (dev) {
    // eingerichtet → kurz testen
    const hit = (dev.hit ?? 0) > hitBase;
    const test = TEST[dev.kind];
    const isEntry = !!dev.ent && entryIds.includes(dev.ent);
    body = (
      <>
        {head(dev.n)}
        {test ? (
          <View style={styles.test}>
            <Text style={styles.kick}>{t('TEST')}</Text>
            <Text style={styles.text}>{t(test)}</Text>
            <View style={styles.liveRow}>
              <View style={[styles.liveDot, {backgroundColor: hit ? GREEN : ORANGE}]} />
              <Text style={styles.liveText}>{hit ? t('Angekommen ✓') : t('Warte auf das Gerät …')}</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.card}>
          <Text style={styles.kick}>{t('FERTIG')}</Text>
          <Text style={styles.cardTitle}>{t('{n} ist eingerichtet', {n: dev.n})}</Text>
          <Text style={styles.cardSub}>{t('Es steht jetzt auf der Zuhause-Seite.') + (ZB_OPENING.includes(dev.kind) || dev.kind === 'motion' ? ' ' + t('Zählt für die Alarmanlage.') : '')}</Text>
          {admin && dev.kind === 'door' && dev.ent ? (
            <>
              <Text style={[styles.cardSub, styles.mt8]}>{t('Ist das die Eingangstür? Dann gibt sie beim Heimkommen Zeit, die Alarmanlage auszuschalten.')}</Text>
              <View style={[styles.chips, styles.mt8]}>
                <Pressable onPress={() => { if (!isEntry) { onEntry(dev.ent!); } setEntryAsked(true); }} style={[styles.chip, (isEntry || entryAsked) && styles.chipOn]}>
                  <Text style={[styles.chipText, (isEntry || entryAsked) && styles.chipTextOn]}>{t('Ja, Eingangstür')}</Text>
                </Pressable>
                <Pressable onPress={() => setEntryAsked(false)} style={styles.chip}>
                  <Text style={styles.chipText}>{t('Nein')}</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
        <Pressable onPress={() => { setCur(null); onReq({a: 'start'}); }} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
          <Text style={styles.goText}>{t('Noch ein Gerät koppeln')}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
          <Text style={styles.ghostText}>{t('Fertig')}</Text>
        </Pressable>
      </>
    );
  } else if (fresh && !fresh.on) {
    body = (
      <>
        {head(t('Nichts gefunden'))}
        <Text style={styles.text}>{t('In den 3 Minuten hat sich kein neues Gerät gemeldet. Liegt es nah genug am Home Assistant? Bei manchen Geräten muss die Taste länger gedrückt werden.')}</Text>
        <Pressable onPress={() => onReq({a: 'start'})} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
          <Text style={styles.goText}>{t('Nochmal suchen')}</Text>
        </Pressable>
      </>
    );
  } else {
    body = (
      <>
        {head(t('Funk-Gerät koppeln'))}
        <View style={styles.ring}>
          <ProgressRing pct={(left / ZB_PAIR_S) * 100} color={colors.neonGreen} size={150} />
          <View style={styles.ringIn}>
            <Text style={styles.ringTime}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</Text>
            <Text style={styles.ringSub}>{t('sucht …')}</Text>
          </View>
        </View>
        <View style={styles.step}>
          <Text style={styles.num}>1</Text>
          <Text style={styles.stepText}>{t('Gerät in die Nähe des Home Assistant bringen, Batterie-Streifen ziehen bzw. Strom an.')}</Text>
        </View>
        <View style={styles.step}>
          <Text style={styles.num}>2</Text>
          <Text style={styles.stepText}>{t('Die kleine Taste am Gerät 5 Sek. gedrückt halten, bis das Licht blinkt.')}</Text>
        </View>
        <View style={styles.tip}>
          <Text style={styles.tipText}>
            <Text style={styles.tipBold}>{t('Klappt nicht?') + ' '}</Text>
            {t('Bei manchen Geräten muss man die Taste 3× kurz drücken. Steht auf dem Beipackzettel unter „Pairing“ oder „Reset“.')}
          </Text>
        </View>
        <Pressable onPress={() => { onReq({a: 'stop'}); onClose(); }} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
          <Text style={styles.ghostText}>{t('Abbrechen')}</Text>
        </Pressable>
      </>
    );
  }
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView style={styles.scroll} contentContainerStyle={{paddingBottom: bottom + 24}} keyboardShouldPersistTaps="handled" bounces={false}>
        {body}
      </ScrollView>
    </View>
  );
}

// ---------- Gerät mit Anmeldung
// sentQ = Schritt-Zähler beim Abschicken (-1 beim Start); sentAt = wann abgeschickt (nur für „keine Antwort“, Uhr des Handys)
// Schritt 2 beim Sprung zu Hersteller-Anmeldungen (Punkt 6): wo es bekannt ist, genau sagen, was dort passiert
const EXT_STEP: Record<string, string> = {
  tuya: 'In der Smart-Life-App: Ich → Einstellungen → Konto und Sicherheit → Benutzercode. Den Code in Home Assistant eingeben und dann den QR-Code mit der Smart-Life-App scannen.',
  google_assistant: 'Mit deinem Google-Konto anmelden und den Zugriff erlauben.',
  nest: 'Mit deinem Google-Konto anmelden und den Zugriff erlauben.',
  spotify: 'Mit deinem Spotify-Konto anmelden und den Zugriff erlauben.',
  netatmo: 'Mit deinem Netatmo-Konto anmelden und den Zugriff erlauben.',
  smartthings: 'Mit deinem Samsung-Konto anmelden und den Zugriff erlauben.',
  ring: 'Mit deinem Ring-Konto anmelden, dann den Code aus der SMS bzw. App eingeben.',
};

export function FlowSheet({flow, title, sentQ, sentAt, bottom, onStep, onRetry, onClose, onMore, onName}: {
  flow: FlowView | null; title: string; sentQ: number; sentAt: number; bottom: number;
  onStep: (data: Record<string, FlowVal>) => void; onRetry: () => void; onClose: () => void; onMore?: () => void; // ohne onMore = „Neu anmelden“ (24.12.)
  onName?: (id: string, n: string) => void; // neue Geräte gleich benennen (Punkt 6)
}) {
  const [vals, setVals] = useState<Record<string, FlowVal>>({});
  const [show, setShow] = useState<Record<string, boolean>>({});
  const [opened, setOpened] = useState(false);
  const back = useBack(opened);
  const [backAt, setBackAt] = useState(0);
  useEffect(() => setBackAt(back ? Date.now() : 0), [back]);
  const [, tick] = useState(0);
  const stepKey = flow ? `${flow.step ?? ''}|${flow.fields.map(f => f.n).join(',')}` : '';
  useEffect(() => {
    // neuer Schritt → Felder mit den Vorgaben von Home Assistant füllen (Passwörter nie)
    const v: Record<string, FlowVal> = {};
    for (const f of flow?.fields ?? []) {
      if (f.def !== undefined) {
        v[f.sec ? `${f.sec}.${f.n}` : f.n] = f.t === 'num' ? String(f.def) : f.def;
      }
    }
    setVals(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey]);
  useEffect(() => {
    const iv = setInterval(() => tick(x => x + 1), 1000);
    return () => clearInterval(iv);
  }, []);
  const waiting = !flow || !!flow.busy || (flow.q ?? 0) <= sentQ;
  const silent = waiting && Date.now() - sentAt > 25000;
  const key = (f: FlowField) => (f.sec ? `${f.sec}.${f.n}` : f.n);
  const missing = (flow?.fields ?? []).some(f => f.req && f.t !== 'bool' && (vals[key(f)] === undefined || vals[key(f)] === ''));

  let body: React.ReactNode;
  if (flow?.done === 'ok') {
    body = (
      <>
        <View style={styles.okBox}>
          <Text style={styles.ok}>{'✓ ' + t('VERBUNDEN')}</Text>
          <Text style={styles.foundTitle}>{onMore ? t('{n} ist eingebunden', {n: title}) : t('{n} ist wieder angemeldet', {n: title})}</Text>
          <Text style={styles.cardSubC}>
            {onMore
              ? (flow.m && flow.m !== title ? flow.m + '\n' : '') +
                (flow.d === 'zha'
                  ? t('Jetzt kannst du Sensoren und Knöpfe koppeln.')
                  : flow.new?.length && onName
                  ? t('{n} neue Geräte – gib ihnen Name und Raum:', {n: flow.new.length})
                  : t('Die neuen Geräte stehen gleich auf der Zuhause-Seite.'))
              : t('Die Geräte melden sich gleich wieder.')}
          </Text>
        </View>
        {onMore && onName && flow.d !== 'zha'
          ? (flow.new ?? []).map(e => (
              <Pressable key={e.id} style={({pressed}) => [styles.newRow, pressed && styles.pressed]} onPress={() => onName(e.id, e.n)}>
                <View style={{flex: 1}}>
                  <Text style={styles.newName} numberOfLines={1}>
                    {e.n}
                  </Text>
                  <Text style={styles.cardSub}>{t('Name & Raum')}</Text>
                </View>
                <Text style={styles.newEdit}>✎</Text>
              </Pressable>
            ))
          : null}
        <Pressable onPress={onClose} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
          <Text style={styles.goText}>{t('Fertig')}</Text>
        </Pressable>
        {onMore ? (
          <Pressable onPress={onMore} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
            <Text style={styles.ghostText}>{t('Noch ein Gerät')}</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (flow?.done === 'abort') {
    body = (
      <>
        <Text style={styles.sheetTitle}>{title}</Text>
        <View style={styles.err}>
          <Text style={styles.errText}>{flow.m ? t(flow.m) : t('Abgebrochen')}</Text>
        </View>
        <Pressable onPress={onRetry} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
          <Text style={styles.goText}>{t('Nochmal versuchen')}</Text>
        </Pressable>
        {onMore ? (
          <Pressable onPress={onMore} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
            <Text style={styles.ghostText}>{t('Zurück zur Liste')}</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (flow?.ext) {
    // Hersteller-Anmeldung → geführter Sprung nach Home Assistant, danach erkennt das Zuhause das Gerät von selbst (Punkt 6)
    const stuck = backAt > 0 && Date.now() - backAt > 20000;
    const openExt = () => {
      setOpened(true);
      setBackAt(0);
      Linking.openURL(flow.ext!).catch(() => {});
    };
    body = (
      <>
        <Text style={styles.sheetTitle}>{t('Kurz in Home Assistant')}</Text>
        <Text style={[styles.foundSub, styles.left]}>{title}</Text>
        <Text style={[styles.text, styles.mt8]}>{flow.desc ? t(flow.desc) : t('Dieses Gerät meldet sich über die Webseite oder App des Herstellers an. Das geht nur in Home Assistant selbst.')}</Text>
        <View style={styles.step}>
          <Text style={styles.num}>1</Text>
          <Text style={styles.stepText}>{t('Tippe unten – Home Assistant öffnet sich auf der richtigen Seite.')}</Text>
        </View>
        <View style={styles.step}>
          <Text style={styles.num}>2</Text>
          <Text style={styles.stepText}>{t((flow.d && EXT_STEP[flow.d]) || 'Folge dort den Schritten des Herstellers.')}</Text>
        </View>
        <View style={styles.step}>
          <Text style={styles.num}>3</Text>
          <Text style={styles.stepText}>{t('Danach zurück zu thalixcrypt wechseln. Den Rest erledigen wir.')}</Text>
        </View>
        {stuck ? (
          <View style={styles.stuck}>
            <Text style={[styles.kick, {color: ORANGE}]}>{t('NOCH NICHT FERTIG')}</Text>
            <Text style={styles.cardTitle}>{t('{n} ist noch nicht verbunden', {n: title})}</Text>
            <Text style={styles.cardSub}>{t('Hast du die Anmeldung in Home Assistant abgeschlossen? Wir warten noch bis zu 15 Minuten.')}</Text>
          </View>
        ) : opened ? (
          <View style={styles.waitRow}>
            <ActivityIndicator color={colors.neonGreen} />
            <Text style={styles.cardSub}>{back ? t('Ich prüfe, ob es geklappt hat …') : t('Wir warten auf Home Assistant … Sobald die Geräte da sind, siehst du es hier.')}</Text>
          </View>
        ) : (
          <JumpHint />
        )}
        <Pressable onPress={openExt} style={({pressed}) => [opened ? styles.ghost : styles.goBlue, pressed && styles.pressed]}>
          <Text style={opened ? styles.ghostText : styles.goBlueText}>{opened ? t('Nochmal öffnen') : t('Home Assistant öffnen')}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
          <Text style={styles.ghostText}>{opened ? t('Abbrechen') : t('Später')}</Text>
        </Pressable>
      </>
    );
  } else if (!flow?.fields.length && !flow?.desc && waiting) {
    body = (
      <>
        <Text style={styles.sheetTitle}>{title}</Text>
        {silent ? (
          <>
            <Text style={styles.text}>{t('Das Zuhause antwortet nicht. Ist in Home Assistant thalixcrypt 1.26.0 oder neuer installiert?')}</Text>
            <Pressable onPress={onRetry} style={({pressed}) => [styles.go, pressed && styles.pressed]}>
              <Text style={styles.goText}>{t('Nochmal versuchen')}</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.waitRow}>
            <ActivityIndicator color={colors.neonGreen} />
            <Text style={styles.cardSub}>{t('Home Assistant bereitet die Anmeldung vor …')}</Text>
          </View>
        )}
      </>
    );
  } else if (flow) {
    body = (
      <>
        <Text style={styles.sheetTitle}>{flow.title || title}</Text>
        {flow.desc ? <Text style={styles.text}>{flow.desc}</Text> : null}
        {flow.img ? <Text style={styles.text}>{t('Home Assistant zeigt hier einen QR-Code. Bitte richte dieses Gerät in Home Assistant am Computer ein.')}</Text> : null}
        {flow.fields.map(f => {
          const k = key(f);
          const v = vals[k];
          const set = (x: FlowVal) => setVals(o => ({...o, [k]: x}));
          return (
            <View key={k}>
              {f.t === 'bool' ? (
                <View style={styles.boolRow}>
                  <Text style={[styles.boolText]}>{f.l}</Text>
                  <Switch value={v === true} onValueChange={set} trackColor={{true: colors.neonGreen, false: colors.line}} />
                </View>
              ) : (
                <>
                  <Text style={styles.fl}>{f.l.toUpperCase() + (f.req ? '' : ' ' + t('(optional)'))}</Text>
                  {f.t === 'sel' ? (
                    <View style={styles.chips}>
                      {(f.opts ?? []).map(o => (
                        <Pressable key={o.v} onPress={() => set(o.v)} style={[styles.chip, v === o.v && styles.chipOn]}>
                          <Text style={[styles.chipText, v === o.v && styles.chipTextOn]}>{o.l}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.inputRow}>
                      <TextInput
                        style={styles.inputIn}
                        value={v === undefined ? '' : String(v)}
                        onChangeText={set}
                        secureTextEntry={f.t === 'pw' && !show[k]}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType={f.t === 'num' ? 'number-pad' : 'default'}
                        textContentType={f.t === 'pw' ? 'password' : 'none'}
                        placeholderTextColor={colors.textSecondary}
                      />
                      {f.t === 'pw' ? <EyeButton shown={!!show[k]} onPress={() => setShow(o => ({...o, [k]: !o[k]}))} /> : null}
                    </View>
                  )}
                </>
              )}
              {f.d ? <Text style={styles.fieldHelp}>{f.d}</Text> : null}
            </View>
          );
        })}
        {flow.err ? (
          <View style={styles.err}>
            <Text style={styles.errText}>
              <Text style={styles.errBold}>{t('Hat nicht geklappt.') + ' '}</Text>
              {flow.err}
            </Text>
          </View>
        ) : null}
        {flow.fields.some(f => f.t === 'pw') ? (
          <View style={styles.lock}>
            <Text style={styles.lockText}>{'🔒  ' + t('Das Passwort geht verschlüsselt direkt an dein Home Assistant. thalixcrypt kann es nicht sehen, und es wird nicht in der App gespeichert.')}</Text>
          </View>
        ) : null}
        {silent ? (
          <Pressable onPress={onRetry} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
            <Text style={styles.ghostText}>{t('Keine Antwort – nochmal versuchen')}</Text>
          </Pressable>
        ) : (
          <Pressable
            disabled={waiting || missing}
            onPress={() => onStep(vals)}
            style={({pressed}) => [styles.go, (waiting || missing) && styles.dim, pressed && styles.pressed]}>
            {waiting ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.goText}>{flow.menu || !flow.fields.length ? t('Weiter') : t('Verbinden')}</Text>}
          </Pressable>
        )}
      </>
    );
  }
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView style={styles.scroll} contentContainerStyle={{paddingBottom: bottom + 24}} keyboardShouldPersistTaps="handled" bounces={false}>
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // feste Höchsthöhe statt Prozent: mit Prozent berechnete Android die Höhe des Fensters falsch (Inhalt ragte heraus, Seite schien durch)
  sheet: {maxHeight: Math.round(Dimensions.get('window').height * 0.88), backgroundColor: isGlass ? colors.sheet : colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line},
  grab: {width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 12},
  scroll: {flexGrow: 0},
  head: {marginBottom: 6},
  sheetTitle: {color: colors.textPrimary, fontSize: 20, fontWeight: '800', marginBottom: 6},
  text: {color: colors.textPrimary, fontSize: 14.5, lineHeight: 21, marginTop: 6},
  ok: {color: colors.accentText, fontSize: 12.5, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center', marginTop: 4},
  foundTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '800', textAlign: 'center', marginTop: 6},
  foundSub: {color: colors.textSecondary, fontSize: 13.5, textAlign: 'center', marginTop: 3},
  fl: {color: colors.textSecondary, fontSize: 12, fontWeight: '800', letterSpacing: 1.3, marginTop: 16, marginBottom: 7},
  input: {color: colors.textPrimary, fontSize: 16, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: colors.surface},
  inputRow: {flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, backgroundColor: colors.surface},
  inputIn: {flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 12},
  fieldHelp: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 17, marginTop: 5},
  mt8: {marginTop: 8},
  left: {textAlign: 'left'},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {borderWidth: 1.5, borderColor: colors.line, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 13},
  chipOn: {borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.12)'},
  chipText: {color: colors.textPrimary, fontSize: 14, fontWeight: '700'},
  chipTextOn: {color: colors.accentText},
  boolRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16},
  boolText: {color: colors.textPrimary, fontSize: 15, fontWeight: '600', flex: 1, marginRight: 12},
  go: {marginTop: 18, borderRadius: 14, backgroundColor: colors.neonGreen, paddingVertical: 14, alignItems: 'center'},
  goText: {color: colors.onNeon, fontSize: 16, fontWeight: '900'},
  goBlue: {marginTop: 16, borderRadius: 14, backgroundColor: '#18BCF2', paddingVertical: 14, alignItems: 'center'},
  goBlueText: {color: '#fff', fontSize: 16, fontWeight: '900'},
  stuck: {borderRadius: 16, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)', padding: 14, marginTop: 14},
  newRow: {flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingVertical: 11, paddingHorizontal: 13, marginTop: 8},
  newName: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  newEdit: {color: colors.textSecondary, fontSize: 18},
  ghost: {marginTop: 10, borderRadius: 14, borderWidth: 1.5, borderColor: colors.line, paddingVertical: 13, alignItems: 'center'},
  ghostText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  dim: {opacity: 0.45},
  pressed: {opacity: 0.7},
  ring: {alignItems: 'center', justifyContent: 'center', marginVertical: 14},
  ringIn: {position: 'absolute', alignItems: 'center'},
  ringTime: {color: colors.textPrimary, fontSize: 34, fontWeight: '900'},
  ringSub: {color: colors.textSecondary, fontSize: 12.5},
  step: {flexDirection: 'row', gap: 12, marginTop: 12, alignItems: 'flex-start'},
  num: {width: 26, height: 26, borderRadius: 13, overflow: 'hidden', backgroundColor: 'rgba(189,252,77,0.16)', color: colors.accentText, fontWeight: '900', textAlign: 'center', lineHeight: 26, fontSize: 13.5},
  stepText: {flex: 1, color: colors.textPrimary, fontSize: 14.5, lineHeight: 20},
  tip: {borderRadius: 14, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)', padding: 12, marginTop: 14},
  tipText: {color: colors.textPrimary, fontSize: 13.5, lineHeight: 19},
  tipBold: {color: ORANGE, fontWeight: '800'},
  test: {borderRadius: 16, borderWidth: 1.5, borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.08)', padding: 14, marginTop: 6},
  kick: {color: colors.accentText, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.3},
  liveRow: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10},
  liveDot: {width: 12, height: 12, borderRadius: 6},
  liveText: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  card: {borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, padding: 14, marginTop: 12},
  cardTitle: {color: colors.textPrimary, fontSize: 17, fontWeight: '800', marginTop: 5},
  cardSub: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 5, flexShrink: 1},
  cardSubC: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 6, textAlign: 'center'},
  okBox: {borderRadius: 18, borderWidth: 2, borderColor: colors.neonGreen, backgroundColor: 'rgba(189,252,77,0.08)', padding: 16, marginTop: 6},
  err: {borderRadius: 14, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,159,67,0.10)', padding: 12, marginTop: 14},
  errText: {color: colors.textPrimary, fontSize: 13.5, lineHeight: 19},
  errBold: {color: ORANGE, fontWeight: '800'},
  lock: {borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 12, marginTop: 14},
  lockText: {color: colors.textSecondary, fontSize: 13, lineHeight: 18},
  waitRow: {flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14},
});

// ---------- Sensor-Einstellungen (24.12., Nutzer-Mail + Entwurf docs/entwuerfe/thermostat-alarmo.png Bild 1):
// lange auf Tür/Fenster drücken → Art (Tür/Fenster) und „Für Alarmanlage zählen“ (gilt fürs ganze Zuhause), „Nur bei mir ausblenden“.
// 26.12. (Meldung Nutzer: Bewegungsmelder erschienen als Tür): auch „Bewegung“ wählbar
export type SensorKind = 'door' | 'window' | 'motion';
const KIND_LABEL: Record<SensorKind, string> = {door: 'Tür', window: 'Fenster', motion: 'Bewegung'};
export function SensorSheet({item, counted, bottom, onKind, onCount, onHide, extra}: {
  item: {n: string; k: string; nx?: 'thermo' | 'off'}; counted: boolean; bottom: number;
  onKind: (k: SensorKind) => void; onCount: (on: boolean) => void; onHide: () => void; extra?: React.ReactNode;
}) {
  const thermo = item.nx === 'thermo';
  return (
    <View style={styles.sheet}>
      <View style={styles.grab} />
      <ScrollView style={styles.scroll} contentContainerStyle={{paddingBottom: bottom + 24}} bounces={false}>
        <Text style={styles.sheetTitle}>{item.n}</Text>
        {extra}
        {thermo ? (
          <Text style={styles.text}>{t('Das ist die Fenster-offen-Erkennung eines Heizkörper-Thermostats, kein echter Kontakt. Sie zählt deshalb nicht für die Alarmanlage und schickt keine „Fenster offen“-Meldung.')}</Text>
        ) : (
          <>
            <Text style={styles.fl}>{t('ART')}</Text>
            <View style={styles.chips}>
              {(['door', 'window', 'motion'] as const).map(k => (
                <Pressable key={k} onPress={() => onKind(k)} style={[styles.chip, item.k === k && styles.chipOn]}>
                  <Text style={[styles.chipText, item.k === k && styles.chipTextOn]}>{t(KIND_LABEL[k])}</Text>
                </Pressable>
              ))}
            </View>
            {item.k === 'motion' ? (
              <Text style={styles.fieldHelp}>{t('Ob ein Bewegungsmelder bei „Abwesend“ Alarm auslöst, stellst du beim Alarm-Schild unter dem Zahnrad ein.')}</Text>
            ) : (
            <View style={styles.boolRow}>
              <View style={{flex: 1}}>
                <Text style={styles.boolText}>{t('Für Alarmanlage zählen')}</Text>
                <Text style={styles.fieldHelp}>{t('Löst bei scharfer Anlage Alarm aus und meldet „Fenster offen“. Gilt für alle in deinem Zuhause.')}</Text>
              </View>
              <Switch value={counted} onValueChange={onCount} trackColor={{true: colors.neonGreen, false: colors.line}} />
            </View>
            )}
          </>
        )}
        <Pressable onPress={onHide} style={({pressed}) => [styles.ghost, pressed && styles.pressed]}>
          <Text style={styles.ghostText}>{t('Nur bei mir ausblenden')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
