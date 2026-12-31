// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, Pressable, ScrollView, StyleSheet, Modal, KeyboardAvoidingView, Platform, Keyboard} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {askConfirm} from '../../components/ConfirmSheet';
import HeaderIconButton from '../../components/HeaderIconButton';
import {DARK_BUTTON} from '../../components/ChatListLayout';
import {CheckIcon, ShareIcon, PlusIcon} from '../../components/icons';
import {AreaShell} from './AreaShell';
import {LIMITS, newId, merge3, trimDone, itemOrder} from '../model';
import type {Note, NoteItem} from '../model';
import {t} from '../../lib/i18n';
import {doneShut, setDoneShut} from '../../lib/uiPrefs';

type Props = NativeStackScreenProps<RootStackParamList, 'NoteEdit'>;

// Eine Notiz bearbeiten (0.24). Jede Änderung wird sofort gespeichert und – falls geteilt – Ende-zu-Ende an die
// anderen geschickt. Kommt von dort etwas, wird es zusammengeführt (notes/model.ts mergeNote) und hier angezeigt.
export default function NoteEditScreen({route, navigation}: Props) {
  const {notebook, messenger, username, nameOf} = useAppState();
  const insets = useSafeAreaInsets();
  const live = notebook.notes.find(n => n.id === route.params.id);
  const [title, setTitle] = useState(live?.title ?? '');
  const [text, setText] = useState(live?.text ?? '');
  const [newItem, setNewItem] = useState('');
  const [shareOpen, setShareOpen] = useState(!!route.params.share);
  const [picked, setPicked] = useState<string[]>([]);
  const [shut, setShut] = useState(() => doneShut(route.params.id)); // erledigte eingeklappt (24.12.)
  // Listen-Eintrag bearbeiten (User 08.11., Entwurf docs/entwuerfe/liste-bearbeiten.png): Tipp auf den Text → Eingabefeld
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const editRef = useRef<{id: string; text: string} | null>(null);
  const editing = useRef<'title' | 'text' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Änderungen von anderen übernehmen. Beim Text auch WÄHREND des Tippens (0.51): die fremde Änderung wird
  // zeilenweise in das eingefügt, was ich gerade schreibe – so sieht man live, was der andere tippt.
  const seenText = useRef(live?.text ?? '');
  const textNow = useRef(text);
  textNow.current = text;
  const pendingText = useRef<string | null>(null);
  const cursor = useRef(0); // Schreibposition im Text
  // Listen (User 21.10.: „nach mehreren Einträgen überlagert die Tastatur das Eingabefeld“): jeder neue Eintrag schiebt das
  // Feld eine Zeile tiefer – die Liste rollt jetzt mit, damit das Feld immer über der Tastatur bleibt.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const viewH = useRef(0);
  const kbH = useRef(0); // nur iPhone: dort bleibt die Liste gleich hoch, die Tastatur liegt darüber
  const addBox = useRef({y: 0, h: 0});
  const addFocused = useRef(false);
  // Android meldet die Eingabetaste im mehrzeiligen Feld doppelt → gleichen Eintrag nicht zweimal innerhalb 1 s
  const lastAdd = useRef({t: '', at: 0});
  const keepAddVisible = () => {
    if (!addFocused.current || !viewH.current) {
      return;
    }
    const bottom = addBox.current.y + addBox.current.h + 24; // etwas Luft unter dem Feld
    const visible = viewH.current - kbH.current;
    if (bottom > scrollY.current + visible) {
      scrollRef.current?.scrollTo({y: bottom - visible, animated: true});
    }
  };
  useEffect(() => {
    if (Platform.OS !== 'ios') {
      return; // Android: Fenster wird mit der Tastatur kleiner (adjustResize)
    }
    const show = Keyboard.addListener('keyboardDidShow', e => {
      kbH.current = e.endCoordinates.height;
      keepAddVisible();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => (kbH.current = 0));
    return () => {
      show.remove();
      hide.remove();
    };
  });
  const [sel, setSel] = useState<{start: number; end: number} | undefined>(undefined);
  useEffect(() => {
    if (live && editing.current !== 'title') {
      setTitle(live.title);
    }
    if (live && live.text !== seenText.current) {
      if (editing.current === 'text' && textNow.current !== seenText.current) {
        const mine = textNow.current;
        const merged = merge3(seenText.current, mine, live.text, true);
        setText(merged);
        // Cursor mitnehmen: kam vor der Schreibposition etwas dazu, rückt sie entsprechend nach hinten
        const after = mine.slice(cursor.current);
        if (merged.endsWith(after)) {
          const pos = merged.length - after.length;
          cursor.current = pos;
          setSel({start: pos, end: pos});
          setTimeout(() => setSel(undefined), 50);
        }
        if (pendingText.current !== null) {
          saveTyping({text: merged, tText: Date.now()}); // noch nicht verschickte eigene Änderung mit der fremden zusammen
        }
      } else {
        setText(live.text);
      }
      seenText.current = live.text;
    }
  }, [live?.title, live?.text]); // eslint-disable-line react-hooks/exhaustive-deps

  // Notiz wurde (von jemand anderem) gelöscht → zurück
  useEffect(() => {
    if (!live && notebook.ready) {
      navigation.goBack();
    }
  }, [live, notebook.ready, navigation]);

  if (!live) {
    return null;
  }

  const id = live.id;
  // Tippen: kurz sammeln, dann speichern/verschicken (spart Nachrichten)
  function saveTyping(upd: Partial<Note>) {
    if (timer.current) {
      clearTimeout(timer.current);
    }
    if (upd.text !== undefined) {
      pendingText.current = upd.text;
    }
    timer.current = setTimeout(() => {
      if (upd.text !== undefined) {
        pendingText.current = null;
        seenText.current = upd.text; // mein eigener Stand ist jetzt der zuletzt gesehene
      }
      notebook.updateNote(route.params.id, () => upd);
    }, 400);
  }

  const items = live.items.filter(i => !i.del);
  // Reihenfolge (User 23.10.): neue Einträge immer oben; erledigte darunter – zuletzt abgehakt oben, der älteste ganz unten
  // (ab 20 erledigten fällt der älteste weg, trimDone). u = Zeitpunkt der letzten Änderung (Anlegen bzw. Abhaken).
  // Nur den Text ändern lässt den Eintrag an seiner Stelle (itemOrder), Abhaken/Zurückholen setzt ihn wie bisher nach oben.
  const open = items.filter(i => !i.done).sort((a, b) => itemOrder(b) - itemOrder(a));
  const done = items.filter(i => i.done).sort((a, b) => itemOrder(b) - itemOrder(a));
  const setItem = (itemId: string, upd: Partial<NoteItem>) =>
    notebook.updateNote(id, cur => {
      const now = Date.now();
      const items = cur.items.map(i => {
        if (i.id !== itemId) {
          return i;
        }
        const {o, ...rest} = {...i, ...upd, u: now};
        return upd.text !== undefined ? {...rest, o: o || i.u} : rest; // abhaken → o weg, Eintrag wandert wie bisher
      });
      return {items: upd.done ? trimDone(items, now) : items}; // max. 20 erledigte (21.10.)
    });
  const addItem = () => {
    const t = newItem.replace(/\s*\n\s*/g, ' ').trim();
    if (!t || items.length >= LIMITS.items || (lastAdd.current.t === t && Date.now() - lastAdd.current.at < 1000)) {
      return;
    }
    lastAdd.current = {t, at: Date.now()};
    notebook.updateNote(id, cur => ({items: [...cur.items, {id: newId(), text: t.slice(0, LIMITS.itemText), done: false, u: Date.now()}]}));
    setNewItem('');
  };
  const startEdit = (i: NoteItem) => {
    finishEdit();
    editRef.current = {id: i.id, text: i.text};
    setEditId(i.id);
    setEditText(i.text);
  };
  // Fertig (Tastatur zu, Eingabetaste, anderer Eintrag): geänderten Text speichern; leer = alten Text behalten
  function finishEdit() {
    const e = editRef.current;
    editRef.current = null;
    setEditId(null);
    if (!e) {
      return;
    }
    const v = editText.replace(/\s*\n\s*/g, ' ').trim().slice(0, LIMITS.itemText);
    const cur = live?.items.find(i => i.id === e.id);
    if (v && cur && !cur.del && v !== cur.text) {
      setItem(e.id, {text: v});
    }
  }
  const removeItem = (i: NoteItem) =>
    askConfirm({
      title: `„${i.text}“`,
      actions: [
        {label: t('Eintrag löschen'), style: 'danger', onPress: () => setItem(i.id, {del: true})},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });

  const me = username.toLowerCase();
  const sharedWith = live.shared.filter(s => s.toLowerCase() !== me);
  const candidates = messenger.contacts
    .map(c => c.partner as string)
    .filter(p => !sharedWith.some(s => s.toLowerCase() === p.toLowerCase()));

  // Abhaken nur noch über das Kästchen; Tipp auf den Text = bearbeiten, lange drücken = löschen
  const renderItem = (i: NoteItem) => (
    <View key={i.id}>
      <View style={styles.item}>
        <Pressable
          hitSlop={{top: 10, bottom: 10, left: 12, right: 10}}
          onPress={() => setItem(i.id, {done: !i.done})}
          accessibilityRole="checkbox"
          accessibilityState={{checked: i.done}}>
          <View style={[styles.box, i.done && styles.boxDone]}>{i.done && <CheckIcon size={13} color={colors.onNeon} />}</View>
        </Pressable>
        {editId === i.id ? (
          <TextInput
            style={styles.editInput}
            value={editText}
            onChangeText={setEditText}
            autoFocus
            multiline
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            maxLength={LIMITS.itemText}
            onBlur={finishEdit}
          />
        ) : (
          <Pressable style={styles.itemTextBox} onPress={() => startEdit(i)} onLongPress={() => removeItem(i)}>
            <Text style={[styles.itemText, i.done && styles.itemDone]}>{i.text}</Text>
          </Pressable>
        )}
      </View>
      {editId === i.id && (
        <View style={styles.editRow}>
          <Pressable
            style={styles.chip}
            hitSlop={6}
            onPress={() => {
              editRef.current = null; // nicht mehr speichern, Eintrag ist weg
              setEditId(null);
              setItem(i.id, {del: true});
            }}>
            <Text style={styles.chipDanger}>{t('Löschen')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );

  return (
    <AreaShell
      label="NOTIZEN"
      onBack={() => navigation.goBack()}
      right={
        <HeaderIconButton {...DARK_BUTTON} size={46} radius={16} accessibilityLabel={t('Teilen')} onPress={() => setShareOpen(true)}>
          <ShareIcon size={22} color={colors.neonGreen} />
        </HeaderIconButton>
      }>
      <KeyboardAvoidingView style={styles.flex} behavior={undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 40}]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          scrollEventThrottle={32}
          onScroll={e => (scrollY.current = e.nativeEvent.contentOffset.y)}
          onLayout={e => {
            viewH.current = e.nativeEvent.layout.height;
            keepAddVisible();
          }}>
          <TextInput
            style={styles.title}
            value={title}
            placeholder={live.kind === 'list' ? t('Titel, z.B. Einkauf Samstag') : t('Titel')}
            placeholderTextColor={colors.textMuted}
            maxLength={LIMITS.title}
            onFocus={() => (editing.current = 'title')}
            onBlur={() => (editing.current = null)}
            onChangeText={v => {
              setTitle(v);
              saveTyping({title: v, tTitle: Date.now()});
            }}
          />
          {sharedWith.length > 0 && <Text style={[styles.shared, live.kind === 'list' && {color: colors.listAccent}]}>{t('Geteilt mit {names} · Änderungen kommen sofort an', {names: sharedWith.map(nameOf).join(', ')})}</Text>}

          {live.kind === 'text' ? (
            <TextInput
              style={styles.text}
              value={text}
              multiline
              placeholder={t('Schreib los …')}
              placeholderTextColor={colors.textMuted}
              maxLength={LIMITS.text}
              onFocus={() => (editing.current = 'text')}
              onBlur={() => (editing.current = null)}
              selection={sel}
              onSelectionChange={e => (cursor.current = e.nativeEvent.selection.end)}
              onChangeText={v => {
                setText(v);
                saveTyping({text: v, tText: Date.now()});
              }}
            />
          ) : (
            <>
              <View
                style={styles.addRow}
                onLayout={e => {
                  addBox.current = {y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height};
                  keepAddVisible();
                }}>
                <TextInput
                  style={styles.addInput}
                  onFocus={() => {
                    addFocused.current = true;
                    setTimeout(keepAddVisible, 350);
                  }}
                  onBlur={() => (addFocused.current = false)}
                  value={newItem}
                  onChangeText={setNewItem}
                  placeholder={t('Eintrag hinzufügen …')}
                  placeholderTextColor={colors.textMuted}
                  onSubmitEditing={addItem}
                  multiline // lange Einträge brechen um statt nach rechts wegzulaufen (User 23.10.)
                  submitBehavior="submit" // Eingabetaste = Eintrag hinzufügen, keine neue Zeile
                  returnKeyType="done"
                  maxLength={LIMITS.itemText}
                />
                <Pressable onPress={addItem} hitSlop={10} accessibilityLabel={t('Eintrag hinzufügen')}>
                  <PlusIcon size={24} color={colors.listAccent} />
                </Pressable>
              </View>
              {open.map(renderItem)}
              {done.length > 0 && (
                // Erledigte ein-/ausklappen (24.12., User)
                <Pressable
                  style={({pressed}) => [styles.doneHead, pressed && {opacity: 0.6}]}
                  onPress={() => {
                    setDoneShut(route.params.id, !shut);
                    setShut(!shut);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{expanded: !shut}}>
                  <Text style={[styles.section, styles.doneHeadText]}>
                    {t('ERLEDIGT')} · {done.length}
                  </Text>
                  <Text style={styles.doneToggle}>{shut ? t('Anzeigen') + '  ▾' : t('Einklappen') + '  ▴'}</Text>
                </Pressable>
              )}
              {!shut && done.map(renderItem)}
              <Text style={styles.hint}>{t('Kästchen antippen = abhaken · Text antippen = bearbeiten')}</Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Teilen mit Kontakten */}
      <Modal visible={shareOpen} transparent animationType="slide" onRequestClose={() => setShareOpen(false)}>
        <Pressable style={styles.dim} onPress={() => setShareOpen(false)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 20}]}>
          <Text style={styles.sheetTitle}>{t('Notiz teilen')}</Text>
          <Text style={styles.sheetText}>{t('Ihr bearbeitet sie gemeinsam – jede Änderung kommt sofort beim anderen an, Ende-zu-Ende verschlüsselt. Löschen löscht sie für alle.')}</Text>
          {sharedWith.length > 0 && <Text style={styles.sheetMeta}>{t('Schon geteilt mit: {names}', {names: sharedWith.map(nameOf).join(', ')})}</Text>}
          <ScrollView style={styles.pickList}>
            {candidates.length === 0 && <Text style={styles.sheetMeta}>{t('Keine weiteren Kontakte.')}</Text>}
            {candidates.map(p => {
              const on = picked.includes(p);
              return (
                <Pressable key={p} style={styles.pickRow} onPress={() => setPicked(l => (on ? l.filter(x => x !== p) : [...l, p]))}>
                  <Text style={styles.pickName}>{nameOf(p)}</Text>
                  <View style={[styles.box, on && styles.boxDone]}>{on && <CheckIcon size={13} color={colors.onNeon} />}</View>
                </Pressable>
              );
            })}
          </ScrollView>
          <Pressable
            style={[styles.primary, !picked.length && styles.disabled]}
            disabled={!picked.length}
            onPress={() => {
              notebook.shareNote(id, picked);
              setPicked([]);
              setShareOpen(false);
            }}>
            <Text style={styles.primaryText}>{t('Teilen')}</Text>
          </Pressable>
        </View>
      </Modal>
    </AreaShell>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  content: {paddingHorizontal: 18, paddingTop: 4},
  title: {color: colors.textPrimary, fontSize: 22, fontWeight: '800', paddingVertical: 8},
  shared: {color: colors.neonGreen, fontSize: 12.5, marginBottom: 10},
  text: {color: colors.textPrimary, fontSize: 16, lineHeight: 24, minHeight: 300, textAlignVertical: 'top'},
  item: {flexDirection: 'row', alignItems: 'center', paddingVertical: 9},
  box: {width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  boxDone: {backgroundColor: colors.listAccent, borderColor: colors.listAccent}, // Listen türkis (0.76)
  itemTextBox: {flex: 1, marginLeft: 12, paddingVertical: 2},
  itemText: {color: colors.textPrimary, fontSize: 16},
  editInput: {
    flex: 1,
    marginLeft: 12,
    color: colors.textPrimary,
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.listAccent,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 7 : 4,
    textAlignVertical: 'center',
  },
  editRow: {flexDirection: 'row', marginLeft: 34, marginBottom: 6},
  chip: {borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 6},
  chipDanger: {color: colors.dangerBright, fontSize: 14, fontWeight: '600'},
  itemDone: {color: colors.textMuted, textDecorationLine: 'line-through'},
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.listAccent + '55',
    borderRadius: 14,
    paddingHorizontal: 12,
    marginVertical: 10,
  },
  addInput: {flex: 1, color: colors.textPrimary, fontSize: 15, paddingVertical: 10, maxHeight: 120, textAlignVertical: 'center'},
  doneHead: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 2, paddingVertical: 4},
  doneHeadText: {marginTop: 0, marginBottom: 0},
  doneToggle: {color: colors.listAccent, fontSize: 13, fontWeight: '700'},
  section: {color: colors.textSecondary, fontSize: 12, fontWeight: '700', letterSpacing: 1, marginTop: 14, marginBottom: 2},
  hint: {color: colors.textMuted, fontSize: 12, marginTop: 18},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.6)'},
  sheet: {backgroundColor: colors.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 22, paddingTop: 22, maxHeight: '75%'},
  sheetTitle: {color: colors.textPrimary, fontSize: 20, fontWeight: '900'},
  sheetText: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 6},
  sheetMeta: {color: colors.textMuted, fontSize: 13, marginTop: 10},
  pickList: {marginTop: 8},
  pickRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderTopWidth: 1, borderTopColor: colors.line},
  pickName: {color: colors.textPrimary, fontSize: 16, fontWeight: '600'},
  primary: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 14},
  primaryText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  disabled: {opacity: 0.4},
});
