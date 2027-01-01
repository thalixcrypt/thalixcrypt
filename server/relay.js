// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
/*
 * Weckruf-Weiterleitung für eigene Server (Server 0.38.0, User 30.11.: „Selfhosting umsetzen“).
 *
 * Ein eigener thalixcrypt-Server (Add-on „thalixcrypt Server“ in Home Assistant) hat keine Schlüssel für Google/Apple –
 * Benachrichtigungen kann nur thalixcrypt.de verschicken. Ist CIPHER_RELAY gesetzt (z. B. https://thalixcrypt.de),
 * bittet der eigene Server dort nur um „weck dieses Handy auf“: Weckruf-Adresse + Art (Nachricht/Anruf/Alarm …),
 * KEIN Inhalt, KEIN Absender, KEIN Username. Texte nur aus einer festen Liste (prüft thalixcrypt.de).
 *
 * Ohne CIPHER_RELAY (Schalter im Add-on aus) gibt es gar keine Verbindung zu uns – dann keine Weckrufe.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const KINDS = new Set(['msg', 'req', 'call', 'sos', 'alarm', 'home', 'wx', 'kat', 'joined']);
const OPS = new Set(['one', 'ring', 'voip']);

// --------------------------------------------------------------------------- Seite des eigenen Servers
// Ersetzt push.sendOne/sendCallRing und voip.sendVoip durch Anfragen an thalixcrypt.de.
function wrap(push, voip, dataDir, relayUrl, version) {
  const base = String(relayUrl).replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) {
    console.log('Weckruf-Weiterleitung: Adresse muss mit https:// beginnen – aus');
    return false;
  }
  const file = path.join(dataDir, 'relay.json');
  let cred = null;
  try {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (c.base === base && c.id && c.key) {
      cred = c;
    }
  } catch {}

  let registering = null;
  async function credentials() {
    if (cred) {
      return cred;
    }
    registering ||= (async () => {
      const r = await fetch(base + '/api/relay/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({v: version})});
      const b = await r.json().catch(() => ({}));
      if (!r.ok || !b.id || !b.key) {
        throw new Error('relay_register_' + r.status);
      }
      cred = {base, id: b.id, key: b.key};
      fs.writeFileSync(file, JSON.stringify(cred), {mode: 0o600});
      return cred;
    })().finally(() => (registering = null));
    return registering;
  }

  async function send(body) {
    try {
      const c = await credentials();
      const r = await fetch(base + '/api/relay/send', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${c.id}.${c.key}`},
        body: JSON.stringify(body),
      });
      if (r.status === 401) {
        cred = null; // bei uns gelöscht → beim nächsten Mal neu anmelden
        try {
          fs.unlinkSync(file);
        } catch {}
        return 'error';
      }
      const b = await r.json().catch(() => ({}));
      return b.r === 'ok' || b.r === 'gone' ? b.r : 'error';
    } catch {
      return 'error';
    }
  }

  push.enabled = () => true;
  push.sendOne = (t, kind, text, lang, badge, quiet = false) => send({op: 'one', t, k: kind, x: text || undefined, l: lang, b: badge, q: !!quiet});
  push.sendCallRing = t => send({op: 'ring', t});
  voip.enabled = () => true;
  voip.sendVoip = t => send({op: 'voip', t});
  return true;
}

// --------------------------------------------------------------------------- Seite von thalixcrypt.de
// Erlaubte Texte = die festen Texte des Servers (Erinnerung an Ungelesenes, Zuhause weg/wieder da), Zahlen beliebig.
function textCheck(templates) {
  const norm = s => String(s).replace(/\d+/g, '#');
  const ok = new Set(templates.map(norm));
  return text => text === undefined || (typeof text === 'string' && text.length <= 200 && ok.has(norm(text)));
}

const hash = s => crypto.createHash('sha256').update(s).digest('hex');

// Anmeldung eines eigenen Servers: gibt Kennung + Schlüssel zurück (nur der Prüfwert bleibt bei uns)
function register(db) {
  const id = crypto.randomBytes(9).toString('base64url');
  const key = crypto.randomBytes(24).toString('base64url');
  db.relays[id] = {h: hash(key), at: Date.now(), last: 0, n: 0};
  return {id, key};
}

function check(db, auth) {
  const m = /^Bearer ([A-Za-z0-9_-]{12})\.([A-Za-z0-9_-]{32})$/.exec(auth || '');
  const r = m && db.relays[m[1]];
  if (!r || !crypto.timingSafeEqual(Buffer.from(r.h, 'hex'), Buffer.from(hash(m[2]), 'hex'))) {
    return null;
  }
  return m[1];
}

function valid(b, allowedText) {
  return (
    b &&
    OPS.has(b.op) &&
    typeof b.t === 'string' &&
    b.t.length >= 20 &&
    b.t.length <= 4096 &&
    (b.op !== 'one' || (KINDS.has(b.k) && allowedText(b.x) && (b.b === undefined || (Number.isInteger(b.b) && b.b >= 0 && b.b < 100000)))) &&
    (b.op !== 'voip' || /^[0-9a-f]{64,200}$/.test(b.t))
  );
}

// Unbenutzte Anmeldungen nach 180 Tagen weg
function cleanup(db) {
  const old = Date.now() - 180 * 86400000;
  for (const [id, r] of Object.entries(db.relays)) {
    if (Math.max(r.at, r.last) < old) {
      delete db.relays[id];
    }
  }
}

module.exports = {wrap, textCheck, register, check, valid, cleanup, KINDS};
