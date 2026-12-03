// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React from 'react';
import Svg, {Circle} from 'react-native-svg';

// Fortschrittsring (0.124): pct 0–100, < 0 = nur grauer Ring (wartet); dashed = gestrichelt (aus iCloud holen ohne Zahl)
export function ProgressRing({pct, color, size = 54, dashed}: {pct: number; color: string; size?: number; dashed?: boolean}) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct));
  return (
    <Svg width={size} height={size}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.28)" strokeWidth={5} fill="none" strokeDasharray={dashed ? '9 6' : undefined} />
      {pct > 0 ? (
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c}`}
          strokeDashoffset={c * (1 - p / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      ) : null}
    </Svg>
  );
}
