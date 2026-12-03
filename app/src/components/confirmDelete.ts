// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import type {Chat} from '../data/mockData';
import {askConfirm} from './ConfirmSheet';
import {t} from '../lib/i18n';

// Gedrückt halten auf einen Chat → nachfragen → für BEIDE löschen (Entscheidung 02.10.)
export function confirmDeleteChat(
  chat: Chat,
  onDelete: (chatId: string) => void,
  group?: {amAdmin: boolean; onLeave: (chatId: string) => void},
) {
  if (chat.groupId && group) {
    // Gruppen (0.15): Admins können für alle löschen, alle können austreten
    askConfirm({
      title: chat.username,
      text: group.amAdmin
        ? t('Als Admin kannst du die Gruppe für alle löschen – oder nur selbst austreten.')
        : t('Wenn du austrittst, verschwindet die Gruppe bei dir und deine Nachrichten bei allen.'),
      actions: [
        ...(group.amAdmin ? [{label: t('Für alle löschen'), style: 'danger' as const, onPress: () => onDelete(chat.id)}] : []),
        {label: t('Gruppe verlassen'), style: 'danger', onPress: () => group.onLeave(chat.id)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
    return;
  }
  if (!chat.partner) {
    askConfirm({
      title: t('Beispiel-Chat'),
      text: t('Das ist ein erfundener Chat aus den Entwürfen. Alle Beispiele kannst du im Profil ausblenden.'),
      actions: [{label: t('Okay'), style: 'cancel'}],
    });
    return;
  }
  if (chat.pending) {
    askConfirm({
      title: t('Anfrage zurückziehen?'),
      text: t('Deine Anfrage an @{name} wird gelöscht.', {name: chat.partner ?? ''}),
      actions: [
        {label: t('Zurückziehen'), style: 'danger', onPress: () => onDelete(chat.id)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
    return;
  }
  askConfirm({
    title: t('Chat für beide löschen?'),
    text: t('Alle Nachrichten mit @{name} verschwinden – bei dir UND bei @{name}. Das lässt sich nicht rückgängig machen. Um wieder zu schreiben, braucht es eine neue Anfrage.', {name: chat.partner ?? ''}),
    actions: [
      {label: t('Für beide löschen'), style: 'danger', onPress: () => onDelete(chat.id)},
      {label: t('Abbrechen'), style: 'cancel'},
    ],
  });
}
