// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useMemo, useRef, useState} from 'react';
import {View, Text, TextInput, FlatList, Pressable, StyleSheet, RefreshControl} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, monoFont, optik} from '../theme/colors';
import ChatRow from './ChatRow';
import HeaderIconButton from './HeaderIconButton';
import SkullIcon from './SkullIcon';
import {BOTTOM_NAV_SPACE} from './BottomNav';
import SecretBanner from './SecretBanner';
import HeaderMenu from './HeaderMenu';
import {ShieldIcon, LockOutlineIcon} from './icons';
import {useKillSwitch} from './KillSwitch';
import {useAreas} from '../lib/uiPrefs';
import {showUserCountSecret} from './UserCountButton';
import {checkQuietUpdate} from './UpdateBanner';
import type {Chat} from '../data/mockData';
import {t} from '../lib/i18n';
import {secretKind} from '../state/secretArea';
import ThemeBg from './ThemeBg';
import {useAppState} from '../state/AppState';
import {showNetStatus} from '../lib/netStatus';
import {firstTip} from './FirstTip';

// Gemeinsames Grundgeruest fuer "Chats" (offener Bereich, Neongruen)
// und "Geheimer Bereich" (Lila) – beide Mockups sind gleich aufgebaut.
// Kopfbereich seit 12.10. (User-Entwurf A): oben Logo + [Geheimer Bereich/Zurück] [Kill-Switch],
// darunter links "Ende-zu-Ende · PQ", rechts [Nutzer-Zähler] [Notizen] [Tresor] – dunkle Knöpfe mit grünem Symbol.

// Aussehen der dunklen Knöpfe (Geheimer Bereich, Zurück, Notizen, Tresor)
export const DARK_BUTTON = {backgroundColor: colors.surface, borderColor: colors.line, size: 54, radius: colors.glass ? 27 : 22} as const; // Glas: rund (0.78)

// Suche beim Runterziehen (User 31.10.): nur nach Kontakten – Username und selbst gewählter Name
function matchesSearch(c: Chat, q: string): boolean {
  if (!q) {
    return true;
  }
  const has = (x?: string) => !!x && x.toLowerCase().includes(q);
  return has(c.username) || has(c.handle);
}

type Props = {
  variant: 'open' | 'secret';
  chats: Chat[];
  emptyText: string;
  emptySlot?: React.ReactNode; // ersetzt emptyText, wenn es noch gar keine Chats gibt (0.72: Freunde-finden-Karte)
  onOpenChat: (chat: Chat) => void;
  // Knopf links neben dem Kill-Switch: Tresor (offen) bzw. Zurueck-Pfeil (geheim)
  secondButton: React.ReactNode;
  onWipe: () => void;
  onWipeDone?: () => void;
  onLongPressChat?: (chat: Chat) => void;
  topSlot?: React.ReactNode; // z.B. Hinweis auf Kontaktanfragen
  offline?: boolean;
  onSecret?: () => void; // Eintrag „Geheime Chats“ ganz oben in der Liste
  secretCount?: number; // neue geheime Nachrichten – Zahl am Eintrag (seit der SOS-Knopf das Schloss ersetzt)
  menu?: boolean; // Menü-Knopf hinter dem Namen (27.10., ersetzt das Zahnrad)
};

