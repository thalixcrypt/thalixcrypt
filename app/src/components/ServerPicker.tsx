// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors } from '../theme/colors';
import { t } from '../lib/i18n';
import { scanQr } from '../lib/qrScan';
import {
  fpGroups,
  normalizeServer,
  parseServerLink,
  Probe,
  probeServer,
  ServerChoice,
} from '../lib/serverChoice';

// Auswahl des Servers (30.11., Entwurf docs/entwuerfe/selfhosted-app.png): thalixcrypt.de oder eigener Server
// (Adresse eintippen oder QR-Code von der Einrichtungsseite des Add-ons scannen). Prüft sofort, ob dort ein
// thalixcrypt-Server antwortet. onChange: gültige Wahl (null = noch nicht bereit), main = thalixcrypt.de.
export type PickResult =
  | { main: true }
  | { main: false; choice: ServerChoice; probe: Extract<Probe, { ok: true }> };

export default function ServerPicker({
  initial,
  onChange,
  ownOnly,
  light,
  fromLink,
  onAsking,
}: {
  initial?: ServerChoice | null;
  onChange: (r: PickResult | null) => void;
  ownOnly?: boolean; // Einstellungen → Server: Wechsel weg von thalixcrypt.de
  light?: boolean; // Anmelde-Seite ist immer dunkel
  onAsking?: (v: boolean) => void; // Nachfrage „Wirklich ein eigener Server?“ ist offen → Knopf der Seite so lange ausblenden
  fromLink?: boolean; // 0.140 (Sicherheitsprüfung 03.12.): Server kam über einen Link → erst nach Warnung + Häkchen gültig
}) {
  // Wer einen fremden Server-Link schickt, bekommt Passwort und Nachrichten – darum wie beim Zuhause-Verbinden:
  // Warnung + Häkchen „selbst gescannt“, vorher gilt die Wahl nicht. Selbst gescannte QR-Codes brauchen das nicht.
  const [trusted, setTrustedState] = useState(!fromLink);
  const trustedRef = useRef(!fromLink);
  const lastOk = useRef<PickResult | null>(null);
  const emit = (r: PickResult | null) => {
    lastOk.current = r;
    onChange(r && !r.main && !trustedRef.current ? null : r);
  };
  const setTrusted = (v: boolean) => {
    trustedRef.current = v;
    setTrustedState(v);
    emit(lastOk.current);
  };
  const [own, setOwn] = useState(!!initial || !!ownOnly);
  // 31.12. (Facebook-Gruppe, Entwurf docs/entwuerfe/serverwahl-app.png): „Läuft in Home Assistant“ klang für alle mit Home
  // Assistant wie die richtige Wahl → klare Empfehlung + Nachfrage, bevor es zum eigenen Server geht
  const [asking, setAsking] = useState(false);
  const ask = (v: boolean) => {
    setAsking(v);
    onAsking?.(v);
  };
  const [addr, setAddr] = useState(initial?.u.replace(/^https:\/\//, '') ?? '');
  const [fp, setFp] = useState(initial?.fp ?? '');
  const [state, setState] = useState<'idle' | 'busy' | Probe>('idle');
  const run = useRef(0);
  const ink = light ? colors.textPrimary : '#F2F2EE';
  const sub = light ? colors.textSecondary : '#9a9c93';
  const box = light ? colors.card : '#1d1e19';

  const check = async (a: string, f: string) => {
    const u = normalizeServer(a);
    const n = ++run.current;
    if (!u) {
      setState('idle');
      emit(null);
      return;
    }
    setState('busy');
    emit(null);
    const choice: ServerChoice = { u, ...(f ? { fp: f } : {}) };
    const p = await probeServer(choice);
    if (n !== run.current) {
      return;
    }
    setState(p);
    emit(p.ok ? { main: false, choice, probe: p } : null);
  };

  useEffect(() => {
    if (!own) {
      run.current++;
      emit({ main: true });
      return;
    }
    if (initial) {
      check(initial.u, initial.fp ?? '');
    } else {
      emit(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own]);

  const scan = async () => {
    const r = await scanQr();
    if (r.status !== 'ok') {
      return;
    }
    setTrusted(true); // selbst gescannt
    const c = parseServerLink(r.text);
    if (!c) {
      setState({ ok: false, reason: 'notThalix' });
      emit(null);
      return;
    }
    setAddr(c.u.replace(/^https:\/\//, ''));
    setFp(c.fp ?? '');
    check(c.u, c.fp ?? '');
  };

  const Opt = ({
    on,
    tag,
    tagWarn,
    title,
    text,
    onPress,
  }: {
    on: boolean;
    tag: string;
    tagWarn?: boolean;
    title: string;
    text: string;
    onPress: () => void;
  }) => (
    <Pressable
      onPress={onPress}
      style={[
        styles.opt,
        {
          backgroundColor: box,
          borderColor: on ? colors.neonGreen : 'transparent',
        },
      ]}
    >
      <View
        style={[styles.radio, { borderColor: on ? colors.neonGreen : sub }]}
      >
        {on ? <View style={styles.radioDot} /> : null}
      </View>
      <View style={styles.flex}>
        <View style={[styles.tag, tagWarn && styles.tagWarn]}>
          <Text style={[styles.tagText, tagWarn && styles.tagTextWarn]}>{tag}</Text>
        </View>
        <Text style={[styles.optTitle, { color: ink }]}>{title}</Text>
        <Text style={[styles.optText, { color: sub }]}>{text}</Text>
      </View>
    </Pressable>
  );

  const err =
    typeof state === 'object' && !state.ok
      ? state.reason === 'cert'
        ? t(
            'Das Zertifikat passt nicht. Scanne den QR-Code auf der Einrichtungsseite in Home Assistant (links „thalixcrypt Server“).',
          )
        : state.reason === 'notThalix'
        ? t(
            'Dort antwortet kein thalixcrypt-Server. Stimmt die Adresse mit Port, z. B. 192.168.1.38:8790?',
          )
        : t(
            'Server nicht erreichbar. Bist du im Heimnetz bzw. ist Tailscale/VPN an?',
          )
      : '';

  if (asking) {
    return (
      <View style={styles.ask}>
        <Text style={[styles.askTitle, { color: ink }]}>{t('Wirklich ein eigener Server?')}</Text>
        <Text style={[styles.askText, { color: ink }]}>
          {t('Willst du nur dein Home Assistant verbinden? Dann nimm thalixcrypt.de.')}
        </Text>
        <Text style={[styles.askText, { color: ink }]}>{t('Mit einem eigenen Server:')}</Text>
        {[
          t('schreibst du nur mit Leuten auf deinem Server'),
          t('brauchst du unterwegs ein VPN'),
          t('musst du das Add-on „thalixcrypt Server“ selbst betreiben'),
        ].map(x => (
          <View key={x} style={styles.li}>
            <Text style={[styles.askItem, { color: sub }]}>•  </Text>
            <Text style={[styles.askItem, styles.flex, { color: sub }]}>{x}</Text>
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            ask(false);
            setOwn(false);
            emit({ main: true });
          }}
          style={({ pressed }) => [styles.scan, styles.askBtn, pressed && styles.pressed]}
        >
          <Text style={styles.scanText}>{t('Nein, thalixcrypt.de nehmen')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            ask(false);
            setOwn(true);
          }}
          style={({ pressed }) => [styles.askBtn2, { borderColor: sub }, pressed && styles.pressed]}
        >
          <Text style={[styles.askBtn2Text, { color: ink }]}>{t('Ja, ich betreibe einen eigenen')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      {!ownOnly ? (
        <>
          <Opt
            on={!own}
            tag={t('RICHTIG FÜR FAST ALLE')}
            title="thalixcrypt.de"
            text={t(
              'Auch mit Home Assistant. Geht zu Hause und unterwegs, du kannst mit allen schreiben. Nichts weiter nötig.',
            )}
            onPress={() => setOwn(false)}
          />
          <Opt
            on={own}
            tag={t('NUR FÜR PROFIS')}
            tagWarn
            title={t('Eigener Server')}
            text={t(
              'Nur wenn du das Add-on „thalixcrypt Server“ selbst betreibst. Zum Verbinden von Home Assistant brauchst du das nicht.',
            )}
            onPress={() => (own ? undefined : ask(true))}
          />
        </>
      ) : null}
      {own ? (
        <View style={styles.ownBox}>
          <Pressable
            onPress={scan}
            style={({ pressed }) => [styles.scan, pressed && styles.pressed]}
          >
            <Text style={styles.scanText}>{t('QR-Code scannen')}</Text>
          </Pressable>
          <Text style={[styles.or, { color: sub }]}>
            {t('oder Adresse eingeben')}
          </Text>
          <TextInput
            style={[styles.input, { backgroundColor: box, color: ink }]}
            value={addr}
            onChangeText={v => {
              setAddr(v);
              setFp(''); // eigene Eingabe = ohne gemerktes Zertifikat (nur gültige Zertifikate, z. B. Tailscale)
              setState('idle');
              emit(null);
            }}
            onSubmitEditing={() => check(addr, fp)}
            onBlur={() => addr && check(addr, fp)}
            placeholder="zuhause.tail1234.ts.net:8790"
            placeholderTextColor={sub}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardType="url"
            returnKeyType="done"
          />
          {fp ? (
            <Text style={[styles.fp, { color: sub }]}>
              {t('Zertifikat')}: {fpGroups(fp).slice(0, 19)} …{' '}
              {fpGroups(fp).slice(-9)}
            </Text>
          ) : null}
          {state === 'busy' ? (
            <View style={styles.row}>
              <ActivityIndicator color={colors.neonGreen} />
              <Text style={[styles.optText, { color: sub, marginLeft: 8 }]}>
                {t('Prüfe Verbindung …')}
              </Text>
            </View>
          ) : typeof state === 'object' && state.ok ? (
            <View style={styles.ok}>
              <Text style={styles.okTitle}>
                ✓ {t('Verbunden')} ·{' '}
                {state.own
                  ? t('thalixcrypt-Server {v}', { v: state.version })
                  : 'thalixcrypt.de'}
              </Text>
              <Text style={styles.okText}>
                {state.push === 'relay'
                  ? t('Benachrichtigungen: über thalixcrypt.de (ohne Inhalt)')
                  : state.push === 'off'
                  ? t(
                      'Benachrichtigungen: aus – Neues siehst du beim Öffnen der App',
                    )
                  : t('Benachrichtigungen: an')}
              </Text>
              {!state.signup ? (
                <Text style={styles.okText}>
                  {t(
                    'Neue Konten sind dort ausgeschaltet – nur Anmelden geht.',
                  )}
                </Text>
              ) : null}
            </View>
          ) : err ? (
            <Text style={styles.err}>{err}</Text>
          ) : addr ? (
            <Pressable onPress={() => check(addr, fp)} hitSlop={8}>
              <Text style={[styles.link]}>{t('Verbindung prüfen')}</Text>
            </Pressable>
          ) : null}
          {fromLink && !trusted && typeof state === 'object' && state.ok ? (
            <View style={styles.linkWarn}>
              <Text style={styles.linkWarnText}>
                {t('Achtung: Nur nutzen, wenn du diesen QR-Code selbst auf der Einrichtungsseite deines Home Assistant gescannt hast. Wer dir einen Server-Link schickt, kann dein Passwort und deine Nachrichten mitlesen.')}
              </Text>
              <Pressable style={styles.row} onPress={() => setTrusted(true)} hitSlop={6} accessibilityRole="checkbox" accessibilityState={{checked: false}}>
                <View style={styles.box} />
                <Text style={[styles.linkWarnCheck, {color: ink}]}>{t('Ich habe den Code selbst in meinem Home Assistant gescannt')}</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.warn}>
            {t(
              'Von unterwegs nur über deine eigene Verbindung erreichbar (z. B. Tailscale/VPN). Ohne Verbindung keine neuen Nachrichten.',
            )}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  linkWarn: { borderWidth: 1.5, borderColor: colors.warning, borderRadius: 14, padding: 12, marginTop: 12 },
  linkWarnText: { color: colors.warning, fontSize: 13.5, lineHeight: 19, fontWeight: '700' },
  linkWarnCheck: { flex: 1, fontSize: 14, lineHeight: 19 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.warning, marginRight: 10 },
  opt: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 13,
    marginTop: 10,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    marginRight: 12,
    marginTop: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.neonGreen,
  },
  tag: { alignSelf: 'flex-start', backgroundColor: '#2fb457', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 5 },
  tagWarn: { backgroundColor: '#FF9A3C' },
  tagText: { color: '#fff', fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8 },
  tagTextWarn: { color: '#1a0d03' },
  ask: { paddingTop: 6 },
  askTitle: { fontSize: 20, fontWeight: '900', marginBottom: 10 },
  askText: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
  li: { flexDirection: 'row', marginBottom: 4 },
  askItem: { fontSize: 14.5, lineHeight: 20 },
  askBtn: { marginTop: 16 },
  askBtn2: { borderWidth: 1.5, borderRadius: 14, paddingVertical: 12, alignItems: 'center', marginTop: 10 },
  askBtn2Text: { fontWeight: '700', fontSize: 15 },
  optTitle: { fontSize: 16, fontWeight: '700' },
  optText: { fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  ownBox: { marginTop: 12 },
  scan: {
    backgroundColor: colors.neonGreen,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  scanText: { color: '#0E0E0C', fontWeight: '800', fontSize: 15.5 },
  pressed: { opacity: 0.8 },
  or: { textAlign: 'center', fontSize: 13, marginVertical: 10 },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  fp: { fontSize: 12, marginTop: 6, fontFamily: 'Menlo' },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  ok: {
    backgroundColor: '#1f2b12',
    borderRadius: 12,
    padding: 11,
    marginTop: 12,
  },
  okTitle: { color: '#BDFC4D', fontWeight: '800', fontSize: 14 },
  okText: { color: '#cfe8a8', fontSize: 13.5, marginTop: 3, lineHeight: 18 },
  err: { color: '#FF9A6B', fontSize: 13.5, marginTop: 12, lineHeight: 19 },
  link: {
    color: colors.accentText,
    fontWeight: '700',
    fontSize: 14.5,
    marginTop: 12,
  },
  warn: {
    backgroundColor: '#2b2012',
    color: '#f0c98a',
    borderRadius: 12,
    padding: 11,
    marginTop: 12,
    fontSize: 13,
    lineHeight: 18,
  },
});
