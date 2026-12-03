// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, isGlass} from '../theme/colors';
import {t} from '../lib/i18n';
import {useAppState} from '../state/AppState';
import EyeButton from './EyeButton';
import {askConfirm} from './ConfirmSheet';

// „Anmeldung abgelaufen“ (01.12., Entwurf docs/entwuerfe/neu-anmelden.png): der Server nimmt den Anmelde-Ausweis nicht mehr an.
// Bisher holte die App dann still nichts mehr ab. Jetzt Karte oben in der Chatliste/auf Zuhause → Passwort (oder 12 Wörter)
// = neuer Ausweis, alles auf dem Handy bleibt. Der Server verrät nicht, ob es das Konto noch gibt → ein gemeinsamer Hinweis.
function errText(e: string) {
  switch (e) {
    case 'wrong_login':
      return t('Passwort falsch – oder das Konto wurde gelöscht.');
    case 'wrong_recovery':
      return t('Die Wörter stimmen nicht – oder das Konto wurde gelöscht.');
    case 'too_many_attempts':
      return t('Zu viele Versuche. Bitte warte 15 Minuten und versuch es dann nochmal.');
    case 'offline':
      return t('Der thalixcrypt-Server ist gerade nicht erreichbar.');
    case 'password_invalid':
      return t('Das neue Passwort braucht mindestens 8 Zeichen.');
    default:
      return t('Hat nicht geklappt. Bitte nochmal versuchen.');
  }
}

export default function AuthLostCard({onLoggedOut, style}: {onLoggedOut: () => void; style?: object}) {
  const {authLost, username, relogin, reloginRecover, logout} = useAppState();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [pw, setPw] = useState('');
  const [shown, setShown] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!authLost) {
    return null;
  }

  const close = () => {
    setOpen(false);
    setForgot(false);
    setPw('');
    setPhrase('');
    setPw1('');
    setPw2('');
    setError('');
  };
  const words = phrase.trim() ? phrase.trim().split(/\s+/).length : 0;
  const ok = forgot ? words === 12 && pw1.length >= 8 && pw1 === pw2 && !busy : pw.length > 0 && !busy;

  const go = async () => {
    setBusy(true);
    setError('');
    const r = forgot ? await reloginRecover(phrase, pw1) : await relogin(pw);
    setBusy(false);
    if (r.ok) {
      close();
    } else {
      setError(errText(r.error));
    }
  };

  const askLogout = () => {
    close();
    // kurz warten: zweites Fenster geht auf dem iPhone sonst nicht auf
    setTimeout(
      () =>
        askConfirm({
          title: t('Abmelden?'),
          text: t('Alle Chats auf diesem Handy werden gelöscht. Notizen und Passwort-Tresor bleiben.'),
          actions: [
            {label: t('Abmelden'), style: 'danger', onPress: () => { logout(); onLoggedOut(); }},
            {label: t('Abbrechen'), style: 'cancel'},
          ],
        }),
      450,
    );
  };

  return (
    <View style={[styles.card, style]}>
      <Text style={styles.title}>{t('Anmeldung abgelaufen')}</Text>
      <Text style={styles.text}>{t('Neue Nachrichten kommen gerade nicht an. Gib dein Passwort ein – deine Chats bleiben erhalten.')}</Text>
      <Pressable onPress={() => setOpen(true)} style={({pressed}) => [styles.cardBtn, pressed && styles.pressed]}>
        <Text style={styles.cardBtnText}>{t('Passwort eingeben')}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.dim} onPress={close} />
          <View style={[styles.sheet, {paddingBottom: insets.bottom + 22}]}>
            <View style={styles.grab} />
            <Text style={styles.sTitle}>{t('Wieder anmelden')}</Text>
            <Text style={styles.sText}>
              {t('Dein Konto:')} <Text style={styles.me}>@{username}</Text>
            </Text>
            {forgot ? (
              <>
                <TextInput
                  style={[styles.input, styles.phrase]}
                  value={phrase}
                  onChangeText={x => { setPhrase(x); setError(''); }}
                  placeholder={t('Deine 12 Wörter')}
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  multiline
                />
                <TextInput style={styles.input} value={pw1} onChangeText={x => { setPw1(x); setError(''); }} placeholder={t('Neues Passwort (mind. 8 Zeichen)')} placeholderTextColor={colors.textMuted} secureTextEntry autoCapitalize="none" />
                <TextInput style={styles.input} value={pw2} onChangeText={x => { setPw2(x); setError(''); }} placeholder={t('Neues Passwort wiederholen')} placeholderTextColor={colors.textMuted} secureTextEntry autoCapitalize="none" />
              </>
            ) : (
              <View style={[styles.input, styles.pwRow]}>
                <TextInput
                  style={styles.pwInput}
                  value={pw}
                  onChangeText={x => { setPw(x); setError(''); }}
                  placeholder={t('Passwort')}
                  placeholderTextColor={colors.textMuted}
                  secureTextEntry={!shown}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                  onSubmitEditing={() => ok && go()}
                  returnKeyType="go"
                />
                <EyeButton shown={shown} onPress={() => setShown(s => !s)} />
              </View>
            )}
            {!!error && <Text style={styles.error}>{error}</Text>}
            <Pressable onPress={go} disabled={!ok} style={({pressed}) => [styles.btn, !ok && styles.btnOff, pressed && styles.pressed]}>
              {busy ? <ActivityIndicator color={colors.onNeon} /> : <Text style={styles.btnText}>{forgot ? t('Passwort ändern und anmelden') : t('Anmelden')}</Text>}
            </Pressable>
            <Pressable onPress={() => { setForgot(f => !f); setError(''); }} hitSlop={8}>
              <Text style={styles.link}>{forgot ? t('Zurück zum Passwort') : t('Passwort vergessen?')}</Text>
            </Pressable>
            <Pressable onPress={askLogout} style={({pressed}) => [styles.out, pressed && styles.pressed]}>
              <Text style={styles.outText}>{t('Abmelden …')}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const ORANGE = '#FF9A3C';
