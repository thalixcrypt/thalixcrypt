// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import {View, Text, Pressable, StyleSheet, Modal, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors} from '../../theme/colors';
import {t, getLang} from '../../lib/i18n';
import {EARLY_TITLE, EARLY_TEXT} from '../../lib/brand';
import SecretBanner from '../../components/SecretBanner';
import HeaderIconButton from '../../components/HeaderIconButton';
import {DARK_BUTTON} from '../../components/ChatListLayout';
import {BackArrowIcon, PlusIcon, LockLineIcon, WarningIcon, SaveFileIcon} from '../../components/icons';
import ThemeBg from '../../components/ThemeBg';

// Gemeinsames Gerüst für Notizen und Passwort-Tresor (0.24, Entwurf vom User abgenommen 12.10.):
// Absperrband mit Wort in der Mitte, Zurück-Knopf (dunkel/grün), Hinweis "nur auf diesem Handy", "+" unten rechts.
export function AreaShell({
  label,
  onBack,
  right,
  onAdd,
  tab,
  children,
}: {
  label: string;
  onBack: () => void;
  right?: React.ReactNode;
  onAdd?: () => void;
  tab?: 'notes' | 'vault'; // über die Leiste unten geöffnet (27.10.) → Leiste bleibt sichtbar
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const withNav = !!tab;
  return (
    <View style={[styles.container, {paddingTop: insets.top}]}>
      <ThemeBg />
      <SecretBanner label={label} />
      <View style={styles.head}>
        {/* mit Leiste unten (27.10.): wie Anrufe ohne Zurück-Pfeil, „+“ oben statt unten (unten sitzt schon das + der Leiste) */}
        {withNav ? null : (
          <HeaderIconButton {...DARK_BUTTON} size={46} radius={16} accessibilityLabel={t('Zurück')} onPress={onBack}>
            <BackArrowIcon size={24} color={colors.neonGreen} />
          </HeaderIconButton>
        )}
        <Text style={[styles.sub, withNav && styles.subNav]} numberOfLines={1}>
          {t('Verschlüsselt · nur auf diesem Handy')}
        </Text>
        <View style={styles.right}>
          {withNav && onAdd ? (
            <HeaderIconButton {...DARK_BUTTON} size={46} radius={16} accessibilityLabel={t('Neu anlegen')} onPress={onAdd}>
              <PlusIcon size={24} color={colors.neonGreen} strokeWidth={2.4} />
            </HeaderIconButton>
          ) : null}
          {withNav && onAdd && right ? <View style={styles.gap} /> : null}
          {right}
        </View>
      </View>
      <View style={styles.body}>{children}</View>
      {onAdd && !withNav && (
        <Pressable
          onPress={onAdd}
          accessibilityLabel={t('Neu anlegen')}
          style={({pressed}) => [styles.fab, {bottom: Math.max(insets.bottom, 12) + 14}, pressed && styles.pressed]}>
          <PlusIcon size={30} color={colors.onNeon} strokeWidth={2.6} />
        </Pressable>
      )}
      {/* Leiste: GlobalNav als oberste Ebene (27.10.) */}
    </View>
  );
}

// Einmalige Erklärung beim ersten Öffnen (Text vom User vorgegeben 12.10.)
export function AreaIntro({visible, area, onDone}: {visible: boolean; area: 'notes' | 'vault'; onDone: () => void}) {
  const insets = useSafeAreaInsets();
  const what = area === 'notes' ? 'Notizen' : 'Passwörter';
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onDone}>
      <View style={styles.dim} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 20}]}>
        {getLang() === 'uk' ? (
          <>
        <Text style={styles.sheetTitle}>{area === 'notes' ? 'Твої нотатки – лише в тебе' : 'Твій сейф паролів – лише в тебе'}</Text>
        <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
          Усі {area === 'notes' ? 'нотатки' : 'паролі'} зберігаються <Text style={styles.b}>зашифровано лише на твоєму телефоні</Text> – не на нашому сервері.
        </Row>
        {area === 'notes' ? (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            Якщо ти ділишся нотаткою, вона надходить <Text style={styles.b}>наскрізно зашифрованою</Text> лише цьому контакту.
          </Row>
        ) : (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            Захищено твоїм <Text style={styles.b}>паролем сейфа</Text> або {Platform.OS === 'ios' ? 'Face ID' : 'відбитком пальця'}.
          </Row>
        )}
        <Row icon={<WarningIcon size={17} color={colors.secretBanner} />}>
          Якщо телефон загубиться або застосунок буде видалено, <Text style={styles.b}>ніхто</Text> не зможе відновити дані – навіть ми.
        </Row>
        <Row icon={<SaveFileIcon size={17} color={colors.neonGreen} />}>
          Ти відповідаєш сам: <Text style={styles.b}>регулярно створюй резервну копію</Text> (зашифровану паролем, як файл на
          телефоні). Ми нагадуємо раз на місяць.
        </Row>
          </>
        ) : getLang() === 'en' ? (
          <>
        <Text style={styles.sheetTitle}>{area === 'notes' ? 'Your notes – only with you' : 'Your password vault – only with you'}</Text>
        <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
          All {area === 'notes' ? 'notes' : 'passwords'} are stored <Text style={styles.b}>encrypted only on your phone</Text> – not on our server.
        </Row>
        {area === 'notes' ? (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            If you share a note, it goes <Text style={styles.b}>end-to-end encrypted</Text> only to that contact.
          </Row>
        ) : (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            Protected with your <Text style={styles.b}>vault password</Text> or {Platform.OS === 'ios' ? 'Face ID' : 'your fingerprint'}.
          </Row>
        )}
        <Row icon={<WarningIcon size={17} color={colors.secretBanner} />}>
          If your phone is lost or the app is deleted, <Text style={styles.b}>nobody</Text> can restore the data – not even us.
        </Row>
        <Row icon={<SaveFileIcon size={17} color={colors.neonGreen} />}>
          You are responsible yourself: <Text style={styles.b}>make a backup regularly</Text> (encrypted with a password, as a
          file on your phone). We remind you once a month.
        </Row>
          </>
        ) : (
          <>
        <Text style={styles.sheetTitle}>{area === 'notes' ? 'Deine Notizen – nur bei dir' : 'Dein Passwort-Tresor – nur bei dir'}</Text>
        <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
          Alle {what} werden <Text style={styles.b}>verschlüsselt nur auf deinem Handy</Text> gespeichert – nicht auf unserem
          Server.
        </Row>
        {area === 'notes' ? (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            Teilst du eine Notiz, geht sie <Text style={styles.b}>Ende-zu-Ende verschlüsselt</Text> nur an diesen Kontakt.
          </Row>
        ) : (
          <Row icon={<LockLineIcon size={17} color={colors.neonGreen} />}>
            Geschützt mit deinem <Text style={styles.b}>Tresor-Passwort</Text> oder {Platform.OS === 'ios' ? 'Face ID' : 'deinem Fingerabdruck'}.
          </Row>
        )}
        <Row icon={<WarningIcon size={17} color={colors.secretBanner} />}>
          Geht dein Handy verloren oder wird die App gelöscht, kann <Text style={styles.b}>niemand</Text> die Daten
          wiederherstellen – auch wir nicht.
        </Row>
        <Row icon={<SaveFileIcon size={17} color={colors.neonGreen} />}>
          Du bist selbst verantwortlich: <Text style={styles.b}>Mach regelmäßig eine Sicherung</Text> (mit Passwort
          verschlüsselt, als Datei auf deinem Handy). Wir erinnern dich 1× im Monat.
        </Row>
          </>
        )}
        <View style={styles.early}>
          <Text style={styles.earlyTitle}>{t(EARLY_TITLE)}</Text>
          <Text style={styles.earlyText}>{t(EARLY_TEXT)}</Text>
        </View>
        <Pressable style={({pressed}) => [styles.primary, pressed && styles.pressed]} onPress={onDone}>
          <Text style={styles.primaryText}>{t('Verstanden')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

// Erinnerung 1× im Monat (User 12.10.): "Zeit für eine Sicherung"
export function BackupReminder({visible, lastBackup, onBackup, onLater}: {visible: boolean; lastBackup: number; onBackup: () => void; onLater: () => void}) {
  const insets = useSafeAreaInsets();
  const days = lastBackup ? Math.floor((Date.now() - lastBackup) / 86400000) : 0;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onLater}>
      <View style={styles.dim} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 16}]}>
        <View style={styles.remHead}>
          <SaveFileIcon size={24} color={colors.secretBanner} />
          <Text style={[styles.sheetTitle, styles.remTitle]}>{t('Zeit für eine Sicherung')}</Text>
        </View>
        {getLang() === 'uk' ? (
          <Text style={styles.rowText}>
            Твої нотатки й паролі зберігаються <Text style={styles.b}>лише на цьому телефоні</Text>. Збережи їх зараз у файл,
            захищений паролем, який ти пам'ятаєш. Зберігай файл у безпечному місці.
          </Text>
        ) : getLang() === 'en' ? (
          <Text style={styles.rowText}>
            Your notes and passwords are <Text style={styles.b}>only on this phone</Text>. Back them up to a file now, protected
            with a password you remember. Keep the file in a safe place.
          </Text>
        ) : (
          <Text style={styles.rowText}>
            Deine Notizen und Passwörter liegen <Text style={styles.b}>nur auf diesem Handy</Text>. Sichere sie jetzt in eine
            Datei, geschützt mit einem Passwort, das du dir merkst. Bewahre die Datei an einem sicheren Ort auf.
          </Text>
        )}
        <Text style={styles.remMeta}>{lastBackup ? t('Letzte Sicherung: vor {n} Tagen', {n: days}) : t('Bisher noch keine Sicherung')}</Text>
        <Pressable style={({pressed}) => [styles.primary, pressed && styles.pressed]} onPress={onBackup}>
          <Text style={styles.primaryText}>{t('Jetzt sichern')}</Text>
        </Pressable>
        <Pressable style={styles.later} onPress={onLater}>
          <Text style={styles.laterText}>{t('Später erinnern')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Row({icon, children}: {icon: React.ReactNode; children: React.ReactNode}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>{icon}</View>
      <Text style={styles.rowText}>{children}</Text>
    </View>
  );
}

