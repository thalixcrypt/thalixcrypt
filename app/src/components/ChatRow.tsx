// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {View, Text, Pressable, StyleSheet} from 'react-native';
import {colors, monoFont} from '../theme/colors';
import type {Chat} from '../data/mockData';
import {BellOffIcon, CheckIcon, DoubleCheckIcon, GroupIcon, TimerIcon, WarningIcon} from './icons';
import Avatar from './Avatar';
import {listTime} from '../lib/time';
import {shownText} from '../lib/shownText';
import SkullIcon from './SkullIcon';
import {askConfirm} from './ConfirmSheet';
import {useAppState} from '../state/AppState';
import {t, dateLocale} from '../lib/i18n';
import {useDraft} from '../lib/drafts';

type Props = {
  chat: Chat;
  onPress: () => void;
  onLongPress?: () => void; // gedrueckt halten → Chat loeschen
  accent?: string; // Neongruen im offenen Bereich, Lila im Geheimen Bereich
};

// Haken der letzten eigenen Nachricht in der Übersicht (0.84, User 24.10.) – gleiche Kapsel wie im Chat:
// ✓ grau = gesendet, ✓✓ grün = gelesen (Gruppe: mind. einer), ✓✓ türkis = Gruppe: alle gelesen
function LastTicks({chat}: {chat: Chat}) {
  const last = [...(chat.messages ?? [])].reverse().find(m => m.kind !== 'info');
  if (!last || !last.fromMe || (!chat.partner && !chat.groupId)) {
    return null;
  }
  if (last.status === 'sending') {
    return <TimerIcon size={13} color={colors.textMuted} />;
  }
  if (last.status === 'failed') {
    return <Text style={styles.failed}>!</Text>;
  }
  const others = Math.max(0, (chat.members?.length ?? 1) - 1);
  const n = chat.groupId ? (last.readBy ?? []).length : 0;
  const some = chat.groupId ? n > 0 : !!last.read;
  const all = chat.groupId ? others > 0 && n >= others : !!last.read;
  return (
    <View style={styles.tickCap}>
      {some ? (
        <DoubleCheckIcon size={14} color={chat.groupId && all ? colors.tickAll : colors.tickRead} />
      ) : (
        <CheckIcon size={10} color={colors.tickSent} strokeWidth={2.6} />
      )}
    </View>
  );
}

// Totenkopf-Hinweis (0.96, User 29.10., Entwurf docs/entwuerfe/totenkopf-hinweis.png, Variante B):
// drei Totenköpfe liegen über der Zeile, bis man sie antippt → Meldung, danach weg.
function WipedOverlay({chat}: {chat: Chat}) {
  const {messenger} = useAppState();
  const w = chat.wiped;
  if (!w) {
    return null;
  }
  const skulls = (size: number) => [0, 1, 2].map(i => <SkullIcon key={i} size={size} />);
  const d = new Date(w.at);
  const date = d.toLocaleDateString(dateLocale(), {day: '2-digit', month: '2-digit', year: 'numeric'});
  const time = d.toLocaleTimeString(dateLocale(), {hour: '2-digit', minute: '2-digit'});
  const name = chat.username;
  const open = () =>
    askConfirm({
      top: skulls(46),
      title: w.why === 'pin' ? t('{name} hat dreimal die falsche PIN eingegeben', {name}) : t('{name} hat den Totenkopf gedrückt', {name}),
      text: t('am {date} um {time} Uhr.', {date, time}) + '\n\n' + t('Alle Nachrichten, die du mit {name} geführt hast, wurden gelöscht.', {name}),
      actions: [{label: t('Verstanden'), onPress: () => messenger.setChatLook(chat.id, {wiped: null})}],
    });
  return (
    <Pressable style={({pressed}) => [styles.wiped, pressed && styles.wipedPressed]} onPress={open} accessibilityRole="button" accessibilityLabel={t('Hinweis: Nachrichten gelöscht')}>
      {skulls(40)}
    </Pressable>
  );
}

