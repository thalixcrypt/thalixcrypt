// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {Text, StyleSheet, AppState as RNAppState} from 'react-native';
import HeaderIconButton from './HeaderIconButton';
import {askConfirm} from './ConfirmSheet';
import {getUserCount} from '../state/serverApi';
import {colors, monoFont} from '../theme/colors';
import {EARLY_TITLE, EARLY_TEXT} from '../lib/brand';
import {t} from '../lib/i18n';

// Nutzer-Zähler (User-Wunsch 12.10.): dunkler Knopf links von "Notizen", zeigt nur die Zahl aller Konten.
// Tipp → Hinweis. Abgefragt beim Öffnen und wenn die App aus dem Hintergrund kommt (sparsam, kein Dauer-Abfragen).

let lastCount: number | null = null; // bleibt beim Wechsel Chats ↔ Geheimer Bereich erhalten

// 9999 bleibt kurz, ab 10.000 mit Punkt, ab 1 Mio. abgekürzt
export function formatCount(n: number): string {
  if (n >= 1_000_000) {
    return (Math.floor(n / 100_000) / 10).toString().replace('.', ',') + ' Mio';
  }
  return n >= 10_000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.') : String(n);
}

// 14.10. (User): Knopf vorerst unsichtbar, bis es genug Nutzer gibt → später hier auf true stellen.
export const SHOW_USER_COUNT = false;

// Geheime Abfrage (14.10.): 3× schnell auf das „x“ im Namen oben → Nutzerzahl frisch vom Server holen und anzeigen
export async function showUserCountSecret() {
  const r = await getUserCount();
  if (r.ok) {
    lastCount = r.data.users;
  }
  const n = r.ok ? r.data.users : null;
  askConfirm({
    title: 'thalixcrypt',
    text:
      n === null
        ? t('Die Nutzerzahl kann gerade nicht abgerufen werden.')
        : n === 1
          ? t('Aktuell nutzt 1 Mensch thalixcrypt.')
          : t('Aktuell nutzen {n} Menschen thalixcrypt.', {n: formatCount(n)}),
    actions: [{label: 'OK', style: 'cancel'}],
  });
}

type ButtonLook = {backgroundColor: string; borderColor: string; size: number; radius: number};

export default function UserCountButton({look}: {look: ButtonLook}) {
  const [count, setCount] = useState<number | null>(lastCount);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await getUserCount();
      if (r.ok && alive) {
        lastCount = r.data.users;
        setCount(r.data.users);
      }
    };
    load();
    const sub = RNAppState.addEventListener('change', s => s === 'active' && load());
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  const shown = count === null ? '–' : formatCount(count);
  const onPress = () =>
    askConfirm({
      title: 'thalixcrypt',
      text:
        (count === null
          ? t('Die Nutzerzahl kann gerade nicht abgerufen werden.')
          : count === 1
            ? t('Aktuell nutzt 1 Mensch thalixcrypt und schützt seine Daten.')
            : t('Aktuell nutzen {n} Menschen thalixcrypt und schützen ihre Daten.', {n: formatCount(count)})) +
        `\n\n${t(EARLY_TITLE)}: ${t(EARLY_TEXT)}`,
      actions: [{label: 'OK', style: 'cancel'}],
    });

  return (
    <HeaderIconButton {...look} autoWidth accessibilityLabel={`${shown} Nutzer`} onPress={onPress}>
      <Text style={styles.count} numberOfLines={1}>
        {shown}
      </Text>
    </HeaderIconButton>
  );
}

const styles = StyleSheet.create({
  count: {color: colors.neonGreen, fontFamily: monoFont, fontWeight: '700', fontSize: 15, letterSpacing: -0.3},
});
