// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, ScrollView, Animated, Dimensions, AppState as RNAppState} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {t as tr} from '../lib/i18n';
import {CommonActions, StackActions} from '@react-navigation/native';
import type {RootStackParamList} from '../navigation/types';
import {navRef, useCurrentRoute, useNavHidden} from '../navigation/navRef';
import {colors, optik} from '../theme/colors';
import GlassView from './GlassView';
import {ChatBubbleIcon, PhoneIcon, UserIcon, InfoIcon, PlusIcon, NotesIcon, KeyIcon, UserPlusIcon, GroupIcon, GearIcon, HouseIcon} from './icons';
import {homeFirst, useAreas, type Areas} from '../lib/uiPrefs';
import {firstTip} from './FirstTip';
import {useAppState} from '../state/AppState';
import Avatar from './Avatar';
import {currentHomeBot, useHome, unseenUpd} from '../home/homeStore';

// Leiste unten (0.34, User-Entwurf 12.10.): Chats · Anrufe · Kontakte · Info „i“ (Kamera entfällt – Fotos über „+“ im Chat).
// secret = aus dem Geheimen Bereich (lila): Anrufe/Kontakte zeigen dann nur, was zum Geheimen Bereich gehört.
// Neue Aufteilung (26.10., Entwurf docs/entwuerfe/aufteilung-v5.png): Chats · Anrufe · + · Notizen · Tresor;
// das + öffnet „Neu“ (Kontakt hinzufügen, Gruppe, Kontakte, ganz unten Info).
type Tab = 'chats' | 'calls' | 'contacts' | 'notes' | 'vault' | 'settings' | 'home';
type Key = Tab | 'info' | 'plus' | 'settings';

// Notizen/Tresor lassen sich unter Einstellungen ausblenden (26.10.). Einstellungen NIE in der Leiste (User 01.11.) – das Zahnrad oben bleibt immer
function newTabs(a: Areas): Array<{key: Key; label: string}> {
  if (homeFirst(a)) {
    // Schwerpunkt „Mein Zuhause“ (17.11.): Zuhause · Chats · + (Notizen/Tresor, falls eingeschaltet)
    return [
      {key: 'home', label: 'Zuhause'},
      {key: 'chats', label: 'Chats'},
      {key: 'plus', label: 'Neu'},
      ...(a.notes ? [{key: 'notes' as Key, label: 'Notizen'}] : []),
      ...(a.vault ? [{key: 'vault' as Key, label: 'Tresor'}] : []),
    ];
  }
  const tabs: Array<{key: Key; label: string}> = [
    {key: 'chats', label: 'Chats'},
    {key: 'calls', label: 'Anrufe'},
    {key: 'plus', label: 'Neu'},
  ];
  if (a.notes) {
    tabs.push({key: 'notes', label: 'Notizen'});
  }
  if (a.vault) {
    tabs.push({key: 'vault', label: 'Tresor'});
  }
  if (a.home) {
    tabs.push({key: 'home', label: 'Zuhause'}); // ganz rechts (User 01.11.)
  }
  return tabs;
}