export default function ChatRow({chat, onPress, onLongPress, accent = colors.neonGreen}: Props) {
  const hasUnread = chat.unread > 0;
  const draft = useDraft(chat.id);

  return (
    <Pressable
      style={({pressed}) => [styles.row, pressed && styles.rowPressed]}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}>
      <View style={styles.avatar}>
        <Avatar chat={chat} size={52} radius={13} zoom />
        {chat.verified && (
          <View style={[styles.verifiedBadge, {backgroundColor: accent}]}>
            <CheckIcon size={11} color={colors.onNeon} />
          </View>
        )}
      </View>

      <View style={styles.middle}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, chat.nameColor ? {color: chat.nameColor} : null]} numberOfLines={1}>
            {chat.username}
          </Text>
          {chat.isGroup && (
            <View style={styles.nameIcon}>
              <GroupIcon size={15} color={colors.iconMuted} />
            </View>
          )}
          {chat.mutedUntil ? (
            <View style={styles.nameIcon}>
              <BellOffIcon size={15} color={colors.iconMuted} />
            </View>
          ) : null}
          {chat.disappearing && (
            <View style={styles.nameIcon}>
              <TimerIcon size={15} color={colors.neonGreen} />
            </View>
          )}
        </View>
        {draft.trim() ? (
          // nicht abgeschickter Text (User 30.10.): gelb statt der letzten Nachricht
          <Text style={[styles.lastMessage, styles.draftText]} numberOfLines={1}>
            <Text style={styles.draftLabel}>{t('Entwurf:')} </Text>
            {draft.trim().replace(/\s+/g, ' ')}
          </Text>
        ) : chat.warning ? (
          <View style={styles.warningRow}>
            <WarningIcon size={13} color={colors.warning} />
            <View style={styles.warnTicks}>
              <LastTicks chat={chat} />
            </View>
            <Text style={[styles.lastMessage, styles.warningText]} numberOfLines={1}>
              {shownText(chat.lastMessage)}
            </Text>
          </View>
        ) : (
          <View style={styles.lastRow}>
            <LastTicks chat={chat} />
            <Text style={[styles.lastMessage, styles.lastText, chat.pending && styles.pendingText]} numberOfLines={1}>
              {shownText(chat.lastMessage)}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.right}>
        <Text style={[styles.time, hasUnread && !chat.mutedUntil && {color: accent}]}>{chat.lastTs ? listTime(chat.lastTs) : chat.time}</Text>
        {hasUnread ? (
          <View style={[styles.badge, {backgroundColor: chat.mutedUntil ? colors.line : accent}]}>
            <Text style={[styles.badgeText, chat.mutedUntil ? {color: colors.textSecondary} : null]}>{chat.unread}</Text>
          </View>
        ) : (
          <View style={styles.badgePlaceholder} />
        )}
      </View>
      <WipedOverlay chat={chat} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  rowPressed: {backgroundColor: colors.surface},
  pendingText: {fontStyle: 'italic', color: colors.textMuted},
  avatar: {width: 52, height: 52, marginRight: 14},
  verifiedBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middle: {flex: 1},
  nameRow: {flexDirection: 'row', alignItems: 'center'},
  name: {color: colors.textPrimary, fontSize: 16.5, fontWeight: '700', flexShrink: 1},
  nameIcon: {marginLeft: 7},
  lastMessage: {color: colors.textSecondary, fontSize: 14, marginTop: 4},
  lastRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 6},
  warnTicks: {marginLeft: 5},
  lastText: {marginTop: 0, flexShrink: 1},
  tickCap: {backgroundColor: colors.tickCap, borderRadius: 8, height: 16, minWidth: 20, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center'},
  failed: {color: colors.dangerBright, fontSize: 13, fontWeight: '900'},
  warningRow: {flexDirection: 'row', alignItems: 'center', marginTop: 4},
  draftText: {color: colors.draft},
  draftLabel: {fontWeight: '700'},
  warningText: {color: colors.warning, marginTop: 0, marginLeft: 5, flexShrink: 1},
  right: {alignItems: 'flex-end', marginLeft: 10, minWidth: 44},
  time: {color: colors.textMuted, fontSize: 12, fontFamily: monoFont, fontWeight: '700'},
  badge: {
    marginTop: 7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {color: colors.onNeon, fontSize: 12, fontWeight: '800'},
  badgePlaceholder: {height: 29},
  wiped: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 8,
    right: 8,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.danger,
    backgroundColor: 'rgba(14,14,12,0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  wipedPressed: {opacity: 0.85},
});
