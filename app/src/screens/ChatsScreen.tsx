// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {clearHomeOwner, currentHomeBot, expectHome, isExpectedHome, setHomeBot} from '../home/homeStore';
import HomeJoinCards from '../components/HomeJoinCard';
import HomeConnectCard, {useHomeConnectCard} from '../components/HomeConnectCard';
import HomeInviteCard, {isHomeInvite} from '../components/HomeInviteCard';
import {clock} from '../lib/time';
import {Text, Pressable, StyleSheet} from 'react-native';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors} from '../theme/colors';
import ChatListLayout from '../components/ChatListLayout';
import NamePrompt from '../components/NamePrompt';
import SosButton, {SOS_ORANGE} from '../components/SosButton';
import RequestsBanner from '../components/RequestsBanner';
import {confirmDeleteChat} from '../components/confirmDelete';
import {inChatList} from '../data/mockData';
import {useAppState} from '../state/AppState';
import {BackupReminder} from '../notes/ui/AreaShell';
import {useAreas} from '../lib/uiPrefs';
import {t} from '../lib/i18n';
import FindFriendsCard from '../components/FindFriendsCard';
import TermsChangedCard from '../components/TermsChangedCard';
import NotifCard from '../components/NotifCard';
import {useNotifCard} from '../lib/push';
import {isSupport} from '../lib/support';
import {createMMKV} from 'react-native-mmkv';

// Einladen-Karte über der Liste (25.12., Entwurf docs/entwuerfe/neue-nutzer.png): seit 03.12. hat jedes neue Konto den
// Support-Chat → die Karte für die leere Liste sah niemand mehr. Sie bleibt, bis ein Chat mit einem echten Menschen da ist.
const ui = createMMKV({id: 'cipher.ui'});
const botName = (n?: string) => !!n && (isSupport(n) || /(_zuhause|_home)$/i.test(n) || n.toLowerCase() === (currentHomeBot() || '').toLowerCase());
import AuthLostCard from '../components/AuthLostCard';
import {NinaInviteCard, NinaWarnCards} from '../components/NinaCards';
import {startNina} from '../lib/nina';
import {askConfirm} from '../components/ConfirmSheet';
import {shareInviteLink, shareMyName, scanInviteCode} from '../lib/invite';

type Props = NativeStackScreenProps<RootStackParamList, 'Chats'>;

