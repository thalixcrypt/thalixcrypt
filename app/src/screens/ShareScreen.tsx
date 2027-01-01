// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, ScrollView, TextInput, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import {CheckIcon, LockLineIcon} from '../components/icons';
import ScreenHeader from '../components/ScreenHeader';
import Avatar from '../components/Avatar';
import {useAppState} from '../state/AppState';
import {clearShare, getShare, shareImage, shareFile, isImage, isVideo} from '../lib/share';
import {newMediaId} from '../lib/media';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';
import type {Chat} from '../data/mockData';

type Props = NativeStackScreenProps<RootStackParamList, 'Share'>;

// Teilen an thalixcrypt (0.81, User 23.10.): andere App → „Teilen“ → thalixcrypt → hier den Chat wählen.
// Zuerst nur offene Chats – geheime Chats und Gruppen erst nach PIN (31.10., User: Teilen in Geheimes ging nicht),
// genau wie beim Weiterleiten; ohne PIN taucht Geheimes hier nie auf.
// Mehrere Chats (11.11., Entwurf docs/entwuerfe/teilen-mehrere.png): anhaken, Gruppen oben; genau einer → wie bisher
// dieser Chat (mit Vorschau), mehrere → gleich an alle senden, jeder Chat bekommt eigene Nachrichten.
// Gemischt (13.11., User: geheime Gruppe + offener Chat gleichzeitig ging nicht): nach der PIN stehen unter dem
// Geheimen auch die offenen Chats (grün) – jeder Chat bekommt die Nachricht in seinem eigenen Bereich.
// Tastatur: KeyboardAvoidingView „padding“ auch auf Android (Edge-to-Edge schiebt selbst nichts hoch).
// 29.12.: neu geteilt, während noch eine alte Teilen-Seite offen war → alter Text und alte Auswahl blieben stehen.
// Darum pro Teilen (share.id) eine frische Seite.
export default function ShareScreen(props: Props) {
  return <ShareBody key={props.route.params.share.id} {...props} />;
}

