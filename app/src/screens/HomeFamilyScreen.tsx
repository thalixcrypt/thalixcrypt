// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useMemo, useState} from 'react';
import HelpPill from '../components/HelpPill';
import {View, Text, Pressable, StyleSheet, ScrollView, Modal} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import {t} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import {useHome, famChange, famInvite} from '../home/homeStore';
import type {FamMember, FamRole, FamSet} from '../home/haFamily';
import {askConfirm} from '../components/ConfirmSheet';
import {HOME_NAME} from '../components/HomeInviteCard';
import HomeJoinCards from '../components/HomeJoinCard';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'HomeFamily'>;

// Familie ins Zuhause einladen (18.11., Entwurf docs/entwuerfe/zuhause-familie.png Bild 2 + 3) – nur für den Besitzer.
// Änderungen gehen als ha-fam-set an das Zuhause und stehen sofort in der Liste (famPending), bis das Zuhause sie bestätigt.

const ROLE_LABEL = (r: FamRole) => (r === 'fam' ? t('Familie') : t('Nur Meldungen'));

export default function HomeFamilyScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();
  const {username, messenger, openChats, nameOf} = useAppState();
  const {bot, fam, famPending} = useHome();
  const me = username.toLowerCase();
  const verified = !!openChats.find(c => c.partner && c.partner.toLowerCase() === bot?.toLowerCase())?.verified;
  const [pick, setPick] = useState<string[] | null>(null); // offenes Einladen-Fenster: ausgewählte Usernamen
  const [role, setRole] = useState<FamRole>('fam');

  // Liste = Stand vom Zuhause + noch nicht bestätigte eigene Änderungen
  const list = useMemo(() => {
    const m = new Map<string, FamMember>((fam?.list ?? []).map(x => [x.u, x]));
    for (const op of famPending) {
      if (op.del) {
        m.delete(op.u);
      } else {
        const cur = m.get(op.u);
        m.set(op.u, cur && cur.st === 'ok' ? {...cur, r: op.r as FamRole} : {u: op.u, r: op.r as FamRole, st: 'inv', at: Date.now()});
      }
    }
    return [...m.values()].sort((a, b) => Number(a.st !== 'ok') - Number(b.st !== 'ok') || a.at - b.at);
  }, [fam, famPending]);

  const send = (s: FamSet) => {
    if (!bot) {
      return;
    }
    famChange(s);
    messenger.sendHome(bot, {t: 'ha-fam-set', s});
  };

  const candidates = openChats
    .filter(c => !c.groupId && c.partner && !HOME_NAME.test(c.partner) && c.partner.toLowerCase() !== me)
    .filter(c => !list.some(x => x.u === (c.partner as string).toLowerCase() && x.st !== 'no'));

  const edit = (x: FamMember) =>
    askConfirm({
      title: nameOf(x.u),
      text: x.st === 'inv' ? t('Einladung noch nicht angenommen.') : x.st === 'no' ? t('Hat die Einladung abgelehnt.') : x.lim ? t('Noch nicht geprüft: Bis dahin bekommt {name} nur Meldungen. Meist hilft es, dort thalixcrypt zu aktualisieren und zu öffnen. „Ohne Prüfung freigeben“ nur, wenn ihr sicher seid.', {name: nameOf(x.u)}) : t('Was darf {name}?', {name: nameOf(x.u)}),
      actions: [
        ...(x.st === 'no'
          ? [{label: t('Nochmal einladen'), onPress: () => send(famInvite(x.u, x.r))}]
          : (['fam', 'msg'] as FamRole[]).map(r => ({label: (x.r === r ? '✓ ' : '') + ROLE_LABEL(r), onPress: () => x.r !== r && send({u: x.u, r})}))),
        ...(x.st === 'ok' && x.lim ? [{label: t('Ohne Prüfung freigeben'), onPress: () => send({u: x.u, r: x.r, free: true})}] : []),
        {
          label: x.st === 'ok' ? t('Aus dem Zuhause entfernen') : t('Einladung zurückziehen'),
          style: 'danger' as const,
          onPress: () => send({u: x.u, del: true}),
        },
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });

  const tag = (x: FamMember) =>
    x.st === 'inv' ? (
      <Text style={[styles.tag, styles.tagWait]}>{t('WARTET')}</Text>
    ) : x.st === 'no' ? (
      <Text style={[styles.tag, styles.tagNo]}>{t('ABGELEHNT')}</Text>
    ) : (
      <Text style={[styles.tag, styles.tagOk]}>{x.r === 'fam' ? t('FAMILIE') : t('NUR MELDUNGEN')}</Text>
    );

  const invite = () => {
    (pick ?? []).forEach(u => {
      // neues Mitglied weist sich mit einem eigenen Geheimnis beim Zuhause aus (homeFamKey.ts); es bekommt es Ende-zu-Ende im Chat
      send(famInvite(u, role));
    });
    setPick(null);
  };

  return (
    <View style={[styles.container, {paddingTop: insets.top + 10}]}>
      <ThemeBg />
      <ScrollView contentContainerStyle={{paddingHorizontal: 16, paddingBottom: insets.bottom + 30}}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
          <Text style={styles.back}>‹ {t('Zuhause')}</Text>
        </Pressable>
        <View style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'}}>
          <Text style={styles.title}>{t('Familie')}</Text>
          <HelpPill guide="familie" />
        </View>
        <Text style={styles.sub}>{t('Diese Personen sehen dein Zuhause. Nur du kannst hier etwas ändern.')}</Text>

        <View style={styles.row}>
          <View style={[styles.av, {backgroundColor: colors.neonGreen}]}>
            <Text style={styles.avText}>{(nameOf(me)[0] ?? '?').toUpperCase()}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name}>{t('Du')}</Text>
            <Text style={styles.small}>{me}</Text>
          </View>
          <Text style={[styles.tag, styles.tagOwner]}>{t('BESITZER')}</Text>
        </View>
        {list.map(x => (
          <Pressable key={x.u} onPress={() => edit(x)} onLongPress={() => edit(x)} style={({pressed}) => [styles.row, x.st !== 'ok' && {opacity: 0.85}, pressed && {opacity: 0.7}]}>
            <View style={[styles.av, {backgroundColor: x.st === 'inv' ? colors.warning : colors.surface}]}>
              <Text style={[styles.avText, x.st !== 'inv' && {color: colors.textPrimary}]}>{(nameOf(x.u)[0] ?? '?').toUpperCase()}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>{nameOf(x.u)}</Text>
              {x.st === 'ok' && x.lim ? (
                <Text style={[styles.small, styles.lim]} numberOfLines={1}>{t('noch nicht geprüft, nur Meldungen')}</Text>
              ) : (
                <Text style={styles.small} numberOfLines={1}>{x.st === 'inv' ? t('Einladung offen') : x.chk ? `${x.u} · ${t('geprüft')} ✓` : x.u}</Text>
              )}
            </View>
            {tag(x)}
          </Pressable>
        ))}
        {!fam ? <Text style={styles.small}>{t('Frage dein Zuhause …')}</Text> : null}

        {/* 31.12. (Entwurf docs/entwuerfe/zuhause-schluessel.png): Schlüssel des Zuhauses nachträglich prüfen */}
        <Pressable onPress={() => navigation.navigate('HomeCheck')} style={({pressed}) => [styles.row, pressed && {opacity: 0.7}]}>
          <View style={styles.flex}>
            <Text style={styles.name}>{t('Verbindung prüfen')}</Text>
            <Text style={styles.small}>{verified ? t('Schlüssel geprüft') : t('Ist es wirklich dein Home Assistant?')}</Text>
          </View>
          {verified ? <Text style={[styles.tag, styles.tagOk]}>{t('GEPRÜFT')}</Text> : <Text style={styles.name}>›</Text>}
        </Pressable>

        {/* 31.12.: ein Link für App, Kontakt und Zuhause zusammen (Entwurf docs/entwuerfe/familie-link.png) */}
        <View style={styles.join}>
          <HomeJoinCards />
        </View>
        <Pressable style={({pressed}) => [styles.btn, pressed && {opacity: 0.85}]} onPress={() => navigation.navigate('HomeLink')}>
          <Text style={styles.btnText}>＋ {t('Neue Person einladen')}</Text>
        </Pressable>
        <Pressable style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]} onPress={() => setPick([])}>
          <Text style={styles.btn2Text}>{t('Aus deinen Kontakten')}</Text>
        </Pressable>
        <Text style={styles.hint}>{t('Tipp auf eine Person: Art ändern oder entfernen. Familie sieht und steuert alles, auch die Alarmanlage. Nur Meldungen bekommt Alarm und Hinweise, steuert aber nichts.')}</Text>
      </ScrollView>

      <Modal visible={pick !== null} transparent animationType="slide" onRequestClose={() => setPick(null)}>
        <Pressable style={styles.dim} onPress={() => setPick(null)} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
          <View style={styles.grab} />
          <Text style={styles.sheetTitle}>{t('Wen einladen?')}</Text>
          <Text style={styles.small}>{t('Aus deinen Kontakten')}</Text>
          <ScrollView style={{maxHeight: 190, marginTop: 8}}>
            {candidates.length ? (
              candidates.map(c => {
                const u = (c.partner as string).toLowerCase();
                const on = !!pick?.includes(u);
                return (
                  <Pressable key={u} style={styles.row} onPress={() => setPick(p => (on ? (p ?? []).filter(x => x !== u) : [...(p ?? []), u]))}>
                    <View style={[styles.av, {width: 32, height: 32, backgroundColor: c.avatarBg ?? colors.surface}]}>
                      <Text style={[styles.avText, {color: c.avatarFg ?? colors.textPrimary}]}>{(c.username[0] ?? '?').toUpperCase()}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.name}>{c.username}</Text>
                      <Text style={styles.small}>{c.partner}</Text>
                    </View>
                    <View style={[styles.ck, on && styles.ckOn]}>{on ? <Text style={styles.ckMark}>✓</Text> : null}</View>
                  </Pressable>
                );
              })
            ) : (
              <Text style={styles.small}>{t('Noch keine Kontakte, die du einladen kannst.')}</Text>
            )}
          </ScrollView>
          <Text style={[styles.name, {marginTop: 12}]}>{t('Was darf die Person?')}</Text>
          <View style={styles.seg}>
            {(['fam', 'msg'] as FamRole[]).map(r => (
              <Pressable key={r} style={[styles.segBtn, role === r && styles.segOn]} onPress={() => setRole(r)}>
                <Text style={styles.name}>{ROLE_LABEL(r)}</Text>
                <Text style={styles.small}>{r === 'fam' ? t('sieht + steuert alles, auch Alarmanlage') : t('Alarm + Hinweise, steuert nichts')}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable disabled={!pick?.length} style={({pressed}) => [styles.btn, !pick?.length && {opacity: 0.4}, pressed && {opacity: 0.85}]} onPress={invite}>
            <Text style={styles.btnText}>{pick && pick.length > 1 ? t('{n} Einladungen schicken', {n: pick.length}) : t('Einladung schicken')}</Text>
          </Pressable>
          <Pressable style={({pressed}) => [styles.btn2, pressed && {opacity: 0.7}]} onPress={() => { setPick(null); setTimeout(() => navigation.navigate('HomeLink'), 300); }}>
            <Text style={styles.btn2Text}>{t('Hat noch kein thalixcrypt? Link schicken')}</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  join: {marginHorizontal: -16},
  container: {flex: 1, backgroundColor: colors.background},
  flex: {flex: 1},
  back: {color: colors.textSecondary, fontSize: 15, marginBottom: 8},
  title: {color: colors.textPrimary, fontSize: 32, fontWeight: '900', letterSpacing: -0.5},
  sub: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 4, marginBottom: 14},
  row: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 11, borderRadius: 16, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, marginBottom: 8},
  av: {width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  avText: {color: colors.onNeon, fontWeight: '900', fontSize: 15},
  name: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  lim: {color: colors.warning},
  small: {color: colors.textSecondary, fontSize: 12, marginTop: 1},
  tag: {fontSize: 10.5, fontWeight: '800', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, overflow: 'hidden'},
  tagOwner: {color: colors.accentText, backgroundColor: colors.neonGreen + '22'},
  tagOk: {color: colors.textPrimary, backgroundColor: colors.surface},
  tagWait: {color: colors.warning, backgroundColor: colors.warning + '22'},
  tagNo: {color: colors.textMuted, backgroundColor: colors.surface},
  btn: {height: 50, borderRadius: 16, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  btnText: {color: colors.onNeon, fontSize: 15.5, fontWeight: '800'},
  btn2: {minHeight: 44, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 8, paddingHorizontal: 10},
  btn2Text: {color: colors.textPrimary, fontSize: 13.5, fontWeight: '700', textAlign: 'center'},
  hint: {color: colors.textMuted, fontSize: 12, lineHeight: 17, marginTop: 12},
  dim: {flex: 1, backgroundColor: '#000a'},
  sheet: {backgroundColor: colors.background, borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 16, borderTopWidth: 1, borderColor: colors.border},
  grab: {width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 12},
  sheetTitle: {color: colors.textPrimary, fontSize: 19, fontWeight: '900'},
  ck: {width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'},
  ckOn: {backgroundColor: colors.neonGreen, borderColor: colors.neonGreen},
  ckMark: {color: colors.onNeon, fontWeight: '900', fontSize: 13},
  seg: {flexDirection: 'row', gap: 8, marginTop: 8},
  segBtn: {flex: 1, borderWidth: 1.5, borderColor: colors.border, borderRadius: 13, padding: 10},
  segOn: {borderColor: colors.neonGreen, backgroundColor: colors.neonGreen + '14'},
});
