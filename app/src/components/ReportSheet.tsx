// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, ActivityIndicator} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {reportUser, type ReportReason} from '../state/serverApi';
import {askConfirm} from './ConfirmSheet';
import {CheckIcon} from './icons';
import {t} from '../lib/i18n';
import type {Message} from '../data/mockData';

// Nutzer melden (22.11., Entwurf docs/entwuerfe/melden.png, App-Store-Regel 1.2): Grund wählen, „auch blockieren“
// vorausgewählt, die letzten 5 Nachrichten nur auf ausdrücklichen Wunsch (sonst sieht der Betreiber keine Inhalte – E2E).
// Aufruf von überall: askReport({user, name, msgs, group, onBlocked})

type Request = {
  user: string; // echter Username
  name: string; // Anzeige (Spitzname)
  group?: boolean; // gemeldet aus einer Gruppe
  msgs?: {at: number; text: string}[]; // seine letzten Nachrichten in diesem Chat (höchstens 5)
  onBlocked?: () => void; // z.B. Chat verlassen, wenn er blockiert wurde
};

const REASONS: [ReportReason, string][] = [
  ['spam', 'Spam oder Werbung'],
  ['abuse', 'Belästigung oder Drohung'],
  ['content', 'Unangemessene Inhalte'],
  ['other', 'Etwas anderes'],
];

// seine letzten 5 Nachrichten in diesem Chat (Gruppe: nur die von `from`), Fotos als „📷 Bildunterschrift“
export function reportMsgs(messages: Message[], from?: string): {at: number; text: string}[] {
  const who = from?.toLowerCase();
  return messages
    .filter(m => !m.fromMe && m.kind !== 'info' && (!who || m.from?.toLowerCase() === who))
    .slice(-5)
    .map(m => ({at: m.ts ?? 0, text: m.kind === 'photo' && !m.photo?.m ? '📷 ' + (m.photo?.c || 'Foto') : m.text}));
}

let show: ((r: Request) => void) | null = null;

export function askReport(r: Request) {
  // kurz warten: kommt meist aus einem anderen Fenster (Menü), ein zweites Modal geht auf dem iPhone sonst nicht auf
  setTimeout(() => show?.(r), 450);
}

export function ReportHost() {
  const insets = useSafeAreaInsets();
  const {sessionToken, messenger} = useAppState();
  const [req, setReq] = useState<Request | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [block, setBlock] = useState(true);
  const [withMsgs, setWithMsgs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    show = r => {
      setReason(null);
      setBlock(true);
      setWithMsgs(false);
      setError('');
      setReq(r);
    };
    return () => {
      show = null;
    };
  }, []);
  const close = () => {
    if (!busy) {
      setReq(null);
    }
  };
  const hasMsgs = !!req?.msgs?.length;

  const send = async () => {
    if (!req || !reason || !sessionToken) {
      return;
    }
    setBusy(true);
    setError('');
    const r = await reportUser(sessionToken, {
      user: req.user,
      reason,
      ...(req.group ? {group: true} : {}),
      ...(block ? {blocked: true} : {}),
      ...(withMsgs && hasMsgs ? {msgs: req.msgs!.slice(-5)} : {}),
    });
    if (!r.ok) {
      setBusy(false);
      setError(
        r.error === 'too_many_requests'
          ? t('Du hast heute schon viele Meldungen geschickt. Bitte versuch es morgen wieder.')
          : t('Der thalixcrypt-Server ist gerade nicht erreichbar.'),
      );
      return;
    }
    const blocked = block ? await messenger.blockContact(req.user) : false;
    setBusy(false);
    const done = req;
    setReq(null);
    setTimeout(
      () =>
        askConfirm({
          title: t('Danke für deine Meldung'),
          text:
            t('Wir sehen sie uns innerhalb von 24 Stunden an.') +
            (blocked ? '\n\n' + t('{name} ist blockiert und kann dir nicht mehr schreiben.', {name: done.name}) : ''),
          actions: [{label: t('OK'), style: 'cancel'}],
        }),
      450,
    );
    if (blocked) {
      done.onBlocked?.();
    }
  };

  return (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.dim} onPress={close} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 22}]}>
        <View style={styles.grab} />
        <Text style={styles.title}>{t('{name} melden', {name: req?.name ?? ''})}</Text>
        <Text style={styles.text}>{t('Warum? Die Meldung geht an das thalixcrypt-Team. {name} erfährt nicht, wer gemeldet hat.', {name: req?.name ?? ''})}</Text>
        {REASONS.map(([k, label]) => (
          <Pressable key={k} onPress={() => setReason(k)} style={[styles.opt, reason === k && styles.optOn]} accessibilityRole="radio" accessibilityState={{selected: reason === k}}>
            <View style={[styles.radio, reason === k && styles.radioOn]} />
            <Text style={styles.optText}>{t(label)}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setBlock(b => !b)} style={styles.chk} accessibilityRole="checkbox" accessibilityState={{checked: block}}>
          <View style={[styles.box, block && styles.boxOn]}>{block && <CheckIcon size={12} color={colors.onNeon} />}</View>
          <Text style={styles.chkText}>{t('{name} auch blockieren', {name: req?.name ?? ''})}</Text>
        </Pressable>
        {hasMsgs && (
          <Pressable onPress={() => setWithMsgs(b => !b)} style={styles.chk} accessibilityRole="checkbox" accessibilityState={{checked: withMsgs}}>
            <View style={[styles.box, withMsgs && styles.boxOn]}>{withMsgs && <CheckIcon size={12} color={colors.onNeon} />}</View>
            <View style={styles.flex}>
              <Text style={styles.chkText}>{t('Die letzten {n} Nachrichten von {name} mitschicken', {n: Math.min(5, req!.msgs!.length), name: req?.name ?? ''})}</Text>
              <Text style={styles.small}>{t('Sonst sieht das Team keine Inhalte – sie sind Ende-zu-Ende verschlüsselt.')}</Text>
            </View>
          </Pressable>
        )}
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Pressable onPress={send} disabled={!reason || busy} style={({pressed}) => [styles.btn, (!reason || busy) && styles.btnOff, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{t('Melden')}</Text>}
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.65)'},
  sheet: {
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  grab: {width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 16},
  title: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  text: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 12},
  opt: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, height: 48, borderRadius: 15, borderWidth: 1, borderColor: colors.line, marginBottom: 8},
  optOn: {borderColor: colors.accentText},
  radio: {width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.textMuted},
  radioOn: {borderWidth: 6, borderColor: colors.accentText},
  optText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  chk: {flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 9, paddingHorizontal: 2},
  box: {width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center', marginTop: 1},
  boxOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  flex: {flex: 1},
  chkText: {color: colors.textPrimary, fontSize: 15, lineHeight: 21},
  small: {color: colors.textMuted, fontSize: 12.5, lineHeight: 17, marginTop: 2},
  error: {color: colors.dangerBright, fontSize: 14, marginTop: 6},
  btn: {height: 54, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginTop: 12, backgroundColor: colors.danger},
  btnOff: {opacity: 0.45},
  btnText: {color: '#fff', fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},
});
