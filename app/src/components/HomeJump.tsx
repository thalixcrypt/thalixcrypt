// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Geführter Sprung nach Home Assistant (Punkt 6, 24.12., Entwurf docs/entwuerfe/ha-spruenge.png „Passt“):
// vorher erklärt (Schritte + „klappt nur im Heimnetz“), Knopf öffnet die richtige Seite über my.home-assistant.io,
// beim Zurückkommen sagt das Fenster, dass die App von selbst nachsieht. Home Assistant kann nicht zu uns zurückspringen.
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Modal,
  Linking,
  ScrollView,
  AppState,
} from 'react-native';
import { colors, isGlass } from '../theme/colors';
import { t } from '../lib/i18n';

export const HA_LINK = {
  repairs: 'https://my.home-assistant.io/redirect/repairs/',
  entities: 'https://my.home-assistant.io/redirect/entities/',
  automations: 'https://my.home-assistant.io/redirect/automations/',
};
const ORANGE = '#FF9F43';

export type Jump = { title: string; why: string; steps: string[]; url: string };

// true, sobald die App nach dem Öffnen eines Links wieder vorne ist
export function useBack(opened: boolean): boolean {
  const [back, setBack] = useState(false);
  const away = useRef(false);
  useEffect(() => {
    if (!opened) {
      setBack(false);
      away.current = false;
      return;
    }
    const sub = AppState.addEventListener('change', st => {
      if (st !== 'active') {
        away.current = true;
      } else if (away.current) {
        setBack(true);
      }
    });
    return () => sub.remove();
  }, [opened]);
  return back;
}

export function JumpHint() {
  return (
    <View style={s.tip}>
      <Text style={s.tipText}>
        <Text style={s.tipBold}>{t('Gut zu wissen:') + ' '}</Text>
        {t(
          'Klappt nur, wenn dein Handy Home Assistant erreicht – am einfachsten im WLAN zu Hause.',
        )}
      </Text>
    </View>
  );
}

export function JumpSheet({
  jump,
  bottom,
  onClose,
}: {
  jump: Jump | null;
  bottom: number;
  onClose: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const back = useBack(opened);
  useEffect(() => setOpened(false), [jump]);
  const open = () => {
    setOpened(true);
    Linking.openURL(jump!.url).catch(() => {});
  };
  return (
    <Modal
      visible={!!jump}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={s.shade}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        {jump ? (
          <View style={s.sheet}>
            <View style={s.grab} />
            <ScrollView
              contentContainerStyle={{ paddingBottom: bottom + 20 }}
              bounces={false}
            >
              <Text style={s.title}>{t('Kurz in Home Assistant')}</Text>
              <Text style={s.name}>{jump.title}</Text>
              <Text style={s.why}>{jump.why}</Text>
              {jump.steps.map((x, n) => (
                <View key={n} style={s.step}>
                  <Text style={s.num}>{n + 1}</Text>
                  <Text style={s.stepText}>{x}</Text>
                </View>
              ))}
              {back ? (
                <View style={s.backCard}>
                  <Text style={s.backKick}>{t('ZURÜCK IN DER APP')}</Text>
                  <Text style={s.stepText}>
                    {t(
                      'Wenn es erledigt ist, verschwindet der Eintrag hier von selbst.',
                    )}
                  </Text>
                </View>
              ) : (
                <JumpHint />
              )}
              <Pressable
                style={({ pressed }) => [
                  s.go,
                  back && s.goGhost,
                  pressed && s.pressed,
                ]}
                onPress={open}
              >
                <Text style={[s.goText, back && s.goGhostText]}>
                  {back ? t('Nochmal öffnen') : t('Home Assistant öffnen')}
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [s.ghost, pressed && s.pressed]}
                onPress={onClose}
              >
                <Text style={s.ghostText}>
                  {back ? t('Fertig') : t('Später')}
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  shade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  grab: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: { color: colors.textPrimary, fontSize: 20, fontWeight: '800' },
  name: {
    color: colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    marginTop: 6,
  },
  why: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
    marginBottom: 10,
  },
  step: { flexDirection: 'row', gap: 12, marginBottom: 10 },
  num: {
    width: 26,
    height: 26,
    borderRadius: 13,
    overflow: 'hidden',
    backgroundColor: 'rgba(189,252,77,0.15)',
    color: colors.accentText,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 26,
    fontSize: 13,
  },
  stepText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14.5,
    lineHeight: 20,
  },
  tip: {
    borderWidth: 1.5,
    borderColor: ORANGE,
    backgroundColor: 'rgba(255,159,67,0.10)',
    borderRadius: 14,
    padding: 12,
    marginTop: 4,
  },
  tipText: { color: colors.textPrimary, fontSize: 13.5, lineHeight: 19 },
  tipBold: { color: ORANGE, fontWeight: '800' },
  backCard: {
    borderWidth: 1.5,
    borderColor: colors.neonGreen,
    backgroundColor: 'rgba(189,252,77,0.08)',
    borderRadius: 14,
    padding: 12,
    marginTop: 4,
  },
  backKick: {
    color: colors.accentText,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  go: {
    marginTop: 14,
    borderRadius: 14,
    backgroundColor: '#18BCF2',
    paddingVertical: 14,
    alignItems: 'center',
  },
  goText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  goGhost: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: '#18BCF2',
  },
  goGhostText: { color: '#18BCF2' },
  ghost: {
    marginTop: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.line,
    paddingVertical: 13,
    alignItems: 'center',
  },
  ghostText: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
