// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
'use strict';
/*
 * VoIP-Weckruf fürs iPhone (Server 0.32.0, 16.11.): Anrufe klingeln über Apples Anruf-System (CallKit) – auch bei
 * gesperrtem Handy und im Auto (Tesla-Display, CarPlay, AirPods). Firebase kann solche Weckrufe nicht schicken,
 * darum geht dieser direkt an Apple (APNs, HTTP/2).
 *
 * Inhalt: nichts außer „Anruf“ – kein Absender, kein Name. Die App meldet sofort „thalixcrypt ruft an“ und holt das
 * verschlüsselte Angebot selbst ab.
 *
 * Braucht den APNs-Schlüssel aus dem Apple-Entwicklerkonto: apns-key.p8 + apns.json {"keyId":"…","teamId":"…"}
 * (oder CIPHER_APNS_KEY / CIPHER_APNS_CONF). Beide geheim, in .gitignore. Fehlen sie, klingelt das iPhone wie bisher
 * über die normale Benachrichtigung.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const http2 = require('node:http2');
const path = require('node:path');

const KEY_FILE = process.env.CIPHER_APNS_KEY || path.join(__dirname, 'apns-key.p8');
const CONF_FILE = process.env.CIPHER_APNS_CONF || path.join(__dirname, 'apns.json');
const TOPIC = 'de.thalixcrypt.app.voip';
// TestFlight + App Store = Produktion; Xcode-Entwicklungsfassungen bräuchten api.sandbox.push.apple.com
const HOST = process.env.CIPHER_APNS_HOST || 'https://api.push.apple.com';

let conf = null;
try {
  const c = JSON.parse(fs.readFileSync(CONF_FILE, 'utf8'));
  const k = crypto.createPrivateKey(fs.readFileSync(KEY_FILE, 'utf8'));
  if (/^[A-Z0-9]{10}$/.test(c.keyId) && /^[A-Z0-9]{10}$/.test(c.teamId)) {
    conf = {keyId: c.keyId, teamId: c.teamId, key: k};
  }
} catch {
  // kein Schlüssel → kein VoIP-Weckruf
}

let jwt = {token: '', at: 0};
// Apple will alle 20–60 Minuten einen neuen Ausweis (öfter als alle 20 Min. = Fehler „TooManyProviderTokenUpdates“)
function providerToken() {
  if (jwt.token && Date.now() - jwt.at < 40 * 60000) {
    return jwt.token;
  }
  const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url');
  const unsigned = b64({alg: 'ES256', kid: conf.keyId}) + '.' + b64({iss: conf.teamId, iat: Math.floor(Date.now() / 1000)});
  const sig = crypto.sign('sha256', Buffer.from(unsigned), {key: conf.key, dsaEncoding: 'ieee-p1363'}).toString('base64url');
  jwt = {token: `${unsigned}.${sig}`, at: Date.now()};
  return jwt.token;
}

let session = null;
function conn() {
  if (!session || session.closed || session.destroyed) {
    session = http2.connect(HOST);
    session.on('error', () => {
      session = null;
    });
    session.on('goaway', () => {
      session = null;
    });
    session.setTimeout(10 * 60000, () => session?.close()); // ruhige Verbindung nach 10 Min. schließen
  }
  return session;
}

// Ergebnis: 'ok' | 'gone' (Adresse ungültig → löschen) | 'error'
function sendVoip(token) {
  if (!conf || !/^[0-9a-f]{64,200}$/.test(token)) {
    return Promise.resolve('error');
  }
  return new Promise(resolve => {
    let s;
    try {
      s = conn();
    } catch {
      return resolve('error');
    }
    const body = JSON.stringify({aps: {}, k: 'call'});
    const req = s.request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${providerToken()}`,
      'apns-topic': TOPIC,
      'apns-push-type': 'voip',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 45), // nach 45 s ist der Anruf vorbei
    });
    let status = 0;
    let data = '';
    const timer = setTimeout(() => {
      req.close();
      resolve('error');
    }, 15000);
    req.setEncoding('utf8');
    req.on('response', h => {
      status = h[':status'];
    });
    req.on('data', d => (data += d));
    req.on('end', () => {
      clearTimeout(timer);
      if (status === 200) {
        return resolve('ok');
      }
      const reason = (() => {
        try {
          return JSON.parse(data).reason || '';
        } catch {
          return '';
        }
      })();
      if (reason === 'ExpiredProviderToken') {
        jwt = {token: '', at: 0};
      }
      resolve(status === 410 || reason === 'BadDeviceToken' || reason === 'Unregistered' || reason === 'DeviceTokenNotForTopic' ? 'gone' : 'error');
    });
    req.on('error', () => {
      clearTimeout(timer);
      resolve('error');
    });
    req.end(body);
  });
}

module.exports = {enabled: () => !!conf, sendVoip};
