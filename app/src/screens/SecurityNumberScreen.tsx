// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useMemo, useState} from 'react';
import HelpPill from '../components/HelpPill';
import {View, Text, Pressable, StyleSheet, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors, monoFont} from '../theme/colors';
import SecretBanner from '../components/SecretBanner';
import {ChevronLeftIcon, CheckIcon, LockLineIcon, WarningIcon} from '../components/icons';
import {useAppState} from '../state/AppState';
import {safetyNumber, safetyQrText} from '../crypto/safetyNumber';
import {makeQr, qrPath as gridPath} from '../lib/qr';
import {scanQr, SCAN_TEXTS} from '../lib/qrScan';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'SecurityNumber'>;

// Sicherheitsnummer – nach der abgenommenen Vorlage (02.10.).
// Ab 0.18 bei echten Einzelchats ECHT: aus den MLS-Schlüsseln beider Handys (src/crypto/safetyNumber.ts).
// Beispiel-Chats und noch unverschlüsselte Chats zeigen weiter Platzhalter bzw. einen Hinweis.

const INK = colors.onNeon;

// kleiner Zufallsgenerator, der fuer denselben Namen immer dasselbe liefert
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function fakeNumberBlocks(seed: string): string[] {
  const rnd = seededRandom(seed + '#nr');
  return Array.from({length: 12}, () => String(Math.floor(rnd() * 100000)).padStart(5, '0'));
}

// Platzhalter-QR: 25x25 Felder mit den drei typischen Ecken-Quadraten
const QR_N = 25;
function fakeQrPath(seed: string): string {
  const rnd = seededRandom(seed + '#qr');
  const isFinder = (x: number, y: number) =>
    (x < 8 && y < 8) || (x >= QR_N - 8 && y < 8) || (x < 8 && y >= QR_N - 8);
  let d = '';
  const cell = (x: number, y: number) => {
    d += `M${x + 0.08} ${y + 0.08}h0.84v0.84h-0.84z`;
  };
  for (let y = 0; y < QR_N; y++) {
    for (let x = 0; x < QR_N; x++) {
      if (!isFinder(x, y) && rnd() < 0.45) {
        cell(x, y);
      }
    }
  }
  // Ecken-Quadrate: Rahmen 7x7 + Kern 3x3
  for (const [fx, fy] of [
    [0, 0],
    [QR_N - 7, 0],
    [0, QR_N - 7],
  ]) {
    d += `M${fx} ${fy}h7v7h-7zM${fx + 1} ${fy + 1}v5h5v-5z`;
    d += `M${fx + 2} ${fy + 2}h3v3h-3z`;
  }
  return d;
}

