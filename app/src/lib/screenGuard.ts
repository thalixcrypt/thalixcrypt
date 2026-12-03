// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {NativeModules} from 'react-native';

// Screenshot-Sperre im Geheimen Bereich (01.11., User: „Kopieren im geheimen Chat ja, Screenshots aber nicht“).
// Android: FLAG_SECURE (Screenshot/Bildschirmaufnahme schwarz, kein Bild in der App-Übersicht).
// iPhone: Screenshots kann man nicht sperren – dort legt die App beim Verlassen ein Deckblatt über alles (0.132),
// damit die App-Übersicht keinen geheimen Chat zeigt.
// Zähler, weil beim Wechsel zwischen zwei geheimen Seiten kurz beide gemeldet sind.
let count = 0;

type Native = {setSecure?: (on: boolean) => void; setCoverAll?: (on: boolean) => void} | undefined;
const set = (on: boolean) => (NativeModules.Photo as Native)?.setSecure?.(on);

// Schalter „Vorschau beim App-Wechsel verdecken“ (0.132, User 17.11., Entwurf docs/entwuerfe/sicherheit-passwort-vorschau.png):
// auch offene Chats verdecken. iPhone: Deckblatt; Android ab 13: kein Vorschaubild (Screenshots bleiben erlaubt).
export function applyCoverAll(on: boolean) {
  (NativeModules.Photo as Native)?.setCoverAll?.(on);
}

export function guardScreen(): () => void {
  if (count++ === 0) {
    set(true);
  }
  let done = false;
  return () => {
    if (done) {
      return;
    }
    done = true;
    if (--count === 0) {
      set(false);
    }
  };
}
