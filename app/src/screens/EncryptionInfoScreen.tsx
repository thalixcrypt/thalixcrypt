// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React from 'react';
import {SLOGAN} from '../lib/brand';
import {View, Text, Pressable, StyleSheet, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path, Circle, Rect, Ellipse} from 'react-native-svg';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {colors, monoFont} from '../theme/colors';
import {
  ChevronLeftIcon,
  LockLineIcon,
  TimerIcon,
  LockIcon,
  CameraIcon,
  WarningIcon,
  UserIcon,
} from '../components/icons';
import {t} from '../lib/i18n';
import ThemeBg from '../components/ThemeBg';

type Props = NativeStackScreenProps<RootStackParamList, 'EncryptionInfo'>;

// Erklaerseite "Verschluesselung" – nach dem abgenommenen Entwurf vom 02.10.
// Erreichbar ueber "Mehr erfahren →" auf Seite 3 der Einfuehrung (und in der Hilfe).
// 02.10.: Baustein mit freier Lizenz (MLS) statt Signal-Bibliothek. Der Quelltext erscheint mit Verzögerung
// (siehe README) – Karte "Offen für jeden" kommt mit der Veröffentlichung wieder.
// WICHTIG: Die Seite beschreibt, wie cipher am Ende funktioniert. Loeschen nach 4 Wochen,
// Loeschen fuer beide und die echte Verschluesselung muessen vor der Veroeffentlichung
// auch wirklich eingebaut sein (siehe Projektstatus).

const G = colors.neonGreen;

// ---------- kleine Symbole nur fuer diese Seite ----------
const ShieldCheck = ({size = 18}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M12 3l7 3v5.2c0 4.4-2.9 8.2-7 9.8-4.1-1.6-7-5.4-7-9.8V6z" stroke={G} strokeWidth={2} strokeLinejoin="round" />
    <Path d="M9 12l2 2 4-4" stroke={G} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
const ShieldPlain = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path d="M12 3l7 3v5.2c0 4.4-2.9 8.2-7 9.8-4.1-1.6-7-5.4-7-9.8V6z" stroke={G} strokeWidth={2} strokeLinejoin="round" />
  </Svg>
);
const MailIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Rect x={3} y={6} width={18} height={12} rx={2} stroke={G} strokeWidth={2} />
    <Path d="M3.5 7l8.5 6 8.5-6" stroke={G} strokeWidth={2} strokeLinejoin="round" />
  </Svg>
);
const TrashIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" stroke={G} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
  </Svg>
);
const AtomIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={12} r={2.2} fill={G} />
    <Ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={G} strokeWidth={1.6} />
    <Ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={G} strokeWidth={1.6} transform="rotate(60 12 12)" />
    <Ellipse cx={12} cy={12} rx={9} ry={3.6} stroke={G} strokeWidth={1.6} transform="rotate(-60 12 12)" />
  </Svg>
);
const KeyIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Circle cx={8} cy={15} r={4} stroke={G} strokeWidth={2} />
    <Path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2" stroke={G} strokeWidth={2} strokeLinecap="round" />
  </Svg>
);
const BellIcon = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
    <Path
      d="M6 9a6 6 0 0112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 19.5a2 2 0 004 0"
      stroke={G}
      strokeWidth={2}
      strokeLinejoin="round"
    />
  </Svg>
);