function ScanIcon({size = 20, color = INK}: {size?: number; color?: string}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8V5.5A1.5 1.5 0 015.5 4H8M16 4h2.5A1.5 1.5 0 0120 5.5V8M20 16v2.5a1.5 1.5 0 01-1.5 1.5H16M8 20H5.5A1.5 1.5 0 014 18.5V16M4 12h16"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export default function SecurityNumberScreen({route, navigation}: Props) {
  const {chat, secret} = route.params;
  const insets = useSafeAreaInsets();
  const accent = secret ? colors.secretAccent : colors.neonGreen;
  const {messenger, username, openChats, secretChats} = useAppState();
  const isReal = !!chat.partner;
  // Echte Chats (0.19): Verifizierung wird dauerhaft beim Schlüssel gespeichert (live aus dem Chat gelesen).
  // Beispiel-Chats: nur auf diesem Bildschirm.
  const live = [...openChats, ...secretChats].find(c => c.id === chat.id) ?? chat;
  const [demoVerified, setDemoVerified] = useState(!!chat.verified && !chat.warning);
  const verified = isReal ? !!live.verified && !live.warning : demoVerified;
  // QR-Code auf dem Handy des Gegenübers scannen (0.21) → stimmt er, wird es bei euch beiden grün
  const [scanNote, setScanNote] = useState<{ok: boolean; text: string} | null>(null);
  const scanCode = async () => {
    setScanNote(null);
    const r = await scanQr();
    if (r.status !== 'ok') {
      if (r.status !== 'cancel') {
        setScanNote({ok: false, text: SCAN_TEXTS[r.status]});
      }
      return;
    }
    const res = await messenger.verifyQr(chat.partner as string, r.text).catch(() => 'error' as const);
    const texts: Record<string, {ok: boolean; text: string}> = {
      ok: {ok: true, text: t('Stimmt überein – die Verbindung mit {name} ist geprüft ✓', {name: firstName})},
      mismatch: {ok: false, text: t('Achtung: Der Code passt NICHT. Vielleicht hat sich jemand dazwischen gemogelt – vergleicht die Zahlen.')},
      nokeys: {ok: false, text: t('Noch nicht verschlüsselt – schreibt euch zuerst eine Nachricht.')},
      error: {ok: false, text: t('Das ist kein Sicherheitsnummer-Code von thalixcrypt.')},
    };
    setScanNote(texts[res] ?? texts.error);
  };

  const toggleVerified = () => {
    if (isReal) {
      messenger.setVerified(chat.partner as string, !verified).catch(() => {});
    } else {
      setDemoVerified(v => !v);
    }
  };
  // echte Schlüssel holen (nur echte Einzelchats); null = noch nicht verschlüsselt
  const [keys, setKeys] = useState<{mine: Uint8Array; theirs: Uint8Array} | null | undefined>(undefined);
  useEffect(() => {
    if (isReal) {
      messenger.e2eFingerprint(chat.partner as string).then(setKeys);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReal, chat.partner]);
  // Solange mein QR-Code hier zu sehen ist, darf ein Scan des Gegenübers mein Schild grün machen (0.131) –
  // seit 0.157 nur mit der Zufallszahl, die im QR-Code steht (der Scanner schickt sie zurück)
  const [qrN, setQrN] = useState('');
  useEffect(() => {
    if (!isReal || !keys) {
      return;
    }
    const mark = () => setQrN(messenger.noteQrShown(chat.partner as string));
    mark();
    const id = setInterval(mark, 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReal, keys, chat.partner]);
  const real = useMemo(() => {
    if (!keys) {
      return null;
    }
    const a = {name: username, key: keys.mine};
    const b = {name: chat.partner as string, key: keys.theirs};
    const grid = makeQr(safetyQrText(a, b) + (qrN ? ':' + qrN : ''));
    return {blocks: safetyNumber(a, b), qr: gridPath(grid), n: grid.length};
  }, [keys, username, chat.partner, qrN]);
  const blocks = useMemo(() => real?.blocks ?? fakeNumberBlocks(chat.username), [real, chat.username]);
  const qrPath = useMemo(() => real?.qr ?? fakeQrPath(chat.username), [real, chat.username]);
  const qrSize = real?.n ?? QR_N;
  const noKeys = isReal && keys === null;
  const firstName = chat.username.split(' ')[0];

  let pill: React.ReactNode;
  if (verified) {
    pill = (
      <View style={[styles.pill, {borderColor: accent + '66'}]}>
        <View style={[styles.pillCheck, {backgroundColor: accent}]}>
          <CheckIcon size={9} color={INK} strokeWidth={4} />
        </View>
        <Text style={[styles.pillText, {color: accent}]}>{t('Verifiziert')}</Text>
      </View>
    );
  } else if (live.warning) {
    pill = (
      <View style={[styles.pill, {borderColor: colors.warning + '66'}]}>
        <WarningIcon size={13} color={colors.warning} />
        <Text style={[styles.pillText, {color: colors.warning}]}>{t('Nummer geändert')}</Text>
      </View>
    );
  } else {
    pill = (
      <View style={[styles.pill, {borderColor: colors.border}]}>
        <Text style={[styles.pillText, {color: colors.textSecondary, marginLeft: 0}]}>{t('Nicht verifiziert')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, {paddingTop: insets.top + (secret ? 0 : 6)}]}>
      <ThemeBg />
      {secret && <SecretBanner />}

      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityLabel={t('Zurück')}
          style={styles.backButton}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        {pill}
        <View style={styles.backButton} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 16}]}>
        <Text style={styles.title}>{t('Sicherheitsnummer')}</Text>
        {/* 02.12.: unter der Überschrift – daneben stieß der Knopf auf schmalen Handys an „Sicherheitsnummer“ */}
        <HelpPill guide="pruefen" style={{alignSelf: 'flex-start', marginTop: 10}} />
        <Text style={styles.intro}>
          {t('Vergleiche die Zahlen mit {name} – persönlich oder am Telefon. Stimmen sie überein, ist eure Verbindung nicht manipuliert. Dann „Als verifiziert markieren“ tippen.', {name: firstName})}
        </Text>

        {/* DU · Schloss · Gegenueber */}
        <View style={styles.pairRow}>
          <View style={styles.pairBox}>
            <Text style={styles.pairText}>{t('DU')}</Text>
          </View>
          <View style={styles.pairLine} />
          <LockLineIcon size={15} color={accent} />
          <View style={styles.pairLine} />
          <View style={[styles.pairBox, {backgroundColor: chat.avatarBg}]}>
            <Text style={[styles.pairText, {color: chat.avatarFg}]}>{chat.initials}</Text>
          </View>
        </View>

        {noKeys ? (
          <Text style={[styles.intro, {color: colors.warning}]}>
            {t('Mit {name} ist noch keine Ende-zu-Ende-Verschlüsselung aktiv. Die Sicherheitsnummer erscheint nach der ersten verschlüsselten Nachricht.', {name: firstName})}
          </Text>
        ) : (
          <View style={[styles.qrBox, {backgroundColor: accent}]}>
            <Svg width={QR_SIZE} height={QR_SIZE} viewBox={`0 0 ${qrSize} ${qrSize}`}>
              <Path d={qrPath} fill={INK} fillRule="evenodd" />
            </Svg>
          </View>
        )}

        <View style={[styles.numbers, noKeys && {opacity: 0.15}]}>
          {[0, 1, 2].map(row => (
            <View key={row} style={styles.numberRow}>
              {blocks.slice(row * 4, row * 4 + 4).map((b, i) => (
                <Text key={i} style={styles.numberText}>
                  {b}
                </Text>
              ))}
            </View>
          ))}
        </View>

        {scanNote ? <Text style={[styles.intro, {color: scanNote.ok ? accent : colors.warning, textAlign: 'center'}]}>{scanNote.text}</Text> : null}
        <Pressable
          style={({pressed}) => [styles.primaryButton, {backgroundColor: accent}, pressed && styles.pressed, noKeys && {opacity: 0.4}]}
          disabled={noKeys || !isReal}
          onPress={scanCode}
          accessibilityLabel={t('Code scannen')}>
          <ScanIcon size={20} color={INK} />
          <Text style={styles.primaryText}>{t('Code scannen')}</Text>
        </Pressable>

        <Pressable
          style={({pressed}) => [styles.secondaryButton, pressed && styles.pressed, noKeys && {opacity: 0.4}]}
          disabled={noKeys}
          onPress={toggleVerified}>
          <Text style={styles.secondaryText}>{verified ? t('Verifizierung aufheben') : t('Als verifiziert markieren')}</Text>
        </Pressable>

        <Text style={styles.footer}>
          {real ? t('Echte Schlüssel · ') : isReal ? '' : 'Beispiel · '}MLS · X25519 + ML-KEM · Schlüssel lokal erzeugt
        </Text>
      </ScrollView>
    </View>
  );
}