const styles = StyleSheet.create({
  flex: {flex: 1},
  card: {marginHorizontal: 16, marginBottom: 12, padding: 16, borderRadius: 20, borderWidth: 1.5, borderColor: ORANGE, backgroundColor: 'rgba(255,154,60,0.10)'},
  title: {color: ORANGE, fontSize: 17, fontWeight: '800', marginBottom: 4},
  text: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19},
  cardBtn: {height: 42, borderRadius: 14, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center', marginTop: 12},
  cardBtnText: {color: '#0E0E0C', fontSize: 14.5, fontWeight: '800'},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.65)'},
  sheet: {
    backgroundColor: isGlass ? colors.sheet : colors.card,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  grab: {width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 16},
  sTitle: {color: colors.textPrimary, fontSize: 21, fontWeight: '900'},
  sText: {color: colors.textSecondary, fontSize: 14.5, marginTop: 6, marginBottom: 14},
  me: {color: colors.textPrimary, fontWeight: '800'},
  input: {borderRadius: 13, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, minHeight: 50, color: colors.textPrimary, fontSize: 15.5, marginBottom: 10},
  phrase: {minHeight: 78, paddingTop: 12, textAlignVertical: 'top'},
  pwRow: {flexDirection: 'row', alignItems: 'center'},
  pwInput: {flex: 1, color: colors.textPrimary, fontSize: 15.5, height: 50},
  error: {color: colors.dangerBright, fontSize: 14, lineHeight: 19, marginBottom: 10},
  btn: {height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.neonGreen, marginTop: 2},
  btnOff: {opacity: 0.45},
  btnText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  link: {color: colors.textSecondary, fontSize: 14, textAlign: 'center', marginTop: 14},
  out: {height: 46, borderRadius: 15, borderWidth: 1.5, borderColor: '#6a3a20', alignItems: 'center', justifyContent: 'center', marginTop: 16},
  outText: {color: colors.dangerBright, fontSize: 15, fontWeight: '700'},
  pressed: {opacity: 0.8},
});
