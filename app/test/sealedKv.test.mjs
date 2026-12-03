// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/sealedKv.test.mjs — geprüfte Schlüssel-Ablage (28.10.), ohne Handy
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)}, configurable: true});
const {makeSealedKv} = await import('../src/state/sealedKv.ts');

const memDb = () => {
  const m = new Map();
  return {m, getString: k => m.get(k), set: (k, v) => void m.set(k, v), remove: k => m.delete(k), contains: k => m.has(k), getAllKeys: () => [...m.keys()], clearAll: () => m.clear(), trim: () => {}};
};
const memVault = () => { let k = null; return {load: async () => k, save: async v => void (k = v), remove: async () => void (k = null)}; };
let ok = 0;
const step = async (name, fn) => { await fn(); ok++; console.log('  ✓ ' + name); };

const big = {owner: 'carla', packages: Array.from({length: 60}, (_, i) => ({ref: 'r' + i, pub: 'x'.repeat(3600), init: 'geheim' + i}))};

await step('leer → null, Tresor wird dabei nicht angefasst', async () => {
  let touched = false;
  const kv = makeSealedKv(memDb(), {load: async () => { touched = true; return null; }, save: async () => {}, remove: async () => {}});
  assert.equal(await kv.get('cipher.mls'), null);
  assert.equal(touched, false);
});

const db = memDb(), vault = memVault();
await step('großer Vorrat (60 Pakete) speichern + lesen, nichts im Klartext', async () => {
  const kv = makeSealedKv(db, vault);
  await kv.set('cipher.mls', big);
  await kv.set('cipher.mls.p.carla.anna', {groups: {}, seen: []});
  assert.deepEqual(await kv.get('cipher.mls'), big);
  assert.ok(!/geheim|carla|anna/.test(JSON.stringify([...db.m])), 'keine Inhalte/Namen lesbar');
});

await step('Neustart liest alles wieder', async () => {
  const kv = makeSealedKv(db, vault);
  assert.deepEqual(await kv.get('cipher.mls'), big);
  assert.equal(await kv.get('gibtsnicht'), null);
});

await step('Speicher verschluckt Schreiben (Fehler vom 28.10.) → set wirft statt „ok“', async () => {
  const d = memDb();
  const kv = makeSealedKv({...d, set: (k, v) => { if (v.length < 1000) d.m.set(k, v); }}, memVault());
  await kv.set('klein', {a: 1});
  await assert.rejects(kv.set('cipher.mls', big), /nicht bestätigt/);
});

await step('Datenschlüssel lässt sich nicht im Tresor speichern → set wirft', async () => {
  const kv = makeSealedKv(memDb(), {load: async () => null, save: async () => {}, remove: async () => {}});
  await assert.rejects(kv.set('cipher.mls', big), /Datenschlüssel/);
});

await step('Eintrag beschädigt / Tresor gesperrt → get wirft, NICHT „leer“', async () => {
  const kv = makeSealedKv(db, vault);
  const k = [...db.m.keys()][0];
  const orig = db.m.get(k);
  db.m.set(k, orig.slice(0, -4) + 'AAAA');
  const results = await Promise.allSettled([kv.get('cipher.mls'), kv.get('cipher.mls.p.carla.anna')]);
  assert.ok(results.some(r => r.status === 'rejected'));
  db.m.set(k, orig);
  const locked = makeSealedKv(db, {load: async () => { throw new Error('gesperrt'); }, save: async () => {}, remove: async () => {}});
  await assert.rejects(locked.get('cipher.mls'), /gesperrt/);
  assert.deepEqual(await makeSealedKv(db, vault).get('cipher.mls'), big, 'Daten unangetastet');
});

await step('remove + clear', async () => {
  const kv = makeSealedKv(db, vault);
  await kv.remove('cipher.mls');
  assert.equal(await kv.get('cipher.mls'), null);
  await kv.clear();
  assert.equal(db.m.size, 0);
  assert.equal(await vault.load(), null);
});

console.log(`sealedKv: ${ok}/7 ok`);
