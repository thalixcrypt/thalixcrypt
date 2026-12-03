// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {t} from './i18n';

// Schnellantworten (User 31.10., Entwurf docs/entwuerfe/schnellantworten.png): feste Liste, nicht bearbeitbar.
// Gehen als ganz normale Textnachricht raus – keine neue Nachrichtenart, ältere Apps verstehen sie.
export const chatReplies = () => [
  t('Melde mich später'),
  t('Bin im Auto'),
  t('Vielen Dank'),
  t('Ruf dich gleich zurück'),
  t('Bin gerade in einem Termin'),
  t('Bin gleich da'),
  t('Alles gut bei mir'),
  t('Ok, passt'),
];

// Anruf mit Nachricht ablehnen
export const callReplies = () => [
  t('Ruf dich gleich zurück'),
  t('Bin im Auto'),
  t('Bin gerade in einem Termin'),
  t('Kann gerade nicht telefonieren'),
  t('Melde mich später'),
];
