// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zuhause-Link (thalixcrypt://zuhause/<code>) kam vor der Anmeldung an (18.11.): die Einführung wählt dann gleich
// „Nur Zuhause“ vor – auch wenn die Startfrage schon offen ist (Zuhörer); RootNavigator öffnet die Verbindung,
// sobald das Konto da ist.
let waiting = false;
const listeners = new Set<() => void>();
export const pairWaiting = () => waiting;
export const setPairWaiting = (v: boolean) => {
  waiting = v;
  listeners.forEach(l => l());
};
export function onPairWaiting(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
