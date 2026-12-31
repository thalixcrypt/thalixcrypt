// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Test-Partner (0.19) mit echtem Verschlüsselungs-Kern gegen den echten Server.
// node --import ./test/ts-resolve.mjs tools/e2e-bot.mjs <Name> <Sekunden> [befehl...]
// Befehle: link:<peer> (Prüf-Link ausgeben), say:<peer>:<text>, ttl:<peer>:<ms> (Timer, 0.30), photo:<peer>:<jpg-Pfad> (Foto, 0.30), call:<peer> (anrufen), avatar:<peer>:<jpg> (Profilbild schicken, 0.37), hangup (auflegen) – CALL=answer|decline|ignore (eingehende Anrufe, 0.33), gsay:<gid>:<text>, gmeta:<gid>:<name>, verify:<peer>, trust:<peer>, bigatt:<peer>:<video|file>:<pfad> (große Datei, 0.56)
import {webcrypto} from 'node:crypto';
import fs from 'node:fs';
const C = new URL('..', import.meta.url).pathname;
const {subtleShim} = await import(C + '/src/crypto/subtleShim.ts');
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto), subtle: subtleShim}, configurable: true});
const mls = await import(C + '/node_modules/ts-mls/dist/src/index.js');
const {makeSessions, REKEY, packageRef} = await import(C + '/src/crypto/session.ts');
const {suite} = await import(C + '/src/crypto/suite.ts');
const {toB64, fromB64} = await import(C + '/src/crypto/b64.ts');
const {gcm} = await import(C + '/node_modules/@noble/ciphers/aes.js');
// Anrufe (0.33): WebRTC für Node nur zum Testen (tools/callbot, gehört nicht zur App)
const wrtc = (await import('module')).createRequire(import.meta.url)(C + '/tools/callbot/node_modules/@roamhq/wrtc');
let call = null; // {pc, cid, peer, tone, frames}
const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
async function callPeer(peer, video = false) {
  const pc = new wrtc.RTCPeerConnection({iceServers: []});
  let vtimer = null;
  if (video) {
    // Videoanruf (0.51): bewegtes Farbbild 320×240 (I420)
    const vsrc = new wrtc.nonstandard.RTCVideoSource();
    pc.addTrack(vsrc.createTrack());
    let f = 0;
    vtimer = setInterval(() => {
      const w = 320, h = 240, data = new Uint8ClampedArray(w * h * 1.5);
      const y = 60 + ((f * 3) % 140);
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) data[r * w + c] = Math.abs(r - y) < 30 && Math.abs(c - 160) < 40 ? 235 : 90 + (r >> 2);
      data.fill(110, w * h, w * h * 1.25); data.fill(190, w * h * 1.25);
      vsrc.onFrame({width: w, height: h, data}); f++;
    }, 66);
  }
  const src = new wrtc.nonstandard.RTCAudioSource();
  pc.addTrack(src.createTrack());
  let ph = 0;
  const tone = setInterval(() => {
    const samples = new Int16Array(480);
    for (let i = 0; i < 480; i++) samples[i] = Math.sin((ph += (2 * Math.PI * 440) / 48000)) * 6000; // 440 Hz Ton
    src.onData({samples, sampleRate: 48000, bitsPerSample: 16, channelCount: 1, numberOfFrames: 480});
  }, 10);
  const c = {pc, peer, tone, frames: 0, vframes: 0, cid: '', vtimer};
  pc.ontrack = e => {
    if (e.track.kind === 'video') {
      const vs = new wrtc.nonstandard.RTCVideoSink(e.track);
      vs.onframe = () => c.vframes++;
      return;
    }
    const sink = new wrtc.nonstandard.RTCAudioSink(e.track);
    sink.ondata = () => c.frames++;
  };
  pc.onconnectionstatechange = () => log('📞 Verbindung:', pc.connectionState);
  return c;
}
const gatherDone = pc => new Promise(r => { if (pc.iceGatheringState === 'complete') return r(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); setTimeout(r, 2500); });
function endCall(why) {
  if (!call) return;
  log(`📞 Anruf beendet (${why}), Ton vom Gegenüber: ${call.frames} Pakete, Bild: ${call.vframes} Bilder empfangen`);
  clearInterval(call.tone); if (call.vtimer) clearInterval(call.vtimer); call.pc.close(); call = null;
}
const {safetyQrText} = await import(C + '/src/crypto/safetyNumber.ts');

