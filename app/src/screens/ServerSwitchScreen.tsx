// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  NativeModules,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import ThemeBg from '../components/ThemeBg';
import { colors } from '../theme/colors';
import { useAppState } from '../state/AppState';
import { deleteAccount } from '../state/serverApi';
import { CheckIcon, ChevronLeftIcon } from '../components/icons';
import EyeButton from '../components/EyeButton';
import ServerPicker, { type PickResult } from '../components/ServerPicker';
import {
  serverChoice,
  serverLabel,
  setServerChoice,
} from '../lib/serverChoice';
import { t } from '../lib/i18n';

type Props = NativeStackScreenProps<RootStackParamList, 'ServerSwitch'>;

// Einstellungen → Server (30.11., User: „Wechsel im laufenden Bestand über Einstellungen“, Entwurf
// docs/entwuerfe/selfhosted-wechsel.png): 1. Erklärung (was geht verloren, was bleibt), 2. Server wählen,
// altes Konto behalten/löschen, Haken „verstanden“ → abmelden, neuen Server merken, App startet neu (Anmelde-Seite).
export default function ServerSwitchScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { sessionToken, logout } = useAppState();
  const own = !!serverChoice();
  const [step, setStep] = useState<'explain' | 'pick'>(
    'explain', // 0.140 (Sicherheitsprüfung): auch bei einem Link erst die Erklärung, was beim Wechsel verloren geht
  );
  const [pick, setPick] = useState<PickResult | null>(null);
  const [keep, setKeep] = useState(true);
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const here = serverLabel();

  const same =
    !!pick && (pick.main ? !own : pick.choice.u === serverChoice()?.u);
  const ok = !!pick && !same && sure && (keep || pw.length > 0) && !busy;

  const go = async () => {
    if (!pick || !ok) {
      return;
    }
    setBusy(true);
    setError('');
    if (!keep && sessionToken) {
      const r = await deleteAccount(sessionToken, pw);
      if (!r.ok) {
        setBusy(false);
        setError(
          r.error === 'wrong_login'
            ? t('Das Passwort stimmt nicht.')
            : r.error === 'offline'
            ? t('Der Server ist gerade nicht erreichbar.')
            : t('Da ist etwas schiefgegangen. Bitte nochmal versuchen.'),
        );
        return;
      }
    }
    logout();
    await setServerChoice(pick.main ? null : pick.choice);
    (
      NativeModules.Photo as { reloadApp?: () => void } | undefined
    )?.reloadApp?.(); // neue Adresse gilt ab dem Neustart
  };

  const Box = ({
    tone,
    title,
    items,
  }: {
    tone: 'lose' | 'keep' | 'info';
    title: string;
    items: string[];
  }) => (
    <View style={[styles.box, styles[tone]]}>
      <Text style={[styles.boxTitle, styles[(tone + 'T') as 'loseT']]}>
        {title}
      </Text>
      {items.map(x => (
        <Text key={x} style={styles.boxItem}>
          • {x}
        </Text>
      ))}
    </View>
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ThemeBg />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 6,
          paddingBottom: insets.bottom + 30,
          paddingHorizontal: 18,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.top}>
          <Pressable
            onPress={() =>
              step === 'pick'
                ? setStep('explain')
                : navigation.goBack()
            }
            hitSlop={12}
            style={styles.back}
            accessibilityLabel={t('Zurück')}
          >
            <ChevronLeftIcon size={26} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.topTitle}>{t('Server')}</Text>
        </View>

        {step === 'explain' ? (
          <>
            <Text style={styles.title}>
              {own
                ? t('Zurück zu thalixcrypt.de oder anderer Server')
                : t('Auf eigenen Server wechseln')}
            </Text>
            <Text style={styles.intro}>
              {own
                ? t(
                    'Du nutzt gerade deinen eigenen Server ({s}). Beim Wechsel meldest du dich hier ab und auf dem anderen Server neu an.',
                    { s: here },
                  )
                : t(
                    'Dein eigener Server läuft bei dir zu Hause in Home Assistant (Add-on „thalixcrypt Server“). Deine Nachrichten gehen dann nicht mehr über thalixcrypt.de.',
                  )}
            </Text>
            {!own ? (
              <Text style={styles.onlyHa}>
                {t('Du willst nur dein Home Assistant verbinden? Dafür brauchst du das nicht – bleib bei thalixcrypt.de.')}
              </Text>
            ) : null}
            <Box
              tone="lose"
              title={t('DAS GEHT VERLOREN')}
              items={[
                t('Deine Chats auf diesem Handy'),
                t(
                  'Deine Kontakte – du fügst sie auf dem neuen Server neu hinzu',
                ),
                own
                  ? t('Schreiben mit Leuten auf deinem eigenen Server')
                  : t('Schreiben mit Leuten auf thalixcrypt.de'),
              ]}
            />
            <Box
              tone="keep"
              title={t('DAS BLEIBT')}
              items={[
                t('Notizen und Passwort-Tresor'),
                t(
                  'Dein Name – auf dem neuen Server wählst du ihn neu (meist ist er frei)',
                ),
              ]}
            />
            <Box
              tone="info"
              title={t('GUT ZU WISSEN')}
              items={[
                t(
                  'Wer dir schreiben will, braucht ein Konto auf demselben Server',
                ),
                t(
                  'Eigener Server: von unterwegs nur mit eigener Verbindung (z. B. Tailscale)',
                ),
                t('Zurückwechseln geht jederzeit genauso'),
              ]}
            />
            <Pressable
              style={({ pressed }) => [
                styles.button,
                pressed && styles.pressed,
              ]}
              onPress={() => setStep('pick')}
            >
              <Text style={styles.buttonText}>{t('Weiter')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.title}>{t('Neuer Server')}</Text>
            <Text style={styles.intro}>{t('Jetzt: {s}', { s: here })}</Text>
            <ServerPicker
              key={route.params?.pre ? route.params.pre.u + (route.params.pre.fp ?? '') : '-'}
              initial={route.params?.pre ?? null}
              fromLink={!!route.params?.pre}
              ownOnly={!own}
              onChange={setPick}
              light
            />
            {same ? (
              <Text style={styles.error}>
                {t('Das ist schon dein Server.')}
              </Text>
            ) : null}

            <Text style={styles.section}>
              {t('DEIN KONTO AUF {s}', { s: here.toUpperCase() })}
            </Text>
            <Pressable
              onPress={() => setKeep(true)}
              style={[styles.opt, keep && styles.optOn]}
            >
              <Text style={styles.optTitle}>{t('Behalten')}</Text>
              <Text style={styles.optText}>
                {t('Du kannst später zurückwechseln und dich wieder anmelden.')}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setKeep(false)}
              style={[styles.opt, !keep && styles.optOn]}
            >
              <Text style={styles.optTitle}>{t('Löschen')}</Text>
              <Text style={styles.optText}>
                {t('Dein Konto und dein Name dort werden gelöscht.')}
              </Text>
            </Pressable>
            {!keep ? (
              <View style={styles.input}>
                <TextInput
                  style={styles.inputText}
                  value={pw}
                  onChangeText={setPw}
                  key={showPw ? 'pw-shown' : 'pw-hidden'}
                  secureTextEntry={showPw ? undefined : true}
                  keyboardType={showPw ? 'visible-password' : 'default'}
                  placeholder={t('Dein Passwort')}
                  placeholderTextColor={colors.textMuted}
                  autoCorrect={false}
                  autoCapitalize="none"
                />
                <EyeButton shown={showPw} onPress={() => setShowPw(v => !v)} />
              </View>
            ) : null}

            <Pressable
              onPress={() => setSure(v => !v)}
              style={styles.chk}
              hitSlop={6}
            >
              <View style={[styles.chkBox, sure && styles.chkOn]}>
                {sure ? <CheckIcon size={13} color={colors.onNeon} /> : null}
              </View>
              <Text style={styles.chkText}>
                {t(
                  'Ich habe verstanden: Meine Chats und Kontakte auf diesem Handy sind danach weg.',
                )}
              </Text>
            </Pressable>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              disabled={!ok}
              onPress={go}
              style={({ pressed }) => [
                styles.button,
                styles.orange,
                !ok && styles.off,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.buttonText, styles.orangeText]}>
                {busy ? t('Einen Moment …') : t('Abmelden und wechseln')}
              </Text>
            </Pressable>
            <Pressable onPress={() => navigation.goBack()} hitSlop={10}>
              <Text style={styles.cancel}>{t('Abbrechen')}</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  onlyHa: { color: colors.warning, fontSize: 15, lineHeight: 21, fontWeight: '700', marginBottom: 14 },
  container: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  back: {
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -8,
  },
  topTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: '700' },
  title: {
    color: colors.textPrimary,
    fontSize: 25,
    fontWeight: '800',
    marginTop: 4,
  },
  intro: {
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 4,
  },
  box: { borderRadius: 16, padding: 13, marginTop: 12 },
  lose: { backgroundColor: 'rgba(255,138,61,0.14)' },
  keep: { backgroundColor: 'rgba(189,252,77,0.12)' },
  info: { backgroundColor: colors.card },
  boxTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  loseT: { color: '#FF9A55' },
  keepT: { color: colors.accentText },
  infoT: { color: colors.textSecondary },
  boxItem: {
    color: colors.textOnSurface,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  section: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginTop: 22,
    marginBottom: 2,
  },
  opt: {
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 12,
    marginTop: 10,
    backgroundColor: colors.card,
  },
  optOn: { borderColor: colors.neonGreen },
  optTitle: { color: colors.textPrimary, fontSize: 15.5, fontWeight: '700' },
  optText: {
    color: colors.textSecondary,
    fontSize: 13.5,
    marginTop: 2,
    lineHeight: 19,
  },
  input: {
    height: 48,
    borderRadius: 13,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 10,
  },
  inputText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 15,
    paddingVertical: 0,
  },
  chk: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 18,
  },
  chkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chkOn: { backgroundColor: colors.neonGreen, borderColor: colors.neonGreen },
  chkText: {
    flex: 1,
    color: colors.textOnSurface,
    fontSize: 14,
    lineHeight: 20,
  },
  error: { color: colors.dangerBright, fontSize: 13, marginTop: 10 },
  button: {
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  buttonText: { color: colors.onNeon, fontSize: 16, fontWeight: '800' },
  orange: { backgroundColor: '#FF8A3D' },
  orangeText: { color: '#0E0E0C' },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.85 },
  cancel: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 14,
  },
});
