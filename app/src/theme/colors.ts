// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {Platform} from 'react-native';

import {createMMKV} from 'react-native-mmkv';

// Optik (0.78, User 23.10., Entwurf docs/entwuerfe/vergleich-optik.png B + C): „bunt“ = wie bisher,
// „hell“ / „dunkel“ = Glas-Optik ohne Farben (nur Schwarz/Weiß/Grau, Totenkopf + Rot/Orange-Warnungen bleiben).
// Die Wahl liegt in einer kleinen eigenen Ablage (nicht geheim, kein Schlüssel nötig) und wird beim Start gelesen –
// Umschalten = App lädt neu (src/lib/optik.ts), damit wirklich jede Seite die neue Optik hat.
// 14.12. (User, Vorschläge „Modern Dark Glassmorphism“): „glas“ = 4. Optik zum Ausprobieren – dunkles Indigo-Rauchglas,
// farbige Lichtscheine im Hintergrund, Kacheln statt Kugeln (später wird eine Optik abgeschaltet)
export type Optik = 'bunt' | 'hell' | 'dunkel' | 'glas';
const uiStore = createMMKV({id: 'cipher.ui'});
// 23.11. (User): neue Nutzer starten mit „dunkel“ (seriöser), Wechsel bleibt möglich. Wer schon ohne eigene Wahl
// mit „bunt“ unterwegs ist (Schlüssel-Ablage hat Einträge), behält „bunt“ – die Wahl wird einmal festgeschrieben.
// 17.12. (User): „Glas“ ist ab jetzt der Standard für neue Nutzer; wer schon eine Optik hat, behält sie.
let stored = uiStore.getString('optik');
if (!stored) {
  stored = createMMKV({id: 'cipher.keys'}).getAllKeys().length > 0 ? 'bunt' : 'glas';
  uiStore.set('optik', stored);
}
export const optik: Optik = stored === 'hell' || stored === 'dunkel' || stored === 'glas' ? stored : 'bunt';
export const isGlas = optik === 'glas'; // Kacheln statt Kugeln, Lichtscheine
// 0.99 (User 30.10.): „hell“ (Pure) = nur der Hintergrund weiß, Farben wie Neon → nur noch „dunkel“ ist farblos
export const isMono = optik === 'dunkel'; // keine Kontaktfarben, Profilbilder grau
export const isGlass = optik !== 'bunt'; // Glas-Optik: halbdurchsichtige Karten, keine dunklen Chat-Hintergründe
export function saveOptik(o: Optik) {
  uiStore.set('optik', o);
}

// Zentrale Farbpalette der App – Werte direkt aus den abgenommenen Mockups gemessen.
// Schwarz = Grundfarbe, Neon-Gruen = "offener Bereich", Lila = "Geheimer Bereich" (Warnstreifen neongelb).
const bunt = {
  background: '#0E0E0C',
  surface: '#131514',
  surfaceAlt: '#161815',
  navBar: '#141611',
  border: '#1E201C',
  textPrimary: '#F0F3EC',
  textSecondary: '#9A9D96',
  textMuted: '#858A83',
  textOnSurface: '#C7CAC1',
  iconMuted: '#8E908B',
  neonGreen: '#BDFC4D',
  accentText: '#BDFC4D', // grüne Schrift/Linien (Pure: dunkleres Grün, sonst auf Weiß nicht lesbar – User 05.11.)
  listAccent: '#4FD1E8', // Listen (0.76, User-Entwurf listen-notizen.png Variante B): türkis, Notizen bleiben grün
  onNeon: '#0E0E0C',
  secretAccent: '#A77FE0', // Lila – Farbe des Geheimen Bereichs
  secretBanner: '#ECFF00', // Neongelb – nur die Streifen des Warnstreifen-Banners (User-Wunsch 29.09.)
  bannerBg: '#0A0C0A', // Warnstreifen: Grund + Streifen (05.11., User: Dark schwarz/weiß, Pure weiß)
  bannerStripe: '#ECFF00',
  secretAccentDark: '#3D2E5C',
  danger: '#96181C',
  dangerBright: '#E23B3B',
  warning: '#F2A65A',
  draft: '#ECFF00', // Entwurf in der Chatliste (gelb, User 30.10.)
  // 0.78: Flächen, die früher fest im Code standen
  card: '#161814', // Karten/Felder
  cardAlt: '#1d2618', // Symbol-Kästchen auf Karten
  line: '#2A2C27', // feine Ränder
  bubbleTheirs: '#171A15', // Sprechblasen des Gegenübers (ohne Kontaktfarbe)
  overlay: 'rgba(0,0,0,0.6)',
  glass: false,
  bgTop: '#0E0E0C', // Verlauf des Hintergrunds (nur Glas-Optik sichtbar)
  bgBottom: '#0E0E0C',
  tickSent: '#8E908B', // Haken: gesendet / gelesen / Gruppe alle gelesen (0.62)
  tickRead: '#BDFC4D',
  tickAll: '#4DE1FF',
  statusBar: 'light-content' as 'light-content' | 'dark-content',
  tickCap: 'rgba(14,14,12,0.88)', // Kapsel um die Haken
  sheet: '#121410', // Unterfenster (Menüs, Auswahl)
  patBase: '#171A15', // Grund der Sprechblasen-Muster in der Glas-Optik
  flash: 'rgba(189,252,77,0.14)', // kurz aufleuchtende Nachricht (Sprung zum Zitat)
  avBg: '#1C2628', // Standard-Kästchen (blau) …
  avFg: '#99CEED',
  avBg2: '#222D1C', // … und grün (eigenes Profil)
  avFg2: '#CFEFA0',
};
type Palette = typeof bunt;