// Text mit fett gedruckten Stellen: **so** wird fett
function Rich({text, style}: {text: string; style?: object}) {
  const parts = text.split('**');
  return (
    <Text style={[styles.cardText, style]}>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={styles.bold}>
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

function Card({
  icon,
  title,
  children,
  lila,
  badge,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
  lila?: boolean;
  badge?: string;
}) {
  return (
    <View style={[styles.card, lila && {borderColor: colors.secretAccent + '55'}]}>
      <View style={styles.cardHead}>
        <View style={[styles.cardIcon, lila && {backgroundColor: colors.secretAccentDark}]}>{icon}</View>
        <Text style={styles.cardTitle}>{title}</Text>
        {badge ? <Text style={styles.badge}>{badge}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export default function EncryptionInfoScreen({navigation}: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, {paddingTop: insets.top + 6}]}>
      <ThemeBg />
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{t('Verschlüsselung')}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, {paddingBottom: insets.bottom + 30}]}>
        <View style={styles.hero}>
          <ShieldCheck size={34} />
        </View>
        <Text style={styles.title}>{t('So schützt thalixcrypt deine Nachrichten')}</Text>
        <Text style={styles.intro}>{t('Kurz und ehrlich erklärt – ohne Fachchinesisch.')}</Text>

        <Card icon={<UserIcon size={18} color={G} />} title={t('Anonym von Anfang an')}>
          <Rich text={t('Für thalixcrypt brauchst du **keine Telefonnummer und keine E-Mail-Adresse** – nur einen freien **Usernamen** und ein **Passwort**. Dazu bekommst du **12 Wörter** als Rettungsschlüssel, falls du dein Passwort vergisst.')} />
          <View style={styles.facts}>
            {[
              // links: was wir bekommen · rechts: was wir nie bekommen
              // seit 12.10. keine E-Mail mehr
              ['✓', 'Username', true],
              ['✕', 'Telefonnummer', false],
              ['✓', 'Passwort', true],
              ['✕', 'E-Mail-Adresse', false],
              ['✓', '12 Wörter', true],
              ['✕', 'Kontakte / Adressbuch', false],
            ].map(([sym, label, yes]) => (
              <View key={label as string} style={styles.fact}>
                <Text style={[styles.factSym, {color: yes ? G : colors.dangerBright}]}>{sym}</Text>
                <Text style={[styles.factText, !yes && styles.factNo]}>{label}</Text>
              </View>
            ))}
          </View>
          <Rich
            style={styles.gap}
            text={t('**Wir schauen nicht in dein Handy:** kein Abgleich deiner Kontakte, kein Blick in dein Adressbuch oder deine Telefonnummern. Wir bekommen nur die Angaben, die du uns selbst gibst – **was du uns nicht gibst, wissen wir nicht.**')}
          />
        </Card>

        <Card icon={<LockLineIcon size={18} color={G} />} title={t('Ende-zu-Ende verschlüsselt')}>
          <Rich text={t('Deine Nachricht wird auf **deinem Handy** verschlossen und erst auf dem Handy deines Gegenübers wieder geöffnet. Dazwischen ist sie nur unlesbarer Zeichensalat – auch für uns.')} />
          <View style={styles.flow}>
            <View style={[styles.av, {backgroundColor: colors.avBg}]}>
              <Text style={[styles.avText, {color: colors.avFg}]}>{t('DU')}</Text>
            </View>
            <Text style={styles.salad} numberOfLines={1}>
              x7#Qk!9·zR2&m…
            </Text>
            <View style={[styles.av, {backgroundColor: colors.avBg2}]}>
              <Text style={[styles.avText, {color: colors.avFg2}]}>MK</Text>
            </View>
          </View>
        </Card>

        <Card icon={<MailIcon />} title={t('Unser Server ist nur Briefträger')}>
          <Rich text={t('Ist dein Gegenüber gerade offline, wartet die Nachricht verschlüsselt auf unserem Server. Sobald sie zugestellt ist, wird sie dort **sofort gelöscht**.')} />
        </Card>

        <Card icon={<TimerIcon size={18} color={G} />} title={t('Nach 4 Wochen ist alles weg')}>
          <Rich text={t('Jede Nachricht löscht sich **4 Wochen nach dem Senden** von selbst – bei dir und bei deinem Gegenüber. Das gilt für **beide Bereiche**, offen und geheim. Für einzelne Chats kannst du kürzere Zeiten einstellen, z.B. 24 Stunden.')} />
        </Card>

        <Card
          icon={<LockIcon size={18} color={colors.secretAccent} holeColor={colors.secretAccentDark} />}
          title={t('Geheimes bleibt geheim')}
          lila>
          <Rich text={t('Nachrichten im Geheimen Bereich **bleiben immer dort**. Sie tauchen nie im offenen Bereich auf – man sieht von außen nur die kleine Zahl am Schloss.')} />
        </Card>

        <Card icon={<TrashIcon />} title={t('Jederzeit selbst löschen')}>
          <Rich text={t('Drück lange auf eine Nachricht oder einen Chat und tippe auf „Löschen“. Gelöscht wird **immer bei euch beiden** – ist das andere Handy gerade offline, sobald es wieder online ist.')} />
          <Rich
            style={styles.gap}
            text={t('Gelöscht heißt: **für immer weg.** Auch wir können nichts wiederherstellen.')}
          />
        </Card>

        <Card icon={<ShieldPlain />} title={t('Praktisch nicht zu knacken')}>
          <Rich text={t('thalixcrypt nutzt **MLS** – einen offiziellen, weltweiten Standard für sichere Nachrichten, entwickelt und geprüft von Fachleuten aus aller Welt.')} />
          <Rich
            style={styles.gap}
            text={t('Selbst der **schnellste Supercomputer der Welt** bräuchte milliardenfach länger, als das Universum alt ist, um auch nur eine einzige deiner Nachrichten zu knacken.')}
          />
        </Card>

        <Card icon={<AtomIcon />} title={t('Sicher vor Quantencomputern')} badge={t('PQ AKTIV')}>
          <Rich text={t('Künftige Quantencomputer könnten heutige Verschlüsselung brechen. thalixcrypt hat zusätzlich einen Schutz eingebaut, der auch dagegen hält – das bedeutet „PQ AKTIV“ oben in der App.')} />
        </Card>

        <Card icon={<KeyIcon />} title={t('Jede Nachricht hat ihren eigenen Schlüssel')}>
          <Rich text={t('Selbst wenn jemand einen Schlüssel erwischen würde, blieben alle anderen Nachrichten sicher. Und deine Schlüssel **verlassen nie dein Handy** – wir können nichts lesen und deshalb auch nichts herausgeben.')} />
        </Card>

        <Card icon={<CameraIcon size={18} color={G} />} title={t('Auch Fotos, Sprache & Dateien')}>
          <Rich text={t('Alles ist genauso verschlüsselt. Bei Fotos entfernen wir außerdem versteckte Infos wie den **Aufnahmeort**.')} />
        </Card>

        <Card icon={<BellIcon />} title={t('Nichts sickert durch')}>
          <Rich text={t('Mitteilungen auf dem Sperrbildschirm zeigen nur „Neue Nachricht“ – nie den Inhalt. Und deine Chats landen **nie in iCloud oder Google Drive**.')} />
        </Card>

        <Card icon={<ShieldCheck />} title={t('Das grüne Schild: sauber verbunden')}>
          <Rich text={t('Tipp oben im Chat auf das Schild und schick deinem Kontakt einen **Prüf-Link** (per SMS, Mail …) – oder vergleicht die **Sicherheitsnummer**. Stimmt alles überein, hat sich niemand dazwischen gemogelt, und das Schild leuchtet bei euch beiden **grün**.')} />
          <Rich
            style={styles.gap}
            text={t('Wird es **orange**, hat sich der Schlüssel deines Kontakts geändert – meist durch ein neues Handy. Dann einfach kurz neu prüfen.')}
          />
          <Rich
            style={styles.gap}
            text={t('**✓✓** unter deiner Nachricht heißt: Sie ist **unverändert** auf dem Handy deines Gegenübers angekommen. Wurde unterwegs auch nur ein Zeichen verändert, würde thalixcrypt sie gar nicht erst anzeigen.')}
          />
        </Card>

        <View style={styles.warn}>
          <View style={styles.warnHead}>
            <WarningIcon size={16} color={colors.warning} />
            <Text style={styles.warnTitle}>{t('Was thalixcrypt nicht verhindern kann')}</Text>
          </View>
          {[
            t('Jemand hat dein **entsperrtes Handy** in der Hand.'),
            t('Dein Gegenüber macht ein **Bildschirmfoto** oder fotografiert den Bildschirm ab.'),
            t('Auf deinem Handy ist ein **Virus** oder eine Spionage-App.'),
          ].map(t => (
            <View key={t} style={styles.warnItem}>
              <Text style={styles.warnDash}>–</Text>
              <Rich text={t} style={styles.warnText} />
            </View>
          ))}
          <Text style={[styles.cardText, styles.gap]}>{t('Dafür kann keine Verschlüsselung der Welt etwas – sei hier selbst vorsichtig.')}</Text>
        </View>

        <View style={styles.sloganBox}>
          <Text style={styles.sloganBrand}>thalixcrypt</Text>
          <Text style={styles.sloganText}>{t(SLOGAN)}</Text>
        </View>
        <Text style={styles.foot}>MLS · AES-256 · X25519 + ML-KEM</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  sloganBox: {alignItems: 'center', marginTop: 28, marginBottom: 6},
  sloganBrand: {color: colors.textPrimary, fontSize: 22, fontWeight: '900', letterSpacing: -0.5},
  sloganText: {color: colors.neonGreen, fontSize: 20, fontWeight: '800', marginTop: 2, textAlign: 'center'},
  top: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 6},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center'},
  topTitle: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  scroll: {paddingHorizontal: 20, paddingTop: 8},
  hero: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {color: colors.textPrimary, fontSize: 28, fontWeight: '900', letterSpacing: -0.5, lineHeight: 32},
  intro: {color: colors.textSecondary, fontSize: 14, lineHeight: 20, marginTop: 8, marginBottom: 4},

  card: {
    marginTop: 12,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
  },
  cardHead: {flexDirection: 'row', alignItems: 'center', marginBottom: 8},
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  cardTitle: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '700', flexShrink: 1},
  cardText: {color: colors.textSecondary, fontSize: 13, lineHeight: 19},
  bold: {color: colors.textPrimary, fontWeight: '700'},
  gap: {marginTop: 7},
  facts: {flexDirection: 'row', flexWrap: 'wrap', marginTop: 10},
  fact: {flexDirection: 'row', alignItems: 'center', width: '50%', paddingVertical: 3},
  factSym: {width: 18, fontSize: 13, fontWeight: '800'},
  factText: {color: colors.textPrimary, fontSize: 12.5},
  factNo: {color: colors.textSecondary, textDecorationLine: 'line-through'},
  badge: {
    fontFamily: monoFont,
    fontSize: 9.5,
    color: G,
    borderWidth: 1,
    borderColor: G + '55',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginLeft: 7,
  },

  flow: {flexDirection: 'row', alignItems: 'center', marginTop: 12},
  av: {width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center'},
  avText: {fontSize: 12, fontWeight: '800'},
  salad: {
    flex: 1,
    textAlign: 'center',
    fontFamily: monoFont,
    fontSize: 11,
    color: colors.textMuted,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    paddingVertical: 6,
    marginHorizontal: 6,
  },


  warn: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.warning + '66',
    borderRadius: 16,
    padding: 14,
    backgroundColor: colors.card,
  },
  warnHead: {flexDirection: 'row', alignItems: 'center', marginBottom: 6},
  warnTitle: {color: colors.warning, fontSize: 15, fontWeight: '700', marginLeft: 8},
  warnItem: {flexDirection: 'row', marginTop: 5},
  warnDash: {color: colors.warning, width: 14, fontSize: 13},
  warnText: {flex: 1, fontSize: 12.5, lineHeight: 18},
  foot: {
    fontFamily: monoFont,
    fontSize: 10.5,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 18,
  },
});