export default function BottomNav({accent = colors.neonGreen, active = 'chats', secret}: {accent?: string; active?: Tab; secret?: boolean}) {
  const insets = useSafeAreaInsets();
  const [plusOpen, setPlusOpen] = useState(false);
  const areas = useAreas();
  const TABS = newTabs(areas);
  const slotRefs = useRef<Partial<Record<Key, unknown>>>({});
  const homeUpd = unseenUpd(useHome()); // Zahl am Haus (01.12., Entwurf docs/entwuerfe/zuhause-update-hinweis.png)

  const go = (key: Key) => {
    if (key === active) {
      return;
    }
    // erster Tipp: kurze Erklärung statt Öffnen (02.11.)
    if ((key === 'notes' || key === 'vault' || (key === 'home' && !currentHomeBot())) && firstTip(key, {current: slotRefs.current[key]})) {
      return;
    }
    // tab: Wechsel über die Leiste ohne Schiebe-Animation (27.10., User: Leiste sprang beim Wechseln mit)
    const open = (route: 'Notes' | 'VaultLock' | 'Profile' | 'Calls' | 'Contacts' | 'Home', params: {tab?: boolean; secret?: boolean}) =>
      active === 'chats' ? navRef.dispatch(StackActions.push(route, params)) : navRef.dispatch(StackActions.replace(route, params));
    if (key === 'plus') {
      setPlusOpen(true);
    } else if (key === 'notes') {
      open('Notes', {tab: true}); // Notizen + Tresor: eigene Seiten, in der neuen Aufteilung mit dieser Leiste (27.10.)
    } else if (key === 'vault') {
      open('VaultLock', {tab: true});
    } else if (key === 'home') {
      open('Home', {tab: true});
    } else if (key === 'info' || key === 'settings') {
      open('Profile', {tab: true});
    } else if (key === 'chats') {
      // popTo (21.10., User: „Chats → Kontakte → Chats … muss den ganzen Weg zurück“): React Navigation 7 springt mit
      // navigate nicht mehr zur schon offenen Chatliste zurück, sondern legt eine neue obendrauf
      navRef.dispatch(StackActions.popTo(secret ? 'SecretArea' : 'Chats'));
    } else {
      // Tabs ersetzen sich gegenseitig, damit „Zurück“ nicht durch alle Tabs blättert
      open(key === 'calls' ? 'Calls' : 'Contacts', {secret, tab: true});
    }
  };

  const icon = (key: Key, on: boolean) => {
    const c = on ? GLASS.on(accent) : GLASS.icon;
    const size = 22;
    switch (key) {
      case 'chats':
        return <ChatBubbleIcon size={size} color={c} />;
      case 'calls':
        return <PhoneIcon size={size} color={c} />;
      case 'contacts':
        return <UserIcon size={size} color={c} />;
      case 'notes':
        return <NotesIcon size={size + 1} color={c} />;
      case 'vault':
        return <KeyIcon size={size + 1} color={c} />;
      case 'settings':
        return <GearIcon size={size - 1} color={c} />;
      case 'home':
        return <HouseIcon size={size} color={c} />;
      default:
        return <InfoIcon size={size} color={c} />;
    }
  };

  // Liquid Glass (27.10., User-Entwurf docs/entwuerfe/liquid-glass/vorschau.png): schwebende Glas-Leiste, Inhalt läuft
  // darunter durch; aktiver Reiter als Glas-Linse, + als leuchtende Perle. Feste Plätze – nichts verschiebt sich.
  return (
    <View style={[styles.wrap, {bottom: Math.max(insets.bottom, 10) + 4}]}>
      <View style={[styles.glassBar, GLASS.shadow]}>
        <GlassView dark={GLASS.dark} radius={34} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glassTint, {backgroundColor: GLASS.tint, borderColor: GLASS.rim, borderTopColor: GLASS.rimTop}]} />
        {TABS.map(t =>
          t.key === 'plus' ? (
            <Pressable
              key={t.key}
              style={({pressed}) => [styles.plus, {backgroundColor: GLASS.pearl(accent), shadowColor: GLASS.pearl(accent)}, pressed && styles.pressed]}
              accessibilityLabel={tr('Neu')}
              onPress={() => go('plus')}>
              {GLASS.shine ? <View pointerEvents="none" style={[styles.pearlShine, {backgroundColor: GLASS.shine}]} /> : null}
              <PlusIcon size={28} color={GLASS.onPearl} strokeWidth={2.6} />
            </Pressable>
          ) : (
            <Pressable key={t.key} ref={r => {
                slotRefs.current[t.key] = r;
              }} style={styles.slot} accessibilityLabel={tr(t.label)} onPress={() => go(t.key)}>
              <View style={[styles.slotInner, t.key === active && [styles.lens, GLASS.lens(accent)]]}>
                {icon(t.key, t.key === active)}
                {t.key === 'home' && homeUpd > 0 && active !== 'home' ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{homeUpd}</Text>
                  </View>
                ) : null}
                <Text
                  style={[styles.label, {color: t.key === active ? GLASS.on(accent) : GLASS.icon}, t.key === active && styles.labelBold]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}>
                  {tr(t.label)}
                </Text>
              </View>
            </Pressable>
          ),
        )}
      </View>
      <PlusSheet visible={plusOpen} onClose={() => setPlusOpen(false)} secret={!!secret} accent={accent} />
    </View>
  );
}

// Glas-Farben je Optik: Neon dunkel getönt mit grüner Linse, Pure helles Milchglas, Dark dunkles Glas
const GLASS = (() => {
  const dark = optik !== 'hell';
  return {
    dark,
    tint: optik === 'hell' ? 'rgba(255,255,255,0.30)' : optik === 'dunkel' ? 'rgba(30,31,34,0.30)' : optik === 'glas' ? 'rgba(26,28,48,0.34)' : 'rgba(22,24,20,0.32)',
    rim: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)',
    rimTop: dark ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.95)',
    icon: optik === 'hell' ? '#3C3C43' : '#D6D9D0',
    on: (accent: string) => (optik === 'hell' ? '#0B0B0C' : accent),
    lens: (accent: string) =>
      optik === 'hell'
        ? {backgroundColor: 'rgba(255,255,255,0.70)', borderColor: 'rgba(255,255,255,0.95)'}
        : optik === 'dunkel' || optik === 'glas'
          ? {backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.38)'}
          : {backgroundColor: accent + '2E', borderColor: accent + '73'},
    pearl: (accent: string) => accent,
    shine: optik === 'bunt' || optik === 'glas' ? 'rgba(255,255,255,0.32)' : null, // Glanz oben auf der +-Perle
    onPearl: colors.onNeon,
    shadow: {shadowColor: '#000', shadowOpacity: dark ? 0.5 : 0.18, shadowRadius: 18, shadowOffset: {width: 0, height: 10}},
  };
})();

