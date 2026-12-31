// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
/*
 * Weckruf über Google (Firebase Cloud Messaging), ab Server 0.4.0 / App 0.12.
 *
 * Der Server schickt nur "Neue Nachricht" bzw. "Neue Kontaktanfrage" – ohne Inhalt, ohne Absender.
 * Google erfährt also nur: Dieses Handy hat gerade Post. Die Nachricht selbst holt die App wie bisher ab.
 *
 * Braucht den Dienstkonto-Schlüssel aus dem Firebase-Projekt: firebase-key.json (oder CIPHER_FIREBASE_KEY).
 * Die Datei ist geheim – sie steht in .gitignore und wird nie ausgegeben.
 * Fehlt sie, ist der Weckruf einfach aus (alles andere läuft normal).
 * Ohne Zusatzpakete: Anmeldung bei Google per selbst signiertem JWT (RS256) mit node:crypto.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const KEY_FILE = process.env.CIPHER_FIREBASE_KEY || path.join(__dirname, 'firebase-key.json');
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

let key = null;
try {
  const k = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8'));
  if (k.client_email && k.private_key && k.project_id) {
    key = k;
  }
} catch {
  // keine Datei → kein Weckruf
}

let access = {token: null, exp: 0};

const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');

async function accessToken() {
  if (access.token && access.exp - 60000 > Date.now()) {
    return access.token;
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned =
    b64({alg: 'RS256', typ: 'JWT'}) +
    '.' +
    b64({iss: key.client_email, scope: SCOPE, aud: key.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600});
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(key.private_key).toString('base64url');
  const res = await fetch(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}`}),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new Error('google_login_failed ' + res.status);
  }
  access = {token: body.access_token, exp: Date.now() + (body.expires_in || 3600) * 1000};
  return access.token;
}

const TEXTS = {
  msg: 'Neue Nachricht',
  req: 'Neue Kontaktanfrage',
  call: 'Eingehender Anruf', // 0.9.0 – eigener Kanal mit Klingelton, verfällt nach 45 s
  sos: '🆘 NOTFALL – ein Kontakt braucht Hilfe. Bitte öffne thalixcrypt.', // 0.26.0 (26.10.): Notruf, ohne Name/Ort
  alarm: '🚨 NOTFALL Zuhause – bitte öffne thalixcrypt.', // 0.30.0 (03.11.): Alarmanlage, Wasser, Rauch, Tür nachts
  trap: '🚨 WARNUNG – bitte öffne thalixcrypt.', // 0.40.6 (27.12.): lauter Weckruf (nur Melde-Konto)
  // 0.38.7 (User 06.12.): amtliche Warnungen für das Zuhause – immer leise, ohne Inhalt (Einzelheiten nur Ende-zu-Ende in der App)
  wx: '🌨️ Wetterwarnung für dein Zuhause',
  kat: '📢 Amtliche Warnung für dein Zuhause',
};
// 0.14.0: Handys mit englischer App bekommen die Hinweise auf Englisch
const TEXTS_EN = {msg: 'New message', req: 'New contact request', call: 'Incoming call', sos: '🆘 EMERGENCY – a contact needs help. Please open thalixcrypt.', alarm: '🚨 EMERGENCY at home – please open thalixcrypt.', trap: '🚨 WARNING – please open thalixcrypt.', wx: '🌨️ Weather warning for your home', kat: '📢 Official warning for your home'};
// 0.28.0: Ukrainisch (App 0.101)
const TEXTS_UK = {msg: 'Нове повідомлення', req: 'Новий запит на контакт', call: 'Вхідний дзвінок', sos: '🆘 ЕКСТРЕНА СИТУАЦІЯ – контакту потрібна допомога. Відкрий thalixcrypt.', alarm: '🚨 ТРИВОГА вдома – відкрий thalixcrypt.', trap: '🚨 ПОПЕРЕДЖЕННЯ – відкрий thalixcrypt.', wx: '🌨️ Попередження про погоду для твого дому', kat: '📢 Офіційне попередження для твого дому'};

// Schickt den Weckruf an ein Handy. Ergebnis: 'ok' | 'gone' (Adresse ungültig → löschen) | 'error'
// badge (0.27.0): Zahl am App-Symbol – iPhone aps.badge, Android notification_count (Samsung & Co. zeigen sie am Symbol)
// quiet (0.36.0): Erinnerung an Ungelesenes – ersetzt den Nachrichten-Hinweis, ohne Ton (Android-Kanal „reminders“, iPhone passiv)
// prominent (0.38.6, User 05.12.: „Zuhause ausgefallen muss sofort und dick auf dem Handy erscheinen, aber leise – kein
// Alarm im Haus“): normaler Nachrichten-Kanal (kurzer Hinweiston, oben eingeblendet), iPhone zusätzlich „zeitkritisch“
// (kommt auch bei Fokus/Nicht stören durch, sofern erlaubt) – KEIN lauter Anruf-Kanal
async function sendOne(fcmToken, kind, text, lang, badge, quiet = false, prominent = false) {
  const urgent = kind === 'call' || kind === 'sos' || kind === 'alarm' || kind === 'trap';
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken()}`},
    body: JSON.stringify({
      message: {
        token: fcmToken,
        notification: {title: 'thalixcrypt', body: text || (lang === 'en' ? TEXTS_EN : lang === 'uk' ? TEXTS_UK : TEXTS)[kind] || TEXTS.msg},
        data: {kind}, // nur die Art (Nachricht/Anfrage) – damit die App beim Antippen richtig springt
        // iPhone (0.19.0): Ton + Zähler, Anrufe als „zeitkritisch“; mutable/content-available weckt die App zum Abholen
        apns: {
          // apns-collapse-id (21.10.): neuer Hinweis ersetzt den vorigen derselben Art – wie „tag“ bei Android, sonst stapeln sie sich
          headers: {'apns-priority': '10', 'apns-collapse-id': 'thalixcrypt-' + kind, ...(kind === 'call' ? {'apns-expiration': String(Math.floor(Date.now() / 1000) + 45)} : {})},
          payload: {aps: {...(quiet ? {'interruption-level': 'passive'} : {sound: 'default'}), 'content-available': 1, 'thread-id': 'thalixcrypt-' + kind, ...(urgent || prominent ? {'interruption-level': 'time-sensitive'} : {}), ...(Number.isInteger(badge) ? {badge} : {})}},
        },
        android: {
          priority: 'HIGH',
          ttl: kind === 'call' ? '45s' : kind === 'update' ? '604800s' : '86400s',
          notification: {
            channel_id: quiet ? 'reminders' : urgent ? 'calls' : 'messages', // SOS: lauter Anruf-Kanal
            tag: 'thalixcrypt-' + kind, // ersetzt den vorigen Hinweis statt zu stapeln
            ...(quiet ? {} : {sound: 'default', default_vibrate_timings: true}),
            icon: 'ic_stat_orbicrypt',
            color: '#BDFC4D',
            ...(Number.isInteger(badge) && badge > 0 ? {notification_count: badge} : {}),
          },
        },
      },
    }),
  });
  if (res.ok) {
    return 'ok';
  }
  const body = await res.json().catch(() => ({}));
  const code = JSON.stringify(body.error || {});
  if (res.status === 404 || code.includes('UNREGISTERED') || (res.status === 400 && code.includes('registration token'))) {
    return 'gone';
  }
  return 'error';
}

// Anruf bei gesperrtem Handy (Server 0.12.0 / App 0.51): stiller Weckruf nur mit „kind=callring“ –
// die App zeigt daraufhin selbst das Anruf-Vollbild. Kein Name, kein Inhalt.
async function sendCallRing(fcmToken) {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken()}`},
    body: JSON.stringify({message: {token: fcmToken, data: {kind: 'callring'}, android: {priority: 'HIGH', ttl: '45s'}}}),
  });
  if (res.ok) {
    return 'ok';
  }
  const body = await res.json().catch(() => ({}));
  const code = JSON.stringify(body.error || {});
  return res.status === 404 || code.includes('UNREGISTERED') ? 'gone' : 'error';
}
// Amtliche Warnungen (0.40.0): an ein Thema („nina_<kreis>_<art>_<sprache>“) statt an ein Handy – wer das Thema
// abonniert hat, weiß nur Google, nicht wir. Öffentlicher Inhalt (Überschrift von warnung.bund.de), normaler Ton.
async function sendTopic(topic, {title, body, tag, data}) {
  if (!key) {
    return 'off';
  }
  const collapse = 'nina-' + crypto.createHash('sha1').update(tag).digest('hex').slice(0, 20);
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${key.project_id}/messages:send`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${await accessToken()}`},
    body: JSON.stringify({
      message: {
        topic,
        notification: {title, body},
        data,
        apns: {headers: {'apns-priority': '10', 'apns-collapse-id': collapse}, payload: {aps: {sound: 'default', 'thread-id': 'thalixcrypt-nina'}}},
        android: {
          priority: 'HIGH',
          ttl: '43200s',
          notification: {channel_id: 'messages', tag: collapse, sound: 'default', default_vibrate_timings: true, icon: 'ic_stat_orbicrypt', color: '#BDFC4D'},
        },
      },
    }),
  });
  if (!res.ok) {
    throw new Error('fcm ' + res.status);
  }
  return 'ok';
}

module.exports = {
  enabled: () => !!key,
  sendOne,
  sendCallRing,
  sendTopic,
};
