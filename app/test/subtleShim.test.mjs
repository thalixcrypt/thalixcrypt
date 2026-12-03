// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Selbsttest der schlanken Krypto-Schicht:  node test/subtleShim.test.mjs
// 1) Jede Funktion muss bit-genau dasselbe liefern wie die echte Kryptografie (Node/OpenSSL).
// 2) Ein kompletter MLS-Ablauf (X-Wing, 3 Personen) läuft NUR mit der Schicht.
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {subtleShim as S} from '../src/crypto/subtleShim.ts';

const W = webcrypto.subtle;
const rnd = n => webcrypto.getRandomValues(new Uint8Array(n));
const eq = (a, b) => assert.deepEqual(new Uint8Array(a), new Uint8Array(b));
let ok = 0;
const step = async (name, fn) => {
  await fn();
  ok++;
  console.log('  ✓ ' + name);
};

await step('SHA-256/384/512 gleich', async () => {
  for (const h of ['SHA-256', 'SHA-384', 'SHA-512']) {
    for (const n of [0, 1, 55, 64, 1000]) {
      const d = rnd(n);
      eq(await S.digest(h, d), await W.digest(h, d));
    }
  }
});

await step('HMAC signieren + prüfen gleich', async () => {
  for (const h of ['SHA-256', 'SHA-512']) {
    for (const kl of [16, 64, 130]) {
      const k = rnd(kl);
      const d = rnd(77);
      const sk = await S.importKey('raw', k, {name: 'HMAC', hash: {name: h}}, false, ['sign', 'verify']);
      const wk = await W.importKey('raw', k, {name: 'HMAC', hash: {name: h}}, false, ['sign', 'verify']);
      const sig = await S.sign('HMAC', sk, d);
      eq(sig, await W.sign('HMAC', wk, d));
      assert.equal(await S.verify('HMAC', sk, sig, d), true);
      const bad = new Uint8Array(sig);
      bad[0] ^= 1;
      assert.equal(await S.verify('HMAC', sk, bad, d), false);
    }
  }
});

await step('HKDF gleich', async () => {
  for (const h of ['SHA-256', 'SHA-512']) {
    const ikm = rnd(32);
    const p = {name: 'HKDF', hash: h, salt: rnd(16), info: rnd(10)};
    const sk = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    const wk = await W.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    for (const len of [256, 512, 8 * 77]) {
      eq(await S.deriveBits(p, sk, len), await W.deriveBits(p, wk, len));
    }
  }
});

await step('AES-GCM gleich, gegenseitig entschlüsselbar, Manipulation erkannt', async () => {
  for (const kl of [16, 32]) {
    const k = rnd(kl);
    const sk = await S.importKey('raw', k, {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']);
    const wk = await W.importKey('raw', k, {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']);
    for (const aad of [undefined, rnd(20)]) {
      const p = {name: 'AES-GCM', iv: rnd(12), ...(aad ? {additionalData: aad} : {})};
      const msg = rnd(100);
      const c1 = await S.encrypt(p, sk, msg);
      eq(c1, await W.encrypt(p, wk, msg));
      eq(await W.decrypt(p, wk, c1), msg);
      eq(await S.decrypt(p, sk, await W.encrypt(p, wk, msg)), msg);
      const bad = new Uint8Array(c1);
      bad[5] ^= 1;
      await assert.rejects(S.decrypt(p, sk, bad), {name: 'OperationError'});
    }
  }
});

await step('Ed25519-Prüfung gleich', async () => {
  const kp = await W.generateKey({name: 'Ed25519'}, true, ['sign', 'verify']);
  const pub = new Uint8Array(await W.exportKey('raw', kp.publicKey));
  const d = rnd(50);
  const sig = new Uint8Array(await W.sign('Ed25519', kp.privateKey, d));
  const sk = await S.importKey('raw', pub, 'Ed25519', true, ['verify']);
  assert.equal(await S.verify('Ed25519', sk, sig, d), true);
  sig[3] ^= 1;
  assert.equal(await S.verify('Ed25519', sk, sig, d), false);
});

await step('Ed25519-Schlüssel erzeugen/exportieren/signieren: mit echter Kryptografie austauschbar', async () => {
  Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)}, configurable: true});
  const kp = await S.generateKey('Ed25519', true, ['sign', 'verify']);
  const pkcs8 = await S.exportKey('pkcs8', kp.privateKey);
  const pub = await S.exportKey('raw', kp.publicKey);
  const d = rnd(64);
  const wPriv = await W.importKey('pkcs8', pkcs8, 'Ed25519', false, ['sign']);
  const sPriv = await S.importKey('pkcs8', pkcs8, 'Ed25519', false, ['sign']);
  const sig = await S.sign('Ed25519', sPriv, d);
  eq(sig, await W.sign('Ed25519', wPriv, d)); // Ed25519 ist eindeutig → gleiche Signatur
  const wPub = await W.importKey('raw', pub, 'Ed25519', false, ['verify']);
  assert.equal(await W.verify('Ed25519', wPub, sig, d), true);
});

