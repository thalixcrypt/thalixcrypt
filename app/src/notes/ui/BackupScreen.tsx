// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator, AppState as RNAppState} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {colors} from '../../theme/colors';
import {useAppState} from '../../state/AppState';
import {SaveFileIcon} from '../../components/icons';
import {AreaShell} from './AreaShell';
import {makeBackup, readBackup, backupFileName, MIN_PASSWORD} from '../backup';
import {saveTextFile, openTextFile, fileDialogOpen} from '../../lib/backupFile';
import {t, getLang, dateLocale} from '../../lib/i18n';
import EyeButton from '../../components/EyeButton';

type Props = NativeStackScreenProps<RootStackParamList, 'Backup'>;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// Ukrainisch hat drei Mehrzahl-Formen → dort neutral „Нотатки: 3“
const notesN = (n: number) => (getLang() === 'uk' ? `Нотатки: ${n}` : count(n, t('Notiz'), getLang() === 'en' ? 'notes' : 'Notizen')); // englisch klein: „3 notes“
const pwN = (n: number) => (getLang() === 'uk' ? `Паролі: ${n}` : getLang() === 'en' ? count(n, 'password', 'passwords') : count(n, 'Passwort', 'Passwörter'));

// Sicherung (0.24, User 12.10.): EINE Datei für Notizen + Passwörter, mit Passwort verschlüsselt.
// Der User wählt selbst, wo sie gespeichert wird. Einspielen führt zusammen (es geht nichts verloren).
export default function BackupScreen({navigation, route}: Props) {
  const {notebook} = useAppState();
  // über „Tresor öffnen“ hierher gekommen → Tresor beim Verlassen / im Hintergrund wieder schließen
  const ownVault = route.params?.ownVault === true;
  useEffect(() => {
    if (!ownVault) {
      return;
    }
    const sub = RNAppState.addEventListener('change', st => {
      if (st !== 'active' && !fileDialogOpen()) {
        notebook.setVaultOpen(false);
      }
    });
    return () => {
      sub.remove();
      notebook.setVaultOpen(false);
    };
  }, [ownVault]); // eslint-disable-line react-hooks/exhaustive-deps
  const insets = useSafeAreaInsets();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [showPw, setShowPw] = useState(false); // Auge (0.65)
  const [busy, setBusy] = useState<'' | 'save' | 'open'>('');
  const [msg, setMsg] = useState<{ok: boolean; text: string} | null>(null);
  const [file, setFile] = useState<string | null>(null); // gewählte Sicherungsdatei (zum Einspielen)
  const [rpw, setRpw] = useState('');

  const last = notebook.prefs.lastBackup;
  const summary = `${notesN(notebook.notes.length)} · ${pwN(notebook.passwords.length)}`;

  const create = async () => {
    setMsg(null);
    if (pw.length < MIN_PASSWORD) {
      setMsg({ok: false, text: t('Das Passwort braucht mindestens {n} Zeichen.', {n: MIN_PASSWORD})});
      return;
    }
    if (pw !== pw2) {
      setMsg({ok: false, text: t('Die beiden Passwörter sind verschieden.')});
      return;
    }
    setBusy('save');
    try {
      const text = await makeBackup(pw, notebook.backupData());
      const r = await saveTextFile(backupFileName(), text);
      if (r) {
        notebook.backupDone();
        setPw('');
        setPw2('');
        setMsg({ok: true, text: t('Sicherung gespeichert. Merk dir das Passwort gut – ohne es lässt sich die Datei nicht öffnen.')});
      }
    } catch {
      setMsg({ok: false, text: t('Speichern hat nicht geklappt. Bitte nochmal versuchen.')});
    }
    setBusy('');
  };

  const pick = async () => {
    setMsg(null);
    try {
      const t = await openTextFile();
      if (t) {
        setFile(t);
      }
    } catch {
      setMsg({ok: false, text: t('Die Datei ließ sich nicht öffnen.')});
    }
  };

  const restore = async () => {
    if (!file) {
      return;
    }
    setBusy('open');
    const r = await readBackup(rpw, file);
    setBusy('');
    if (!r.ok) {
      setMsg({ok: false, text: r.reason === 'password' ? t('Falsches Passwort (oder die Datei wurde verändert).') : t('Das ist keine thalixcrypt-Sicherung.')});
      return;
    }
    const c = notebook.restore(r.data);
    setFile(null);
    setRpw('');
    setMsg({ok: true, text: t('Eingespielt: {a} und {b}. Vorhandenes bleibt erhalten.', {a: notesN(c.notes), b: pwN(c.passwords)})});
  };

  // Tresor geschlossen, aber Passwörter vorhanden → erst öffnen (sonst wären sie in der Sicherung nicht lesbar), 0.43
  if (notebook.hasStoredPasswords && !notebook.vaultOpen) {
    return (
      <AreaShell label="SICHERUNG" onBack={() => navigation.goBack()}>
        <View style={styles.gate}>
          <Text style={styles.gateText}>{t('Deine Passwörter sind mit dem Tresor-Passwort verschlüsselt. Öffne zuerst den Tresor, damit sie mitgesichert bzw. eingespielt werden können.')}</Text>
          <Pressable style={({pressed}) => [styles.gateBtn, pressed && {opacity: 0.85}]} onPress={() => navigation.replace('VaultLock', {next: 'Backup'})}>
            <Text style={styles.gateBtnText}>{t('Tresor öffnen')}</Text>
          </Pressable>
        </View>
      </AreaShell>
    );
  }

  return (
    <AreaShell label="SICHERUNG" onBack={() => navigation.goBack()}>
      <ScrollView contentContainerStyle={[styles.content, {paddingBottom: insets.bottom + 30}]} keyboardShouldPersistTaps="handled">
        <View style={styles.headRow}>
          <SaveFileIcon size={26} color={colors.neonGreen} />
          <Text style={styles.title}>{t('Sicherung')}</Text>
        </View>
        <Text style={styles.text}>{t('Notizen und Passwörter liegen nur auf diesem Handy. Speichere sie regelmäßig in eine Datei – verschlüsselt mit einem Passwort, das du dir merkst. Bewahre die Datei an einem sicheren Ort auf.')}</Text>
        <Text style={styles.meta}>
          {summary} · {last ? t('letzte Sicherung: {d}', {d: new Date(last).toLocaleDateString(dateLocale())}) : t('noch nie gesichert')}
        </Text>

        <Text style={styles.section}>{t('SICHERUNG ERSTELLEN')}</Text>
        <PwField value={pw} onChange={setPw} show={showPw} onToggle={() => setShowPw(v => !v)} placeholder={t('Sicherungs-Passwort (mind. {n} Zeichen)', {n: MIN_PASSWORD})} />
        <PwField value={pw2} onChange={setPw2} show={showPw} onToggle={() => setShowPw(v => !v)} placeholder={t('Passwort wiederholen')} />
        <Pressable style={[styles.primary, (busy !== '' || !pw) && styles.disabled]} disabled={busy !== '' || !pw} onPress={create}>
          {busy === 'save' ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.primaryText}>{t('Sicherung speichern …')}</Text>}
        </Pressable>

        <Text style={styles.section}>{t('SICHERUNG EINSPIELEN')}</Text>
        {file ? (
          <>
            <Text style={styles.meta}>{t('Datei gewählt. Passwort dieser Sicherung eingeben:')}</Text>
            <PwField value={rpw} onChange={setRpw} show={showPw} onToggle={() => setShowPw(v => !v)} placeholder={t('Sicherungs-Passwort')} />
            <Pressable style={[styles.primary, (busy !== '' || !rpw) && styles.disabled]} disabled={busy !== '' || !rpw} onPress={restore}>
              {busy === 'open' ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.primaryText}>{t('Einspielen')}</Text>}
            </Pressable>
          </>
        ) : (
          <Pressable style={styles.secondary} onPress={pick}>
            <Text style={styles.secondaryText}>{t('Sicherungsdatei auswählen …')}</Text>
          </Pressable>
        )}
        {msg && <Text style={[styles.msg, {color: msg.ok ? colors.neonGreen : colors.dangerBright}]}>{msg.text}</Text>}
      </ScrollView>
    </AreaShell>
  );
}

