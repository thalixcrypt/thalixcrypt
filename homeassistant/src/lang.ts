// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Meldungen des Zuhauses auf Englisch (29.12.2026, Fund beim Durchspielen als englischer Nutzer: erste Nachricht und
// Meldungsliste waren deutsch). Das Add-on baut seine Texte weiter auf Deutsch; beim Verschicken wird je Empfänger übersetzt
// (send, notesFor). Unbekannte Zeilen bleiben, wie sie sind. NEUE TEXTE hier + in test/lang.test.mjs eintragen.
export type Lang = 'de' | 'en' | 'uk';

const dur = (s: string) =>
  s.replace(/\b1 Minute\b/g, '1 minute').replace(/\bMinuten\b/g, 'minutes').replace(/\bStunden\b/g, 'hours').replace(/\bMin\./g, 'min');
const APP_HOME = 'in the app under Home';
type Rule = [RegExp, string | ((...m: string[]) => string)];
const RULES: Rule[] = [
  [/^Hallo! Ich bin dein Zuhause – das thalixcrypt-Add-on in deinem Home Assistant\. Ab jetzt bekommst du hier Nachrichten von deinem Zuhause\. Schreib „ping“, um die Verbindung zu testen\.$/,
    'Hi! I’m your home – the thalixcrypt add-on in your Home Assistant. From now on you’ll get messages from your home here. Write “ping” to test the connection.'],
  [/^pong – Bot läuft \(Version (.+)\), Home Assistant (verbunden|nicht verbunden)\.$/, (_, v, c) => `pong – add-on is running (version ${v}), Home Assistant ${c === 'verbunden' ? 'connected' : 'not connected'}.`],
  // Alarmanlage
  [/^Alarmanlage ausgelöst – Bewegung: (.+)$/, 'Alarm triggered – motion: $1'],
  [/^Alarmanlage ausgelöst – (.+) geöffnet \((.+)\)\.$/, 'Alarm triggered – $1 opened ($2).'],
  [/^Alarmanlage ausgelöst – (.+)$/, 'Alarm triggered – $1'],
  [/^Alarmanlage ausgelöst$/, 'Alarm triggered'],
  [/^Alarmo hat ausgelöst – Alarmanlage \((.+)\)\.$/, 'Alarmo was triggered – alarm system ($1).'],
  [/^Alarmo hat ausgelöst – (.+)$/, 'Alarmo was triggered – $1'],
  [/^(.+) geöffnet – Alarm in (\S+) Sekunden\. Jetzt die Alarmanlage ausschalten!$/, '$1 opened – alarm in $2 seconds. Turn off the alarm system now!'],
  [/^Alarmanlage (eingeschaltet|ausgeschaltet)$/, (_, x) => `Alarm turned ${x === 'eingeschaltet' ? 'on' : 'off'}`],
  [/^Alarmanlage (eingeschaltet|ausgeschaltet) von ([^:]+?)\.$/, (_, x, by) => `Alarm turned ${x === 'eingeschaltet' ? 'on' : 'off'} by ${by}.`],
  [/^Alarmanlage ausgeschaltet von ([^:]+): (.+)$/, (_, by, n) => `Alarm turned off by ${by}: ${en(n)}`],
  [/^Alarm deaktiviert von ([^:]+): (.+)$/, (_, by, n) => `Alarm turned off by ${by}: ${en(n)}`],
  [/^Alarm pausiert – ([^:]+) kümmert sich: (.+)\. Die Alarmanlage bleibt scharf\.$/, (_, by, n) => `Alarm paused – ${by} is on it: ${en(n)}. The alarm system stays armed.`],
  [/^Alarm pausiert – Fehlalarm laut ([^:]+): (.+)\. Die Alarmanlage bleibt scharf\.$/, (_, by, n) => `Alarm paused – ${by} says false alarm: ${en(n)}. The alarm system stays armed.`],
  [/^([^:]+) kümmert sich: (.+)\. Die Sirene läuft weiter\.$/, (_, by, n) => `${by} is on it: ${en(n)}. The siren keeps going.`],
  [/^([^:]+) kümmert sich: (.+)$/, (_, by, n) => `${by} is on it: ${en(n)}`],
  [/^Fehlalarm laut ([^:]+): (.+)$/, (_, by, n) => `${by} says false alarm: ${en(n)}`],
  [/^Noch kümmert sich niemand\.$/, 'Nobody is on it yet.'],
  [/^von (\S+)$/, 'by $1'],
  [/^Achtung: (\S+) hat 5-mal einen falschen Alarm-Code eingegeben\.$/, 'Attention: $1 entered a wrong alarm code 5 times.'],
  // Sensoren
  [/^Bewegung: (.+)$/, 'Motion: $1'],
  [/^(.+) geöffnet$/, '$1 opened'],
  [/^Wasser: (.+)$/, 'Water: $1'],
  [/^Rauchmelder: (.+)$/, 'Smoke detector: $1'],
  [/^Gasmelder: (.+)$/, 'Gas detector: $1'],
  [/^Wasser erkannt – (.+)$/, 'Water detected – $1'],
  [/^(Rauch|Gas|Kohlenmonoxid) erkannt – (.+)$/, (_, k, n) => `${k === 'Rauch' ? 'Smoke' : k === 'Gas' ? 'Gas' : 'Carbon monoxide'} detected – ${n}`],
  [/^Fenster lange offen$/, 'Window open for a long time'],
  [/^(.+) ist seit (\d+) Minuten offen\.?$/, '$1 has been open for $2 minutes.'],
  [/^(.+) seit (\d+) Min\. offen$/, '$1 open for $2 min'],
  [/^Batterie fast leer$/, 'Battery almost empty'],
  [/^Batterie fast leer: (.+)$/, 'Battery almost empty: $1'],
  // Internet, Pi-hole, FRITZ!Box
  [/^Internet war weg: (.+?) \((.+)\)\. Jetzt wieder verbunden\.?$/, (_, d, c) => `Internet was down for ${dur(d)} (${c}). Connected again.`],
  [/^Internet war (.+?) weg \((.+)\)\. Jetzt wieder verbunden\.?$/, (_, d, c) => `Internet was down for ${dur(d)} (${c}). Connected again.`],
  [/^Internet war (.+?) weg$/, (_, d) => `Internet was down for ${dur(d)}`],
  [/^Pi-hole antwortet nicht \(seit (.+?)\)\. Wenn im Haus Seiten nicht laden: Pi-hole kurz vom Strom nehmen und wieder einstecken\.?$/, 'Pi-hole is not responding (since $1). If pages don’t load at home: unplug Pi-hole briefly and plug it back in.'],
  [/^Pi-hole läuft wieder \(war (.+) weg\)\.?$/, (_, d) => `Pi-hole is running again (was down for ${dur(d)}).`],
  [/^Werbefilter ist seit 30 Minuten aus\. Einschalten: in der App unter Zuhause → Pi-hole\.?$/, `Ad blocking has been off for 30 minutes. Turn it on ${APP_HOME} → Pi-hole.`],
  [/^Pi-hole-Update verfügbar \((.+)\)\. Aktualisieren am Pi-hole mit „pihole -up“\.?$/, 'Pi-hole update available ($1). Update on the Pi-hole with “pihole -up”.'],
  [/^FRITZ!OS (.*) verfügbar\. Aktualisieren in der App unter Zuhause \(2 Sekunden halten\)\.?$/, `FRITZ!OS $1 available. Update ${APP_HOME} (hold for 2 seconds).`],
  [/^Es gibt gerade kein neues Gerät zum Sperren\. .*$/, `There is no new device to block right now. You can block single devices ${APP_HOME} → “Block internet for a device”.`],
  [/^„(.+)“ kann ich nicht sperren – die FRITZ!Box bietet dafür keinen Schalter an\.$/, 'I can’t block “$1” – the FRITZ!Box offers no switch for it.'],
  [/^„(.+)“ ist jetzt ohne Internet\. .*$/, `“$1” no longer has internet. You can unblock it ${APP_HOME} → “Block internet for a device”.`],
  [/^Sperren hat nicht geklappt: (.+)$/, 'Blocking didn’t work: $1'],
  // Überwachung
  [/^(.+) der FRITZ!Box ist aus \(3× geprüft, seit (.+)\)\.$/, '$1 of the FRITZ!Box is off (checked 3×, since $2).'],
  [/^(.+) ist wieder an \(war (.+) aus\)\.$/, (_, n, d) => `${n} is on again (was off for ${dur(d)}).`],
  [/^(.+) wieder an$/, '$1 on again'],
  [/^(.+) ist aus$/, '$1 is off'],
  [/^(.+) ist im Heimnetz nicht erreichbar \(3× geprüft, seit (.+?)\)\.( Internet läuft\.)?$/, (_, n, c, i) => `${n} can’t be reached on your home network (checked 3×, since ${c}).${i ? ' Internet is working.' : ''}`],
  [/^Sirene (.+) ist nicht erreichbar \(3× geprüft, seit (.+?)\)\. Im Notfall bleibt sie still – bitte Strom\/Batterie und Kopplung prüfen\.$/, 'Siren $1 can’t be reached (checked 3×, since $2). It will stay silent in an emergency – please check power/battery and pairing.'],
  [/^(Sirene )?(.+) ist wieder erreichbar \(war (.+) weg\)\.$/, (_, s, n, d) => `${s ? 'Siren ' : ''}${n} can be reached again (was gone for ${dur(d)}).`],
  [/^(.+) nicht erreichbar$/, '$1 not reachable'],
  [/^(.+) wieder da$/, '$1 is back'],
  [/^(.+) hat seit (.+?) keinen Messwert geschickt – Batterie prüfen oder näher ans Haus\. Bis dahin zeigt die App die Wetter-Vorhersage\.$/, '$1 has not sent a reading since $2 – check the battery or move it closer to the house. Until then the app shows the weather forecast.'],
  [/^(.+) meldet sich nicht$/, '$1 is not responding'],
  [/^(.+) misst wieder \(war (.+) still\)\.$/, (_, n, d) => `${n} is measuring again (was silent for ${dur(d)}).`],
  // Durchsage
  [/^Deine Durchsage wurde gehört – am (.+) auf Standby gedrückt \((.+)\)\.$/, 'Your announcement was heard – standby pressed on $1 ($2).'],
  [/^Deine Durchsage wurde gehört – (.+) \((.+)\)\.$/, 'Your announcement was heard – $1 ($2).'],
  [/^Niemand hat auf deine Durchsage reagiert \((\d+)-mal abgespielt, (.+)\)\.$/, 'Nobody reacted to your announcement (played $1 times, $2).'],
  // Updates
  [/^Sicherheits-Update für Home Assistant: (.+)\. Home Assistant empfiehlt es so schnell wie möglich – einplanen in der App unter Zuhause → Home Assistant\.$/, `Security update for Home Assistant: $1. Home Assistant recommends installing it as soon as possible – schedule it ${APP_HOME} → Home Assistant.`],
  [/^Sicherheits-Update: (.+)$/, 'Security update: $1'],
  [/^Update hat nicht geklappt$/, 'Update failed'],
  [/^Update (hat nicht geklappt|fertig): (.+)$/, (_, a, r) =>
    `Update ${a === 'fertig' ? 'finished' : 'failed'}: ` +
    r.replace(/ Geklappt: /, ' Worked: ').replace(/noch Version /g, 'still version ')
      .replace(/ Danach sind (\d+) Geräte mehr nicht erreichbar als vorher – bitte in Home Assistant nachsehen\./, ' Afterwards $1 more devices are unreachable than before – please check in Home Assistant.')],
  [/^Jetzt eine Taste an „(.+)“ drücken – .*$/, 'Press a button on “$1” now – the device runs on battery and is asleep. It has to be awake briefly for the update; I’ll keep trying for 5 minutes.'],
  [/^Jetzt eine Taste an (.+) drücken$/, 'Press a button on $1 now'],
  [/^(.+) ist wach – das Update läuft jetzt \(ca\. 20 Min\.\)\. Gerät bitte liegen lassen\.$/, '$1 is awake – the update is running now (about 20 min). Please leave the device where it is.'],
  [/^(.+) hat 5 Minuten lang nicht reagiert – das Update ist nicht gestartet\.$/, '$1 did not respond for 5 minutes – the update has not started.'],
  // Schlüsselwechsel
  [/^Dein Schlüssel hat sich geändert .*Skripte → „(.+)“ → Ausführen\.$/, 'Your key has changed (new phone or app reinstalled?). To be safe I won’t accept commands from you until someone approves it in Home Assistant: Settings → Automations & scenes → Scripts → “$1” → Run.'],
  [/^Achtung: Der Schlüssel von (\S+) hat sich geändert\. .*$/, 'Warning: the key of $1 has changed. Until it is approved in Home Assistant I won’t accept commands from $1. If $1 does not have a new phone, do NOT approve.'],
  [/^Du bist wieder freigegeben – das Zuhause nimmt deine Befehle wieder an\.$/, 'You are approved again – your home accepts your commands.'],
];
function en(core: string): string {
  for (const [re, to] of RULES) {
    if (re.test(core)) {
      return core.replace(re, to as string);
    }
  }
  return core;
}
const line = (l: string) => {
  const m = /^((?:🚨 NOTFALL(?: \(Erinnerung \d+\))?: |⚠️ Erinnerung \d+: )?(?:(?:\p{Extended_Pictographic}|✓)\uFE0F?\s*)*)(.*)$/u.exec(l);
  if (!m) {
    return l;
  }
  return m[1].replace('NOTFALL', 'EMERGENCY').replace('Erinnerung', 'reminder') + en(m[2]);
};
export const trText = (s: string, lang: Lang): string => (lang === 'de' ? s : s.split('\n').map(line).join('\n'));

// Sprache eines Nutzers: was seine App mitschickt (ha-req.l, ab 0.158), sonst der Name des Zuhauses (<ich>_home = beim
// Verbinden war die App nicht deutsch), sonst Deutsch
export const langOf = (known: Record<string, string> | undefined, user: string, home: string): Lang => {
  const l = known?.[user];
  return l === 'de' || l === 'en' || l === 'uk' ? l : /_home$/i.test(home) ? 'en' : 'de';
};
