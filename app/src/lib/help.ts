// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Hilfe-Seite auf der Webseite (24.11.): /hilfe bzw. /help, jede Frage hat eine feste Kennung (#id, in beiden Sprachen gleich).
// Ukrainisch gibt es dort nicht → Englisch.
import {Linking} from 'react-native';
import {getLang} from './i18n';

export type HelpTopic = 'zuhause-antwortet-nicht' | 'home-assistant' | 'durchsage' | 'sensor' | 'benachrichtigungen' | 'keine-nachrichten' | 'schluessel' | 'pihole-update'
  // Bildanleitungen (30.11.): oben auf /hilfe, Kennung b-<anleitung>
  | 'b-zuhause' | 'b-kontakt' | 'b-geheim' | 'b-totenkopf' | 'b-sos' | 'b-familie' | 'b-alarm' | 'b-durchsage' | 'b-sensor' | 'b-pruefen';

export function helpUrl(topic?: HelpTopic): string {
  const de = getLang() === 'de';
  // app=1: die Seite zeigt unten „Zurück zur App“ (Link thalixcrypt://hilfe holt die App wieder nach vorne)
  return `https://thalixcrypt.de/${de ? 'hilfe?lang=de' : 'help?lang=en'}&app=1${topic ? '#' + topic : ''}`;
}

export function openHelp(topic?: HelpTopic) {
  Linking.openURL(helpUrl(topic)).catch(() => {});
}

// Hilfe-Knöpfe (02.12., Entwurf docs/entwuerfe/hilfe-knopf.png): eigene Seite je Bildanleitung, erst Bilder, dann „Kurz erklärt“
export type Guide = 'zuhause' | 'kontakt' | 'geheim' | 'totenkopf' | 'sos' | 'familie' | 'alarm' | 'durchsage' | 'sensor' | 'pruefen';

export function guideUrl(g: Guide): string {
  const de = getLang() === 'de';
  return `https://thalixcrypt.de/${de ? 'hilfe' : 'help'}/${g}?lang=${de ? 'de' : 'en'}&app=1`;
}

export function openGuide(g: Guide) {
  Linking.openURL(guideUrl(g)).catch(() => {});
}

// Ausführliche Einrichtung mit „Zu Home Assistant hinzufügen“ (29.12.: vorher /zuhause = immer deutsch und beim eigenen Server
// auf dessen Adresse). step2 = die App ist schon da, gleich beim Add-on anfangen.
export function homeSetupUrl(step2 = false): string {
  return `https://thalixcrypt.de/${getLang() === 'de' ? 'zuhause?lang=de' : 'home/setup?lang=en'}&app=1${step2 ? '#schritt2' : ''}`;
}

// KI-Assistent verbinden (12.12., Entwurf docs/entwuerfe/ki-agent-app.png): Anleitung /ki-agent bzw. /ai-agent.
// Der eigene Username steht hinter dem # – diesen Teil schickt der Browser nie an den Server, die Seite trägt ihn ins Feld ein.
export function openAgentGuide(user?: string) {
  const de = getLang() === 'de';
  const u = user && /^[A-Za-z0-9_.-]{1,40}$/.test(user) ? `#u=${encodeURIComponent(user)}` : '';
  Linking.openURL(`https://thalixcrypt.de/${de ? 'ki-agent?lang=de' : 'ai-agent?lang=en'}&app=1${u}`).catch(() => {});
}
