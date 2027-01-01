// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {cryptoSelfTest} from '../crypto/selfTest';
import {SLOGAN} from '../lib/brand';
import {View, Text, Pressable, StyleSheet, Switch, ScrollView, Linking} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../navigation/types';
import {optik, colors, monoFont} from '../theme/colors';
import {switchOptik} from '../lib/optik';
import {kbAfterSend, setKbAfterSend, setSecretBioAsked, useAreas, setAreaShown, coverAll, setCoverAll, clipOfferOn, setClipOfferOn, applyFocus, focusOf, type Focus} from '../lib/uiPrefs';
import {bioName, bioAvailable, disableSecretBio, hasSecretBio} from '../lib/secretBio';
import {useAppState} from '../state/AppState';
import {logoutAccount, getMe} from '../state/serverApi';
import Avatar from '../components/Avatar';
import {askConfirm} from '../components/ConfirmSheet';
import {MY_AVATAR} from '../lib/avatars';
import {pickPhoto, PHOTO_TEXTS} from '../lib/photo';
import {APP_VERSION} from '../state/appVersion';
import {ChevronLeftIcon, LockLineIcon, ShieldIcon, NotesIcon, KeyIcon, WarningIcon, CameraIcon, PaletteIcon, GlobeIcon, KeyboardIcon, BookIcon, MailIcon, DocIcon, HouseIcon, InfoIcon, ChatBubbleIcon, RobotIcon} from '../components/icons';
import {serverLabel} from '../lib/serverChoice';
import {openSupport} from '../lib/support';
import SkullIcon from '../components/SkullIcon';
import {t, getLang} from '../lib/i18n';
import {openAgentGuide, openHelp} from '../lib/help';
import ThemeBg from '../components/ThemeBg';
import {lockLabel} from './SecretLockScreen';
import {FOCUS_OPTIONS} from './FocusScreen';
import {onSecretUi, secretKind} from '../state/secretArea';
import {useEmNumbers} from '../lib/emergency';
import {kreisName, useNinaPrefs} from '../lib/nina';

type Props = NativeStackScreenProps<RootStackParamList, 'Profile'>;

