// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {askConfirm} from '../components/ConfirmSheet';
import {t} from './i18n';
import {MUTE_FOREVER} from '../messaging/useMessenger';

// Stummschalten (0.79, User 23.10., Entwurf docs/entwuerfe/stummschalten.png): 8 Stunden · 1 Woche · Immer.
// Schlüssel: Gruppe 'g:<gid>', Person = Username klein (gilt offen + geheim gemeinsam). Anrufe klingeln weiter.
export const muteKeyOf = (c: {groupId?: string; partner?: string}) =>
  c.groupId ? 'g:' + c.groupId : c.partner ? c.partner.trim().toLowerCase() : '';

export const mutedUntil = (mutes: Record<string, number>, key: string) => {
  const until = key ? mutes[key] ?? 0 : 0;
  return until > Date.now() ? until : 0;
};

const pad = (n: number) => String(n).padStart(2, '0');
// „Stumm“ bzw. „Stumm bis 30.10., 09:41“ (heute: nur Uhrzeit)
export function muteText(until: number) {
  if (until >= MUTE_FOREVER / 2) {
    return t('Stumm');
  }
  const d = new Date(until);
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = new Date().toDateString() === d.toDateString();
  return t('Stumm bis {when}', {when: today ? time : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}., ${time}`});
}

export function askMute(name: string, key: string, mutes: Record<string, number>, setMute: (key: string, until: number | null) => void) {
  const until = mutedUntil(mutes, key);
  if (until) {
    askConfirm({
      title: muteText(until),
      text: t('{name} ist stummgeschaltet: keine Benachrichtigung und kein Ton für neue Nachrichten. Anrufe klingeln trotzdem.', {name}),
      actions: [
        {label: t('Stumm aufheben'), onPress: () => setMute(key, null)},
        {label: t('Abbrechen'), style: 'cancel'},
      ],
    });
    return;
  }
  askConfirm({
    title: t('{name} stummschalten', {name}),
    text: t('Keine Benachrichtigung und kein Ton für neue Nachrichten. Ungelesene siehst du weiter in der Liste. Anrufe klingeln trotzdem.'),
    actions: [
      {label: t('8 Stunden'), onPress: () => setMute(key, Date.now() + 8 * 3600e3)},
      {label: t('1 Woche'), onPress: () => setMute(key, Date.now() + 7 * 86400e3)},
      {label: t('Immer'), onPress: () => setMute(key, MUTE_FOREVER)},
      {label: t('Abbrechen'), style: 'cancel'},
    ],
  });
}
