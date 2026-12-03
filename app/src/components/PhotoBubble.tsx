// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import LinkText from './LinkText';
import {View, Text, Image, Pressable, StyleSheet, Modal, ActivityIndicator, TextInput, KeyboardAvoidingView, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {isMono, colors, monoFont} from '../theme/colors';
import type {Chat, Message} from '../data/mockData';
import Avatar from './Avatar';
import {photoUri, saveToGallery} from '../lib/photo';
import ZoomImage from './ZoomImage';
import {t} from '../lib/i18n';

// Foto im Chat (0.30): wird erst beim Anzeigen entschlüsselt (nur im Arbeitsspeicher).
const MAX_W = 240;
const MAX_H = 320;

export function PhotoBubble({
  item,
  status,
  onOpen,
  onLongPress,
  copyLinks = true,
  selected,
  onSelect,
}: {
  item: Message;
  status: React.ReactNode; // Uhrzeit + Häkchen
  onOpen: (uri: string) => void;
  onLongPress: () => void;
  copyLinks?: boolean; // Links in der Bildunterschrift per langem Drücken kopieren
  selected?: boolean; // Mehrfach-Auswahl (01.11.): undefined = keine Auswahl aktiv, sonst Haken an/aus; Tipp wählt statt zu öffnen
  onSelect?: () => void;
}) {
  const selecting = selected !== undefined;
  const p = item.photo;
  const ready = !!p && (item.fromMe || p.ok);
  const [uri, setUri] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    let alive = true;
    if (ready && p) {
      photoUri(item.id, p.k).then(u => {
        if (alive) {
          setUri(u);
          setBroken(!u);
        }
      });
    }
    return () => {
      alive = false;
    };
  }, [ready, item.id, p]);

  const w = p ? p.w : 4;
  const h = p ? p.h : 3;
  const scale = Math.min(MAX_W / w, MAX_H / h);
  const size = {width: Math.round(w * scale), height: Math.round(h * scale)};

  const extra = !!p?.c || !!item.fwd; // Bildunterschrift / „Weitergeleitet“ (0.32)
  return (
    <Pressable
      style={[styles.wrap, {width: size.width}, item.fromMe && styles.mine, selected && styles.selected]}
      onPress={() => (selecting ? onSelect?.() : uri && onOpen(uri))}
      delayLongPress={350}
      onLongPress={selecting ? onSelect : onLongPress}>
      {item.fwd ? <Text style={styles.fwd}>{t('↪ Weitergeleitet')}</Text> : null}
      <View style={[styles.box, size, extra && styles.boxInner]}>
        {uri ? (
          <Image source={{uri}} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : p?.failed || broken ? (
          <Text style={styles.note}>{t('Foto nicht mehr verfügbar')}</Text>
        ) : (
          <ActivityIndicator color={colors.textMuted} />
        )}
        {!p?.c ? <View style={styles.meta}>{status}</View> : null}
        {selecting ? (
          <View style={[styles.check, selected && styles.checkOn]}>{selected ? <Text style={styles.checkMark}>✓</Text> : null}</View>
        ) : null}
      </View>
      {p?.c ? (
        <View style={styles.captionRow}>
          <LinkText style={styles.caption} text={p.c} copy={copyLinks} />
          <View style={styles.captionMeta}>{status}</View>
        </View>
      ) : null}
    </Pressable>
  );
}

