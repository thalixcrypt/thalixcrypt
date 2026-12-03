// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useState} from 'react';
import {View, Text, TextInput, Pressable, StyleSheet, Modal, KeyboardAvoidingView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {colors, PICK_COLORS, CHAT_BACKGROUNDS, isMono, isGlass} from '../theme/colors';
import {t} from '../lib/i18n';
import PatternFill, {PATTERN_COUNT} from './PatternFill';

// Fenster für Spitzname + Kontaktfarbe und für das Aussehen eines Chats (0.37, User-Entwurf 13.10.).
// Alles nur auf diesem Handy – der Kontakt erfährt davon nie.

export function PersonSheet({
  visible,
  handle,
  nick,
  color,
  pat,
  first,
  onSave,
  onClose,
}: {
  visible: boolean;
  handle: string; // echter Username
  nick?: string;
  color?: string;
  pat?: number; // Muster (0.75)
  first?: boolean; // direkt nach dem Verbinden: „Später“ statt „Abbrechen“
  onSave: (nick: string, color: string | undefined, pat: number | undefined) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(nick ?? '');
  const [pick, setPick] = useState<string | undefined>(color);
  const [pattern, setPattern] = useState<number | undefined>(pat);
  useEffect(() => {
    if (visible) {
      setName(nick ?? '');
      setPick(color);
      setPattern(pat);
    }
  }, [visible, nick, color, pat]);
  const base = isMono ? colors.patBase : pick ?? colors.neonGreen; // Glas-Optik: Muster auf Grau (0.78)

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior="height">
        <Pressable style={styles.dim} onPress={onClose} />
        <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
          <View style={styles.grab} />
          <Text style={styles.title}>{first ? t('Wie willst du @{name} nennen?', {name: handle}) : t('Name für @{name}', {name: handle})}</Text>
          <Text style={styles.text}>{t('Nur du siehst diesen Namen – @{name} erfährt ihn nie.', {name: handle})}</Text>
          <View style={[styles.input, {borderColor: (pick ?? colors.neonGreen) + '88'}]}>
            <TextInput
              style={styles.inputText}
              value={name}
              onChangeText={setName}
              placeholder={handle}
              placeholderTextColor={colors.textMuted}
              maxLength={40}
              autoCorrect={false}
            />
          </View>
          {isMono ? null : (
            <>
              <Text style={styles.label}>{t('FARBEN')}</Text>
              <ColorRow value={pick} onChange={setPick} allowNone />
            </>
          )}
          {/* Muster (0.75): in der gewählten Farbe; nochmal antippen = wieder ohne Muster */}
          <Text style={styles.label}>{t('MUSTER')}</Text>
          <View style={styles.dots}>
            {Array.from({length: PATTERN_COUNT}, (_, i) => i + 1).map(n => (
              <Pressable
                key={n}
                accessibilityLabel={t('Muster wählen')}
                onPress={() => {
                  setPattern(pattern === n ? undefined : n);
                  if (!pick && !isMono) {
                    setPick(base);
                  }
                }}
                style={[styles.dot, {backgroundColor: base}, pattern === n && styles.selected]}>
                <PatternFill color={base} pat={n} radius={9} />
              </Pressable>
            ))}
          </View>
          <View style={styles.preview}>
            <View style={[styles.previewBox, {backgroundColor: base}]}>
              <PatternFill color={base} pat={pick || isMono ? pattern : undefined} radius={13} />
            </View>
            <View>
              <Text style={[styles.previewName, {color: isMono ? colors.textPrimary : base}]}>{name.trim() || handle}</Text>
              <Text style={styles.small}>{t('so sieht {name} bei dir aus', {name: name.trim() || handle})}</Text>
            </View>
          </View>
          <Pressable
            style={({pressed}) => [styles.button, {backgroundColor: isMono ? colors.neonGreen : base}, pressed && styles.pressed]}
            onPress={() => onSave(name.trim(), pick, pick || isMono ? pattern : undefined)}>
            <Text style={styles.buttonText}>{t('Speichern')}</Text>
          </Pressable>
          <Pressable style={styles.later} onPress={onClose}>
            <Text style={styles.laterText}>{first ? t('Später') : t('Abbrechen')}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function ChatLookSheet({
  visible,
  bubble,
  bg,
  accent,
  their,
  onChange,
  onClose,
}: {
  visible: boolean;
  bubble?: string;
  bg?: string;
  accent: string; // Standardfarbe des Bereichs (grün/lila)
  // Blasen des Gegenübers (0.41): Einzelchat = seine Kontaktfarbe wählen, Gruppe = Kontaktfarben an/aus
  their?: {group?: false; name: string; color?: string; onPick: (c: string | undefined) => void} | {group: true; on: boolean; onToggle: (on: boolean) => void};
  onChange: (look: {bubble?: string | null; bg?: string | null}) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dimLight} onPress={onClose} />
      <View style={[styles.sheet, {paddingBottom: insets.bottom + 18}]}>
        <View style={styles.grab} />
        {isMono ? (
          <Text style={[styles.text, styles.labelTop]}>
            {t('In der Optik „Hell“ und „Dunkel“ gibt es keine Farben. Muster für die Sprechblasen wählst du bei „Namen & Farbe ändern“.')}
          </Text>
        ) : null}
        {isMono ? null : <Text style={[styles.label, styles.labelTop]}>{t('MEINE SPRECHBLASEN IN DIESEM CHAT')}</Text>}
        {isMono ? null : <ColorRow value={bubble ?? accent} onChange={c => onChange({bubble: c === accent ? null : c ?? null})} />}
        {their && !their.group && !isMono ? (
          <>
            <Text style={styles.label}>{t('SPRECHBLASEN VON {name}', {name: their.name.toUpperCase()})}</Text>
            <View style={styles.dots}>
              <Pressable
                accessibilityLabel={t('Keine Farbe')}
                onPress={() => their.onPick(undefined)}
                style={[styles.dot, styles.none, !their.color && styles.selected]}>
                <Text style={styles.noneText}>–</Text>
              </Pressable>
              {PICK_COLORS.map(c => (
                <Pressable
                  key={c}
                  accessibilityLabel={t('Farbe wählen')}
                  onPress={() => their.onPick(c)}
                  style={[styles.dot, {backgroundColor: c}, their.color === c && styles.selected]}
                />
              ))}
            </View>
            <Text style={styles.small}>{t('Gleich der Kontaktfarbe – gilt auch für Name und Kästchen.')}</Text>
          </>
        ) : null}
        {their && their.group ? (
          <Pressable style={styles.toggleRow} onPress={() => their.onToggle(!their.on)}>
            <View style={styles.flex}>
              <Text style={styles.toggleTitle}>{t('Mitglieder in ihren Kontaktfarben')}</Text>
              <Text style={styles.small}>{t('Jede Blase in der Farbe, die du der Person gegeben hast.')}</Text>
            </View>
            <View style={[styles.switch, their.on && {backgroundColor: accent}]}>
              <View style={[styles.knob, their.on && styles.knobOn]} />
            </View>
          </Pressable>
        ) : null}
        {isGlass ? null : <Text style={styles.label}>{t('HINTERGRUND (NUR FÜR DICH)')}</Text>}
        <View style={[styles.bgRow, isGlass && styles.hidden]}>
          {CHAT_BACKGROUNDS.map((b, i) => {
            const on = (bg ?? CHAT_BACKGROUNDS[0].color) === b.color;
            return (
              <Pressable
                key={b.color}
                accessibilityLabel={`Hintergrund ${b.name}`}
                onPress={() => onChange({bg: i === 0 ? null : b.color})}
                style={[styles.bg, {backgroundColor: b.color}, on && styles.selected]}
              />
            );
          })}
        </View>
        <Pressable style={({pressed}) => [styles.button, {backgroundColor: accent}, pressed && styles.pressed]} onPress={onClose}>
          <Text style={styles.buttonText}>{t('Fertig')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function ColorRow({value, onChange, allowNone}: {value?: string; onChange: (c: string | undefined) => void; allowNone?: boolean}) {
  return (
    <View style={styles.dots}>
      {PICK_COLORS.map(c => (
        <Pressable
          key={c}
          accessibilityLabel={t('Farbe wählen')}
          onPress={() => onChange(allowNone && value === c ? undefined : c)}
          style={[styles.dot, {backgroundColor: c}, value === c && styles.selected]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.6)'},
  dimLight: {flex: 1, backgroundColor: 'rgba(0,0,0,0.25)'},
  sheet: {backgroundColor: colors.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12},
  grab: {width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 14},
  title: {color: colors.textPrimary, fontSize: 20, fontWeight: '900'},
  text: {color: colors.textSecondary, fontSize: 13.5, lineHeight: 19, marginTop: 4},
  input: {height: 48, borderRadius: 14, backgroundColor: colors.surfaceAlt, borderWidth: 1, paddingHorizontal: 14, justifyContent: 'center', marginTop: 14},
  inputText: {color: colors.textPrimary, fontSize: 16, paddingVertical: 0},
  label: {color: colors.textMuted, fontSize: 11.5, fontWeight: '700', letterSpacing: 1.4, marginTop: 18, marginBottom: 10},
  labelTop: {marginTop: 2},
  dots: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  dot: {width: 34, height: 34, borderRadius: 11, overflow: 'hidden'},
  preview: {flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16},
  previewBox: {width: 44, height: 44, borderRadius: 14, overflow: 'hidden'},
  previewName: {fontSize: 16, fontWeight: '800'},
  none: {backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center'},
  noneText: {color: colors.textSecondary, fontSize: 16},
  small: {color: colors.textMuted, fontSize: 12, marginTop: 6},
  toggleRow: {flexDirection: 'row', alignItems: 'center', marginTop: 18, gap: 12},
  toggleTitle: {color: colors.textPrimary, fontSize: 15, fontWeight: '700'},
  switch: {width: 46, height: 28, borderRadius: 14, backgroundColor: colors.line, padding: 3, justifyContent: 'center'},
  knob: {width: 22, height: 22, borderRadius: 11, backgroundColor: colors.textPrimary},
  knobOn: {alignSelf: 'flex-end', backgroundColor: colors.onNeon},
  selected: {borderWidth: 3, borderColor: colors.textPrimary},
  bgRow: {flexDirection: 'row', gap: 10},
  hidden: {display: 'none'},
  bg: {width: 42, height: 56, borderRadius: 11, borderWidth: 1, borderColor: colors.line},
  button: {height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginTop: 22},
  buttonText: {color: colors.onNeon, fontSize: 16, fontWeight: '800'},
  pressed: {opacity: 0.85},
  later: {alignItems: 'center', paddingVertical: 12},
  laterText: {color: colors.textSecondary, fontSize: 15},
});