export default function ChatListLayout({
  variant,
  chats,
  emptyText,
  emptySlot,
  onOpenChat,
  secondButton,
  onWipe,
  onWipeDone,
  onLongPressChat,
  topSlot,
  offline,
  onSecret,
  secretCount,
  menu,
}: Props) {
  const insets = useSafeAreaInsets();
  const accent = variant === 'secret' ? colors.secretAccent : colors.neonGreen;
  const killSwitch = useKillSwitch({onWipe, onDone: onWipeDone});
  const areas = useAreas();

  const [search, setSearch] = useState<string | null>(null); // null = Suchfeld zu
  // Suchfeld erst nach dem Runterziehen (Tester 26.10., User 31.10.)
  const [barOpen, setBarOpen] = useState(false);
  const q = (search ?? '').trim().toLowerCase();
  const visibleChats = useMemo(() => chats.filter(c => matchesSearch(c, q)), [chats, q]);
  // Runterziehen = sofort neue Nachrichten abholen (0.80, User 23.10.)
  const {messenger} = useAppState();
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    setBarOpen(true);
    messenger.refreshNow().finally(() => setRefreshing(false));
  };
  // Tipp auf „Offline“ (0.80): Grund + Verbindungsprobe statt der Erklärseite
  const [probing, setProbing] = useState(false);
  const onOffline = () => {
    if (probing) {
      return;
    }
    setProbing(true);
    showNetStatus(messenger.netIssue, messenger.refreshNow).finally(() => setProbing(false));
  };
  const xTaps = useRef<number[]>([]);
  const tapX = () => {
    const now = Date.now();
    xTaps.current = [...xTaps.current.filter(t => now - t < 1500), now];
    if (xTaps.current.length >= 3) {
      xTaps.current = [];
      showUserCountSecret();
    }
  };
  // geheim (0.58): 3× schnell auf „pt“ → neueste Version suchen, auch wenn sie nicht allen angekündigt wurde
  const ptTaps = useRef<number[]>([]);
  const tapPt = () => {
    const now = Date.now();
    ptTaps.current = [...ptTaps.current.filter(t => now - t < 1500), now];
    if (ptTaps.current.length >= 3) {
      ptTaps.current = [];
      checkQuietUpdate();
    }
  };

  // „Geheime Chats“: fest über der Liste, scrollt nicht mit (User 26.10.)
  const secretEntry = onSecret ? (
    <Pressable
      style={({pressed}) => [styles.secretEntry, pressed && styles.fabPressed]}
      onPress={onSecret}
      accessibilityLabel={t('Geheime Chats')}>
      <View style={styles.secretIcon}>
        <LockOutlineIcon size={24} color={ON_SECRET} />
        {secretCount ? (
          <View style={styles.secretBadge}>
            <Text style={styles.secretBadgeText}>{secretCount > 9 ? '9+' : secretCount}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.flex}>
        <Text style={styles.secretTitle}>{t('Geheime Chats')}</Text>
        <Text style={styles.secretSub}>{secretKind() === 'pw' ? t('Mit Passwort geschützt') : t('Mit PIN geschützt')}</Text>
      </View>
    </Pressable>
  ) : null;

  return (
    <View
      ref={killSwitch.containerRef}
      collapsable={false}
      style={[styles.container, {paddingTop: insets.top + (variant === 'secret' ? 0 : 10)}]}>
      <ThemeBg />
      {variant === 'secret' && <SecretBanner />}

      {/* Kopfzeile: Logo + Knoepfe */}
      <View style={styles.header}>
        <View style={styles.logoRow}>
          <View style={[styles.logoDot, {backgroundColor: accent, shadowColor: accent}]} />
          {/* geheim (14.10.): 3× schnell auf das „x“ → Nutzerzahl */}
          <Text style={styles.logo}>
            thali
            <Text onPress={tapX} suppressHighlighting>
              x
            </Text>
            cry
            <Text onPress={tapPt} suppressHighlighting>
              pt
            </Text>
          </Text>
        </View>
        {/* Menü-Knopf direkt hinter dem Namen, unten bündig (User 28.10., Entwurf docs/entwuerfe/menue-knopf/vorschau.png Variante 2) */}
        {menu ? (
          <View style={styles.menuSlot}>
            <HeaderMenu />
          </View>
        ) : null}
        <View style={styles.headerButtons}>
          {secondButton}
          {/* Kill-Switch ausblendbar (01.11., Einstellungen → Sicherheit & Notfall) */}
          {areas.kill ? (
            <>
              {secondButton ? <View style={{width: 8}} /> : null}
              <View ref={killSwitch.buttonRef} collapsable={false}>
                <HeaderIconButton
                  backgroundColor={colors.danger}
                  size={54}
                  radius={22}
                  accessibilityLabel={t('Kill-Switch: viermal tippen, dann nach unten ziehen löscht alle Chats')}
                  onPress={() => firstTip('kill', killSwitch.buttonRef) || killSwitch.onPress()}>
                  <SkullIcon size={54} radius={22} badge />
                </HeaderIconButton>
              </View>
            </>
          ) : null}
        </View>
      </View>

      {/* nur bei Verbindungsproblemen eine Leiste unter dem Kopf */}
      {offline ? (
        <Pressable style={styles.offlineBar} onPress={onOffline} accessibilityLabel={t('Warum offline?')}>
          <ShieldIcon size={18} color={colors.warning} />
          <Text style={[styles.infoText, {color: colors.warning}]} numberOfLines={2}>
            {probing ? t('Prüfe Verbindung …') : t('Offline · Nachrichten warten')}
          </Text>
        </Pressable>
      ) : null}

      {/* User 31.10.: Runterziehen = nur ein leeres Suchfeld, links ✕ zum Schließen */}
      {barOpen ? (
        <View style={styles.searchRow}>
          <Pressable
            onPress={() => {
              setBarOpen(false);
              setSearch(null);
            }}
            hitSlop={12}
            accessibilityLabel={t('Suche schließen')}>
            <Text style={styles.searchClose}>✕</Text>
          </Pressable>
          <TextInput
            value={search ?? ''}
            onChangeText={setSearch}
            accessibilityLabel={t('Kontakt suchen')}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
          />
        </View>
      ) : null}

      {secretEntry}
      <FlatList
        data={visibleChats}
        keyExtractor={item => item.id}
        contentContainerStyle={{paddingBottom: BOTTOM_NAV_SPACE + insets.bottom}}
        ListHeaderComponent={
          topSlot ? <>{topSlot}</> : undefined
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={accent} colors={[colors.onNeon]} progressBackgroundColor={accent} />}
        renderItem={({item, index}) => {
          const row = (
            <ChatRow
              chat={item}
              accent={accent}
              onPress={() => onOpenChat(item)}
              onLongPress={onLongPressChat ? () => onLongPressChat(item) : undefined}
            />
          );
          // Glas-Optik (0.78): Chats zusammen auf einer Milchglas-Karte
          // key: rutscht ein Chat nach oben/unten, ändern sich die runden Ecken – Android behielt dabei den alten
          // Zuschnitt (overflow hidden) und die Zeile blieb leer. Neuer key = Zeile wird frisch aufgebaut.
          const first = index === 0;
          const last = index === visibleChats.length - 1;
          return colors.glass ? (
            <View
              key={(first ? 'f' : '') + (last ? 'l' : '') + 'g'}
              style={[
                styles.glassRow,
                first && styles.glassFirst,
                last && styles.glassLast,
                index > 0 && styles.glassSep,
              ]}>
              {row}
            </View>
          ) : (
            row
          );
        }}
        ListEmptyComponent={
          // noch nicht geladen (0.84) → nichts zeigen statt kurz „Noch keine Chats“ bzw. die Freunde-Karte
          !messenger.chatsLoaded ? undefined : chats.length === 0 && emptySlot ? (
            <>{emptySlot}</>
          ) : (
            <Text style={styles.empty}>{chats.length === 0 ? emptyText : t('Nichts gefunden.')}</Text>
          )
        }
      />


      {/* Leiste unten liegt als oberste Ebene über der App (GlobalNav, 27.10.) */}

      {/* Kill-Switch-Countdown schwebt ueber allem */}
      {killSwitch.overlay}
    </View>
  );
}

