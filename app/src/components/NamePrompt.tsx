// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {HOME_NAME} from './HomeInviteCard';
import {useIsFocused} from '@react-navigation/native';
import {useAppState} from '../state/AppState';
import {PersonSheet} from './LookSheets';
import {isSupport} from '../lib/support';

// Direkt nach dem Verbinden (0.37): „Wie willst du @… nennen?“ – einmal pro neuem Kontakt, „Später“ geht immer.
// Nur für Kontakte, die im gerade offenen Bereich einen Chat haben (Geheimes taucht im offenen Bereich nie auf).
export default function NamePrompt({secret}: {secret?: boolean}) {
  const {openChats, secretChats, messenger} = useAppState();
  const focused = useIsFocused(); // nur auf der sichtbaren Chatliste, nicht über anderen Seiten
  const next = (secret ? secretChats : openChats).find(c => c.partner && !c.pending && !HOME_NAME.test(c.partner) && !isSupport(c.partner) && !messenger.people[c.partner.toLowerCase()]?.asked); // Zuhause-Konten (18.11.) + Support (01.12.) ohne Spitznamen-Frage
  if (!focused || !next || !next.partner) {
    return null;
  }
  const handle = next.partner;
  return (
    <PersonSheet
      visible
      first
      handle={handle}
      onSave={(nick, color, pat) => messenger.setPerson(handle, {nick: nick || undefined, color, pat, asked: true})}
      onClose={() => messenger.setPerson(handle, {asked: true})}
    />
  );
}
