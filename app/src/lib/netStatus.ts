// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {askConfirm} from '../components/ConfirmSheet';
import {getHealth, lastServerAnswer} from '../state/serverApi';
import type {NetIssue} from '../messaging/useMessenger';
import {t} from './i18n';

// Tipp auf „Offline · Nachrichten warten“ (0.80, User 23.10.): zeigt, WAS zuletzt nicht ging und WARUM,
// wann zuletzt erfolgreich abgeholt wurde – und macht sofort eine Verbindungsprobe zum Server.

const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

function ago(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) {
    return t('vor {n} Sek.', {n: s});
  }
  const m = Math.round(s / 60);
  return m < 60 ? t('vor {n} Min.', {n: m}) : t('um {time}', {time: clockOf(ms).slice(0, 5)});
}

function reasonOf(i: NetIssue) {
  if (i.status) {
    return i.status >= 500 ? t('Der Server meldet einen Fehler (Code {code}).', {code: i.status}) : t('Der Server lehnt ab (Code {code}).', {code: i.status});
  }
  if (i.detail === 'timeout') {
    return t('Keine Antwort in der Wartezeit – Netz zu langsam oder unterwegs blockiert.');
  }
  if (i.detail === 'abgebrochen') {
    return t('Die Leitung wurde neu aufgebaut.');
  }
  if (i.detail) {
    return t('Kein Weg zum Server – kein Internet oder das Netz blockiert die Verbindung.') + ' (' + i.detail + ')';
  }
  return i.where === 'senden'
    ? t('Die Nachricht konnte nicht vorbereitet werden – der Schlüssel des Gegenübers war gerade nicht abrufbar.')
    : t('Kein Weg zum Server – kein Internet oder das Netz blockiert die Verbindung.');
}

export async function showNetStatus(issue: NetIssue | null, reconnect: () => Promise<void>) {
  const lastOkAt = lastServerAnswer(); // vor der Probe merken
  const t0 = Date.now();
  const probe = await getHealth();
  const ms = Date.now() - t0;
  const where = issue ? {abholen: t('Nachrichten abholen'), senden: t('Nachricht senden'), foto: t('Foto/Datei hochladen')}[issue.where] : '';
  const lines = [
    issue ? t('Zuletzt nicht geklappt: {what} um {time}', {what: where, time: clockOf(issue.at)}) : '',
    issue ? t('Grund: {why}', {why: reasonOf(issue)}) : '',
    t('Letzte Antwort vom Server: {when}', {when: lastOkAt ? ago(lastOkAt) : t('noch keine seit dem Start')}),
    probe.ok
      ? t('Verbindungsprobe jetzt: ✓ Server antwortet ({ms} ms)', {ms})
      : t('Verbindungsprobe jetzt: ✕ keine Antwort') + (probe.detail ? ' (' + probe.detail + ')' : probe.status ? ' (' + probe.status + ')' : ''),
  ].filter(Boolean);
  askConfirm({
    title: probe.ok ? t('Server erreichbar') : t('Keine Verbindung zum Server'),
    text: lines.join('\n\n'),
    actions: [
      {label: t('Jetzt neu verbinden'), onPress: () => reconnect().catch(() => {})},
      {label: t('OK'), style: 'cancel'},
    ],
  });
}
