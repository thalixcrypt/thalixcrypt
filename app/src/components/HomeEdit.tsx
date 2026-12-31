// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Namen, Räume und „neu verbinden“ (24.12., User: Entwurf docs/entwuerfe/namen-raeume.png „Passt“).
// Ändern darf nur der Verwalter; Name und Raum landen in Home Assistant und gelten damit für die ganze Familie.
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  TextInput,
  Dimensions,
} from 'react-native';
import { colors, isGlass } from '../theme/colors';
import { t } from '../lib/i18n';
import type { EditReq, EditView, DownItem } from '../home/haEdit';
import type { HaItem } from '../home/haModel';

const ORANGE = '#FF9F43';
function dur(ms: number) {
  const min = Math.max(1, Math.round(ms / 60e3));
  return min < 120
    ? t('{n} Min.', { n: min })
    : min < 2880
    ? t('{n} Std.', { n: Math.round(min / 60) })
    : t('{n} Tagen', { n: Math.round(min / 1440) });
}

// ---------- Senden mit Nachhol-Weg: fragen, solange offen; Änderungen erneut, bis der Stand sie zeigt (max. 3)
type Out = { r: EditReq; tries: number };
const shown = (v: EditView | null, items: HaItem[], r: EditReq) => {
  if (!v) {
    return false;
  }
  switch (r.a) {
    case 'name':
      return (
        items.some(i => i.id === r.id && i.n === r.n) &&
        (r.mute === undefined || v.mute.includes(r.id) === r.mute)
      );
    case 'room':
      return r.op === 'add'
        ? v.rooms.some(x => x.n === r.n)
        : r.op === 'ren'
        ? v.rooms.some(x => x.id === r.id && x.n === r.n)
        : !v.rooms.some(x => x.id === r.id);
    case 'order':
      return r.ids.every((id, n) => v.rooms[n]?.id === id);
    case 'mute':
      return r.ids.every(id => v.mute.includes(id) === r.on);
    case 'out':
      return (v.out ?? 'auto') === r.id;
    case 'fix':
      return v.fix?.id === r.id;
    default:
      return true;
  }
};
export function useEditSync(
  active: boolean,
  open: boolean,
  v: EditView | null,
  items: HaItem[],
  send: (r: EditReq) => void,
) {
  const out = useRef<Out[]>([]);
  const sendRef = useRef(send);
  sendRef.current = send;
  out.current = out.current.filter(o => !shown(v, items, o.r));
  useEffect(() => {
    if (active) {
      sendRef.current({ a: 'req' }); // beim Öffnen von Zuhause: Raum-Reihenfolge + Geräte ohne Antwort
    }
  }, [active]);
  useEffect(() => {
    if (!active || !open) {
      return;
    }
    const id = setInterval(() => {
      const o = out.current.find(x => x.tries < 3);
      if (o) {
        o.tries++;
        sendRef.current(o.r);
      } else {
        sendRef.current({ a: 'req' });
      }
    }, 3000);
    return () => clearInterval(id);
  }, [active, open]);
  return (r: EditReq) => {
    if (r.a !== 'req' && r.a !== 'fix') {
      out.current = [
        ...out.current.filter(o => JSON.stringify(o.r) !== JSON.stringify(r)),
        { r, tries: 0 },
      ];
    }
    sendRef.current(r);
  };
}

// Zeile oben im Fenster eines Geräts
export function EditRow({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [
        s.card,
        s.row,
        { marginTop: 12 },
        pressed && s.pressed,
      ]}
      onPress={onPress}
    >
      <Text style={s.pen}>✎</Text>
      <Text style={[s.name, { flex: 1 }]}>{t('Name & Raum')}</Text>
      <Text style={s.go}>›</Text>
    </Pressable>
  );
}