// Schrift/Symbol auf der Farbe des Geheimen Bereichs: in „Dark“ ist die fast weiß → dunkel (26.10.: Schloss war unsichtbar)
const ON_SECRET = optik === 'dunkel' ? '#0B0B0C' : '#FFFFFF';

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    height: 56,
  },
  logoRow: {flexDirection: 'row', alignItems: 'center'},
  logoDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
    marginRight: 10,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: {width: 0, height: 0},
  },
  logo: {color: colors.textPrimary, fontSize: 31, fontWeight: '800', letterSpacing: -0.8},
  headerButtons: {flexDirection: 'row', alignItems: 'center'},
  menuSlot: {flex: 1, alignItems: 'center', marginTop: 32}, // Zahnrad mittig zwischen Name und Knöpfen, unten (User 30.10.)
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 8,
  },
  info: {flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 10, paddingVertical: 8},
  infoText: {color: colors.textSecondary, fontSize: 14, marginLeft: 8, flexShrink: 1},
  infoStatus: {fontFamily: monoFont, fontWeight: '700', fontSize: 13},
  chips: {paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10},
  chip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    ...(colors.glass ? {borderWidth: 1, borderColor: colors.line} : null),
  },
  chipText: {color: colors.textOnSurface, fontSize: 13.5, fontWeight: '600'},
  chipTextActive: {color: colors.onNeon, fontWeight: '800'},
  offlineBar: {flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 6, paddingVertical: 8},
  searchChip: {paddingHorizontal: 12},
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 8,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: colors.surfaceAlt,
    ...(colors.glass ? {borderWidth: 1, borderColor: colors.line} : null),
  },
  searchInput: {flex: 1, color: colors.textPrimary, fontSize: 15.5, marginHorizontal: 10, paddingVertical: 0},
  searchClose: {color: colors.textSecondary, fontSize: 17, fontWeight: '700'},
  flex: {flex: 1},
  secretEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 14,
    marginTop: 10,
    marginBottom: 6,
    padding: 12,
    borderRadius: 22,
    backgroundColor: colors.secretAccent + '2E',
    borderWidth: 1,
    borderColor: colors.secretAccent + '66',
  },
  secretIcon: {width: 46, height: 46, borderRadius: 15, backgroundColor: colors.secretAccent, alignItems: 'center', justifyContent: 'center', marginRight: 12},
  secretBadge: {position: 'absolute', top: -7, right: -7, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 5, backgroundColor: colors.secretAccent, borderWidth: 2, borderColor: colors.background, alignItems: 'center', justifyContent: 'center'},
  secretBadgeText: {color: ON_SECRET, fontSize: 11.5, fontWeight: '800'},
  secretTitle: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '800'},
  secretSub: {color: colors.textSecondary, fontSize: 13.5, marginTop: 2},
  empty: {color: colors.textSecondary, textAlign: 'center', marginTop: 40, marginHorizontal: 40, lineHeight: 21},
  fab: {
    position: 'absolute',
    right: 20,
    width: 62,
    height: 62,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 4},
    elevation: 8,
  },
  fabPressed: {opacity: 0.85, transform: [{scale: 0.95}]},
  fabGlass: {backgroundColor: colors.navBar, borderWidth: 1, borderColor: colors.line, borderRadius: 31, shadowOpacity: 0.15, elevation: 0}, // Android: Schatten unter halbdurchsichtiger Fläche schimmert sonst durch
  glassRow: {marginHorizontal: 14, backgroundColor: colors.surface, borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.line, overflow: 'hidden'},
  glassFirst: {marginTop: 6, borderTopWidth: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24},
  glassLast: {borderBottomWidth: 1, borderBottomLeftRadius: 24, borderBottomRightRadius: 24},
  glassSep: {borderTopWidth: StyleSheet.hairlineWidth},
});
