// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ChatListLayout, {DARK_BUTTON} from '../components/ChatListLayout';
import NamePrompt from '../components/NamePrompt';
import HeaderIconButton from '../components/HeaderIconButton';
import {BackArrowIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {confirmDeleteChat} from '../components/confirmDelete';
import {inChatList} from '../data/mockData';
import {t} from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'SecretArea'>;

// Geheimer Bereich: gleicher Aufbau wie "Chats", aber Lila, mit Warnstreifen-Banner
// und neongruenem Zurueck-Pfeil (fuehrt zurueck in den offenen Bereich).
export default function SecretAreaScreen({navigation}: Props) {
  const {secretChats, wipeAllChats, messenger, username, authLost} = useAppState();

  return (
    <>
    <ChatListLayout
      variant="secret"
      chats={secretChats.filter(inChatList)}
      emptyText={t('Keine geheimen Chats. Mit + startest du einen Chat, der nur hier im Geheimen Bereich auftaucht.')}
      onOpenChat={chat => navigation.navigate('Conversation', {chat, secret: true})}
      onLongPressChat={chat =>
        confirmDeleteChat(chat, messenger.deleteChat, {
          amAdmin: (chat.admins ?? []).some(a => a.toLowerCase() === username.toLowerCase()),
          onLeave: messenger.leaveGroup,
        }, messenger.deleteContact)
      }
      offline={!messenger.online && !authLost} // 01.12.: abgelaufene Anmeldung zeigt die Karte, nicht „Offline“
      onWipe={wipeAllChats}
      onWipeDone={() => navigation.replace('Chats')}
      secondButton={
        <HeaderIconButton
          {...DARK_BUTTON}
          accessibilityLabel={t('Zurück in den offenen Bereich')}
          onPress={() => navigation.replace('Chats')}>
          <BackArrowIcon size={28} color={colors.neonGreen} />
        </HeaderIconButton>
      }
    />
    <NamePrompt secret />
    </>
  );
}