const QR_SIZE = 178;

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  pressed: {opacity: 0.8, transform: [{scale: 0.98}]},

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  backButton: {width: 44, height: 44, alignItems: 'center', justifyContent: 'center'},
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillCheck: {width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center'},
  pillText: {fontSize: 13, fontWeight: '700', marginLeft: 6},

  content: {paddingHorizontal: 22, paddingTop: 6},
  title: {color: colors.textPrimary, fontSize: 30, fontWeight: '900', letterSpacing: -0.5},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8},

  pairRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 20},
  pairBox: {
    width: 44,
    height: 40,
    borderRadius: 11,
    backgroundColor: colors.avBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pairText: {color: colors.avFg, fontSize: 13, fontWeight: '800'},
  pairLine: {width: 36, height: 1, backgroundColor: colors.border, marginHorizontal: 10},

  qrBox: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: 26,
    marginTop: 14,
  },

  numbers: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
    marginTop: 18,
  },
  numberRow: {flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5},
  numberText: {color: colors.textPrimary, fontSize: 16, fontFamily: monoFont, fontWeight: '700', letterSpacing: 0.5},

  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    borderRadius: 18,
    marginTop: 20,
  },
  primaryText: {color: INK, fontSize: 16, fontWeight: '800', marginLeft: 10},
  secondaryButton: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginTop: 10,
  },
  secondaryText: {color: colors.textPrimary, fontSize: 15, fontWeight: '600'},
  footer: {
    color: colors.textMuted,
    fontSize: 10.5,
    fontFamily: monoFont,
    textAlign: 'center',
    marginTop: 14,
  },
});
