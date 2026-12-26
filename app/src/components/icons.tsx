// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import Svg, {Path, Circle, Rect} from 'react-native-svg';
import {colors} from '../theme/colors';

// Kleine Linien-Symbole (Schild, Stoppuhr, Gruppe, Telefon ...) als Vektorgrafik,
// damit sie auf jedem Bildschirm gestochen scharf sind.
type IconProps = {size?: number; color?: string; strokeWidth?: number};

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
});

export function ShieldIcon({size = 20, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M12 3l7 3v5.2c0 4.4-2.9 8.2-7 9.8-4.1-1.6-7-5.4-7-9.8V6z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Path
        d="M9 12l2 2 4-4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TimerIcon({size = 16, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={13.5} r={7.5} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M12 13.5V9.5M9.5 2.5h5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Glocke durchgestrichen = stummgeschaltet (0.79)
export function BellOffIcon({size = 16, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M18 8a6 6 0 0 0-9.3-5M6 8c0 7-3 9-3 9h14M13.7 21a2 2 0 0 1-3.4 0M3 3l18 18"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function GroupIcon({size = 16, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={9} cy={8} r={3.5} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <Path
        d="M16 4.7a3.5 3.5 0 010 6.6M18.5 14c1.8.9 3 2.8 3 5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function CheckIcon({size = 12, color = '#000', strokeWidth = 3.2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M5 12.5l4.5 4.5L19 7.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function WarningIcon({size = 14, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M12 3.5L2.5 20h19z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Path d="M12 10v4.5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Circle cx={12} cy={17.2} r={0.4} stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function ChatBubbleIcon({size = 22, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M4 5.5A1.5 1.5 0 015.5 4h13A1.5 1.5 0 0120 5.5v9a1.5 1.5 0 01-1.5 1.5H9l-5 4z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PhoneIcon({size = 22, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M5 3.5h3.2l1.8 4.6-2.3 1.4a11 11 0 005.8 5.8l1.4-2.3 4.6 1.8v3.2a2 2 0 01-2 2A16.5 16.5 0 013 5.5a2 2 0 012-2z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CameraIcon({size = 22, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={3} y={6.5} width={18} height={13.5} rx={3} stroke={color} strokeWidth={strokeWidth} />
      <Circle cx={12} cy={13.2} r={3.3} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M8.5 6.5l1.3-2.5h4.4l1.3 2.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Zurueck-Pfeil im Ring fuer den Geheimen Bereich – Masse aus dem Mockup
// (Ring ca. 71 % der Knopfbreite, spitze Pfeilspitze links).
export function BackArrowRingIcon({size = 48, color = '#0A0C0A'}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <Circle cx={50} cy={50} r={32} stroke={color} strokeWidth={7} />
      <Path
        d="M30 50L47 33.5V45.5H68V54.5H47V66.5Z"
        fill={color}
      />
    </Svg>
  );
}

// Klassisches Vorhaengeschloss mit Schluesselloch (Vorschlag 1, vom User gewaehlt 29.09.)
// Ersetzt ueberall das fruehere Tresor-Symbol. holeColor = Farbe des Untergrunds (fuer das Schluesselloch).
export function LockIcon({
  size = 40,
  color = '#0A0C0A',
  holeColor = '#A77FE0',
}: {size?: number; color?: string; holeColor?: string}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <Path
        d="M35.75 50V32A14.25 14.25 0 0 1 64.25 32V50"
        stroke={color}
        strokeWidth={7.5}
      />
      <Path
        d="M29 44H71A9 9 0 0 1 80 53V79A9 9 0 0 1 71 88H29A9 9 0 0 1 20 79V53A9 9 0 0 1 29 44Z"
        fill={color}
      />
      <Circle cx={50} cy={62} r={6} fill={holeColor} />
      <Path d="M47 64H53L54.5 78H45.5Z" fill={holeColor} />
    </Svg>
  );
}

export function BackspaceIcon({size = 28, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M8.5 5.5H19a2 2 0 012 2v9a2 2 0 01-2 2H8.5L2.5 12z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
      />
      <Path
        d="M11.5 9.5l5 5M16.5 9.5l-5 5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function UserIcon({size = 22, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

// ---- Symbole fuer die Unterhaltung (Vorlage "Unterhaltung", 30.09.) ----

export function ChevronLeftIcon({size = 26, color = '#fff', strokeWidth = 2.2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Schloss als Linien-Symbol (klein, z.B. im Hinweis-Kasten und im Eingabefeld)
export function LockLineIcon({size = 16, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={5} y={10.5} width={14} height={10} rx={2.5} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function PlusIcon({size = 22, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

export function MicIcon({size = 22, color = '#000', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={9} y={3} width={6} height={11} rx={3} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

export function SendIcon({size = 22, color = '#000', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M12 19V5M6 11l6-6 6 6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function FileIcon({size = 20, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M6 3h8l5 5v12a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <Path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function EyeIcon({size = 22, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function PlayIcon({size = 16, color = '#000'}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M8 5.5v13a.8.8 0 001.2.7l10.3-6.5a.8.8 0 000-1.4L9.2 4.8A.8.8 0 008 5.5z" fill={color} />
    </Svg>
  );
}

// Mülleimer (Sprachaufnahme verwerfen, 12.11.)
export function TrashIcon({size = 20, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 7h16M9.5 7V4.8c0-.4.4-.8.8-.8h3.4c.4 0 .8.4.8.8V7M6.5 7l.8 12.2c.1.9.8 1.6 1.7 1.6h6c.9 0 1.6-.7 1.7-1.6L17.5 7M10 11v6M14 11v6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// Zwei Haekchen = gelesen
export function DoubleCheckIcon({size = 16, color = '#000', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M2 12.5l4 4L14.5 8M10 16l.5.5L22 8" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// ---- Kopfbereich (12.10., Entwurf A vom User gewählt): Linien-Symbole für die dunklen Knöpfe mit grünem Symbol
export function LockOutlineIcon({size = 26, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={5} y={11} width={14} height={10} rx={2} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M8 11V7a4 4 0 0 1 8 0v4" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
      <Circle cx={12} cy={16} r={1.2} fill={color} />
    </Svg>
  );
}

export function NotesIcon({size = 26, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={5} y={3} width={14} height={18} rx={2} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M9 8h6M9 12h6M9 16h4" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// Haus (01.11.): Zuhause / Home Assistant
export function HouseIcon({size = 26, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M3 10.5 12 3l9 7.5M5 9v11h14V9M10 20v-6h4v6" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function KeyIcon({size = 26, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={8} cy={15} r={4} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M10.8 12.2L20 3M16 7l2.5 2.5M18.5 4.5L21 7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function BackArrowIcon({size = 26, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M20 12H5M11 5l-7 7 7 7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// ---- Notizen + Passwort-Tresor (0.24)
export function CopyIcon({size = 22, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={8} y={8} width={12} height={12} rx={2} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function ShareIcon({size = 22, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={6} cy={12} r={2.5} stroke={color} strokeWidth={strokeWidth} />
      <Circle cx={18} cy={6} r={2.5} stroke={color} strokeWidth={strokeWidth} />
      <Circle cx={18} cy={18} r={2.5} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6" stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
}

export function ListCheckIcon({size = 22, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17M11 6h9M11 12h9M11 18h9" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function SaveFileIcon({size = 22, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <Path d="M14 3v5h5M12 11v6M9 14l3 3 3-3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function FingerprintIcon({size = 26, color = colors.neonGreen, strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M12 11v3a6 6 0 0 1-1 3.5M8.5 7.5A5 5 0 0 1 17 11v1.5M7 11a5 5 0 0 1 .7-2.6M7 14.5c.5-1 1-2.2 1-3.5a4 4 0 0 1 8 0v2a9 9 0 0 1-1.2 4.5M4.5 9A8 8 0 0 1 19.6 8M20 13v-1M5 14v-3"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function MoreIcon({size = 22, color = colors.neonGreen}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={5} cy={12} r={1.8} fill={color} />
      <Circle cx={12} cy={12} r={1.8} fill={color} />
      <Circle cx={19} cy={12} r={1.8} fill={color} />
    </Svg>
  );
}

// Info "i" (Leiste unten, 0.34)
export function InfoIcon({size = 22, color = '#fff', strokeWidth = 1.8}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={12} r={9.5} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M12 11v6" stroke={color} strokeWidth={strokeWidth + 0.3} strokeLinecap="round" />
      <Circle cx={12} cy={7.6} r={1.3} fill={color} />
    </Svg>
  );
}

// Kontakt hinzufügen (0.34)
export function UserPlusIcon({size = 22, color = '#fff', strokeWidth = 2.2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={10} cy={8} r={3.5} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M3 20c1-3.5 3.8-5 7-5M18 13v7M14.5 16.5h7" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// Freunde finden (0.72): Link, QR-Code zeigen, QR-Code scannen, @
function line(d: string) {
  return function LineIcon({size = 22, color = '#fff', strokeWidth = 2.1}: IconProps) {
    return (
      <Svg {...base(size)}>
        <Path d={d} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  };
}
export const LinkIcon = line('M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1');
export const QrIcon = line('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z');
export const ScanIcon = line('M4 8V5.5A1.5 1.5 0 015.5 4H8M16 4h2.5A1.5 1.5 0 0120 5.5V8M20 16v2.5a1.5 1.5 0 01-1.5 1.5H16M8 20H5.5A1.5 1.5 0 014 18.5V16M4 12h16');
export const AtIcon = line('M16 12a4 4 0 11-8 0 4 4 0 018 0zM16 12v1.5a2.5 2.5 0 005 0V12a9 9 0 10-3.5 7.1');

// Lupe: Chats durchsuchen (26.10.)
export function SearchIcon({size = 22, color = '#fff', strokeWidth = 2.2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={11} cy={11} r={6.5} stroke={color} strokeWidth={strokeWidth} />
      <Path d="M20 20l-4.3-4.3" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// Zahnrad als ausgefüllte Silhouette (Einstellungen, neue Aufteilung oben neben dem Titel – User 26.10.)
export function GearIcon({size = 18, color = '#fff'}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        fill={color}
        fillRule="evenodd"
        d="M10.13 3.91L10.25 0.94L13.75 0.94L13.87 3.91L16.39 4.96L18.58 2.94L21.06 5.42L19.04 7.61L20.09 10.13L23.06 10.25L23.06 13.75L20.09 13.87L19.04 16.39L21.06 18.58L18.58 21.06L16.39 19.04L13.87 20.09L13.75 23.06L10.25 23.06L10.13 20.09L7.61 19.04L5.42 21.06L2.94 18.58L4.96 16.39L3.91 13.87L0.94 13.75L0.94 10.25L3.91 10.13L4.96 7.61L2.94 5.42L5.42 2.94L7.61 4.96ZM15.4 12A3.4 3.4 0 1 0 8.6 12A3.4 3.4 0 1 0 15.4 12Z"
      />
    </Svg>
  );
}

// Kleine Linien-Symbole für die Einstellungen nach Kategorien (26.10., Entwurf docs/entwuerfe/einstellungen.png)
const lineOf = (color: string, strokeWidth: number) => ({stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const});
export function LayoutIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={4} y={4} width={16} height={16} rx={3} {...lineOf(color, strokeWidth)} />
      <Path d="M4 15h16" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}
export function PaletteIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={12} r={8} {...lineOf(color, strokeWidth)} />
      <Path d="M12 4a8 8 0 0 0 0 16z" fill={color} />
    </Svg>
  );
}
export function GlobeIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Circle cx={12} cy={12} r={9} {...lineOf(color, strokeWidth)} />
      <Path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}
export function KeyboardIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={3} y={6} width={18} height={12} rx={2} {...lineOf(color, strokeWidth)} />
      <Path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}
export function BookIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}
// KI-Assistent (12.12.): Roboterkopf mit Antenne
export function RobotIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={4} y={8} width={16} height={12} rx={3} {...lineOf(color, strokeWidth)} />
      <Path d="M12 8V4M9 16h6" {...lineOf(color, strokeWidth)} />
      <Circle cx={9} cy={13} r={1.2} fill={color} />
      <Circle cx={15} cy={13} r={1.2} fill={color} />
    </Svg>
  );
}
export function MailIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Rect x={3} y={5} width={18} height={14} rx={2} {...lineOf(color, strokeWidth)} />
      <Path d="M3 7l9 6 9-6" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}
export function DocIcon({size = 18, color = '#fff', strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M6 3h9l4 4v14H6zM9 12h7M9 16h5" {...lineOf(color, strokeWidth)} />
    </Svg>
  );
}

// Stecknadel = angeheftet (Notizen, 0.95)
export function PinIcon({size = 18, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path
        d="M12 17v5M9 10.76V6h6v4.76a2 2 0 0 0 1.11 1.79l1.78.9A2 2 0 0 1 19 15.24V17H5v-1.76a2 2 0 0 1 1.11-1.79l1.78-.9A2 2 0 0 0 9 10.76zM8 3h8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Griff zum Verschieben (Reihenfolge ändern, 0.95)
export function GripIcon({size = 22, color = colors.textSecondary, strokeWidth = 2.2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M4 7h16M4 12h16M4 17h16" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" />
    </Svg>
  );
}

// Blitz: Schnellantworten im Chat (User 31.10.)
export function BoltIcon({size = 20, color = colors.neonGreen, strokeWidth = 2}: IconProps) {
  return (
    <Svg {...base(size)}>
      <Path d="M13 2L4 14h7l-1 8 9-12h-7z" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />
    </Svg>
  );
}
