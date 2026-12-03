// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {colors} from '../theme/colors';
import {t} from './i18n';

// Support-Konto (User 30.11., Entwurf docs/entwuerfe/support-app.png): ein Tipp öffnet den Chat mit @support.
// Noch kein Kontakt → Anfrage wird geschickt (support nimmt sofort an), der Chat öffnet sich gleich.
// Den Namen „support“ vergibt nur der Server-Betreiber (reserviert) → Schild „OFFIZIELL“ im Chat-Kopf.
export const SUPPORT = 'support';
export const isSupport = (name?: string | null) => (name || '').toLowerCase() === SUPPORT;

type Chat = {id: string; partner?: string; area?: string};
type Messenger = {
  realChats: Chat[];
  startChat(name: string, area: 'open' | 'secret'): Promise<{ok: true; chatId: string; status: string} | {ok: false; reason: string}>;
};
type Nav = {navigate: (route: 'Conversation', params: {chat: any; secret: boolean}) => void};

export async function openSupport(messenger: Messenger, openChats: Chat[], navigation: Nav, toast: (s: string) => void) {
  const known = openChats.find(c => isSupport(c.partner));
  if (known) {
    navigation.navigate('Conversation', {chat: known, secret: false});
    return;
  }
  const r = await messenger.startChat(SUPPORT, 'open');
  if (!r.ok) {
    toast(r.reason === 'offline' ? t('Keine Verbindung zum Server. Bist du im WLAN?') : t('Hat nicht geklappt. Bitte nochmal versuchen.'));
    return;
  }
  const chat = messenger.realChats.find(c => c.id === r.chatId);
  navigation.navigate('Conversation', {
    chat: chat ?? {
      id: r.chatId,
      username: SUPPORT,
      partner: SUPPORT,
      initials: '',
      avatarBg: colors.avBg,
      avatarFg: colors.avFg,
      lastMessage: '',
      time: '',
      unread: 0,
      messages: [],
      pending: r.status === 'pending',
      area: 'open',
    },
    secret: false,
  });
}