// Die Leiste als oberste Ebene der App (27.10., User: „fest als oberste Layer, alles spielt sich darunter ab“) –
// Welche Seite gerade oben liegt, entscheidet, ob sie sichtbar ist und was leuchtet.
function tabOf(route: ReturnType<typeof useCurrentRoute>): {active: Tab; secret: boolean} | null {
  if (!route) {
    return null;
  }
  const p = route.params ?? {};
  const secret = !!p.secret;
  switch (route.name) {
    case 'Chats':
      return {active: 'chats', secret: false};
    case 'SecretArea':
      return {active: 'chats', secret: true};
    case 'Calls':
      return p.tab ? {active: 'calls', secret} : null;
    case 'Notes':
      return p.tab ? {active: 'notes', secret: false} : null;
    case 'VaultLock':
    case 'Vault':
      return p.tab ? {active: 'vault', secret: false} : null;
    case 'Profile':
      return p.tab ? {active: 'settings', secret: false} : null;
    case 'Home':
      return {active: 'home', secret: false};
    default:
      return null;
  }
}

// Zuhause einmal beim Start (und nach > 30 Min. im Hintergrund) fragen, damit z. B. die Update-Zahl am Haus stimmt,
// auch wenn die Zuhause-Seite gar nicht geöffnet wird (01.12.). Ein ha-req, die Antwort ist der normale Stand.
function useHomeStartAsk() {
  const {messenger} = useAppState();
  const {bot} = useHome();
  const areas = useAreas();
  const asked = useRef(0);
  const on = !!bot && messenger.chatsLoaded && (areas.home || homeFirst(areas));
  const send = messenger.sendHome;
  useEffect(() => {
    if (!on || !bot) {
      return;
    }
    const ask = () => {
      if (Date.now() - asked.current > 30 * 60e3) {
        asked.current = Date.now();
        send(bot, {t: 'ha-req'}).catch(() => {});
      }
    };
    ask();
    const sub = RNAppState.addEventListener('change', s => s === 'active' && ask());
    return () => sub.remove();
  }, [on, bot, send]);
}

export function GlobalNav() {
  useHomeStartAsk();
  const route = useCurrentRoute();
  const hidden = useNavHidden();
  const tab = tabOf(route);
  const last = useRef<{active: Tab; secret: boolean}>({active: 'chats', secret: false});
  if (tab) {
    last.current = tab;
  }
  const show = !!tab && !hidden;
  const fade = useRef(new Animated.Value(show ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(fade, {toValue: show ? 1 : 0, duration: show ? 160 : 110, useNativeDriver: true}).start();
  }, [show, fade]);
  const {active, secret} = last.current;
  return (
    <Animated.View pointerEvents={show ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, {opacity: fade}]}>
      <BottomNav active={active} secret={secret} accent={secret ? colors.secretAccent : colors.neonGreen} />
    </Animated.View>
  );
}

