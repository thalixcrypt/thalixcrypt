// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Gruppen (0.15): jede Person bekommt eine feste Farbe für ihren Namen über den Nachrichten.
const COLORS = ['#CFEFA0', '#99CEED', '#E8B99A', '#D0A8E4', '#A8DCC4', '#E7E0B6', '#AFB2E9', '#F2A7B8'];

export function nameColor(name: string) {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return COLORS[h % COLORS.length];
}