const [NAME, SECS = '120', ...CMDS] = process.argv.slice(2);
const QUIET = !!process.env.QUIET; // QUIET=1: keine automatischen Antworten (für Screenshots); AUTOREAD=1: sofort „gelesen“ melden
const B = process.env.CIPHER_BOT_URL || 'http://localhost:8787'; // iPhone-Test-Server: CIPHER_BOT_URL=http://localhost:8788
const j = async (m, p, body, tok) => {
  const r = await fetch(B + p, {method: m, headers: {'content-type': 'application/json', ...(tok ? {authorization: 'Bearer ' + tok} : {})}, body: body ? JSON.stringify(body) : undefined});
  return [r.status, await r.json().catch(() => null)];
};
const log = (...a) => console.log(`[${NAME}]`, ...a);
// Große Dateien (0.56) – gleiches Format wie android/…/media/SealedFile.kt: Zufall(8) ‖ Stücke à 256 KB (AES-256-GCM,
// Nonce = Zufall ‖ Stücknummer, Zusatzdaten = 1 Byte „letztes Stück?“)
const nodeCrypto = await import('node:crypto');
const CH = 256 * 1024;
const nonceOf = (prefix, i) => { const n = Buffer.alloc(12); prefix.copy(n, 0, 0, 8); n.writeUInt32BE(i, 8); return n; };
function sealBig(raw, key) {
  const prefix = nodeCrypto.randomBytes(8), parts = [prefix];
  const count = Math.max(1, Math.ceil(raw.length / CH));
  for (let i = 0; i < count; i++) {
    const c = nodeCrypto.createCipheriv('aes-256-gcm', key, nonceOf(prefix, i));
    c.setAAD(Buffer.from([i === count - 1 ? 1 : 0]));
    parts.push(c.update(raw.subarray(i * CH, (i + 1) * CH)), c.final(), c.getAuthTag());
  }
  return Buffer.concat(parts);
}
function openBig(buf, key) {
  const prefix = buf.subarray(0, 8), body = buf.subarray(8), full = CH + 16, count = Math.ceil(body.length / full), out = [];
  for (let i = 0; i < count; i++) {
    const part = body.subarray(i * full, (i + 1) * full);
    const d = nodeCrypto.createDecipheriv('aes-256-gcm', key, nonceOf(prefix, i));
    d.setAAD(Buffer.from([i === count - 1 ? 1 : 0]));
    d.setAuthTag(part.subarray(part.length - 16));
    out.push(d.update(part.subarray(0, part.length - 16)), d.final());
  }
  return Buffer.concat(out);
}
const sha = b => nodeCrypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
// Passwort der Test-Konten nur aus der Umgebung (steht nicht im Code).
const BOT_PW = process.env.CIPHER_BOT_PASSWORD;
if (!BOT_PW) { console.error('CIPHER_BOT_PASSWORD fehlt'); process.exit(1); }
const t = (await j('POST', '/api/login', {username: NAME, password: BOT_PW}))[1].token;
const cs = await suite();
const id = await cs.signature.keygen();
const own = new Map();
const peers = new Map();
const mkPkg = () => mls.generateKeyPackageWithKey({credentialType: 'basic', identity: new TextEncoder().encode(NAME.toLowerCase())}, mls.defaultCapabilities(), mls.defaultLifetime, [], id, cs);
const mk = async () => {
  const r = await mkPkg();
  own.set(await packageRef(r.publicPackage), {publicPackage: r.publicPackage, privatePackage: r.privatePackage, lastResort: false});
  return toB64(mls.encodeMlsMessage({keyPackage: r.publicPackage, wireformat: 'mls_key_package', version: 'mls10'}));
};
const pk = [];
for (let i = 0; i < 5; i++) pk.push(await mk());
log('Schlüssel-Pakete hochgeladen:', (await j('PUT', '/api/keypackages', {packages: pk, lastResort: await mk()}, t))[0]);
const s = makeSessions({
  me: NAME,
  loadPeer: async p => (peers.has(p) ? JSON.parse(peers.get(p)) : null),
  savePeer: async (p, st) => void peers.set(p, JSON.stringify(st)),
  fetchKeyPackage: async p => { const [st, d] = await j('GET', '/api/keypackages/' + p, null, t); return st === 200 ? d.package : null; },
  findOwnPackage: async ref => own.get(ref) || null,
  forgetOwnPackage: async ref => void own.delete(ref),
  newOwnPackage: () => mkPkg(),
  onTrustChange: p => log('⚠️ Schlüssel geändert:', p),
});
const nid = () => 'bt' + Math.random().toString(36).slice(2, 14);
const p0 = c => 'p0:' + JSON.stringify(c);
async function say(to, c, push = true) {
  const sealed = await s.seal(to, p0(c));
  for (const w of sealed.before) await j('POST', '/api/messages', {to, id: nid(), payload: w}, t);
  const id = nid();
  const r = await j('POST', '/api/messages', {to, id, payload: sealed.payload, push}, t);
  log('← an', to, sealed.e2e ? '🔒' : '🔓', JSON.stringify(c).slice(0, 60), r[0], 'id', id);
}
async function members(gid) {
  const [, ov] = await j('GET', '/api/requests', null, t);
  return (ov.groups || []).find(g => g.id === gid)?.members.filter(m => m.toLowerCase() !== NAME.toLowerCase()) || [];
}
async function gsay(gid, c, to) {
  const welcomes = {}, msgs = {};
  for (const m of to || (await members(gid))) {
    const sealed = await s.seal(m, `g1:${gid}:` + p0(c));
    if (sealed.before.length) welcomes[m] = sealed.before[0];
    msgs[m] = sealed.e2e ? sealed.payload : p0(c);
  }
  if (Object.keys(welcomes).length) await j('POST', `/api/groups/${gid}/messages`, {id: nid(), payloads: welcomes}, t);
  const r = await j('POST', `/api/groups/${gid}/messages`, {id: nid(), payloads: msgs, push: true}, t);
  log('← Gruppe', gid, Object.keys(msgs).join(','), JSON.stringify(c).slice(0, 50), r[0]);
}
async function sendGpic(gid, to) {
  const g = globalThis.__gpic?.[gid];
  const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = gcm(key, iv).encrypt(new Uint8Array(fs.readFileSync(g.path)));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  const [st, up] = await j('POST', '/api/blobs', {data: toB64(all), to: to || (await members(gid))}, t);
  log('Gruppenbild hochgeladen', st, up && up.id);
  await gsay(gid, {t: 'gpic', v: g.v, id: up.id, k: toB64(key)}, to);
}
async function code(peer) {
  const f = await s.fingerprint(peer);
  return f ? safetyQrText({name: NAME, key: f.mine}, {name: peer, key: f.theirs}).split(':').pop() : null;
}
async function runCmd(cmd) {
  const [k, a, ...rest] = cmd.split(':');
  const text = rest.join(':');
  if (k === 'link') log('PRÜF-LINK:', `thalixcrypt://pruefen/${NAME}/${await code(a)}`);
  if (k === 'say') await say(a, {t: 'msg', text, ts: Date.now()});
  // Zuhause (03.11.): accept = alle offenen Kontaktanfragen annehmen; raw:<peer>:<json> = beliebigen Inhalt schicken (z. B. {"t":"ha-ack",…})
  if (k === 'accept') { const [, ov] = await j('GET', '/api/requests', null, t); for (const r of ov.incoming || []) log('Anfrage angenommen', r.from, (await j('POST', `/api/requests/${r.id}/accept`, null, t))[0]); }
  if (k === 'raw') await say(a, JSON.parse(text));
  // unsendin:<peer> (21.11.): letzte Nachricht VON <peer> für alle löschen (App 0.133 nimmt das im Einzelchat an)
  if (k === 'unsendin') await say(a, {t: 'unsend', ids: [globalThis.__lastIn?.[a]].filter(Boolean)});
  // Nachricht mit Löschzeit + Zeitpunkt der Einstellung (0.48): sayt:<peer>:<ms>:<ta-offset-min>:<text>
  if (k === 'sayt') { const [ms, off, ...tx] = text.split(':'); await say(a, {t: 'msg', text: tx.join(':'), ts: Date.now(), ttl: Number(ms), ta: Date.now() + Number(off) * 60000}); }
  // Textnotiz (0.51): ntop:<zeile> setzt eine Zeile an den Anfang der zuletzt erhaltenen Textnotiz und schickt sie zurück
  if (k === 'ntop') {
    const last = [...(globalThis.__notes || new Map()).values()].reverse().find(x => x.n.kind === 'text');
    if (last) {
      const now = Date.now();
      last.n = {...last.n, text: [a, ...rest].join(':') + '\n' + last.n.text, tText: now, updated: now, by: NAME};
      await say(last.from, {t: 'note', n: last.n}, false);
    } else log('keine Textnotiz bekannt');
  }
  if (k === 'greq') await gsay(a, {t: 'gmeta-req'}); // Gruppennamen erfragen (0.47)
  if (k === 'areq') await say(a, {t: 'avatar-req'}, false); // um Profilbild bitten (0.46)
  if (k === 'ssay') await say(a, {t: 'msg', text, ts: Date.now(), sec: true}); // geheimer Chat
  if (k === 'clear') await say(a, {t: 'clear', sec: text.startsWith('sec'), at: Date.now(), ...(text.endsWith('pin') ? {why: 'pin'} : text.endsWith('kill') ? {why: 'kill'} : {})}); // Kill-Switch des Bots (0.81): clear:<peer>[:sec][:kill|:pin] (0.96: why)
  if (k === 'ttl') await say(a, {t: 'ttl', ms: Number(text)});
  if (k === 'move') await say(a, {t: 'move', at: Date.now()}, false); // Chat in den Geheimen Bereich verschieben (26.10.): move:<peer>
  if (k === 'sos') await say(a, {t: 'msg', text: '🆘 NOTFALL – ' + NAME + ' braucht Hilfe. Standort: https://www.openstreetmap.org/?mlat=50.1474&mlon=8.8364', ts: Date.now(), sos: {lat: 50.1474, lon: 8.8364, acc: 18}}, 'sos'); // SOS-Notruf (26.10.): sos:<peer>
  if (k === 'sosok') await say(a, {t: 'msg', text: '✓ Entwarnung – ' + NAME + ' ist in Sicherheit.', ts: Date.now(), sos: {end: true}}); // Entwarnung: sosok:<peer>
  if (k === 'call' || k === 'vcall') {
    call = await callPeer(a, k === 'vcall'); call.cid = hex(12);
    await call.pc.setLocalDescription(await call.pc.createOffer());
    await gatherDone(call.pc);
    await say(a, {t: 'call', a: 'offer', cid: call.cid, sdp: call.pc.localDescription.sdp, ts: Date.now(), ...(k === 'vcall' ? {v: true} : {})}, 'call');
  }
  if (k === 'avatar') {
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = gcm(key, iv).encrypt(new Uint8Array(fs.readFileSync(text)));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const [, up] = await j('POST', '/api/blobs', {data: toB64(all), to: [a]}, t);
    await say(a, {t: 'avatar', v: Date.now(), id: up.id, k: toB64(key)}, false);
  }
  if (k === 'hangup' && call) { await say(call.peer, {t: 'call', a: 'end', cid: call.cid}, false); endCall('aufgelegt'); }
  // Anhang schicken (0.51): att:<peer>:<voice|file|video>:<pfad> (voice@<ms> = Länge)
  if (k === 'att') {
    const [m0, ...pp] = text.split(':'); const file = pp.join(':');
    const [m, dms] = m0.split('@'); // voice@66000 = Länge in ms
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const raw = new Uint8Array(fs.readFileSync(file));
    const ct = gcm(key, iv).encrypt(raw);
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const [st, up] = await j('POST', '/api/blobs', {data: toB64(all), to: [a]}, t);
    log('Anhang hochgeladen', st);
    const name = file.split('/').pop();
    await say(a, {t: 'msg', text: m === 'voice' ? '🎤 Sprachnachricht' : '📎 ' + name, ts: Date.now(), att: {id: up.id, k: toB64(key), m, sz: raw.length, ...(m === 'voice' ? {d: Number(dms) || 4000, mt: 'audio/mp4'} : {n: name, mt: 'application/pdf'})}});
  }
  // Große Datei schicken (0.56): bigatt:<peer>:<video|file>:<pfad>
  if (k === 'bigatt') {
    const [m, ...pp] = text.split(':'); const file = pp.join(':');
    const key = nodeCrypto.randomBytes(32), raw = fs.readFileSync(file);
    const sealed = sealBig(raw, key);
    const r = await fetch(`${B}/api/blobs/raw?to=${a}`, {method: 'POST', headers: {'content-type': 'application/octet-stream', authorization: 'Bearer ' + t}, body: sealed});
    const up = await r.json().catch(() => ({}));
    log('Große Datei hochgeladen', r.status, raw.length, 'Bytes, sha', sha(raw));
    const name = file.split('/').pop();
    await say(a, {t: 'msg', text: m === 'video' ? '🎬 Video' : '📎 ' + name, ts: Date.now(), att: {id: up.id, k: key.toString('base64'), m, sz: raw.length, n: name, ...(m === 'video' ? {mt: 'video/mp4', w: 320, h: 240, d: 30000} : {mt: 'application/octet-stream'})}});
  }
  // photo:<peer>:<pfad> bzw. sphoto:<peer>:<pfad> (geheimer Chat)
  if (k === 'photo' || k === 'sphoto') {
    // wie die App: eigener Schlüssel, iv‖Datensalat ins Fotofach, Schlüssel nur in der E2E-Nachricht
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = gcm(key, iv).encrypt(new Uint8Array(fs.readFileSync(text)));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const [st, up] = await j('POST', '/api/blobs', {data: toB64(all), to: [a]}, t);
    log('Foto hochgeladen', st, up && up.id);
    await say(a, {t: 'msg', text: '📷 Foto', ts: Date.now(), photo: {id: up.id, k: toB64(key), w: 1200, h: 800}, ...(k === 'sphoto' ? {sec: true} : {})});
  }
  // hasay:<zuhause>:<m4a-Pfad>:<ms> – Durchsage (23.11.) wie die App: Aufnahme verschlüsselt ins Fotofach, dann ha-say; hasaystop:<zuhause>:<id>
  if (k === 'hasay') {
    const [file, ms, radio] = text.split(':'); // radio = nur dieses Radio (Test: nie die echten Radios des Users)
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = gcm(key, iv).encrypt(new Uint8Array(fs.readFileSync(file)));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const [st, up] = await j('POST', '/api/blobs', {data: toB64(all), to: [a], ttl: 3600e3}, t);
    const id = 'say' + hex(6);
    log('Durchsage hochgeladen', st, up && up.id, 'Kennung', id);
    await say(a, {t: 'ha-say', r: {id, b: up.id, k: toB64(key), ms: Number(ms) || 5000, ...(radio ? {r: [radio]} : {})}}, false);
  }
  if (k === 'hasaystop') await say(a, {t: 'ha-say-stop', id: text}, false);
  if (k === 'hasayreq') await say(a, {t: 'ha-say-req'}, false);
  if (k === 'gsay') await gsay(a, {t: 'msg', text, ts: Date.now()});
  // gphoto:<gid>:<pfad> – Foto in eine Gruppe
  if (k === 'gphoto') {
    const key = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = gcm(key, iv).encrypt(new Uint8Array(fs.readFileSync(text)));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    const [st, up] = await j('POST', '/api/blobs', {data: toB64(all), to: await members(a)}, t);
    log('Gruppenfoto hochgeladen', st, up && up.id);
    await gsay(a, {t: 'msg', text: '📷 Foto', ts: Date.now(), photo: {id: up.id, k: toB64(key), w: 1200, h: 800}});
  }
  // gpic:<gid>:<pfad> – Gruppenbild setzen (04.11., Bot muss Admin sein); gsayp:<gid>:<v>:<text> – Gruppen-Nachricht mit gp=v
  if (k === 'gpic') { (globalThis.__gpic ||= {})[a] = {path: text, v: Date.now()}; await sendGpic(a); }
  if (k === 'gadmin') log('Admin ernannt', text, (await j('POST', `/api/groups/${a}/admins`, {name: text}, t))[0]);
  if (k === 'gsayp') { const [v, ...tx] = rest; await gsay(a, {t: 'msg', text: tx.join(':'), ts: Date.now(), gp: Number(v)}); }
  // gnew:<peer>[+<peer2>]:<name> – Gruppe nur beim Server anlegen, OHNE Namen zu verschicken (wie ein neues Gerät, 0.69)
  if (k === 'gnew' || k === 'sgnew') { const [st, g] = await j('POST', '/api/groups', {members: a.split('+')}, t); (globalThis.__gnames ||= {})[g.id] = text; if (k === 'sgnew') (globalThis.__gsec ||= {})[g.id] = true; log('Gruppe angelegt', st, g.id, text); } // sgnew (17.11.): Gruppe im Geheimen Bereich
  if (k === 'gmeta') await gsay(a, {t: 'gmeta', name: text, sec: false});
  if (k === 'sgmeta') await gsay(a, {t: 'gmeta', name: text, sec: true}); // Gruppe im Geheimen Bereich benennen (17.11.)
  // verify:<peer>[:<n>] – n = Zufallszahl aus dem QR-Code des Gegenübers (wie ein echter Scan seit 0.157)
  if (k === 'verify') { const c = await code(a); await say(a, {t: 'verify', code: c, ...(rest[0] ? {n: rest[0]} : {})}, false); }
  if (k === 'trust') log('Vertrauen', a, JSON.stringify(await s.trust(a)));
}
for (const c of CMDS.filter(c => !c.startsWith('@'))) await runCmd(c);
const end = Date.now() + Number(SECS) * 1000;
let tick = 0;
while (Date.now() < end) {
  const [, ib] = await j('GET', '/api/messages?wait=3', null, t);
  for (const e of ib.messages) {
    const where = e.group ? `Gruppe ${e.group}` : 'Einzel';
    const leak = /ping|hallo|test/i.test(e.payload) && e.payload.startsWith('p0:');
    log(`→ von ${e.from} (${where}): Server sah ${e.payload.slice(0, 3)}… ${e.payload.length} Z. ${leak ? '⚠️ KLARTEXT' : ''}`);
    const o = await s.open(e.from, e.id, e.payload, () => (e.group ? j('POST', `/api/groups/${e.group}/messages`, {id: nid(), payload: REKEY, to: [e.from]}, t) : j('POST', '/api/messages', {to: e.from, id: nid(), payload: REKEY}, t)));
    if (o.kind !== 'plain') { log('   ', o.kind); continue; }
    let pl = o.payload;
    if (o.e2e && e.group) {
      const b = `g1:${e.group}:`;
      if (!pl.startsWith(b)) { log('   ⚠️ falsche Gruppen-Bindung'); continue; }
      pl = pl.slice(b.length);
    }
    const c = JSON.parse(pl.slice(3));
    if (c.t === 'msg' && !e.group) (globalThis.__lastIn ||= {})[e.from] = e.id; // für unsendin: (21.11.)
    log('   entschlüsselt', o.e2e ? '🔒' : '🔓', JSON.stringify(c).slice(0, 90));
    if (c.t === 'verify') log('   Prüf-Code vom Gegenüber stimmt:', c.code === (await code(e.from)));
    // geteilte Notiz (0.24): bei Listen einmal einen eigenen Eintrag ergänzen und zurückschicken (wie ein Mensch)
    if (c.t === 'note' && c.n) { (globalThis.__notes ||= new Map()).set(c.n.id, {n: c.n, from: e.from}); log('   📝 Notiz', c.n.kind, JSON.stringify(c.n.text ?? '').slice(0, 120)); }
    if (!QUIET && c.t === 'note' && c.n && c.n.kind === 'list' && !(globalThis.__noted ||= new Set()).has(c.n.id)) {
      globalThis.__noted.add(c.n.id);
      const now = Date.now();
      const n = {...c.n, items: [...c.n.items, {id: 'bot' + now, text: `Butter (von ${NAME})`, done: false, u: now}], updated: now, by: NAME};
      await say(e.from, {t: 'note', n}, false);
    }
    // Gruppenname erfragt (0.69): als Admin nur dem Fragenden antworten
    if (c.t === 'gmeta-req' && e.group && globalThis.__gnames?.[e.group]) await gsay(e.group, {t: 'gmeta', name: globalThis.__gnames[e.group], sec: !!globalThis.__gsec?.[e.group]}, [e.from]);
    if (c.t === 'gpic-req' && e.group) { log('   🖼 Gruppenbild erfragt'); if (globalThis.__gpic?.[e.group]) await sendGpic(e.group, [e.from]); }
    if (c.t === 'gpic') {
      if (c.del) log('   🖼 Gruppenbild entfernt, v', c.v);
      else {
        const [st, b] = await j('GET', '/api/blobs/' + c.id, null, t);
        const all = st === 200 ? fromB64(b.data) : null;
        const jpg = all ? gcm(fromB64(c.k), all.subarray(0, 12)).decrypt(all.subarray(12)) : null;
        log(`   🖼 Gruppenbild bekommen v ${c.v}: ${jpg ? jpg.length + ' Bytes, JPEG ' + (jpg[0] === 0xff ? 'ok' : 'FALSCH') : 'nicht abholbar ' + st}`);
        if (st === 200) await j('POST', `/api/blobs/${c.id}/done`, {}, t);
      }
    }
    if (c.t === 'avatar') {
      if (c.del) log('   🖼 Profilbild entfernt');
      else {
        const [st, b] = await j('GET', '/api/blobs/' + c.id, null, t);
        const all = st === 200 ? fromB64(b.data) : null;
        const jpg = all ? gcm(fromB64(c.k), all.subarray(0, 12)).decrypt(all.subarray(12)) : null;
        log(`   🖼 Profilbild bekommen: ${jpg ? jpg.length + ' Bytes, JPEG ' + (jpg[0] === 0xff ? 'ok' : 'FALSCH') + ', EXIF ' + (Buffer.from(jpg).includes(Buffer.from('Exif')) ? '⚠️' : 'keins') : 'nicht abholbar ' + st}`);
        if (st === 200) await j('POST', `/api/blobs/${c.id}/done`, {}, t);
      }
    }
    if (c.t === 'call') {
      log('   📞', c.a, c.cid);
      if (c.a === 'offer') {
        const mode = process.env.CALL || 'answer';
        if (mode === 'decline') { await say(e.from, {t: 'call', a: 'decline', cid: c.cid}, false); }
        else if (mode === 'answer') {
          await new Promise(r => setTimeout(r, 3000)); // 3 s klingeln lassen
          call = await callPeer(e.from, !!c.v); call.cid = c.cid;
          await call.pc.setRemoteDescription({type: 'offer', sdp: c.sdp});
          await call.pc.setLocalDescription(await call.pc.createAnswer());
          await gatherDone(call.pc);
          await say(e.from, {t: 'call', a: 'answer', cid: c.cid, sdp: call.pc.localDescription.sdp}, false);
          log('   📞 angenommen');
        }
      }
      if (c.a === 'answer' && call && call.cid === c.cid) await call.pc.setRemoteDescription({type: 'answer', sdp: c.sdp});
      if ((c.a === 'end' || c.a === 'decline' || c.a === 'busy') && call && call.cid === c.cid) endCall(c.a);
    }
    if (c.t === 'msg' && c.att && c.att.id.length === 32) {
      // große Datei (0.56): roh abholen, Stück für Stück prüfen
      const r = await fetch(`${B}/api/blobs/${c.att.id}/raw`, {headers: {authorization: 'Bearer ' + t}});
      if (r.status === 200) {
        try {
          const raw = openBig(Buffer.from(await r.arrayBuffer()), Buffer.from(c.att.k, 'base64'));
          fs.writeFileSync(`/tmp/cipher-bot-big_${NAME}_${c.att.m}`, raw);
          log(`   📦 Große Datei ${c.att.m} entschlüsselt: ${raw.length} Bytes (angegeben ${c.att.sz}), sha ${sha(raw)}, n=${c.att.n ?? '-'}`);
          await j('POST', `/api/blobs/${c.att.id}/done`, {}, t);
        } catch (e) {
          log('   📦 Große Datei KAPUTT:', e.message);
        }
      } else log('   📦 Große Datei nicht abholbar', r.status);
    } else if (c.t === 'msg' && c.att) {
      // Anhang (0.51): Sprachnachricht/Datei/Video abholen, entschlüsseln, Größe + Dateianfang prüfen
      const [st, b] = await j('GET', '/api/blobs/' + c.att.id, null, t);
      if (st === 200) {
        const all = fromB64(b.data);
        const raw = gcm(fromB64(c.att.k), all.subarray(0, 12)).decrypt(all.subarray(12));
        fs.writeFileSync(`/tmp/cipher-bot-att_${NAME}_${c.att.m}`, raw);
        log(`   📎 Anhang ${c.att.m} entschlüsselt: ${raw.length} Bytes, Kopf ${Buffer.from(raw.subarray(4, 12)).toString('latin1')}, d=${c.att.d ?? '-'} n=${c.att.n ?? '-'}`);
        await j('POST', `/api/blobs/${c.att.id}/done`, {}, t);
      } else log('   📎 Anhang nicht abholbar', st);
    }
    if (c.t === 'ha-say-st') log('   📢 Durchsage-Stand', JSON.stringify(c.v));
    if (c.t === 'msg' && c.photo) {
      // Foto abholen, entschlüsseln, prüfen ob es ein JPEG ohne Metadaten (EXIF/GPS) ist
      const [st, b] = await j('GET', '/api/blobs/' + c.photo.id, null, t);
      if (st === 200) {
        const all = fromB64(b.data);
        const jpg = gcm(fromB64(c.photo.k), all.subarray(0, 12)).decrypt(all.subarray(12));
        const exif = Buffer.from(jpg).includes(Buffer.from('Exif'));
        fs.writeFileSync(`/tmp/cipher-bot-foto_${NAME}.jpg`, jpg);
        log(`   📷 Foto entschlüsselt: ${jpg.length} Bytes, ${c.photo.w}×${c.photo.h}, JPEG ${jpg[0] === 0xff && jpg[1] === 0xd8 ? 'ok' : 'FALSCH'}, EXIF ${exif ? '⚠️ vorhanden' : 'keins'}`);
        await j('POST', `/api/blobs/${c.photo.id}/done`, {}, t);
      } else log('   📷 Foto nicht abholbar', st);
    }
    // AUTOREAD=1 (0.62): Nachricht sofort als gelesen melden (für Haken-Tests)
    if (process.env.AUTOREAD && c.t === 'msg') {
      if (e.group) await gsay(e.group, {t: 'read', ids: [e.id]});
      else await say(e.from, {t: 'read', ids: [e.id]}, false);
    }
    if (!QUIET && c.t === 'msg' && !c.text.startsWith('pong')) {
      if (e.group) await gsay(e.group, {t: 'msg', text: `pong von ${NAME}: ${c.text}`, ts: Date.now()});
      else await say(e.from, {t: 'msg', text: `pong von ${NAME}`, ts: Date.now(), ...(c.ttl ? {ttl: c.ttl} : {}), r: {id: e.id, from: e.from, text: c.text.slice(0, 80)}}); // antwortet mit Zitat (0.40)
    }
  }
  if (ib.messages.length) await j('POST', '/api/messages/ack', {ids: ib.messages.map(x => x.id)}, t);
  // Befehle aus einer Datei (zum Steuern während des Laufs)
  const f = `/tmp/cipher-bot-cmd_${NAME}.txt`;
  if (fs.existsSync(f)) {
    const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean);
    fs.writeFileSync(f, '');
    for (const l of lines) await runCmd(l.trim());
  }
  tick++;
}
log('Ende');