// Passwortfeld mit Auge (0.65)
function PwField({value, onChange, show, onToggle, placeholder}: {value: string; onChange: (v: string) => void; show: boolean; onToggle: () => void; placeholder: string}) {
  return (
    <View style={styles.input}>
      <TextInput
        style={styles.inputText}
        value={value}
        onChangeText={onChange}
        key={show ? 'shown' : 'hidden'} // neu aufbauen, sonst überschreibt Android den Tastatur-Typ
        secureTextEntry={show ? undefined : true}
        keyboardType={show ? 'visible-password' : 'default'}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        importantForAutofill="no"
      />
      <EyeButton shown={show} onPress={onToggle} />
    </View>
  );
}

const styles = StyleSheet.create({
  gate: {padding: 24},
  gateText: {color: colors.textOnSurface, fontSize: 15, lineHeight: 22},
  gateBtn: {height: 52, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 22},
  gateBtnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  content: {paddingHorizontal: 18},
  headRow: {flexDirection: 'row', alignItems: 'center'},
  title: {color: colors.textPrimary, fontSize: 24, fontWeight: '900', marginLeft: 10},
  text: {color: colors.textOnSurface, fontSize: 14.5, lineHeight: 21, marginTop: 10},
  meta: {color: colors.textSecondary, fontSize: 13, marginTop: 8},
  section: {color: colors.textSecondary, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginTop: 26, marginBottom: 8},
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputText: {flex: 1, color: colors.textPrimary, fontSize: 16, paddingVertical: 11},
  primary: {height: 54, borderRadius: 18, backgroundColor: colors.neonGreen, alignItems: 'center', justifyContent: 'center', marginTop: 4},
  primaryText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  secondary: {height: 54, borderRadius: 18, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center'},
  secondaryText: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  disabled: {opacity: 0.4},
  msg: {fontSize: 14, lineHeight: 20, marginTop: 14},
});
