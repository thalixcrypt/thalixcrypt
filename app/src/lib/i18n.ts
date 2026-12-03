// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {I18nManager, NativeModules, Platform} from 'react-native';
import {EN} from './i18n.en';
import {UK} from './i18n.uk';

// Sprache der App (0.51): Deutsch, Englisch oder (0.101) Ukrainisch. Standard = Handy-Sprache (Deutsch nur, wenn das Handy deutsch ist),
// unter „Info“ fest wählbar. Texte stehen im Code auf Deutsch; t() liefert die englische Fassung aus i18n.en.ts.
// Fehlt eine Übersetzung, bleibt der deutsche Text stehen (nichts geht kaputt).
// Nicht übersetzt werden Dinge, die als Nachricht an andere Handys gehen (die zeigt jedes Handy selbst an).

export type Lang = 'de' | 'en' | 'uk';
export type LangPref = 'auto' | Lang;

function deviceLang(): Lang {
  try {
    const id =
      Platform.OS === 'android'
        ? String(I18nManager.getConstants().localeIdentifier ?? NativeModules.I18nManager?.localeIdentifier ?? '')
        : String(NativeModules.SettingsManager?.settings?.AppleLocale ?? NativeModules.SettingsManager?.settings?.AppleLanguages?.[0] ?? '');
    const loc = id || Intl.DateTimeFormat().resolvedOptions().locale || '';
    const l = loc.toLowerCase();
    return l.startsWith('de') ? 'de' : l.startsWith('uk') ? 'uk' : 'en';
  } catch {
    return 'de';
  }
}

// Land des Handys (z. B. „US“ aus en_US) – für die Notrufnummern im Alarm (30.11.)
export function deviceRegion(): string {
  try {
    const id =
      Platform.OS === 'android'
        ? String(I18nManager.getConstants().localeIdentifier ?? NativeModules.I18nManager?.localeIdentifier ?? '')
        : String(NativeModules.SettingsManager?.settings?.AppleLocale ?? '');
    const loc = id || Intl.DateTimeFormat().resolvedOptions().locale || '';
    const m = /[-_]([A-Za-z]{2})(?:$|[-_@])/.exec(loc);
    return m ? m[1].toUpperCase() : '';
  } catch {
    return '';
  }
}

let pref: LangPref = 'auto';
let current: Lang = deviceLang();
const listeners = new Set<(l: Lang) => void>();

export const getLang = () => current;
export const getLangPref = () => pref;
// für toLocaleDateString/-TimeString
// Kommazahl in der App-Sprache: Englisch mit Punkt, sonst Komma (01.12.)
export const decimal = (s: string | number) => (current === 'en' ? String(s) : String(s).replace('.', ','));
export const dateLocale = () => (current === 'en' ? 'en-GB' : current === 'uk' ? 'uk-UA' : 'de-DE');

export function setLangPref(p: LangPref) {
  pref = p;
  // Android-Teile (Video-Player, Kamera, Klingeln, Benachrichtigungs-Kanäle) sprechen dieselbe Sprache (0.55)
  try {
    NativeModules.Media?.setLang?.(p);
  } catch {}
  const next = p === 'auto' ? deviceLang() : p;
  if (next !== current) {
    current = next;
    listeners.forEach(l => l(next));
  }
}

export function onLangChange(fn: (l: Lang) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// t('Hallo {name}', {name: 'Lena'})
export function t(de: string, vars?: Record<string, string | number>): string {
  // Ukrainisch ohne Übersetzung → Englisch (verständlicher als Deutsch)
  let s = current === 'en' ? EN[de] ?? de : current === 'uk' ? UK[de] ?? EN[de] ?? de : de;
  if (vars) {
    for (const k of Object.keys(vars)) {
      s = s.split('{' + k + '}').join(String(vars[k]));
    }
  }
  return s;
}