function ShareBody({route, navigation}: Props) {
  const alive = useRef(true); // schon durch ein neues Teilen ersetzt → dieses nicht abräumen und nicht weiterspringen
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const {share, secret} = route.params;
  const insets = useSafeAreaInsets();
  const {openChats, secretChats, messenger} = useAppState();
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const real = (list: Chat[]) => list.filter(c => (c.partner || c.groupId) && !c.pending);
  const main = real(secret ? secretChats : openChats);
  const extra = secret ? real(openChats) : [];
  const all = [...main, ...extra];
  // 09.12. (User): Gruppen und Personen gemischt, zuletzt benutzte zuerst (Listen kommen schon nach Zeit sortiert)
  const [picked, setPicked] = useState<string[]>([]);
  const [caption, setCaption] = useState(share.text ?? '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);

  const imgs = share.items.filter(isImage).length;
  const vids = share.items.filter(isVideo).length;
  const files = share.items.length - imgs - vids;
  const what = [
    imgs ? (imgs === 1 ? t('1 Foto') : t('{n} Fotos', {n: imgs})) : '',
    vids ? (vids === 1 ? t('1 Video') : t('{n} Videos', {n: vids})) : '',
    files ? (files === 1 ? t('1 Datei') : t('{n} Dateien', {n: files})) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    if (!done) {
      return;
    }
    const tm = setTimeout(() => navigation.goBack(), 1400);
    return () => clearTimeout(tm);
  }, [done, navigation]);

  const cancel = () => {
    clearShare();
    navigation.goBack();
  };
  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  // nacheinander: erst Fotos (Bildunterschrift am ersten), dann Videos/Dateien, Text nur ohne Foto als eigene Nachricht
  const sendAll = async (ids: string[]) => {
    const s = await getShare();
    if (!s || s.id !== share.id) {
      return;
    }
    const cap = caption.trim();
    let capUsed = false;
    for (const i of s.items.filter(isImage)) {
      const r = await shareImage(i.index);
      if (r.status !== 'ok') {
        continue;
      }
      for (const id of ids) {
        await messenger.sendPhoto(id, r.data, r.width, r.height, capUsed ? undefined : cap || undefined);
      }
      capUsed = true;
    }
    for (const i of s.items.filter(x => !isImage(x))) {
      const video = isVideo(i);
      for (const id of ids) {
        const mid = newMediaId(); // große Dateien liegen unter dieser Kennung → pro Chat neu vorbereiten
        const r = await shareFile(i.index, mid, video);
        if (r.status !== 'ok') {
          break;
        }
        await messenger.sendMedia(id, {
          m: video ? 'video' : 'file',
          ...(r.big ? {bigId: mid, key: r.key} : {data: r.data}),
          n: r.name,
          mt: r.mime,
          sz: r.size,
          ...(video ? {d: r.ms, w: r.width, h: r.height, th: r.thumb} : {}),
        });
      }
    }
    if (cap && !capUsed) {
      ids.forEach(id => messenger.sendText(id, cap));
    }
  };

  const send = () => {
    if (!picked.length || busy) {
      return;
    }
    if (picked.length === 1) {
      // 17.11. (User): nicht im Chat noch einmal nach dem Text fragen – hier schon gefragt → direkt senden, dann Chat zeigen
      const c = all.find(x => x.id === picked[0]);
      if (!c) {
        return;
      }
      setBusy(true);
      sendAll([c.id])
        .catch(() => {})
        .finally(() => {
          if (!alive.current) {
            return;
          }
          clearShare();
          setBusy(false);
          navigation.replace('Conversation', {chat: c, secret: c.area === 'secret'});
        });
      return;
    }
    setBusy(true);
    const ids = [...picked];
    sendAll(ids)
      .catch(() => {})
      .finally(() => {
        if (!alive.current) {
          return;
        }
        clearShare();
        setBusy(false);
        setDone(ids.length);
      });
  };

  const row = (c: Chat) => {
    const on = picked.includes(c.id);
    const acc = c.area === 'secret' ? colors.secretAccent : colors.neonGreen;
    return (
      <Pressable
        key={c.id}
        onPress={() => toggle(c.id)}
        disabled={busy}
        style={({pressed}) => [styles.row, on && {borderColor: acc + '88'}, pressed && styles.pressed]}>
        <Avatar chat={c} size={40} radius={12} />
        <View style={styles.rowText}>
          <Text style={[styles.rowName, c.nameColor ? {color: c.nameColor} : null]} numberOfLines={1}>
            {c.username}
          </Text>
          {c.groupId ? <Text style={styles.rowSub}>{t('Gruppe · {n}', {n: c.members?.length ?? 0})}</Text> : null}
        </View>
        <View style={[styles.check, on && {backgroundColor: acc, borderColor: acc}]}>
          {on && <CheckIcon size={13} color={colors.onNeon} strokeWidth={3.2} />}
        </View>
      </Pressable>
    );
  };

  const label = busy ? t('Wird gesendet …') : picked.length > 1 ? t('An {n} senden', {n: picked.length}) : t('Senden');
  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
        <ThemeBg />
        {secret && <SecretBanner />}
        <ScreenHeader title={t('Teilen mit …')} onBack={cancel} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {what ? (
            <View style={[styles.quote, {borderLeftColor: accent}]}>
              <Text style={styles.what}>{what}</Text>
            </View>
          ) : null}
          {all.length === 0 ? <Text style={[styles.section, styles.empty]}>{t('Hier gibt es noch keine Chats.')}</Text> : null}
          {!secret && (
            <Pressable
              style={({pressed}) => [styles.row, styles.secretRow, pressed && styles.pressed]}
              disabled={busy}
              onPress={() => navigation.replace('Pin', {share})}>
              <View style={styles.lock}>
                <LockLineIcon size={18} color={colors.onNeon} />
              </View>
              <Text style={[styles.rowName, styles.rowText]}>{t('In geheimen Chat teilen')}</Text>
              <Text style={styles.pinHint}>PIN</Text>
            </Pressable>
          )}
          {main.length ? <Text style={styles.section}>{secret ? t('GEHEIME CHATS') : t('ZULETZT')}</Text> : null}
          {main.map(row)}
          {extra.length ? <Text style={styles.section}>{t('OFFENE CHATS')}</Text> : null}
          {extra.map(row)}
        </ScrollView>
        <View style={[styles.foot, {paddingBottom: insets.bottom + 12}]}>
          <TextInput
            style={styles.cap}
            value={caption}
            onChangeText={setCaption}
            placeholder={share.items.length ? t('Bildunterschrift (optional)') : t('Nachricht')}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={2000}
            editable={!busy}
          />
          <Pressable
            onPress={send}
            style={({pressed}) => [styles.btn, {backgroundColor: accent}, (!picked.length || busy) && styles.dimmed, pressed && styles.pressed]}>
            <Text style={styles.btnText}>{label}</Text>
          </Pressable>
        </View>
        {done ? (
          <View style={styles.toastWrap} pointerEvents="none">
            <View style={[styles.toast, {backgroundColor: accent}]}>
              <CheckIcon size={14} color={colors.onNeon} strokeWidth={3.2} />
              <Text style={styles.toastText}>{t('An {n} Chats gesendet', {n: done})}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
  dimmed: {opacity: 0.45},
  quote: {backgroundColor: colors.surfaceAlt, borderLeftWidth: 3, borderLeftColor: colors.neonGreen, borderRadius: 10, padding: 12},
  what: {color: colors.textPrimary, fontSize: 15, fontWeight: '800'},
  section: {color: colors.textMuted, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.5, marginTop: 22, marginBottom: 10},
  empty: {letterSpacing: 0, fontWeight: '400', fontSize: 13.5, color: colors.textSecondary},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 11,
  },
  rowText: {flex: 1, marginLeft: 12},
  rowName: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '700'},
  rowSub: {color: colors.textMuted, fontSize: 12, marginTop: 1},
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secretRow: {marginTop: 4, borderColor: colors.secretAccent + '55'},
  lock: {width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.secretAccent},
  pinHint: {color: colors.secretAccent, fontSize: 12, fontWeight: '800'},
  foot: {flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border},
  cap: {
    flex: 1,
    minHeight: 46,
    maxHeight: 110,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingTop: 13,
    paddingBottom: 12,
    color: colors.textPrimary,
    fontSize: 15,
    marginRight: 10,
  },
  btn: {height: 46, borderRadius: 15, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center'},
  btnText: {color: colors.onNeon, fontSize: 15, fontWeight: '800'},
  toastWrap: {position: 'absolute', left: 0, right: 0, bottom: 120, alignItems: 'center'},
  toast: {flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingHorizontal: 18, paddingVertical: 12},
  toastText: {color: colors.onNeon, fontSize: 15, fontWeight: '800', marginLeft: 8},
});
