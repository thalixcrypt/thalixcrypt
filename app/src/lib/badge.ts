// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules, Platform} from 'react-native';
import {putBadge} from '../state/serverApi';

// Zahl am App-Symbol (0.94, User 29.10.): alle ungelesenen Nachrichten (offen + geheim, User-Wahl), ohne stummgeschaltete.
// iPhone: die App setzt die Zahl selbst. Android: Zahl kommt mit der Benachrichtigung (notification_count) –
// eine Zahl ohne Benachrichtigung kann Android nicht anzeigen. Der Server bekommt nur die Anzahl, damit er bei
// geschlossener App von dort aus weiterzählen kann.
const native = NativeModules.Photo as {setBadge?: (n: number) => void} | undefined;

let sent: {token: string; n: number} | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let wasActive = true;
let last: {token: string; n: number} | null = null;

export function updateBadge(token: string | null, n: number, active: boolean) {
  // nach Rückkehr aus dem Hintergrund einmal neu melden – der Server hat inzwischen evtl. weitergezählt
  if (active && !wasActive) {
    sent = null;
  }
  wasActive = active;
  last = token ? {token, n} : null;
  if (timer) {
    clearTimeout(timer);
  }
  if (!token) {
    return;
  }
  if (Platform.OS === 'ios') {
    native?.setBadge?.(n);
  }
  // kurz warten: beim Öffnen eines Chats ändert sich die Zahl mehrmals hintereinander
  timer = setTimeout(() => {
    timer = null;
    if (sent?.token === token && sent.n === n) {
      return;
    }
    putBadge(token, n)
      .then(() => {
        sent = {token, n};
      })
      .catch(() => {}); // offline → beim nächsten Wechsel oder Öffnen nochmal
  }, 800);
}

// Nachricht kam in einem gerade offenen Chat an (21.11.): die Zahl bleibt gleich, der Server hat aber schon 1 dazugezählt
// (und würde sonst nach 1 Std. an „ungelesene“ Nachrichten erinnern) → dieselbe Zahl noch einmal melden
export function badgeDirty() {
  sent = null;
  if (last && wasActive) {
    updateBadge(last.token, last.n, true);
  }
}
