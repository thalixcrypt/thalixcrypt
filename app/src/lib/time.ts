// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Uhrzeit-Anzeige wie in der Chat-Liste: heute "09:41", gestern "Gestern", diese Woche "Mo.", sonst "28.09."
import {getLang} from './i18n';

const WEEKDAYS = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_UK = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const en = () => getLang() === 'en';
const uk = () => getLang() === 'uk';
const pad = (n: number) => String(n).padStart(2, '0');

export function clock(ts: number) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function startOfDay(ts: number) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function listTime(ts: number, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
  if (days <= 0) {
    return clock(ts);
  }
  if (days === 1) {
    return en() ? 'Yesterday' : uk() ? 'Вчора' : 'Gestern';
  }
  if (days < 7) {
    return (en() ? WEEKDAYS_EN : uk() ? WEEKDAYS_UK : WEEKDAYS)[new Date(ts).getDay()];
  }
  const d = new Date(ts);
  return en() ? `${pad(d.getMonth() + 1)}/${pad(d.getDate())}` : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
}

// Trenner in der Unterhaltung: "HEUTE", "GESTERN", "MONTAG, 28.09."
const LONG_DAYS = ['SONNTAG', 'MONTAG', 'DIENSTAG', 'MITTWOCH', 'DONNERSTAG', 'FREITAG', 'SAMSTAG'];
const LONG_DAYS_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const LONG_DAYS_UK = ['НЕДІЛЯ', 'ПОНЕДІЛОК', 'ВІВТОРОК', 'СЕРЕДА', 'ЧЕТВЕР', "П'ЯТНИЦЯ", 'СУБОТА'];
export function dayLabel(ts: number, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86400000);
  if (days <= 0) {
    return en() ? 'TODAY' : uk() ? 'СЬОГОДНІ' : 'HEUTE';
  }
  if (days === 1) {
    return en() ? 'YESTERDAY' : uk() ? 'ВЧОРА' : 'GESTERN';
  }
  const d = new Date(ts);
  return en() ? `${LONG_DAYS_EN[d.getDay()]}, ${pad(d.getMonth() + 1)}/${pad(d.getDate())}` : `${(uk() ? LONG_DAYS_UK : LONG_DAYS)[d.getDay()]}, ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
}

export function sameDay(a: number, b: number) {
  return startOfDay(a) === startOfDay(b);
}
