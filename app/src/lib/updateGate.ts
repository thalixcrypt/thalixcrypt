// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Pflicht-Update (0.140, User 03.12., Entwurf docs/entwuerfe/pflicht-update.png): jede Anfrage trägt X-App-Build.
// Antwortet der Server mit 426 update_required, ist diese App älter als die dort festgelegte Mindestversion →
// UpdateRequiredHost zeigt ein Vollbild ohne Weiter, bis aktualisiert ist. Nur im Arbeitsspeicher (nach Neustart fragt die
// App den Server wieder – ist die Sperre dort aufgehoben, geht es normal weiter).
type Listener = (min: number) => void;
let required = 0;
const listeners = new Set<Listener>();

export function noteUpdateRequired(min: number) {
  const m = Number(min) || 1;
  if (required && m <= required) {
    return;
  }
  required = m;
  listeners.forEach(l => l(m));
}
export const updateRequired = () => required;
export function onUpdateRequired(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
