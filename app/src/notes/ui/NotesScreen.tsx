// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useRef, useState} from 'react';
import {View, Text, Pressable, ScrollView, StyleSheet, Animated, PanResponder} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors, isGlass, isGlas} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {askConfirm} from '../../components/ConfirmSheet';
import HeaderIconButton from '../../components/HeaderIconButton';
import {DARK_BUTTON} from '../../components/ChatListLayout';
import {ListCheckIcon, MoreIcon, PinIcon, GripIcon} from '../../components/icons';
import {AreaShell, AreaIntro, areaStyles} from './AreaShell';
import {progress, orderNotes} from '../model';
import type {Note} from '../model';
import {listTime} from '../../lib/time';
import {t} from '../../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'Notes'>;

// Notizen-Übersicht (0.24): gibt es nur einmal, egal aus welchem Bereich geöffnet.
// "+" = neue Notiz oder Liste · langes Drücken = Anheften / Reihenfolge / Bearbeiten / Teilen / Löschen (für alle)
// Anheften + Reihenfolge (0.95, Entwurf docs/entwuerfe/notizen-anheften.png) gelten nur auf diesem Handy (notebook.prefs).
export default function NotesScreen({navigation, route}: Props) {
  const {notebook, username, nameOf} = useAppState();
  const pinnedIds = notebook.prefs.notesPinned ?? [];
  const {pinned, rest} = orderNotes(notebook.notes, pinnedIds, notebook.prefs.notesOrder);
  const [sorting, setSorting] = useState<{pinned: string[]; rest: string[]} | null>(null);
  const isPinned = (n: Note) => pinnedIds.includes(n.id);

  // feste Reihenfolge = angeheftete zuerst, dann der Rest (so wie gerade angezeigt)
  const togglePin = (n: Note) => {
    const on = !isPinned(n);
    const order = [...pinned, ...rest].map(x => x.id).filter(id => id !== n.id);
    notebook.savePrefs({
      notesPinned: on ? [n.id, ...pinnedIds.filter(id => id !== n.id)] : pinnedIds.filter(id => id !== n.id),
      // angeheftet → ganz nach oben; gelöst → oben in „Weitere“
      notesOrder: on ? [n.id, ...order] : [...order.slice(0, pinned.length - 1), n.id, ...order.slice(pinned.length - 1)],
    });
  };
  const startSort = () => setSorting({pinned: pinned.map(n => n.id), rest: rest.map(n => n.id)});
  const finishSort = () => {
    if (sorting) {
      notebook.savePrefs({notesPinned: sorting.pinned, notesOrder: [...sorting.pinned, ...sorting.rest]});
    }
    setSorting(null);
  };

  const add = () =>
    askConfirm({
      title: t('Neu anlegen'),
      actions: [
        {label: t('Notiz'), onPress: () => openNew('text')},
        {label: t('Liste (z.B. Einkaufszettel)'), onPress: () => openNew('list')},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  const openNew = (kind: 'text' | 'list') => {
    const n = notebook.newNote(kind);
    notebook.saveNote(n);
    navigation.navigate('NoteEdit', {id: n.id});
  };

  const confirmDelete = (n: Note) =>
    askConfirm({
      title: t('Notiz löschen?'),
      text: n.shared.length ? t('Sie wird für alle gelöscht, mit denen du sie geteilt hast.') : t('Sie ist danach für immer weg.'),
      actions: [
        {label: n.shared.length ? t('Für alle löschen') : t('Löschen'), style: 'danger', onPress: () => notebook.deleteNote(n.id)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const menu = (n: Note) =>
    askConfirm({
      title: `„${n.title || t('Ohne Titel')}“`,
      actions: [
        {label: isPinned(n) ? t('Lösen') : t('Oben anheften'), onPress: () => togglePin(n)},
        ...(notebook.notes.length > 1 ? [{label: t('Reihenfolge ändern'), onPress: startSort}] : []),
        {label: 'Bearbeiten', onPress: () => navigation.navigate('NoteEdit', {id: n.id})},
        {label: t('Teilen …'), onPress: () => navigation.navigate('NoteEdit', {id: n.id, share: true})},
        {label: t('Löschen'), style: 'danger', onPress: () => confirmDelete(n)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const settings = () =>
    askConfirm({
      title: t('Notizen'),
      actions: [
        {label: t('Sicherung erstellen / einspielen'), onPress: () => navigation.navigate('Backup')},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const others = (n: Note) => n.shared.filter(s => s.toLowerCase() !== username.toLowerCase());

  const renderCard = (n: Note) => {
    const p = progress(n);
    const sh = others(n);
    const list = n.kind === 'list';
    // 0.76 (Entwurf listen-notizen.png, Variante B): Schild LISTE/NOTIZ, Listen türkis mit Fortschrittsbalken
    return (
      <Pressable
        key={n.id}
        style={({pressed}) => [areaStyles.card, list && styles.listCard, pressed && styles.pressed]}
        onPress={() => navigation.navigate('NoteEdit', {id: n.id})}
        onLongPress={() => menu(n)}>
        <Tag list={list} />
        {isPinned(n) ? (
          <View style={styles.pin}>
            <PinIcon size={20} />
          </View>
        ) : null}
        <Text style={[areaStyles.title, isPinned(n) && styles.titlePinned]} numberOfLines={1}>
          {n.title || t('Ohne Titel')}
        </Text>
        <Text style={[areaStyles.meta, list && styles.listMeta]} numberOfLines={1}>
          {list ? (p.total - p.done ? t('{n} offen', {n: p.total - p.done}) : p.total ? t('alles erledigt') : t('Leer')) : n.text.split('\n')[0] || t('Leer')}
        </Text>
        {list ? (
          <View style={styles.prog}>
            <View style={[styles.progFill, isGlas && styles.progFillGlas, {width: `${p.total ? Math.max(3, Math.round((p.done / p.total) * 100)) : 0}%`}]} />
          </View>
        ) : null}
        <Text style={styles.small} numberOfLines={1}>
          {sh.length ? t('geteilt mit {names}', {names: sh.map(nameOf).join(', ')}) : t('nur für mich')} · {listTime(n.updated)}
        </Text>
      </Pressable>
    );
  };

  return (
    <AreaShell
      label="NOTIZEN"
      tab={route.params?.tab ? 'notes' : undefined}
      onBack={() => navigation.goBack()}
      onAdd={sorting ? undefined : add}
      right={
        sorting ? (
          <Pressable style={({pressed}) => [styles.done, pressed && styles.pressed]} onPress={finishSort} accessibilityRole="button">
            <Text style={styles.doneText}>{t('Fertig')}</Text>
          </Pressable>
        ) : (
        <HeaderIconButton {...DARK_BUTTON} size={46} radius={16} accessibilityLabel={t('Einstellungen')} onPress={settings}>
          <MoreIcon size={22} color={colors.neonGreen} />
        </HeaderIconButton>
        )
      }>
      {sorting ? (
        <NoteSorter
          notes={notebook.notes}
          groups={sorting}
          onChange={setSorting}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          {!notebook.notes.length ? (
            <Text style={areaStyles.empty}>{route.params?.tab ? t('Noch keine Notizen. Tipp oben auf + für eine Notiz oder eine Liste.') : t('Noch keine Notizen. Tipp unten auf + für eine Notiz oder eine Liste.')}</Text>
          ) : null}
          {pinned.length ? <Text style={styles.sec}>{t('ANGEHEFTET')}</Text> : null}
          {pinned.map(renderCard)}
          {pinned.length && rest.length ? <Text style={styles.sec}>{t('WEITERE')}</Text> : null}
          {rest.map(renderCard)}
        </ScrollView>
      )}
      <AreaIntro visible={notebook.ready && !notebook.prefs.notesIntro} area="notes" onDone={() => notebook.savePrefs({notesIntro: true})} />
    </AreaShell>
  );
}

function Tag({list}: {list: boolean}) {
  return (
    <View style={[styles.tag, {backgroundColor: (list ? colors.listAccent : colors.neonGreen) + '22'}]}>
      {list ? <ListCheckIcon size={12} color={colors.listAccent} /> : null}
      <Text style={[styles.tagText, {color: list ? colors.listAccent : colors.neonGreen}]}>{list ? t('LISTE') : t('NOTIZ')}</Text>
    </View>
  );
}

// Reihenfolge ändern (0.95): Griff festhalten und ziehen. Angeheftete bleiben unter sich, der Rest auch.
const ROW = 78; // Höhe einer Karte im Sortier-Modus inkl. Abstand
function NoteSorter({notes, groups, onChange}: {notes: Note[]; groups: {pinned: string[]; rest: string[]}; onChange: (g: {pinned: string[]; rest: string[]}) => void}) {
  const [dragging, setDragging] = useState(false);
  const byId = new Map(notes.map(n => [n.id, n]));
  const set = (k: 'pinned' | 'rest') => (ids: string[]) => onChange({...groups, [k]: ids});
  return (
    <ScrollView contentContainerStyle={styles.list} scrollEnabled={!dragging}>
      <Text style={styles.hint}>{t('Halte den Griff fest und ziehe die Notiz an ihren Platz.')}</Text>
      {groups.pinned.length ? <Text style={styles.sec}>{t('ANGEHEFTET')}</Text> : null}
      <SortGroup ids={groups.pinned} byId={byId} onChange={set('pinned')} onDrag={setDragging} />
      {groups.pinned.length && groups.rest.length ? <Text style={styles.sec}>{t('WEITERE')}</Text> : null}
      <SortGroup ids={groups.rest} byId={byId} onChange={set('rest')} onDrag={setDragging} />
    </ScrollView>
  );
}

function SortGroup({ids, byId, onChange, onDrag}: {ids: string[]; byId: Map<string, Note>; onChange: (ids: string[]) => void; onDrag: (on: boolean) => void}) {
  const [active, setActive] = useState<{from: number; to: number} | null>(null);
  const dy = useRef(new Animated.Value(0)).current;
  const live = useRef({ids, onChange, onDrag, from: -1, to: -1});
  live.current.ids = ids;
  live.current.onChange = onChange;
  live.current.onDrag = onDrag;
  const responders = useRef(new Map<number, ReturnType<typeof PanResponder.create>>()).current;
  const responder = (index: number) => {
    let r = responders.get(index);
    if (!r) {
      const end = () => {
        const L = live.current;
        if (L.from >= 0 && L.to !== L.from) {
          const next = [...L.ids];
          const [moved] = next.splice(L.from, 1);
          next.splice(L.to, 0, moved);
          L.onChange(next);
        }
        L.from = L.to = -1;
        dy.setValue(0);
        setActive(null);
        L.onDrag(false);
      };
      r = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const L = live.current;
          L.from = L.to = index;
          setActive({from: index, to: index});
          L.onDrag(true);
        },
        onPanResponderMove: (_e, g) => {
          const L = live.current;
          dy.setValue(g.dy);
          const to = Math.max(0, Math.min(L.ids.length - 1, L.from + Math.round(g.dy / ROW)));
          if (to !== L.to) {
            L.to = to;
            setActive({from: L.from, to});
          }
        },
        onPanResponderRelease: end,
        onPanResponderTerminate: end,
      });
      responders.set(index, r);
    }
    return r;
  };
  return (
    <View>
      {ids.map((id, i) => {
        const n = byId.get(id);
        if (!n) {
          return null;
        }
        const list = n.kind === 'list';
        const isActive = active?.from === i;
        let shift = 0;
        if (active && !isActive) {
          if (active.from < i && i <= active.to) {
            shift = -ROW;
          } else if (active.to <= i && i < active.from) {
            shift = ROW;
          }
        }
        return (
          <Animated.View
            key={id}
            style={[
              areaStyles.card,
              styles.sortCard,
              list && styles.listCard,
              isActive ? [styles.lifted, {transform: [{translateY: dy}, {scale: 1.02}]}] : {transform: [{translateY: shift}]},
            ]}>
            <View style={styles.sortText}>
              <Tag list={list} />
              <Text style={areaStyles.title} numberOfLines={1}>
                {n.title || t('Ohne Titel')}
              </Text>
            </View>
            <View style={styles.grip} {...responder(i).panHandlers} accessibilityLabel={t('Verschieben')}>
              <GripIcon size={24} color={isActive ? colors.neonGreen : colors.textSecondary} />
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {paddingHorizontal: 16, paddingTop: 6, paddingBottom: 120},
  sec: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.6, marginTop: 8, marginBottom: 8, marginLeft: 4},
  hint: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginBottom: 6, marginLeft: 4},
  pin: {position: 'absolute', right: 12, top: 11},
  titlePinned: {paddingRight: 26},
  sortCard: {height: ROW - 10, flexDirection: 'row', alignItems: 'center', paddingVertical: 0},
  sortText: {flex: 1},
  lifted: {zIndex: 2, elevation: 6, borderColor: colors.neonGreen, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: {width: 0, height: 8}},
  grip: {paddingHorizontal: 10, paddingVertical: 18, marginRight: -6},
  done: {backgroundColor: colors.neonGreen, borderRadius: 14, paddingHorizontal: 16, height: 46, justifyContent: 'center'},
  doneText: {color: colors.onNeon, fontWeight: '800', fontSize: 15},
  listCard: isGlass ? {borderWidth: 1.5, borderColor: colors.textMuted} : {backgroundColor: '#13191B', borderColor: '#21363B'}, // Glas: Liste an kräftigerem Rand erkennbar
  tag: {flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, marginBottom: 7},
  tagText: {fontSize: 11, fontWeight: '800', letterSpacing: 1.2},
  listMeta: {color: colors.listAccent, fontWeight: '700'},
  prog: {height: 6, borderRadius: 3, backgroundColor: isGlass ? colors.line : '#24313A', marginTop: 8, overflow: 'hidden'},
  progFill: {height: '100%', borderRadius: 3, backgroundColor: colors.listAccent},
  progFillGlas: {backgroundColor: 'transparent', backgroundImage: 'linear-gradient(90deg, #6D6CF2 0%, #5CCBF2 70%, #E6F7FF 100%)'}, // Glas (14.12.)
  small: {color: colors.textMuted, fontSize: 12, marginTop: 6},
  pressed: {opacity: 0.8},
});