// Glas – hell: dunkle Schrift auf halbdurchsichtigem Weiß über ruhigem Grau-Verlauf
const hell: Palette = {
  ...bunt,
  background: '#E4E6EA',
  surface: 'rgba(255,255,255,0.62)',
  surfaceAlt: 'rgba(255,255,255,0.72)',
  navBar: 'rgba(255,255,255,0.80)',
  border: 'rgba(0,0,0,0.09)',
  textPrimary: '#0B0B0C',
  textSecondary: '#3C3C43',
  textMuted: '#6C6C72',
  textOnSurface: '#2C2C2E',
  iconMuted: '#5E5E64',
  // Akzente wie Neon (0.99)
  bannerBg: '#FFFFFF',
  accentText: '#4A7A00',
  bannerStripe: '#D3D6DC',
  draft: '#A88F00', // Gelb, auf Weiß lesbar
  secretAccentDark: '#DCCFF2',
  card: 'rgba(255,255,255,0.72)',
  cardAlt: 'rgba(0,0,0,0.07)',
  line: 'rgba(0,0,0,0.10)',
  bubbleTheirs: 'rgba(255,255,255,0.85)',
  overlay: 'rgba(0,0,0,0.35)',
  glass: true,
  bgTop: '#F3F4F6',
  bgBottom: '#C9CCD2',
  tickSent: '#8E908B',
  statusBar: 'dark-content',
  sheet: '#F2F3F5',
  patBase: '#D3D5DA',
  flash: 'rgba(189,252,77,0.25)',
  avBg: '#DCEEF6', // Standard-Kästchen hell blau …
  avFg: '#1F5F7A',
  avBg2: '#E4F5C8', // … und hell grün (eigenes Profil)
  avFg2: '#3B6410',
};

// Glas – dunkel: helle Schrift auf halbdurchsichtigem Dunkelgrau über dunklem Verlauf
const dunkel: Palette = {
  ...bunt,
  background: '#121315',
  surface: 'rgba(48,50,55,0.62)',
  surfaceAlt: 'rgba(58,60,66,0.58)',
  navBar: 'rgba(38,40,44,0.86)',
  border: 'rgba(255,255,255,0.13)',
  textPrimary: '#F5F5F7',
  textSecondary: '#C7C7CC',
  textMuted: '#8E8E93',
  textOnSurface: '#D1D1D6',
  iconMuted: '#A1A1A6',
  neonGreen: '#F5F5F7', // Akzent = Weiß
  secretBanner: '#F5F5F7',
  accentText: '#F5F5F7',
  bannerStripe: '#F5F5F7',
  listAccent: '#F5F5F7',
  onNeon: '#0B0B0C',
  secretAccent: '#F5F5F7',
  secretAccentDark: '#3A3C42',
  card: 'rgba(58,60,66,0.58)',
  cardAlt: 'rgba(255,255,255,0.10)',
  line: 'rgba(255,255,255,0.12)',
  bubbleTheirs: 'rgba(66,68,74,0.85)',
  overlay: 'rgba(0,0,0,0.6)',
  glass: true,
  bgTop: '#2A2C31',
  bgBottom: '#0B0B0D',
  tickSent: '#8E8E93',
  tickRead: '#D1D1D6',
  tickAll: '#FFFFFF',
  statusBar: 'light-content',
  tickCap: 'rgba(14,14,12,0.88)',
  sheet: '#1E1F22',
  patBase: '#4A4C52',
  flash: 'rgba(255,255,255,0.12)',
  avBg: 'rgba(255,255,255,0.10)',
  avFg: '#F5F5F7',
  avBg2: 'rgba(255,255,255,0.10)',
  avFg2: '#F5F5F7',
};

