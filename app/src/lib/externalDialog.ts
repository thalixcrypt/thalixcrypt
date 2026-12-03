// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Eigene Fenster, bei denen die App kurz „im Hintergrund“ ist (Android: Foto-/Dateiauswahl, Kamera, Video-Player,
// QR-Scanner, Erlaubnis-Abfragen). Tresor und Geheimer Bereich sollen sich dabei NICHT sperren (04.11.).
let open = 0;
let until = 0;
export const externalOpen = () => open > 0 || Date.now() < until;
export async function withExternal<T>(fn: () => Promise<T>): Promise<T> {
  open++;
  try {
    return await fn();
  } finally {
    open--;
    until = Date.now() + 1500; // App ist danach sicher wieder im Vordergrund
  }
}