await step('Nicht unterstützte Funktionen melden sich laut', async () => {
  await assert.rejects(S.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']), {name: 'NotSupportedError'});
  await assert.rejects(S.importKey('jwk', {}, 'HMAC', false, []), {name: 'NotSupportedError'});
});

await step('MLS mit X-Wing, 3 Personen, nur mit der Schicht', async () => {
  Object.defineProperty(globalThis, 'crypto', {
    value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto), subtle: S},
    configurable: true,
  });
  const m = await import('ts-mls');
  const impl = await m.getCiphersuiteImpl(m.getCiphersuiteFromName('MLS_256_XWING_AES256GCM_SHA512_Ed25519'), m.nobleCryptoProvider);
  const enc = s => new TextEncoder().encode(s);
  const kp = async n => m.generateKeyPackage({credentialType: 'basic', identity: enc(n)}, m.defaultCapabilities(), m.defaultLifetime, [], impl);
  const [a, b, c] = [await kp('anna'), await kp('ben'), await kp('carl')];
  let ag = await m.createGroup(enc('g'), a.publicPackage, a.privatePackage, [], impl);
  const commit = await m.createCommit(
    {state: ag, cipherSuite: impl},
    {extraProposals: [b, c].map(x => ({proposalType: 'add', add: {keyPackage: x.publicPackage}}))},
  );
  ag = commit.newState;
  let bg = await m.joinGroup(commit.welcome, b.publicPackage, b.privatePackage, m.emptyPskIndex, impl, ag.ratchetTree);
  let cg = await m.joinGroup(commit.welcome, c.publicPackage, c.privatePackage, m.emptyPskIndex, impl, ag.ratchetTree);
  for (const text of ['Hallo ihr zwei', 'Zweite Nachricht 🔒']) {
    const r = await m.createApplicationMessage(ag, enc(text), impl);
    ag = r.newState;
    const wire = m.encodeMlsMessage({privateMessage: r.privateMessage, wireformat: 'mls_private_message', version: 'mls10'});
    for (const who of ['b', 'c']) {
      const pm = m.decodeMlsMessage(wire, 0)[0];
      const res = await m.processPrivateMessage(who === 'b' ? bg : cg, pm.privateMessage, m.emptyPskIndex, impl);
      if (who === 'b') {
        bg = res.newState;
      } else {
        cg = res.newState;
      }
      assert.equal(new TextDecoder().decode(res.message), text);
    }
  }
  // Ben antwortet, Anna und Carl lesen
  const r = await m.createApplicationMessage(bg, enc('Antwort von Ben'), impl);
  const wire = m.encodeMlsMessage({privateMessage: r.privateMessage, wireformat: 'mls_private_message', version: 'mls10'});
  const ra = await m.processPrivateMessage(ag, m.decodeMlsMessage(wire, 0)[0].privateMessage, m.emptyPskIndex, impl);
  assert.equal(new TextDecoder().decode(ra.message), 'Antwort von Ben');
});

console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