// Einstellungen (früher „Info“): Profil + Kategorien Konto, Sicherheit & Notfall, Darstellung, Chats, Hilfe & Kontakt, Rechtliches, Abmelden.
export default function ProfileScreen({navigation, route}: Props) {
  const insets = useSafeAreaInsets();
  const {username, sessionToken, logout, messenger, langPref, setLang, openChats} = useAppState();
  const [confirm, setConfirm] = useState(false);
  const areas = useAreas();
  const nina = useNinaPrefs();
  const em = useEmNumbers();
  const [kbPref, setKbPref] = useState(kbAfterSend());
  // Face ID für den Geheimen Bereich (26.10.): hier nur anzeigen/ausschalten – eingeschaltet wird nach der PIN
  const [bioCan, setBioCan] = useState(false);
  const [bioOn, setBioOn] = useState(false);
  const [cover, setCover] = useState(coverAll);
  const [clipOn, setClipOn] = useState(clipOfferOn);
  const [lockKind, setLockKind] = useState(secretKind);
  useEffect(() => onSecretUi(() => setLockKind(secretKind())), []);
  const [bioOffer, setBioOffer] = useState(false);
  useEffect(() => {
    bioAvailable().then(setBioCan);
    hasSecretBio(username).then(setBioOn);
  }, [username]);
  // nur Simulator-Version: Selbsttest der Verschlüsselung (0.18)
  const [selfTest, setSelfTest] = useState(__DEV__ ? 'Krypto-Selbsttest läuft …' : '');
  // Konto ohne 12 Wörter (früher nur E-Mail) → Hinweis „Rettungsschlüssel erstellen“ (12.10.)
  const [noRecovery, setNoRecovery] = useState(false);
  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      if (sessionToken) {
        getMe(sessionToken).then(r => setNoRecovery(r.ok && r.data.hasRecovery === false));
      }
    });
    return unsub;
  }, [navigation, sessionToken]);
  useEffect(() => {
    if (__DEV__) {
      cryptoSelfTest().then(r => setSelfTest('Krypto-Selbsttest: ' + r));
    }
  }, []);

  const doLogout = async () => {
    if (!confirm) {
      setConfirm(true); // erst beim zweiten Tippen wirklich abmelden
      return;
    }
    if (sessionToken) {
      logoutAccount(sessionToken); // Server Bescheid geben (wenn erreichbar)
    }
    logout();
    navigation.reset({index: 0, routes: [{name: 'Onboarding'}]});
  };

  // Eigenes Profilbild (0.37): klein, ohne Aufnahmeort, nur an Kontakte (Ende-zu-Ende)
  const [avatarHint, setAvatarHint] = useState('');
  const changeAvatar = () => {
    const go = async (camera: boolean) => {
      const r = await pickPhoto(camera, 1600); // groß laden, dann zuschneiden (0.41)
      if (r.status === 'ok') {
        setAvatarHint('');
        navigation.navigate('AvatarCrop', {data: r.data, w: r.width, h: r.height});
      } else if (r.status === 'denied' || r.status === 'unavailable') {
        setAvatarHint(PHOTO_TEXTS[r.status]);
      }
    };
    askConfirm({
      title: t('Profilbild'),
      text: t('Nur deine Kontakte sehen es – Ende-zu-Ende verschlüsselt. Der Server und Fremde sehen es nie.'),
      actions: [
        {label: t('Aus der Galerie'), onPress: () => go(false)},
        {label: t('Foto aufnehmen'), onPress: () => go(true)},
        ...(messenger.myAvatar
          ? [{label: t('Profilbild entfernen'), style: 'danger' as const, onPress: () => messenger.setMyAvatar(null).then(() => setAvatarHint(t('Profilbild entfernt.')))}]
          : []),
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  };

  // aus dem Menü „Profil & Profilbild“ (27.10.): Bild-Auswahl gleich anbieten
  const avatarParam = route.params?.avatar;
  useEffect(() => {
    if (avatarParam) {
      const id = setTimeout(changeAvatar, 400);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatarParam]);

  const initials = (username || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';

  // Auswahl von unten (Optik, Sprache, Tastatur) – aktuelle Wahl mit Haken
  const choose = <T extends string>(title: string, current: T, options: Array<{v: T; label: string}>, pick: (v: T) => void) =>
    askConfirm({
      title,
      actions: [
        ...options.map(o => ({label: (o.v === current ? '✓  ' : '') + o.label, onPress: () => o.v !== current && pick(o.v)})),
        {label: t('Abbrechen'), style: 'cancel' as const},
      ],
    });
  const OPTIKS = [{v: 'bunt' as const, label: 'Neon'}, {v: 'hell' as const, label: 'Pure'}, {v: 'dunkel' as const, label: 'Dark'}, {v: 'glas' as const, label: 'Glas'}];
  const LANGS = [{v: 'auto' as const, label: t('Automatisch')}, {v: 'de' as const, label: 'Deutsch'}, {v: 'en' as const, label: 'English'}, {v: 'uk' as const, label: 'Українська'}];
  const KBS = [{v: 'keep' as const, label: t('Offen lassen')}, {v: 'close' as const, label: t('Schließen')}];
  const labelOf = <T extends string>(list: Array<{v: T; label: string}>, v: T) => list.find(o => o.v === v)?.label ?? '';
  const ic = colors.neonGreen;
  const sosCount = messenger.sosContacts.length;

  const areaRow = (k: keyof typeof areas, icon: React.ReactNode, label: string, sub: string, bare?: boolean) => (
    <Row
      key={k}
      icon={icon}
      bare={bare}
      label={label}
      sub={sub}
      right={
        <Switch
          value={areas[k]}
          onValueChange={v => setAreaShown(k, v)}
          trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
          thumbColor={areas[k] ? colors.neonGreen : colors.iconMuted}
        />
      }
    />
  );

  return (
    <View style={styles.container}>
    <ThemeBg />
    <ScrollView
      style={styles.flexFill}
      contentContainerStyle={[styles.content, {paddingTop: insets.top + 6, paddingBottom: insets.bottom + 16}]}>
      <View style={styles.top}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.back} accessibilityLabel={t('Zurück')}>
          <ChevronLeftIcon size={26} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.topTitle}>{t('Einstellungen')}</Text>
      </View>

      <View style={styles.me}>
        <Pressable onPress={changeAvatar} accessibilityLabel={t('Profilbild ändern')} style={({pressed}) => [styles.avatarWrap, pressed && styles.rowPressed]}>
          <Avatar
            chat={{initials, avatarBg: colors.avBg2, avatarFg: colors.avFg2, ...(messenger.myAvatar ? {avatarFile: MY_AVATAR, avatarKey: messenger.myAvatar.k} : {})}}
            size={54}
            radius={15}
          />
          <View style={styles.camBadge}>
            <CameraIcon size={13} color={colors.onNeon} />
          </View>
        </Pressable>
        <View style={styles.meTexts}>
          <Text style={styles.name}>@{username || '–'}</Text>
          <Text style={styles.sub}>{avatarHint || t('Tipp aufs Bild: Profilbild ändern')}</Text>
        </View>
      </View>

      {/* Einstellungen nach Kategorien (26.10., User, Entwurf docs/entwuerfe/einstellungen.png) */}
      <Section title={t('KONTO')}>
        <Row icon={<LockLineIcon size={18} color={ic} />} label={t('Passwort ändern')} onPress={() => navigation.navigate('ChangePassword')} />
        {/* Eigener Server (30.11., Entwurf docs/entwuerfe/selfhosted-wechsel.png) */}
        <Row icon={<GlobeIcon size={18} color={ic} />} label={t('Server')} sub={serverLabel()} onPress={() => navigation.navigate('ServerSwitch')} />
        {noRecovery ? (
          <Row
            icon={<WarningIcon size={18} color={colors.warning} />}
            label={t('Rettungsschlüssel erstellen')}
            sub={t('Ohne die 12 Wörter kein neues Passwort möglich')}
            color={colors.warning}
            onPress={() => navigation.navigate('Recovery')}
          />
        ) : null}
      </Section>

      <Section title={t('SICHERHEIT & NOTFALL')}>
        <Row
          icon={<Text style={styles.sosIcon}>SOS</Text>}
          bare
          label={t('Notfall-Kontakte')}
          sub={sosCount === 1 ? t('1 Kontakt – Notruf mit Standort') : sosCount ? t('{n} Kontakte – Notruf mit Standort', {n: sosCount}) : t('Noch nicht eingerichtet')}
          onPress={() => navigation.navigate('SosSetup')}
        />
        <Row
          icon={<Text style={styles.ninaIcon}>📞</Text>}
          label={t('Notrufnummern')}
          sub={em.police === em.call ? t('Notruf {nr}', {nr: em.call}) : t('Polizei {p} · Notruf {nr}', {p: em.police, nr: em.call})}
          onPress={() => navigation.navigate('Emergency')}
        />
        {/* NINA für alle (20.12.): amtliche Warnungen per Postleitzahl */}
        <Row
          icon={<Text style={styles.ninaIcon}>📢</Text>}
          label={t('NINA-Warnungen')}
          sub={nina.on && nina.places.length ? nina.places.map(p => kreisName(p.k)).join(', ') : t('Amtliche Warnungen für deinen Ort')}
          onPress={() => navigation.navigate('Nina')}
        />
        {/* 01.11. (User: „es gibt Leute, die sich daran stören“): Knöpfe oben ausblendbar */}
        {areaRow('sos', <Text style={styles.sosIcon}>SOS</Text>, t('SOS-Knopf anzeigen'), t('Oben in der Chatliste'), true)}
        {areaRow('kill', <SkullIcon size={30} radius={8} />, t('Kill-Switch anzeigen'), t('Totenkopf oben – 3× falsche PIN löscht weiterhin'), true)}
        {/* 0.132 (Sicherheitsprüfung, User 17.11.): App-Übersicht zeigt sonst den zuletzt offenen Chat */}
        <Row
          icon={<LockLineIcon size={18} color={ic} />}
          label={t('Vorschau beim App-Wechsel verdecken')}
          sub={t('Zeigt in der App-Übersicht nur das thalixcrypt-Zeichen statt deiner Chats. Geheimer Bereich: immer verdeckt.')}
          right={
            <Switch
              value={cover}
              onValueChange={v => {
                setCoverAll(v);
                setCover(v);
              }}
              trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
              thumbColor={cover ? colors.neonGreen : colors.iconMuted}
            />
          }
        />
        <Row
          icon={<LockLineIcon size={18} color={colors.secretAccent} />}
          label={t('Sperre Geheimer Bereich')}
          sub={t('Womit du den Geheimen Bereich öffnest. Ändern = auch PIN neu festlegen.')}
          right={<Text style={{color: colors.secretAccent, fontSize: 13}}>{lockLabel(lockKind)} ›</Text>}
          onPress={() => navigation.navigate('SecretLock')}
        />
        {bioCan ? (
          <Row
            icon={<LockLineIcon size={18} color={colors.secretAccent} />}
            label={t('Geheimer Bereich mit {bio}', {bio: bioName()})}
            sub={bioOn ? t('An – klappt es nicht, kommt die PIN') : bioOffer ? t('Wird nach der nächsten PIN-Eingabe angeboten') : t('Aus – antippen zum Einrichten')}
            onPress={
              bioOn
                ? undefined
                : () => {
                    setSecretBioAsked(username, false); // beim nächsten Öffnen nach der PIN fragen
                    setBioOffer(true);
                  }
            }
            right={
              bioOn ? (
                <Switch
                  value
                  onValueChange={() => {
                    disableSecretBio(username);
                    setSecretBioAsked(username, true);
                    setBioOn(false);
                  }}
                  trackColor={{false: colors.line, true: colors.secretAccent + '88'}}
                  thumbColor={colors.secretAccent}
                />
              ) : null
            }
          />
        ) : null}
        <Row icon={<ShieldIcon size={18} color={ic} />} label={t('Wie sicher ist thalixcrypt?')} onPress={() => navigation.navigate('EncryptionInfo')} />
      </Section>

      <Section title={t('DARSTELLUNG')}>
        {/* Schwerpunkt (17.11., Entwurf docs/entwuerfe/profil-start.png): setzt die Schalter unten passend */}
        <Row
          icon={<HouseIcon size={18} color={ic} />}
          label={t('Schwerpunkt')}
          sub={t('Womit die App startet und welche Bereiche sichtbar sind')}
          value={(FOCUS_OPTIONS.find(o => o.v === focusOf(areas))?.label ?? (() => t('Eigene Auswahl')))()}
          onPress={() =>
            choose(
              t('Schwerpunkt'),
              focusOf(areas) ?? ('' as Focus),
              FOCUS_OPTIONS.map(o => ({v: o.v, label: o.label()})),
              applyFocus,
            )
          }
        />
        <Row
          icon={<PaletteIcon size={18} color={ic} />}
          label={t('Optik')}
          value={labelOf(OPTIKS, optik)}
          onPress={() => choose(t('Optik'), optik, OPTIKS, switchOptik)}
        />
        <Row icon={<GlobeIcon size={18} color={ic} />} label={t('Sprache')} value={labelOf(LANGS, langPref)} onPress={() => choose(t('Sprache'), langPref, LANGS, setLang)} />
        {/* Notizen / Passwort-Tresor ausblenden: nichts wird gelöscht; Zahnrad rückt nach unten. Zuhause (01.11.): Standard aus */}
        {areaRow('notes', <NotesIcon size={18} color={ic} />, t('Notizen anzeigen'), t('Ausblenden löscht nichts'))}
        {areaRow('vault', <KeyIcon size={18} color={ic} />, t('Passwort-Tresor anzeigen'), t('Ausblenden löscht nichts'))}
        {areaRow('home', <HouseIcon size={18} color={ic} />, t('Zuhause anzeigen'), t('Steuerung für Home Assistant'))}
      </Section>

      <Section title={t('CHATS')}>
        <Row
          icon={<KeyboardIcon size={18} color={ic} />}
          label={t('Tastatur nach dem Senden')}
          value={labelOf(KBS, kbPref)}
          onPress={() =>
            choose(t('Tastatur nach dem Senden'), kbPref, KBS, v => {
              setKbAfterSend(v);
              setKbPref(v);
            })
          }
        />
        {/* 06.12.: Leiste „Kopiertes Bild senden“ im Chat – Standard aus */}
        <Row
          icon={<Text style={{fontSize: 16}}>🖼</Text>}
          label={t('Kopierte Bilder anbieten')}
          sub={t('Zeigt im Chat „Kopiertes Bild senden“, wenn ein Bild kopiert ist (auch nach Screenshots).')}
          right={
            <Switch
              value={clipOn}
              onValueChange={v => {
                setClipOfferOn(v);
                setClipOn(v);
              }}
              trackColor={{false: colors.line, true: colors.neonGreen + '88'}}
              thumbColor={clipOn ? colors.neonGreen : colors.iconMuted}
            />
          }
        />
      </Section>

      <Section title={t('HILFE & KONTAKT')}>
        {/* Support-Chat (30.11., Entwurf docs/entwuerfe/support-app.png): erste Zeile, grün */}
        <Row
          icon={<ChatBubbleIcon size={18} color={colors.accentText} />}
          label={t('Support schreiben')}
          sub={t('Fragen, Fehler, Ideen · @support')}
          color={colors.accentText}
          onPress={() => openSupport(messenger, openChats, navigation, text => askConfirm({title: text, actions: [{label: t('OK')}]}))}
        />
        <Row icon={<BookIcon size={18} color={ic} />} label={t('Einführung ansehen')} onPress={() => navigation.navigate('Onboarding', {helpOnly: true})} />
        <Row icon={<InfoIcon size={18} color={ic} />} label={t('Hilfe')} sub={t('Häufige Probleme und Lösungen')} onPress={() => openHelp()} />
        <Row icon={<RobotIcon size={18} color={ic} />} label={t('KI-Assistent verbinden')} sub={t('Hermes Agent oder OpenClaw – Anleitung')} onPress={() => openAgentGuide(username)} />
        <Row icon={<WarningIcon size={18} color={ic} />} label={t('Problem melden')} onPress={() => navigation.navigate('Feedback')} />
        {/* 31.12. (Entwurf docs/entwuerfe/facebook-gruppe.png): Gruppe ist deutsch → nur bei deutscher App */}
        {getLang() === 'de' ? (
          <Row
            icon={<Text style={[styles.fbIcon, {color: ic}]}>f</Text>}
            label="Facebook-Gruppe"
            sub="Mit anderen austauschen · öffnet Facebook"
            onPress={() => Linking.openURL('https://www.facebook.com/groups/1448913337343510/').catch(() => {})}
          />
        ) : null}
        {/* Kontakt per E-Mail (0.81): öffnet das Mail-Programm; ohne Mail-App wird die Adresse kopiert */}
        <Row
          icon={<MailIcon size={18} color={ic} />}
          label={t('Kontakt per E-Mail')}
          sub={CONTACT_MAIL}
          onPress={() =>
            Linking.openURL('mailto:' + CONTACT_MAIL + '?subject=thalixcrypt').catch(() => {
              Clipboard.setString(CONTACT_MAIL);
            })
          }
          onLongPress={() => Clipboard.setString(CONTACT_MAIL)}
        />
      </Section>

      <Section title={t('RECHTLICHES')}>
        <Row icon={<DocIcon size={18} color={ic} />} label={t('Bedingungen, Datenschutz & Impressum')} onPress={() => navigation.navigate('Legal', {kind: 'datenschutz'})} />
        <Row icon={<DocIcon size={18} color={ic} />} label={t('Open-Source-Lizenzen')} onPress={() => navigation.navigate('Licenses')} />
      </Section>

      <Section>
        <Row
          icon={<LockLineIcon size={18} color={colors.dangerBright} />}
          label={confirm ? t('Nochmal tippen zum Abmelden') : t('Abmelden')}
          color={colors.dangerBright}
          chevron={false}
          onPress={doLogout}
        />
        <Row
          icon={<WarningIcon size={18} color={colors.dangerBright} />}
          label={t('Konto löschen')}
          color={colors.dangerBright}
          onPress={() => navigation.navigate('DeleteAccount')}
        />
      </Section>
      {confirm ? (
        <Text style={styles.hint}>
          {t('Danach kannst du dich jederzeit mit Username und Passwort wieder anmelden. Die Chats auf diesem Handy bleiben dabei nicht erhalten.')}
        </Text>
      ) : null}

      <View style={[styles.flex, styles.spacer]} />
      <Text style={styles.slogan}>
        thalixcrypt – <Text style={{color: colors.neonGreen}}>{t(SLOGAN)}</Text>
      </Text>
      <Text style={styles.version}>
        thalixcrypt {APP_VERSION} · {t('Testversion')}
        {messenger.mode === 'fake' ? ' · Simulator-Testmodus (Bots)' : messenger.mode === 'server' ? ' · ' + t('Server verbunden') : ''}
      </Text>
      {selfTest ? <Text style={styles.version}>{selfTest}</Text> : null}
    </ScrollView>
    </View>
  );
}

// Kategorie: kleine graue Überschrift + eine Karte, Einträge darin mit dünnen Trennlinien
function Section({title, children}: {title?: string; children: React.ReactNode}) {
  const rows = React.Children.toArray(children).filter(Boolean);
  if (!rows.length) {
    return null;
  }
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      <View style={styles.card}>
        {rows.map((r, i) => (
          <View key={i} style={i > 0 ? styles.sep : undefined}>
            {r}
          </View>
        ))}
      </View>
    </View>
  );
}

function Row({
  icon,
  bare,
  label,
  sub,
  value,
  right,
  color,
  chevron,
  onPress,
  onLongPress,
}: {
  icon: React.ReactNode;
  bare?: boolean; // Symbol ohne eigenes Kästchen (SOS)
  label: string;
  sub?: string;
  value?: string; // aktuelle Wahl rechts (Optik, Sprache …)
  right?: React.ReactNode; // z. B. Schalter
  color?: string;
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const showChevron = chevron ?? (!!onPress && !right);
  return (
    <Pressable
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({pressed}) => [styles.row, pressed && styles.rowPressed]}>
      {bare ? icon : <View style={styles.iconBox}>{icon}</View>}
      <View style={styles.flex}>
        <Text style={[styles.rowText, color ? {color} : null]}>{label}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      {right}
      {showChevron ? <Text style={styles.arrow}>›</Text> : null}
    </Pressable>
  );
}

const CONTACT_MAIL = 'thalix@tutamail.com';

const styles = StyleSheet.create({
  fbIcon: {width: 18, textAlign: 'center', fontSize: 18, lineHeight: 20, fontWeight: '900'},
  ninaIcon: {fontSize: 17},
  sosIcon: {color: '#111', backgroundColor: '#FF8A1F', fontWeight: '900', fontSize: 10.5, borderRadius: 8, overflow: 'hidden', width: 30, paddingVertical: 8, textAlign: 'center'},
  flexFill: {flex: 1},
  slogan: {color: colors.textPrimary, fontSize: 15, fontWeight: '800', textAlign: 'center', marginBottom: 8},
  container: {flex: 1, backgroundColor: colors.background},
  content: {flexGrow: 1, paddingHorizontal: 18},
  flex: {flex: 1},
  spacer: {minHeight: 24},
  top: {flexDirection: 'row', alignItems: 'center', marginBottom: 18},
  back: {width: 40, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8},
  topTitle: {color: colors.textPrimary, fontSize: 18, fontWeight: '800'},
  me: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 16,
    marginBottom: 6,
  },
  avatarWrap: {marginRight: 14},
  camBadge: {
    position: 'absolute',
    right: -5,
    bottom: -5,
    width: 24,
    height: 24,
    borderRadius: 9,
    backgroundColor: colors.neonGreen,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meTexts: {flex: 1},
  name: {color: colors.textPrimary, fontSize: 19, fontWeight: '800'},
  sub: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  section: {marginTop: 16},
  sectionTitle: {color: colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 1.3, marginLeft: 8, marginBottom: 6},
  card: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, borderRadius: 18, overflow: 'hidden'},
  sep: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  row: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, minHeight: 54},
  iconBox: {width: 30, height: 30, borderRadius: 9, backgroundColor: colors.cardAlt, alignItems: 'center', justifyContent: 'center'},
  rowPressed: {opacity: 0.75},
  rowText: {color: colors.textPrimary, fontSize: 15.5, fontWeight: '600', marginLeft: 12},
  rowSub: {color: colors.textMuted, fontSize: 12, marginLeft: 12, marginTop: 2},
  value: {color: colors.textSecondary, fontSize: 14, marginLeft: 8, marginRight: 4},
  arrow: {color: colors.textMuted, fontSize: 24, marginTop: -2, marginLeft: 4},
  hint: {color: colors.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 8, paddingHorizontal: 4},
  version: {color: colors.textMuted, fontSize: 11, fontFamily: monoFont, textAlign: 'center'},
});
