// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/chatStore.test.mjs — verschlüsselte Chat-Ablage (0.21), ohne Handy
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto)}, configurable: true});
const {makeChatStore} = await import('../src/state/chatStore.ts');

const memDb = () => {
  const m = new Map();
  return {m, getString: k => m.get(k), set: (k, v) => void m.set(k, v), remove: k => m.delete(k), contains: k => m.has(k), getAllKeys: () => [...m.keys()], clearAll: () => m.clear(), trim: () => {}};
};
const memVault = () => { let k = null; return {load: async () => k, save: async v => void (k = v), remove: async () => void (k = null)}; };
let ok = 0;
const step = async (name, fn) => { await fn(); ok++; console.log('  ✓ ' + name); };
const chat = (id, n = 2) => ({id, username: id, messages: Array.from({length: n}, (_, i) => ({id: id + i, text: 'Hallo geheim ' + i}))});
const head = (ids, owner = 'Probe_Sim') => ({owner, ids, meta: {areas: {}}});

const db = memDb(), vault = memVault();
let s = makeChatStore(db, vault);

await step('Speichern + Laden, Inhalte und Namen nicht lesbar', async () => {
  await s.save('server', head(['u:probe_partner', 'g:abc']), [chat('u:probe_partner'), chat('g:abc')], [], false);
  const all = JSON.stringify([...db.m]);
  assert.ok(!/Hallo|probe_partner|Probe_Sim/.test(all), 'kein Klartext, keine Namen');
  const r = await s.load('server');
  assert.deepEqual(r.chats.map(c => c.id), ['u:probe_partner', 'g:abc']);
  assert.deepEqual(r.missing, []);
  assert.equal(r.head.owner, 'Probe_Sim');
});

await step('Neustart (neues Objekt, gleicher Tresor) liest alles', async () => {
  s = makeChatStore(db, vault);
  assert.equal((await s.load('server')).chats.length, 2);
});

await step('Eintrag beschädigt → bleibt als "missing", wird beim Speichern NICHT verworfen', async () => {
  const key = [...db.m.keys()].find(k => k.startsWith('server:c:') && db.m.get(k).length > 0);
  const orig = db.m.get(key);
  db.m.set(key, orig.slice(0, -4) + 'AAAA');
  const r = await s.load('server');
  assert.equal(r.chats.length, 1);
  assert.equal(r.missing.length, 1);
  // App speichert (mit missing in der Liste, wie useMessenger)
  await s.save('server', head([...r.chats.map(c => c.id), ...r.missing]), r.chats, [], false);
  db.m.set(key, orig); // Eintrag wieder heil (z.B. vorübergehender Fehler)
  assert.equal((await s.load('server')).chats.length, 2, 'nichts verloren');
});

await step('Chat-Liste nicht lesbar / Schlüssel weg → Fehler statt "leer"', async () => {
  const h = db.m.get('server:head');
  db.m.set('server:head', 'v1:kaputt');
  await assert.rejects(s.load('server'));
  db.m.set('server:head', h);
  // Tresor gerade nicht lesbar (wirft) → Fehler, nichts anfassen
  const s3 = makeChatStore(db, {load: async () => { throw new Error('gesperrt'); }, save: async () => {}, remove: async () => {}});
  await assert.rejects(s3.load('server'), /gesperrt/);
  assert.ok(db.m.has('server:head'), 'Daten unangetastet');
});

await step('Schlüssel sicher weg, alte Daten da → Reste weg, wieder speicherbar (iPhone 22.10.)', async () => {
  const db2 = memDb();
  const v1 = memVault();
  const a = makeChatStore(db2, v1);
  await a.save('server', {owner: 'x', ids: ['u:a'], meta: {}}, [{id: 'u:a', messages: []}], [], false);
  const b = makeChatStore(db2, memVault()); // anderer, leerer Tresor
  assert.equal(await b.load('server'), null, 'unlesbare Reste weggeräumt');
  await b.save('server', {owner: 'x', ids: ['u:b'], meta: {}}, [{id: 'u:b', messages: []}], [], false);
  assert.equal((await b.load('server')).chats[0].id, 'u:b', 'neu gespeichert und lesbar');
});

await step('Einträge vertauschen fällt auf', async () => {
  const keys = [...db.m.keys()].filter(k => k.startsWith('server:c:'));
  const [a, b] = keys.map(k => db.m.get(k));
  db.m.set(keys[0], b); db.m.set(keys[1], a);
  assert.equal((await s.load('server')).missing.length, 2);
  db.m.set(keys[0], a); db.m.set(keys[1], b);
});

await step('Vorabversion mit offenen Namen wird gelesen und umbenannt', async () => {
  const d2 = memDb(), v2 = memVault();
  const s2 = makeChatStore(d2, v2);
  await s2.save('server', head(['u:x']), [chat('u:x')], [], false);
  // offenen Namen nachbauen
  const hashed = [...d2.m.keys()].find(k => k.startsWith('server:c:'));
  const k = (await v2.load());
  const {gcm} = await import('@noble/ciphers/aes.js');
  const {fromB64, toB64} = await import('../src/crypto/b64.ts');
  const n = webcrypto.getRandomValues(new Uint8Array(12));
  const ct = gcm(fromB64(k), n, new TextEncoder().encode('server:c:u:x')).encrypt(new TextEncoder().encode(JSON.stringify(chat('u:x', 5))));
  d2.m.delete(hashed);
  d2.m.set('server:c:u:x', 'v1:' + toB64(new Uint8Array([...n, ...ct])));
  const r = await s2.load('server');
  assert.equal(r.chats[0].messages.length, 5);
  assert.equal(r.legacy, true);
  await s2.save('server', head(['u:x']), r.chats, [], false);
  assert.ok(!d2.m.has('server:c:u:x'), 'offener Name weg');
  assert.equal((await s2.load('server')).legacy, false);
  // verwaister offener Eintrag (steht in keiner Liste) wird aufgeräumt, gelistete bleiben
  d2.m.set('server:c:s:waise', 'v1:egal');
  await s2.save('server', head(['u:x']), [], [], false);
  assert.ok(!d2.m.has('server:c:s:waise'));
  assert.equal((await s2.load('server')).chats.length, 1);
});

await step('Löschen entfernt Eintrag, Abmelden löscht alles inkl. Schlüssel', async () => {
  await s.save('server', head(['u:probe_partner']), [], ['g:abc'], true);
  assert.deepEqual((await s.load('server')).chats.map(c => c.id), ['u:probe_partner']);
  assert.equal([...db.m.keys()].filter(k => k.startsWith('server:c:')).length, 1);
  await s.clear();
  assert.equal(db.m.size, 0);
  assert.equal(await vault.load(), null);
  assert.equal(await s.load('server'), null);
});

console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