// ---------- Name & Raum ändern
export function NameSheet({
  item,
  v,
  bottom,
  onSave,
}: {
  item: HaItem;
  v: EditView | null;
  bottom: number;
  onSave: (r: EditReq) => void;
}) {
  const cur = v?.rooms.find(r => r.n === item.a)?.id;
  const [n, setN] = useState(item.n);
  const [area, setArea] = useState<string | undefined>(cur);
  const [newArea, setNewArea] = useState<string | null>(null);
  const [warn, setWarn] = useState(!v?.mute.includes(item.id));
  const ok = !!n.trim() && (newArea === null || !!newArea.trim());
  return (
    <View style={s.sheet}>
      <View style={s.grab} />
      <ScrollView
        style={s.flex0}
        contentContainerStyle={{ paddingBottom: bottom + 24 }}
        bounces={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.title}>{t('Name & Raum')}</Text>
        <Text style={s.sec}>{t('NAME')}</Text>
        <TextInput
          style={s.input}
          value={n}
          onChangeText={setN}
          maxLength={40}
          placeholder={item.n}
          placeholderTextColor={colors.textSecondary}
        />
        <Text style={s.sec}>{t('RAUM')}</Text>
        <View style={s.chips}>
          {(v?.rooms ?? []).map(r => {
            const on = newArea === null && area === r.id;
            return (
              <Pressable
                key={r.id}
                style={[s.chip, on && s.chipOn]}
                onPress={() => (setArea(r.id), setNewArea(null))}
              >
                <Text style={[s.chipText, on && s.chipTextOn]}>{r.n}</Text>
              </Pressable>
            );
          })}
          <Pressable
            style={[s.chip, s.chipDash, newArea !== null && s.chipOn]}
            onPress={() => setNewArea(newArea === null ? '' : null)}
          >
            <Text style={[s.chipText, newArea !== null && s.chipTextOn]}>
              {t('＋ Neuer Raum')}
            </Text>
          </Pressable>
        </View>
        {newArea !== null ? (
          <TextInput
            style={[s.input, { marginTop: 10 }]}
            value={newArea}
            onChangeText={setNewArea}
            maxLength={30}
            autoFocus
            placeholder={t('z. B. Gästezimmer')}
            placeholderTextColor={colors.textSecondary}
          />
        ) : null}
        <View style={[s.card, s.row, { marginTop: 18 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.name}>{t('Melden, wenn es nicht antwortet')}</Text>
            <Text style={s.sub}>
              {t('Aus z. B. für ein Radio, das nachts keinen Strom hat.')}
            </Text>
          </View>
          <Switch
            value={warn}
            onValueChange={setWarn}
            trackColor={{ true: colors.neonGreen, false: colors.line }}
          />
        </View>
        <Text style={s.tip}>
          {t(
            'Der Name ändert sich auch in Home Assistant, in Automationen und bei allen in der Familie.',
          )}
        </Text>
        <Pressable
          style={({ pressed }) => [
            s.save,
            !ok && s.dimmed,
            pressed && s.pressed,
          ]}
          disabled={!ok}
          onPress={() =>
            onSave({
              a: 'name',
              id: item.id,
              n: n.trim(),
              ...(newArea !== null
                ? { newArea: newArea.trim() }
                : area && area !== cur
                ? { area }
                : {}),
              ...(warn === v?.mute.includes(item.id) ? { mute: !warn } : {}),
            })
          }
        >
          <Text style={s.saveText}>{t('Speichern')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

// ---------- Räume verwalten
export function RoomsPage({
  v,
  items,
  onReq,
  onPick,
}: {
  v: EditView | null;
  items: HaItem[];
  onReq: (r: EditReq) => void;
  onPick: (i: HaItem) => void;
}) {
  const [ren, setRen] = useState<{ id: string; n: string } | null>(null);
  const [add, setAdd] = useState<string | null>(null);
  if (!v) {
    return <Text style={s.empty}>{t('Wird geladen …')}</Text>;
  }
  const move = (n: number, d: number) => {
    const ids = v.rooms.map(r => r.id);
    const j = n + d;
    if (j < 0 || j >= ids.length) {
      return;
    }
    [ids[n], ids[j]] = [ids[j], ids[n]];
    onReq({ a: 'order', ids });
  };
  return (
    <View>
      {v.err ? <Text style={s.err}>{t(v.err)}</Text> : null}
      {v.rooms.map((r, n) => (
        <View key={r.id} style={[s.card, s.row]}>
          <View style={s.arrows}>
            <Pressable
              hitSlop={6}
              onPress={() => move(n, -1)}
              disabled={!n}
              accessibilityLabel={t('nach oben')}
            >
              <Text style={[s.arrow, !n && s.dimmed]}>▲</Text>
            </Pressable>
            <Pressable
              hitSlop={6}
              onPress={() => move(n, 1)}
              disabled={n === v.rooms.length - 1}
              accessibilityLabel={t('nach unten')}
            >
              <Text style={[s.arrow, n === v.rooms.length - 1 && s.dimmed]}>
                ▼
              </Text>
            </Pressable>
          </View>
          {ren?.id === r.id ? (
            <TextInput
              style={[s.input, { flex: 1, paddingVertical: 8 }]}
              value={ren.n}
              onChangeText={x => setRen({ id: r.id, n: x })}
              autoFocus
              maxLength={30}
              returnKeyType="done"
              onSubmitEditing={() => (
                ren.n.trim() &&
                  ren.n.trim() !== r.n &&
                  onReq({ a: 'room', op: 'ren', id: r.id, n: ren.n.trim() }),
                setRen(null)
              )}
              onBlur={() => setRen(null)}
            />
          ) : (
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{r.n}</Text>
              <Text style={s.sub}>
                {r.c
                  ? r.c === 1
                    ? t('1 Gerät')
                    : t('{n} Geräte', { n: r.c })
                  : t('leer')}
              </Text>
            </View>
          )}
          {r.c ? (
            <Pressable
              hitSlop={8}
              onPress={() => setRen({ id: r.id, n: r.n })}
              accessibilityLabel={t('Umbenennen')}
            >
              <Text style={s.pen}>✎</Text>
            </Pressable>
          ) : (
            <>
              <Pressable
                hitSlop={8}
                onPress={() => setRen({ id: r.id, n: r.n })}
                accessibilityLabel={t('Umbenennen')}
              >
                <Text style={s.pen}>✎</Text>
              </Pressable>
              <Pressable
                hitSlop={8}
                onPress={() => onReq({ a: 'room', op: 'del', id: r.id })}
                accessibilityLabel={t('Raum löschen')}
              >
                <Text style={s.del}>🗑</Text>
              </Pressable>
            </>
          )}
        </View>
      ))}
      {v.noroom.length ? <Text style={s.sec}>{t('OHNE RAUM')}</Text> : null}
      {v.noroom.map(d => {
        const it = items.find(i => i.id === d.id);
        return (
          <Pressable
            key={d.id}
            style={({ pressed }) => [s.card, s.row, pressed && s.pressed]}
            onPress={() => it && onPick(it)}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{d.n}</Text>
              <Text style={s.sub}>{t('antippen → Raum wählen')}</Text>
            </View>
            <Text style={s.go}>›</Text>
          </Pressable>
        );
      })}
      {v.mute.length ? <Text style={s.sec}>{t('NICHT GEMELDET')}</Text> : null}
      {v.mute.map(id => (
        <View key={id} style={[s.card, s.row]}>
          <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>
            {items.find(i => i.id === id)?.n ??
              v.down.find(d => d.id === id)?.n ??
              id}
          </Text>
          <Pressable
            hitSlop={8}
            onPress={() => onReq({ a: 'mute', ids: [id], on: false })}
          >
            <Text style={s.addText}>{t('Wieder melden')}</Text>
          </Pressable>
        </View>
      ))}
      {add !== null ? (
        <TextInput
          style={[s.input, { marginTop: 10 }]}
          value={add}
          onChangeText={setAdd}
          autoFocus
          maxLength={30}
          returnKeyType="done"
          placeholder={t('z. B. Gästezimmer')}
          placeholderTextColor={colors.textSecondary}
          onSubmitEditing={() => (
            add.trim() && onReq({ a: 'room', op: 'add', n: add.trim() }),
            setAdd(null)
          )}
          onBlur={() => setAdd(null)}
        />
      ) : (
        <Pressable
          style={({ pressed }) => [
            s.add,
            { marginTop: 12 },
            pressed && s.pressed,
          ]}
          onPress={() => setAdd('')}
        >
          <Text style={s.addText}>{t('＋ Raum anlegen')}</Text>
        </Pressable>
      )}
      <Text style={s.hint}>
        {t(
          'Die Reihenfolge bestimmt, wie die Räume im Zuhause stehen – bei allen in der Familie.',
        )}
      </Text>
    </View>
  );
}

// ---------- Karte oben auf Zuhause: Geräte, die nicht antworten
export function DownCard({
  v,
  onFix,
  onLogin,
  onMute,
}: {
  v: EditView;
  onFix: (id: string) => void;
  onLogin: (d: DownItem) => void;
  onMute: (ids: string[]) => void;
}) {
  const list = v.down.filter(d => !v.mute.includes(d.id));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30e3);
    return () => clearInterval(id);
  }, []);
  if (!list.length && !(v.fix && now - v.fix.at < 60e3 && v.fix.st === 'ok')) {
    return null;
  }
  const fix = v.fix && now - v.fix.at < 90e3 ? v.fix : undefined;
  return (
    <View style={s.down}>
      {list.length ? (
        <>
          <Text style={s.downK}>
            {list.length === 1
              ? t('1 GERÄT ANTWORTET NICHT')
              : t('{n} GERÄTE ANTWORTEN NICHT', { n: list.length })}
          </Text>
          <Text style={s.downT}>{t('Seit über 30 Minuten keine Antwort')}</Text>
          <Text style={s.sub}>
            {t('Strom und WLAN prüfen – oder hier neu verbinden.')}
          </Text>
        </>
      ) : null}
      {list.map(d => {
        const busy = fix?.id === d.id && fix.st === 'busy';
        return (
          <View key={d.id} style={[s.downRow]}>
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>
                {d.n}
              </Text>
              <Text style={s.sub} numberOfLines={1}>
                {d.re
                  ? t('Passwort abgelehnt')
                  : t('seit {x}', { x: dur(now - d.since) })}
                {d.src ? ' · ' + d.src : ''}
              </Text>
              {fix?.id === d.id && fix.st === 'down' ? (
                <Text style={s.downErr}>
                  {t('Antwortet weiter nicht – ist das Gerät an?')}
                </Text>
              ) : null}
            </View>
            {d.re ? (
              <Pressable
                style={({ pressed }) => [s.btn, s.btnO, pressed && s.pressed]}
                onPress={() => onLogin(d)}
              >
                <Text style={[s.btnText, { color: ORANGE }]}>
                  {t('Neu anmelden')}
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [
                  s.btn,
                  (busy || !d.entry) && s.dimmed,
                  pressed && s.pressed,
                ]}
                disabled={busy || !d.entry}
                onPress={() => onFix(d.id)}
              >
                <Text style={s.btnText}>
                  {busy ? t('Verbinde …') : t('Neu verbinden')}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
      {fix?.st === 'ok' ? (
        <Text style={s.okText}>
          {t('✓ {n} antwortet wieder', {
            n: fix.n ?? v.down.find(d => d.id === fix.id)?.n ?? '',
          })}
        </Text>
      ) : null}
      {list.some(d => !d.re) ? (
        <Pressable
          hitSlop={8}
          style={s.muteLink}
          onPress={() => onMute(list.filter(d => !d.re).map(d => d.id))}
        >
          <Text style={s.muteText}>{t('Nicht mehr melden')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  empty: { color: colors.textSecondary, textAlign: 'center', marginTop: 30 },
  err: { color: '#ff8a7a', fontWeight: '700', marginBottom: 8 },
  sec: {
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginTop: 20,
    marginBottom: 9,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { color: colors.textPrimary, fontSize: 14.5, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: 12.5, marginTop: 3 },
  hint: {
    color: colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 17,
  },
  tip: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 14,
    lineHeight: 18,
  },
  dimmed: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  pen: { color: colors.textSecondary, fontSize: 17, paddingHorizontal: 4 },
  del: { fontSize: 16, paddingHorizontal: 4 },
  go: { color: colors.textSecondary, fontSize: 20 },
  arrows: { alignItems: 'center', gap: 4, marginRight: 2 },
  arrow: { color: colors.textSecondary, fontSize: 12 },
  add: {
    borderWidth: 1.5,
    borderColor: colors.accentText,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  addText: { color: colors.accentText, fontWeight: '800', fontSize: 14.5 },
  flex0: { flexGrow: 0 },
  sheet: {
    maxHeight: Dimensions.get('window').height * 0.88,
    backgroundColor: isGlass ? colors.sheet : colors.surfaceAlt,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    paddingHorizontal: 18,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  grab: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 19,
    fontWeight: '900',
    marginBottom: 2,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.textPrimary,
    fontSize: 16,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  chipDash: { borderStyle: 'dashed' },
  chipOn: { backgroundColor: colors.neonGreen, borderColor: colors.accentText },
  chipText: { color: colors.textPrimary, fontWeight: '700', fontSize: 14 },
  chipTextOn: { color: colors.onNeon },
  save: {
    backgroundColor: colors.neonGreen,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
  },
  saveText: { color: colors.onNeon, fontWeight: '900', fontSize: 16 },
  down: {
    borderWidth: 1.5,
    borderColor: ORANGE,
    backgroundColor: 'rgba(255,159,67,0.10)',
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
  },
  downK: {
    color: ORANGE,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  downT: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  downRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  downErr: { color: ORANGE, fontSize: 12.5, marginTop: 3 },
  btn: {
    borderWidth: 1.5,
    borderColor: colors.accentText,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 11,
  },
  btnO: { borderColor: ORANGE },
  btnText: { color: colors.accentText, fontWeight: '800', fontSize: 13.5 },
  okText: {
    color: colors.accentText,
    fontWeight: '800',
    fontSize: 14,
    marginTop: 12,
  },
  muteLink: { alignSelf: 'center', marginTop: 14 },
  muteText: { color: colors.textSecondary, fontSize: 13.5, fontWeight: '700' },
});