export const areaStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  title: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
  meta: {color: colors.textSecondary, fontSize: 13, marginTop: 3},
  empty: {color: colors.textSecondary, textAlign: 'center', marginTop: 40, marginHorizontal: 30, lineHeight: 21},
});

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  head: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8},
  sub: {flex: 1, color: colors.textSecondary, fontSize: 13, marginLeft: 12},
  subNav: {marginLeft: 4},
  gap: {width: 10},
  right: {flexDirection: 'row', alignItems: 'center'},
  body: {flex: 1},
  fab: {
    position: 'absolute',
    right: 20,
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: colors.neonGreen,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  pressed: {opacity: 0.85, transform: [{scale: 0.96}]},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.6)'},
  sheet: {backgroundColor: colors.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 22, paddingTop: 22},
  sheetTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900', marginBottom: 14},
  row: {flexDirection: 'row', marginBottom: 12},
  rowIcon: {width: 26, paddingTop: 2},
  rowText: {flex: 1, color: colors.textOnSurface, fontSize: 14.5, lineHeight: 21},
  b: {fontWeight: '800', color: colors.textPrimary},
  early: {
    borderWidth: 1,
    borderColor: colors.neonGreen + '66',
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 13,
    marginTop: 2,
    marginBottom: 10,
  },
  earlyTitle: {color: colors.neonGreen, fontSize: 15, fontWeight: '800', marginBottom: 4},
  earlyText: {color: colors.textOnSurface, fontSize: 13.5, lineHeight: 19},
  primary: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 8},
  primaryText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  remHead: {flexDirection: 'row', alignItems: 'center', marginBottom: 10},
  remTitle: {marginBottom: 0, marginLeft: 10},
  remMeta: {color: colors.textSecondary, fontSize: 13, marginTop: 10},
  later: {alignItems: 'center', paddingVertical: 14},
  laterText: {color: colors.textPrimary, fontSize: 15},
});