// Glas (14.12.): helle Schrift auf getöntem Indigo-Rauchglas, feine bläulich leuchtende Kanten; Akzent Weiß wie Dark,
// Kontaktfarben + Profilbilder bleiben farbig
const glas: Palette = {
  ...dunkel,
  background: '#07080F',
  surface: 'rgba(38,42,64,0.50)',
  surfaceAlt: 'rgba(48,52,78,0.48)',
  navBar: 'rgba(26,28,44,0.86)',
  border: 'rgba(170,185,255,0.16)',
  textPrimary: '#F4F6FC',
  textSecondary: '#AEB5CC',
  textMuted: '#7D849C',
  textOnSurface: '#D3D8E8',
  iconMuted: '#A3AAC2',
  neonGreen: '#EEF1FF',
  secretBanner: '#EEF1FF',
  accentText: '#EEF1FF',
  bannerBg: '#0E1124', // Warnstreifen gedämpft: dunkles Glas mit blassen Indigo-Streifen
  bannerStripe: '#343B6E',
  listAccent: '#5CCBF2',
  onNeon: '#0A0B14',
  secretAccent: '#A98BFF',
  secretAccentDark: '#2E2752',
  card: 'rgba(40,44,68,0.52)',
  cardAlt: 'rgba(255,255,255,0.08)',
  line: 'rgba(180,195,255,0.15)',
  bubbleTheirs: 'rgba(52,56,84,0.85)',
  bgTop: '#141832',
  bgBottom: '#05060B',
  tickRead: '#7FE3A0',
  tickAll: '#5CCBF2',
  sheet: '#141729',
  patBase: '#3A3F5C',
  flash: 'rgba(170,185,255,0.14)',
  avBg: 'rgba(255,255,255,0.08)',
  avFg: '#DCE2F5',
  avBg2: 'rgba(255,255,255,0.08)',
  avFg2: '#DCE2F5',
};

export const colors: Palette = optik === 'hell' ? hell : optik === 'dunkel' ? dunkel : optik === 'glas' ? glas : bunt;

// Schrift fuer Uhrzeiten und Status-Anzeigen (Schreibmaschinen-Look wie im Mockup)
export const monoFont = Platform.select({ios: 'Menlo', default: 'monospace'});

export type AppColors = typeof colors;

// Auswahl für Kontakt- und Sprechblasen-Farben (0.37, User-Entwurf 13.10.) – alle hell genug für dunkle Schrift
// 0.75 (User 22.10., Entwurf kontaktfarben.png): 32 statt 8 Farben – die ersten 8 wie bisher, damit gewählte Farben bleiben
export const PICK_COLORS = [
  '#BDFC4D', '#A77FE0', '#6FB7FF', '#4FE3C1', '#FFD84D', '#FF9F4D', '#FF6FB1', '#FF5A5A',
  '#7CF27C', '#3DDC97', '#2EC4B6', '#4FC3F7', '#3A86FF', '#7B61FF', '#C77DFF', '#F15BB5',
  '#FF7F50', '#FFB74D', '#F4E285', '#C5E99B', '#B5EAD7', '#A0C4FF', '#CDB4DB', '#FFC8DD',
  '#E9C46A', '#D4A373', '#B08968', '#9CAFAA', '#8D99AE', '#E5E5E5', '#FFADAD', '#9BF6FF',
];
// Chat-Hintergründe (nur dunkle, damit alles lesbar bleibt). Erster = Standard.
export const CHAT_BACKGROUNDS = [
  {color: '#0E0E0C', name: 'Schwarz'},
  {color: '#0B1220', name: 'Nachtblau'},
  {color: '#0C1A12', name: 'Waldgrün'},
  {color: '#1A0F1F', name: 'Aubergine'},
  {color: '#1F0C10', name: 'Bordeaux'},
  {color: '#1C1D1B', name: 'Grau'},
];