// Offener Bereich: Neongruen, lila Schloss-Knopf fuehrt zur PIN-Abfrage.
// Ueber dem Schloss schwebt die Anzahl neuer Nachrichten im Geheimen Bereich (User-Wunsch 02.10.).
// Ab 0.8: "+" unten rechts = neuer Chat, oben Hinweis auf Kontaktanfragen, gedrueckt halten = loeschen.
export default function ChatsScreen({navigation}: Props) {
  const {openChats, secretChats, wipeAllChats, messenger, username, notebook, authLost} = useAppState();
  const notifCard = useNotifCard();
  const secretUnread = secretChats.reduce((sum, c) => sum + c.unread, 0);
  const areas = useAreas(); // beide ausgeblendet → keine Sicherungs-Erinnerung (26.10.)
  useEffect(() => startNina(), []); // NINA (20.12.): Abo abgleichen + Warnungen holen
  const [laterNow, setLaterNow] = useState(false); // Erinnerung in dieser Sitzung weggeklickt
  const [inviteBusy, setInviteBusy] = useState(false);
  const [findNote, setFindNote] = useState('');
  const [findLater, setFindLater] = useState(() => (ui.getNumber('findLater') ?? 0) > Date.now());
  const listed = openChats.filter(inChatList);
  const hasHuman = [...openChats, ...secretChats].some(c => c.isGroup || (c.partner && !botName(c.partner)));
  const findTop = messenger.chatsLoaded && listed.length > 0 && !hasHuman && !findLater;
  const hideFind = () => {
    ui.set('findLater', Date.now() + 7 * 86400e3);
    setFindLater(true);
  };

  const [connectCard, hideConnect] = useHomeConnectCard();
  // Familien-Link angenommen (31.12.): Lädt mich das Zuhause dieses Besitzers dann ein, ohne weitere Frage annehmen.
  // Habe ich schon ein anderes Zuhause, bleibt es bei der Karte mit Nachfrage.
  const taking = useRef('');
  useEffect(() => {
    const r = messenger.incoming.find(x => isHomeInvite(x) && isExpectedHome(x.from));
    if (!r || currentHomeBot() || taking.current === r.id) {
      return;
    }
    taking.current = r.id;
    expectHome(r.from);
    messenger.acceptRequest(r, 'open').then(ok => {
      if (ok) {
        clearHomeOwner();
      } else {
        taking.current = ''; // beim nächsten Abgleich erneut
      }
    });
  }, [messenger, messenger.incoming]);

  // Freunde finden (0.72): Karte in der leeren Chatliste
  const invite = async () => {
    setFindNote('');
    setInviteBusy(true);
    const ok = await shareInviteLink(messenger.createInvite, 'open');
    setInviteBusy(false);
    if (!ok) {
      setFindNote(t('Keine Verbindung zum Server. Bist du im WLAN?'));
    }
  };
  const qr = () => {
    setFindNote('');
    askConfirm({
      title: t('QR-Code'),
      text: t('Einer zeigt seinen Code, der andere scannt ihn.'),
      actions: [
        {label: t('Meinen Code zeigen'), onPress: () => navigation.navigate('InviteQr', {})},
        {
          label: t('Code scannen'),
          onPress: async () => {
            const r = await scanInviteCode();
            if (r && 'token' in r) {
              navigation.navigate('Invite', {token: r.token, home: r.home});
            } else if (r) {
              setFindNote(r.error);
            }
          },
        },
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
  };

  return (
    <>
    <ChatListLayout
      variant="open"
      chats={listed}
      emptyText={t('Noch keine Chats. Tipp unten auf + und schreib jemanden über den Username an – oder lade Freunde per Link oder QR-Code ein.')}
      emptySlot={
        <FindFriendsCard
          username={username}
          busy={inviteBusy}
          note={findNote}
          onInvite={invite}
          onUsername={() => navigation.navigate('NewChat', {focus: 'username'})}
          onQr={qr}
          onShareName={() => shareMyName(username)}
        />
      }
      onOpenChat={chat => navigation.navigate('Conversation', {chat})}
      onLongPressChat={chat =>
        confirmDeleteChat(chat, messenger.deleteChat, {
          amAdmin: (chat.admins ?? []).some(a => a.toLowerCase() === username.toLowerCase()),
          onLeave: messenger.leaveGroup,
        }, messenger.deleteContact)
      }
      onWipe={wipeAllChats}
      offline={!messenger.online && !authLost} // 01.12.: abgelaufene Anmeldung zeigt die Karte, nicht „Offline“
      onSecret={() => navigation.navigate('Pin')} // neue Aufteilung: Eintrag „Geheime Chats“
      menu
      topSlot={
        <>
        <AuthLostCard onLoggedOut={() => navigation.reset({index: 0, routes: [{name: 'Onboarding'}]})} />
        <TermsChangedCard onRead={() => navigation.navigate('Legal', {kind: 'nutzung'})} />
        <NotifCard />
        <HomeJoinCards />
        {connectCard ? <HomeConnectCard onCode={() => navigation.navigate('HomePair', {})} onClose={hideConnect} /> : null}
        {findTop ? (
          <FindFriendsCard
            username={username}
            busy={inviteBusy}
            note={findNote}
            onInvite={invite}
            onUsername={() => navigation.navigate('NewChat', {focus: 'username'})}
            onQr={qr}
            onShareName={() => shareMyName(username)}
            onClose={hideFind}
          />
        ) : null}
        <NinaWarnCards />
        {notifCard || connectCard ? null : <NinaInviteCard onYes={() => navigation.navigate('Nina')} />}
        {messenger.sosActive ? (
          <Pressable
            style={({pressed}) => [styles.sosBar, pressed && styles.pressed]}
            onPress={() =>
              askConfirm({
                title: t('Bist du in Sicherheit?'),
                text: t('Deine Notfall-Kontakte bekommen eine Entwarnung.'),
                actions: [
                  {label: t('Ja, Entwarnung senden'), onPress: () => messenger.endSos(username)},
                  {label: t('Abbrechen'), style: 'cancel'},
                ],
              })
            }>
            <Text style={styles.sosBarText}>{t('🆘 Notruf aktiv seit {time}', {time: clock(messenger.sosActive.at)})}</Text>
            <Text style={styles.sosBarBtn}>{t('Ich bin in Sicherheit')}</Text>
          </Pressable>
        ) : null}
        {messenger.incoming.filter(isHomeInvite).map(r => (
          <HomeInviteCard
            key={r.id}
            req={r}
            onAccept={async req => {
              const ok = await messenger.acceptRequest(req, 'open');
              const old = currentHomeBot();
              if (ok && old && old.toLowerCase() !== req.from.toLowerCase()) {
                // schon ein anderes Zuhause (18.11.): die App zeigt eins – fragen, ob gewechselt wird
                askConfirm({
                  title: t('Zu diesem Zuhause wechseln?'),
                  text: t('Die App zeigt ein Zuhause an. {old} bleibt als Kontakt erhalten, du kannst später zurückwechseln, indem du dort eine neue Einladung annimmst.', {old}),
                  actions: [
                    {label: t('Wechseln'), onPress: () => setHomeBot(req.from, true)},
                    {label: t('Bisheriges behalten'), style: 'cancel'},
                  ],
                });
              }
              return ok;
            }}
            onDecline={req => messenger.declineRequest(req.id, false)}
            onDone={() => navigation.navigate('Home', {tab: true} as never)}
          />
        ))}
        <RequestsBanner
          names={messenger.incoming.filter(r => !isHomeInvite(r)).map(r => r.from)}
          outgoingCount={messenger.outgoing.length}
          accent={colors.neonGreen}
          onPress={() => navigation.navigate('Requests')}
        />
        </>
      }
      secondButton={areas.sos ? <SosButton /> : null} // SOS-Notruf (26.10.) statt Schloss; ausblendbar seit 01.11.
      secretCount={secretUnread}
    />
    <BackupReminder
      visible={notebook.reminderDue && !laterNow && (areas.notes || areas.vault)}
      lastBackup={notebook.prefs.lastBackup}
      onBackup={() => {
        notebook.snoozeReminder();
        navigation.navigate('Backup');
      }}
      onLater={() => {
        notebook.snoozeReminder();
        setLaterNow(true);
      }}
    />
    <NamePrompt />
    </>
  );
}

const styles = StyleSheet.create({
  sosBar: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 14, marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: SOS_ORANGE},
  sosBarText: {color: '#111', fontWeight: '800', fontSize: 14.5, flexShrink: 1, marginRight: 8},
  sosBarBtn: {color: '#4fd17a', backgroundColor: '#111', fontWeight: '800', fontSize: 13, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, overflow: 'hidden'},
  pressed: {opacity: 0.8},
});