// Vorschau vor dem Senden mit optionaler Bildunterschrift (0.32). 11.11. (Entwurf docs/entwuerfe/fotos-mehrere-chats.png):
// mehrere Fotos → oben groß das gewählte, darunter alle klein; „Auch senden an …“ wählt weitere Chats/Gruppen aus
// demselben Bereich (targets, ohne den aktuellen Chat). Auswahl als Ebene im selben Fenster, kein zweites Modal.
// openTargets (13.11.): im Geheimen Bereich darunter die offenen Chats in Grün.
export type SendPhoto = {data: string; w: number; h: number};
export function PhotoSendSheet({
  photos,
  accent,
  targets,
  openTargets = [],
  onCancel,
  onSend,
}: {
  photos: SendPhoto[] | null;
  accent: string;
  targets: Chat[];
  openTargets?: Chat[];
  onCancel: () => void;
  onSend: (caption: string, also: string[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [at, setAt] = useState(0);
  const [also, setAlso] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (photos) {
      setCaption('');
      setAt(0);
      setAlso([]);
      setPicking(false);
    }
  }, [photos]);
  const cur = photos?.[Math.min(at, photos.length - 1)];
  const sorted = [...targets.filter(c => c.groupId), ...targets.filter(c => !c.groupId)];
  const sortedOpen = [...openTargets.filter(c => c.groupId), ...openTargets.filter(c => !c.groupId)];
  const chosen = [...sorted, ...sortedOpen].filter(c => also.includes(c.id));
  const btnColor = isMono ? '#F2F2EE' : accent;
  const toggle = (id: string) => setAlso(a => (a.includes(id) ? a.filter(x => x !== id) : [...a, id]));
  return (
    <Modal visible={!!photos} transparent={false} animationType="slide" onRequestClose={() => (picking ? setPicking(false) : onCancel())}>
      <KeyboardAvoidingView style={styles.viewer} behavior="height">
        <View style={[styles.bar, {paddingTop: insets.top + 10}]}>
          <Pressable onPress={onCancel} hitSlop={12} style={styles.barButton} accessibilityLabel={t('Abbrechen')}>
            <Text style={styles.barText}>✕</Text>
          </Pressable>
          <Text style={[styles.sendHint, styles.sendHintFit]} numberOfLines={2}>
            {photos && photos.length > 1 ? t('{n} Fotos', {n: photos.length}) + ' · ' : ''}
            {t('Verkleinert · ohne Aufnahmeort')}
          </Text>
        </View>
        <View style={styles.previewArea}>
          {cur ? <Image source={{uri: 'data:image/jpeg;base64,' + cur.data}} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
        </View>
        {photos && photos.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {photos.map((p, i) => (
              <Pressable key={i} onPress={() => setAt(i)} style={[styles.stripThumb, i === at && {borderColor: accent}]}>
                <Image source={{uri: 'data:image/jpeg;base64,' + p.data}} style={StyleSheet.absoluteFill} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {targets.length || openTargets.length ? (
          <Pressable onPress={() => setPicking(true)} style={[styles.also, {borderColor: accent + '66'}]}>
            <Text style={[styles.alsoLabel, {color: accent}]}>{chosen.length ? t('Auch an:') : t('Auch senden an …')}</Text>
            {chosen.map(c => (
              <Pressable
                key={c.id}
                onPress={() => toggle(c.id)}
                hitSlop={4}
                style={[styles.chip, openTargets.includes(c) && {borderWidth: 1, borderColor: colors.neonGreen}]}>
                <Text style={styles.chipText} numberOfLines={1}>
                  {c.username}
                </Text>
                <Text style={styles.chipX}>✕</Text>
              </Pressable>
            ))}
            <Text style={[styles.alsoPlus, {color: accent}]}>+</Text>
          </Pressable>
        ) : null}
        <View style={[styles.sendRow, {paddingBottom: insets.bottom + 12}]}>
          <View style={styles.captionBox}>
            <TextInput
              style={styles.captionInput}
              placeholder={t('Bildunterschrift (optional)')}
              placeholderTextColor={colors.textMuted}
              value={caption}
              onChangeText={setCaption}
              multiline
              maxLength={2000}
            />
          </View>
          <Pressable
            onPress={() => onSend(caption, also)}
            style={({pressed}) => [styles.sendButton, {backgroundColor: btnColor}, pressed && {opacity: 0.85}]}
            accessibilityLabel={t('Foto senden')}>
            <Text style={[styles.sendText, isMono && {color: '#0B0D0A'}]}>{also.length ? t('An {n} senden', {n: also.length + 1}) : t('Senden')}</Text>
          </Pressable>
        </View>
        {picking ? (
          <View style={[styles.pick, {paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14}]}>
            <Text style={styles.pickTitle}>{t('Auch senden an')}</Text>
            <Text style={styles.pickText}>
              {sortedOpen.length
                ? t('Geheime und offene Chats. Jeder bekommt die Fotos einzeln in seinem eigenen Bereich, Ende-zu-Ende verschlüsselt.')
                : t('Gruppen und Chats aus diesem Bereich. Jeder bekommt die Fotos einzeln, Ende-zu-Ende verschlüsselt.')}
            </Text>
            <ScrollView style={styles.pickList}>
              {[...sorted, ...sortedOpen].map((c, i) => {
                const on = also.includes(c.id);
                const open = i >= sorted.length;
                const acc = open ? colors.neonGreen : accent;
                return (
                  <React.Fragment key={c.id}>
                    {open && i === sorted.length ? <Text style={styles.pickSection}>{t('OFFENE CHATS')}</Text> : null}
                    <Pressable onPress={() => toggle(c.id)} style={({pressed}) => [styles.pickRow, pressed && {opacity: 0.75}]}>
                      <Avatar chat={c} size={40} radius={12} />
                      <View style={styles.pickName}>
                        <Text style={[styles.pickNameText, c.nameColor ? {color: c.nameColor} : null]} numberOfLines={1}>
                          {c.username}
                        </Text>
                        {c.groupId ? <Text style={styles.pickSub}>{t('Gruppe · {n}', {n: c.members?.length ?? 0})}</Text> : null}
                      </View>
                      <View style={[styles.pickBox, on && {backgroundColor: acc, borderColor: acc}]}>
                        {on ? <Text style={styles.pickTick}>✓</Text> : null}
                      </View>
                    </Pressable>
                  </React.Fragment>
                );
              })}
            </ScrollView>
            <Pressable onPress={() => setPicking(false)} style={({pressed}) => [styles.pickDone, {backgroundColor: btnColor}, pressed && {opacity: 0.85}]}>
              <Text style={[styles.sendText, isMono && {color: '#0B0D0A'}]}>{also.length ? t('Fertig ({n})', {n: also.length}) : t('Fertig')}</Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

// Fotos groß ansehen. 07.11. (User): mehrere Fotos hintereinander (bis zur nächsten Textnachricht) – seitlich wischen
// = nächstes/voriges. Entschlüsselt wird nur das gezeigte Foto und seine Nachbarn (Arbeitsspeicher).
export type ViewerPhoto = {id: string; k: string};
export function PhotoViewer({
  photos,
  start,
  canSave,
  onClose,
  onSaved,
}: {
  photos: ViewerPhoto[] | null;
  start: number;
  canSave: boolean;
  onClose: () => void;
  onSaved: (ok: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(start);
  const [uris, setUris] = useState<Record<string, string | null>>({});
  useEffect(() => {
    setAt(start);
    setUris({});
  }, [photos, start]);
  const cur = photos?.[at];
  useEffect(() => {
    if (!photos) {
      return;
    }
    let alive = true;
    const near = [at, at + 1, at - 1].map(i => photos[i]).filter(Boolean);
    near.forEach(ph => {
      if (uris[ph.id] === undefined) {
        photoUri(ph.id, ph.k).then(u => alive && setUris(o => ({...o, [ph.id]: u})));
      }
    });
    // nur Nachbarn behalten
    setUris(o => {
      const keep: Record<string, string | null> = {};
      near.forEach(ph => ph.id in o && (keep[ph.id] = o[ph.id]));
      return Object.keys(keep).length === Object.keys(o).length ? o : keep;
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, at]);
  const uri = cur ? uris[cur.id] : null;
  const save = async () => {
    if (!uri || busy) {
      return;
    }
    setBusy(true);
    const ok = await saveToGallery(uri.slice(uri.indexOf(',') + 1));
    setBusy(false);
    onSaved(ok);
  };
  const swipe = (dir: 1 | -1) => {
    if (!photos || !photos[at + dir]) {
      return false;
    }
    setAt(at + dir);
    return true;
  };
  const many = !!photos && photos.length > 1;
  return (
    <Modal visible={!!photos} transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        {uri && cur ? (
          <ZoomImage key={cur.id} uri={uri} onSwipe={many ? swipe : undefined} />
        ) : cur && uris[cur.id] === null ? (
          <Text style={[styles.note, styles.viewerNote]}>{t('Foto nicht mehr verfügbar')}</Text>
        ) : (
          <ActivityIndicator style={styles.viewerNote} color="#888" />
        )}
        <View style={[styles.bar, {paddingTop: insets.top + 10}]}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.barButton} accessibilityLabel={t('Schließen')}>
            <Text style={styles.barText}>✕</Text>
          </Pressable>
          {many ? <Text style={styles.count}>{`${at + 1} / ${photos!.length}`}</Text> : null}
          {canSave ? (
            <Pressable onPress={save} hitSlop={8} style={[styles.barButton, styles.saveButton]} accessibilityLabel={t('In Galerie speichern')}>
              <Text style={styles.saveText}>{busy ? t('Speichert …') : t('Speichern')}</Text>
            </Pressable>
          ) : (
            <Text style={styles.secretNote}>{t('Geheimes Foto · bleibt in thalixcrypt')}</Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  selected: {borderWidth: 3, borderColor: colors.neonGreen},
  check: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  checkMark: {color: colors.onNeon, fontSize: 16, fontWeight: '900', lineHeight: 19},
  wrap: {alignSelf: 'flex-start', borderRadius: 18, overflow: 'hidden', backgroundColor: colors.card, marginBottom: 10},
  mine: {alignSelf: 'flex-end'},
  box: {alignItems: 'center', justifyContent: 'center', overflow: 'hidden'},
  boxInner: {},
  fwd: {color: colors.textMuted, fontSize: 12, fontStyle: 'italic', paddingHorizontal: 12, paddingTop: 7, paddingBottom: 5},
  captionRow: {paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8},
  caption: {color: colors.textPrimary, fontSize: 15.5, lineHeight: 21},
  captionMeta: {flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', marginTop: 2},
  previewArea: {flex: 1, marginVertical: 12},
  strip: {paddingHorizontal: 12, gap: 6, paddingBottom: 4},
  stripThumb: {width: 54, height: 54, borderRadius: 10, overflow: 'hidden', borderWidth: 3, borderColor: 'transparent', backgroundColor: '#222'},
  also: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginHorizontal: 12, marginTop: 8, marginBottom: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10},
  alsoLabel: {fontSize: 14, fontWeight: '700', marginRight: 'auto'},
  alsoPlus: {fontSize: 22, lineHeight: 24, fontWeight: '600'},
  chip: {flexDirection: 'row', alignItems: 'center', maxWidth: 170, backgroundColor: '#20231c', borderWidth: 1, borderColor: '#3a3f30', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5},
  chipText: {color: '#EEE', fontSize: 13.5, flexShrink: 1},
  chipX: {color: '#888', fontSize: 12, marginLeft: 6},
  pick: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background, paddingHorizontal: 18},
  pickTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  pickText: {color: colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 4, marginBottom: 10},
  pickSection: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 14, marginBottom: 8},
  pickList: {flex: 1},
  pickRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border},
  pickName: {flex: 1, marginLeft: 12},
  pickNameText: {color: colors.textPrimary, fontSize: 16, fontWeight: '600'},
  pickSub: {color: colors.textMuted, fontSize: 12, marginTop: 1},
  pickBox: {width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  pickTick: {color: colors.onNeon, fontSize: 14, fontWeight: '900'},
  pickDone: {height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 10},
  sendHint: {color: colors.textSecondary, fontSize: 12.5, fontFamily: monoFont},
  sendHintFit: {flexShrink: 1, marginLeft: 14, textAlign: 'right'},
  sendRow: {flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, gap: 8},
  captionBox: {
    flex: 1,
    minHeight: 50,
    maxHeight: 130,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  captionInput: {color: colors.textPrimary, fontSize: 15.5, paddingVertical: 10},
  sendButton: {height: 50, borderRadius: 18, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center'},
  sendText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  note: {color: colors.textMuted, fontSize: 13, textAlign: 'center', paddingHorizontal: 16},
  meta: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(14,14,12,0.6)',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  viewer: {flex: 1, backgroundColor: '#000'},
  viewerNote: {position: 'absolute', top: '48%', left: 0, right: 0},
  count: {color: '#F2F2EE', fontSize: 15, fontWeight: '700', fontFamily: monoFont},
  bar: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16},
  barButton: {
    height: 44,
    minWidth: 44,
    borderRadius: 16,
    backgroundColor: 'rgba(19,21,20,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  barText: {color: '#F2F2EE', fontSize: 20}, // Knopf ist immer dunkel (auch in Pure)
  saveButton: {backgroundColor: colors.neonGreen, paddingHorizontal: 18},
  saveText: {color: colors.onNeon, fontSize: 15, fontWeight: '800'},
  secretNote: {color: colors.secretAccent, fontSize: 12.5, fontFamily: monoFont},
});