// „Neu“ hinter dem grünen + (neue Aufteilung): Kontakt hinzufügen, Gruppe, Kontakte (Einstellungen seit 27.10. im Menü hinter dem Namen)
function PlusSheet({visible, onClose, secret, accent}: {visible: boolean; onClose: () => void; secret: boolean; accent: string}) {
  const insets = useSafeAreaInsets();
  const navigation = {navigate: (r: keyof RootStackParamList, p?: object) => navRef.dispatch(CommonActions.navigate(r, p))};
  const {openChats, secretChats} = useAppState();
  const contacts = useMemo(
    () =>
      (secret ? secretChats : openChats)
        .filter(c => c.partner && !c.pending && !c.isGroup)
        .sort((a, b) => a.username.localeCompare(b.username, 'de', {sensitivity: 'base'})),
    [secret, openChats, secretChats],
  );
  const pick = (fn: () => void) => {
    onClose();
    fn();
  };
  // Abdunkeln blendet ein, nur das Blatt fährt hoch (27.10., User: graue Schicht fuhr sichtbar abgeschnitten mit nach oben)
  const slide = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (visible) {
      slide.setValue(1);
      Animated.timing(slide, {toValue: 0, duration: 240, useNativeDriver: true}).start();
    }
  }, [visible, slide]);
  const shift = slide.interpolate({inputRange: [0, 1], outputRange: [0, Dimensions.get('window').height * 0.6]});
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.dimWrap}>
        <Pressable style={styles.dim} onPress={onClose} />
        <Animated.View style={[styles.sheet, {paddingBottom: insets.bottom + 18, transform: [{translateY: shift}]}]}>
        <View style={styles.grab} />
        <Text style={styles.sheetTitle}>{tr('Neu')}</Text>
        <ScrollView style={styles.sheetScroll} contentContainerStyle={{paddingBottom: 6}}>
          <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => pick(() => navigation.navigate('NewChat', {secret}))}>
            <View style={[styles.rowIcon, {backgroundColor: accent}]}>
              <UserPlusIcon size={20} color={colors.onNeon} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowText}>{secret ? tr('Neuer Chat') : tr('Kontakt hinzufügen')}</Text>
              <Text style={styles.rowSub}>{tr('Einladen · Username · QR-Code')}</Text>
            </View>
          </Pressable>
          <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => pick(() => navigation.navigate('NewGroup', {secret}))}>
            <View style={styles.rowIconDark}>
              <GroupIcon size={20} color={accent} />
            </View>
            <Text style={[styles.rowText, styles.flex]}>{tr('Neue Gruppe')}</Text>
          </Pressable>

          {contacts.length ? <Text style={styles.section}>{tr('KONTAKTE')}</Text> : null}
          {contacts.map(c => (
            <Pressable
              key={c.id}
              style={({pressed}) => [styles.row, styles.contactRow, pressed && styles.pressed]}
              onPress={() => pick(() => navigation.navigate('Conversation', {chat: c, secret}))}>
              <Avatar chat={c} size={36} />
              <Text style={[styles.contactName, styles.flex]} numberOfLines={1}>
                {c.username}
              </Text>
            </Pressable>
          ))}
          {contacts.length ? (
            <Pressable style={({pressed}) => [styles.row, pressed && styles.pressed]} onPress={() => pick(() => navigation.navigate('Contacts', {secret}))}>
              <View style={styles.rowIconDark}>
                <UserIcon size={20} color={accent} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.rowText}>{tr('Kontakte verwalten')}</Text>
                <Text style={styles.rowSub}>{tr('Namen, Farben, Blockieren, Sicherheitsnummer')}</Text>
              </View>
            </Pressable>
          ) : null}

        </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

export const BOTTOM_NAV_SPACE = 100; // so viel Platz braucht eine Liste unten, damit nichts verdeckt wird

const styles = StyleSheet.create({
  wrap: {position: 'absolute', left: 12, right: 12},
  slot: {flex: 1, height: 54, alignItems: 'stretch', justifyContent: 'center'},
  slotInner: {flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 22, marginHorizontal: 2, paddingHorizontal: 2},
  badge: {position: 'absolute', top: 4, right: '18%', minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center'},
  badgeText: {color: colors.onNeon, fontSize: 11, fontWeight: '900'},
  labelBold: {fontWeight: '800'},
  glassBar: {flexDirection: 'row', alignItems: 'center', height: 70, borderRadius: 34, paddingHorizontal: 7},
  glassTint: {borderRadius: 34, borderWidth: 1},
  lens: {borderWidth: 1, borderRadius: 26},
  pearlShine: {position: 'absolute', top: 3, left: 9, right: 9, height: 20, borderRadius: 14},
  label: {color: colors.iconMuted, fontSize: 10.5, fontWeight: '700', marginTop: 2},
  plus: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 4,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 3},
    elevation: 6,
  },
  pressed: {opacity: 0.75},
  dimWrap: {flex: 1, justifyContent: 'flex-end'},
  dim: {position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.45)'},
  sheet: {
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '85%',
  },
  grab: {alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 12},
  sheetTitle: {color: colors.textPrimary, fontSize: 24, fontWeight: '900', letterSpacing: -0.5, marginBottom: 6},
  sheetScroll: {flexGrow: 0},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line},
  rowIcon: {width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14},
  rowIconDark: {width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 14, backgroundColor: colors.surfaceAlt},
  rowText: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '700'},
  rowSub: {color: colors.textSecondary, fontSize: 13, marginTop: 2},
  flex: {flex: 1},
  section: {color: colors.textMuted, fontSize: 12.5, fontWeight: '700', letterSpacing: 1.2, marginTop: 18, marginBottom: 2},
  contactRow: {paddingVertical: 8},
  contactName: {color: colors.textPrimary, fontSize: 16, fontWeight: '600', marginLeft: 12},
});
