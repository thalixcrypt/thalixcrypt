// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {t, getLang} from './i18n';

// Gespeicherte Hinweis- und Vorschautexte auf Englisch zeigen (0.71, User 21.10.: „unter Englisch sind weiterhin deutsche Hinweise“).
// Die App legt diese Texte auf Deutsch ab (Chatliste „Du: …“, „📷 Foto“, Hinweiszeilen wie „Du hast verschwindende Nachrichten
// auf 1 Woche gestellt.“). Gespeichert bleibt Deutsch – übersetzt wird nur beim Anzeigen. Nachrichten anderer Leute bleiben,
// wie sie sind: übersetzt werden nur feste Texte der App.
const TTL = /^(Du hast|(.+) hat) verschwindende Nachrichten auf (1 Stunde|1 Tag|1 Woche|4 Wochen) gestellt\.$/;

function body(s: string): string {
  const exact = t(s);
  if (exact !== s) {
    return exact;
  }
  const m = TTL.exec(s);
  if (m) {
    return m[2]
      ? t('{n} hat verschwindende Nachrichten auf {d} gestellt.', {n: m[2], d: t(m[3])})
      : t('Du hast verschwindende Nachrichten auf {d} gestellt.', {d: t(m[3])});
  }
  const moved = /^(Du hast|(.+) hat) diesen Chat in den Geheimen Bereich verschoben\.$/.exec(s); // 26.10.
  if (moved) {
    return moved[2] ? t('{n} hat diesen Chat in den Geheimen Bereich verschoben.', {n: moved[2]}) : t('Du hast diesen Chat in den Geheimen Bereich verschoben.');
  }
  const sos = /^🆘 NOTFALL – (.+) braucht Hilfe\.( Standort: \S+| \(Standort nicht verfügbar\))$/.exec(s); // 26.10.
  if (sos) {
    return t('🆘 NOTFALL – {name} braucht Hilfe', {name: sos[1]});
  }
  const ok = /^✓ Entwarnung – (.+) ist in Sicherheit\.$/.exec(s);
  if (ok) {
    return t('✓ Entwarnung – {name} ist in Sicherheit.', {name: ok[1]});
  }
  if (s === '📷 Foto') {
    return '📷 ' + t('Foto');
  }
  const voice = /^🎤 Sprachnachricht( \(\d+:\d\d\))?$/.exec(s);
  if (voice) {
    return '🎤 ' + t('Sprachnachricht') + (voice[1] ?? '');
  }
  if (s === 'Alle Nachrichten gelöscht') {
    return t('Alle Nachrichten gelöscht');
  }
  if (s === '📎 Datei') {
    return '📎 ' + t('Datei');
  }
  return s;
}

// Für Chatliste (Vorschau) und Hinweiszeilen im Chat
export function shownText(s: string | undefined): string {
  if (!s || getLang() === 'de') {
    return s ?? '';
  }
  if (s.startsWith('Du: ')) {
    return t('Du: ') + body(s.slice(4));
  }
  return body(s);
}
