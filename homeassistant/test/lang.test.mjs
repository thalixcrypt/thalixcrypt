// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ../cipher/test/ts-resolve.mjs test/lang.test.mjs   (im Ordner homeassistant)
import assert from 'node:assert/strict';
import fs from 'node:fs';
const {trText, langOf} = await import('../src/lang.ts');
const T = [
  ['Hallo! Ich bin dein Zuhause – das thalixcrypt-Add-on in deinem Home Assistant. Ab jetzt bekommst du hier Nachrichten von deinem Zuhause. Schreib „ping“, um die Verbindung zu testen.', /^Hi! I’m your home/],
  ['Front door geöffnet', 'Front door opened'],
  ['🚨 NOTFALL (Erinnerung 2): Alarmanlage ausgelöst – Front door geöffnet (01:52).\nNoch kümmert sich niemand.', '🚨 EMERGENCY (reminder 2): Alarm triggered – Front door opened (01:52).\nNobody is on it yet.'],
  ['Alarmanlage eingeschaltet', 'Alarm turned on'],
  ['von sam_test', 'by sam_test'],
  ['🔓 Alarmanlage ausgeschaltet von sam: Front door geöffnet', '🔓 Alarm turned off by sam: Front door opened'],
  ['🔒 Alarmanlage eingeschaltet von sam.', '🔒 Alarm turned on by sam.'],
  ['⏸ Alarm pausiert – Fehlalarm laut sam: Front door geöffnet. Die Alarmanlage bleibt scharf.', '⏸ Alarm paused – sam says false alarm: Front door opened. The alarm system stays armed.'],
  ['⚠️ Wasser erkannt – Basement (01:00).', '⚠️ Water detected – Basement (01:00).'],
  ['⚠️ Erinnerung 1: 📡 Tenda ist im Heimnetz nicht erreichbar (3× geprüft, seit 10:00). Internet läuft.', '⚠️ reminder 1: 📡 Tenda can’t be reached on your home network (checked 3×, since 10:00). Internet is working.'],
  ['🌐 Internet war weg: 1 Minute (10:00–10:01). Jetzt wieder verbunden.', '🌐 Internet was down for 1 minute (10:00–10:01). Connected again.'],
  ['Internet war 3 Stunden weg', 'Internet was down for 3 hours'],
  ['🪟 Kitchen ist seit 30 Minuten offen.', '🪟 Kitchen has been open for 30 minutes.'],
  ['Kitchen seit 30 Min. offen', 'Kitchen open for 30 min'],
  ['✅ Update fertig: Core 2026.12.2.', '✅ Update finished: Core 2026.12.2.'],
  ['⚠️ Update hat nicht geklappt: Matter (noch Version 1).  Geklappt: Core 2.', /Update failed: Matter \(still version 1\)\. .*Worked: Core 2\./],
  ['✓ Deine Durchsage wurde gehört – am Radio auf Standby gedrückt (10:00).', '✓ Your announcement was heard – standby pressed on Radio (10:00).'],
  ['The dog is hungry', 'The dog is hungry'],
];
for (const [a, b] of T) {
  const r = trText(a, 'en');
  b instanceof RegExp ? assert.match(r, b) : assert.equal(r, b);
  assert.equal(trText(a, 'de'), a);
}
// Alle festen Texte aus main.ts mit Beispielwerten: nach der Übersetzung darf kein typisch deutsches Wort übrig sein
const src = fs.readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const lits = [];
for (const m of src.matchAll(/(?:notifyRule\('\w+',|monTell\([^,]+,|await close\(|await send\((?:to|from|o|u),)\s*((?:[`'](?:\\.|[^`'\\])*[`'](?:,\s*)?)+)/g)) {
  for (const x of m[1].matchAll(/`((?:\\.|[^`\\])*)`|'((?:\\.|[^'\\])*)'/g)) lits.push(x[1] ?? x[2]);
}
const german = /\b(ist|der|die|das|nicht|wieder|seit|und|von|geöffnet|Alarmanlage|Minuten|verfügbar|Zuhause)\b/;
let n = 0;
for (const l of lits) {
  if (/\$\{[^}]*\{/.test(l) || l.length < 8) continue; // verschachtelte Ausdrücke prüft die Liste oben
  const s = l.replace(/\$\{(clock|now|monDur|min|v|cur|VERSION)[^}]*\}/g, (_, k) => (k === 'monDur' ? '5 Minuten' : k === 'min' ? '30' : k === 'cur' ? '3' : '10:00')).replace(/\$\{[^}]*\}/g, 'Lamp');
  if (/^[^\p{L}]*Lamp\b[^\p{L}]*$/u.test(s) || /^Lamp /.test(s) && /title/.test(l)) continue;
  n++;
  const r = trText(s, 'en');
  if (german.test(r)) { console.error('NICHT ÜBERSETZT:', s, '→', r); process.exitCode = 1; }
}
assert.ok(n > 20, 'Texte in main.ts gefunden: ' + n);
assert.equal(langOf({a: 'de'}, 'a', 'x_home'), 'de');
assert.equal(langOf({}, 'a', 'sam_home'), 'en');
assert.equal(langOf(undefined, 'a', 'sam_zuhause'), 'de');
console.log(`Sprache ok: ${T.length} Beispiele, ${n} Texte aus main.ts`);
