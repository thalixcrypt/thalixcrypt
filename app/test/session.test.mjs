// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/session.test.mjs — Einzelchat-Verschlüsselung mit zwei (bzw. vier) simulierten Handys
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {subtleShim} from '../src/crypto/subtleShim.ts';
Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues: webcrypto.getRandomValues.bind(webcrypto), subtle: subtleShim}, configurable: true});
const mls = await import('ts-mls');
const {makeSessions, REKEY, packageRef, DowngradeError, KeyChangedError} = await import('../src/crypto/session.ts');
const {suite} = await import('../src/crypto/suite.ts');
const {toB64} = await import('../src/crypto/b64.ts');

const server = {}; // name -> [{b64}]  (öffentliche Pakete)
function phone(name) {
  const own = new Map(); // ref -> {publicPackage, privatePackage}
  const peers = new Map();
  let id = null; // fester Ausweis-Schlüssel (0.19)
  const pkg = async (ident = name) => {
    const cs = await suite();
    id = id || (await cs.signature.keygen());
    return mls.generateKeyPackageWithKey({credentialType: 'basic', identity: new TextEncoder().encode(ident)}, mls.defaultCapabilities(), mls.defaultLifetime, [], id, cs);
  };
  const ph = {
    name, own, peers, pkg,
    changes: [],
    async upload(n = 3) {
      server[name] = server[name] || [];
      for (let i = 0; i < n; i++) {
        const r = await pkg();
        own.set(await packageRef(r.publicPackage), {publicPackage: r.publicPackage, privatePackage: r.privatePackage, lastResort: false});
        server[name].push(toB64(mls.encodeMlsMessage({keyPackage: r.publicPackage, wireformat: 'mls_key_package', version: 'mls10'})));
      }
    },
    wipe() { own.clear(); peers.clear(); server[name] = []; id = null; },
  };
  ph.s = makeSessions({
    me: name,
    loadPeer: async p => (peers.has(p) ? JSON.parse(peers.get(p)) : null),
    savePeer: async (p, st) => void peers.set(p, JSON.stringify(st)),
    fetchKeyPackage: async p => (server[p] && server[p].length ? server[p].shift() : null),
    findOwnPackage: async ref => own.get(ref) || null,
    forgetOwnPackage: async ref => void own.delete(ref),
    newOwnPackage: () => pkg(),
    onTrustChange: p => ph.changes.push(p),
  });
  return ph;
}
let n = 0;
const env = () => 'env' + n++;
const p0 = t => 'p0:' + JSON.stringify({t: 'msg', text: t, ts: 1});
// Umschläge von a an b zustellen; liefert die Klartexte
async function deliver(from, to, sealed, rekeys = []) {
  const out = [];
  for (const payload of [...sealed.before, sealed.payload]) {
    const r = await to.s.open(from.name, env(), payload, () => rekeys.push(to.name));
    if (r.kind === 'plain') out.push(r);
    if (r.kind === 'failed') out.push(r);
  }
  return out;
}
let ok = 0;
const step = async (name, fn) => { await fn(); ok++; console.log('  ✓ ' + name); };

const anna = phone('anna'), ben = phone('ben');
await anna.upload(); await ben.upload();

await step('Erste Nachricht: Willkommen + verschlüsselt, Ben liest', async () => {
  const s = await anna.s.seal('ben', p0('Hallo Ben'));
  assert.equal(s.e2e, true);
  assert.equal(s.before.length, 1);
  assert.ok(s.payload.startsWith('m1:') && !s.payload.includes('Hallo'));
  const r = await deliver(anna, ben, s);
  assert.deepEqual(r.map(x => [x.payload, x.e2e]), [[p0('Hallo Ben'), true]]);
});

await step('Antwort und viele Nachrichten hin und her', async () => {
  for (let i = 0; i < 5; i++) {
    const a = await ben.s.seal('anna', p0('B' + i));
    assert.equal(a.before.length, 0);
    assert.equal((await deliver(ben, anna, a))[0].payload, p0('B' + i));
    const b = await anna.s.seal('ben', p0('A' + i));
    assert.equal((await deliver(anna, ben, b))[0].payload, p0('A' + i));
  }
});

await step('Mehrere Nachrichten, Zustellung erst danach (Reihenfolge wie beim Server)', async () => {
  const batch = [];
  for (let i = 0; i < 4; i++) batch.push(await anna.s.seal('ben', p0('X' + i)));
  for (let i = 0; i < 4; i++) assert.equal((await deliver(anna, ben, batch[i]))[0].payload, p0('X' + i));
});

await step('Doppelt abgeholt → nur einmal angezeigt', async () => {
  const s = await anna.s.seal('ben', p0('einmal'));
  const id = env();
  assert.equal((await ben.s.open('anna', id, s.payload, () => {})).kind, 'plain');
  assert.equal((await ben.s.open('anna', id, s.payload, () => {})).kind, 'handled');
});

const cara = phone('cara'), dirk = phone('dirk');
await cara.upload(); await dirk.upload();
await step('Beide schreiben gleichzeitig zum ersten Mal → beides lesbar, danach eine Gruppe', async () => {
  const c1 = await cara.s.seal('dirk', p0('von Cara'));
  const d1 = await dirk.s.seal('cara', p0('von Dirk'));
  assert.equal((await deliver(cara, dirk, c1))[0].payload, p0('von Cara'));
  assert.equal((await deliver(dirk, cara, d1))[0].payload, p0('von Dirk'));
  for (let i = 0; i < 3; i++) {
    assert.equal((await deliver(cara, dirk, await cara.s.seal('dirk', p0('c' + i))))[0].payload, p0('c' + i));
    assert.equal((await deliver(dirk, cara, await dirk.s.seal('cara', p0('d' + i))))[0].payload, p0('d' + i));
  }
  const fc = await cara.s.fingerprint('dirk');
  const fd = await dirk.s.fingerprint('cara');
  assert.deepEqual([...fc.mine], [...fd.theirs], 'beide sehen dieselben Schlüssel');
});

await step('Handy neu installiert (Schlüssel weg) → Rekey → neue Gruppe, wieder lesbar', async () => {
  ben.wipe();
  await ben.upload();
  const rekeys = [];
  const s = await anna.s.seal('ben', p0('nach Neuinstallation'));
  const r = await deliver(anna, ben, s, rekeys);
  assert.equal(r[0].kind, 'failed');
  assert.deepEqual(rekeys, ['ben']);
  assert.equal((await anna.s.open('ben', env(), REKEY, () => {})).kind, 'handled');
  // 0.140: neuer Schlüssel → erst nach „Hinweis ausblenden“ wieder senden
  await assert.rejects(anna.s.seal('ben', p0('jetzt wieder')), e => e instanceof KeyChangedError);
  await anna.s.ackChanged('ben');
  await ben.upload(1);
  const s2 = await anna.s.seal('ben', p0('jetzt wieder'));
  assert.equal(s2.before.length, 1, 'neue Willkommen-Nachricht');
  assert.equal((await deliver(anna, ben, s2))[0].payload, p0('jetzt wieder'));
  // dieselbe Nachricht mit derselben Kennung neu geschickt (wie die App nach dem Rekey) → wird gelesen
  const again = await anna.s.seal('ben', p0('nach Neuinstallation'));
  const lostId = 'verloren-1';
  assert.equal((await ben.s.open('anna', lostId, 'm1:kaputt', () => {})).kind, 'failed');
  assert.equal((await ben.s.open('anna', lostId, again.payload, () => {})).kind, 'plain', 'gleiche Kennung nach Fehler lesbar');
});

await step('Gegenüber ohne Schlüssel → nichts im Klartext senden (0.131), Eingang nur als unverschlüsselt markiert', async () => {
  const old = phone('alt');
  await assert.rejects(anna.s.seal('alt', p0('hallo alte App')), e => e instanceof DowngradeError);
  const r = await anna.s.open('alt', env(), p0('antwort'), () => {}); // e2eTransport verwirft das seit 0.131
  assert.deepEqual([r.kind, r.e2e], ['plain', false]);
});

await step('Fremdes Schlüssel-Paket untergeschoben → abgelehnt', async () => {
  const eve = phone('eve');
  await eve.upload(1);
  server.zoe = [server.eve.shift()]; // Server gibt Eves Paket als "zoe" aus
  await assert.rejects(anna.s.seal('zoe', p0('x')), /jemand anderem/);
});

await step('Fester Ausweis: Sicherheitsnummer bleibt nach Rekey gleich, keine Warnung', async () => {
  const before = await cara.s.fingerprint('dirk');
  await cara.s.open('dirk', env(), REKEY, () => {}); // Cara vergisst die Gruppen
  dirk.peers.delete('cara');
  await dirk.upload(1); await cara.upload(1);
  const s = await cara.s.seal('dirk', p0('neu gegründet'));
  assert.equal(s.before.length, 1);
  assert.equal((await deliver(cara, dirk, s))[0].payload, p0('neu gegründet'));
  const after = await cara.s.fingerprint('dirk');
  assert.deepEqual([...after.theirs], [...before.theirs]);
  assert.deepEqual([...after.mine], [...before.mine]);
  assert.deepEqual(cara.changes, []);
  assert.equal((await cara.s.trust('dirk')).changed, false);
});

await step('Verifizieren wird gespeichert; neuer Schlüssel → Warnung, und bei Geprüften erst nach Bestätigung senden (18.11.)', async () => {
  anna.changes.length = 0; // die frühere Neuinstallation hat schon gewarnt
  await anna.s.ackChanged('ben');
  assert.equal(await anna.s.setVerified('ben', true), true);
  assert.deepEqual(await anna.s.trust('ben'), {e2e: true, verified: true, changed: false, held: false});
  // Ben installiert neu (neuer Ausweis) → Annas nächste Nachricht scheitert, Rekey, neue Gruppe
  ben.wipe(); await ben.upload();
  const rk = [];
  const r = await deliver(anna, ben, await anna.s.seal('ben', p0('hallo?')), rk);
  assert.equal(r[0].kind, 'failed');
  await anna.s.open('ben', env(), REKEY, () => {});
  assert.equal((await anna.s.trust('ben')).verified, true, 'Rekey allein hebt nichts auf');
  // Sicherheitsprüfung 18.11.: Ben war grün geprüft → mit dem neuen Schlüssel geht NICHTS raus, bis Anna bestätigt
  await assert.rejects(anna.s.seal('ben', p0('neu')), e => e instanceof KeyChangedError);
  assert.deepEqual(await anna.s.trust('ben'), {e2e: true, verified: false, changed: true, held: true});
  assert.deepEqual(anna.changes, ['ben']);
  await assert.rejects(anna.s.seal('ben', p0('immer noch nicht')), e => e instanceof KeyChangedError);
  await anna.s.ackChanged('ben');
  assert.deepEqual(await anna.s.trust('ben'), {e2e: true, verified: false, changed: false, held: false});
  await ben.upload(1);
  const s = await anna.s.seal('ben', p0('neu'));
  assert.equal((await deliver(anna, ben, s))[0].payload, p0('neu'));
});

await step('Nicht geprüfter Kontakt mit neuem Schlüssel: auch hier erst nach Bestätigung senden (0.140, Prüfung 03.12.)', async () => {
  ben.wipe(); await ben.upload();
  await anna.s.open('ben', env(), REKEY, () => {});
  await assert.rejects(anna.s.seal('ben', p0('trotzdem')), e => e instanceof KeyChangedError);
  assert.deepEqual(await anna.s.trust('ben'), {e2e: true, verified: false, changed: true, held: true});
  await anna.s.ackChanged('ben');
  await ben.upload(1);
  const s = await anna.s.seal('ben', p0('trotzdem'));
  assert.equal((await deliver(anna, ben, s))[0].payload, p0('trotzdem'));
});

await step('Server schiebt fremdes Paket mit richtigem Namen unter (Angriff) → Warnung', async () => {
  const mallory = phone('mallory');
  const fake = await mallory.pkg('cara'); // Angreifer-Paket, gibt sich als "cara" aus
  dirk.changes.length = 0;
  // Dirk kennt Caras echten Schlüssel (pin); Server lässt die Gruppe neu gründen und liefert das Angreifer-Paket
  dirk.peers.set('cara', JSON.stringify({...JSON.parse(dirk.peers.get('cara')), groups: {}}));
  server.cara = [toB64(mls.encodeMlsMessage({keyPackage: fake.publicPackage, wireformat: 'mls_key_package', version: 'mls10'}))];
  await assert.rejects(dirk.s.seal('cara', p0('geheim')), e => e instanceof KeyChangedError); // 0.140: nichts geht an den Angreifer
  assert.deepEqual(dirk.changes, ['cara']);
  assert.equal((await dirk.s.trust('cara')).changed, true);
});

await step('Altes Willkommen nach „Schlüssel neu“ wieder eingespielt → abgelehnt; gesehene Umschläge bleiben gemerkt (18.11.)', async () => {
  const eva = phone('eva'), fritz = phone('fritz');
  await eva.upload(1); await fritz.upload(1);
  for (const v of fritz.own.values()) v.lastResort = true; // Reserve-Paket: wird nach Gebrauch nicht vergessen
  const w = await eva.s.seal('fritz', p0('eins'));
  const wid = env(), mid = env();
  assert.equal((await fritz.s.open('eva', wid, w.before[0], () => {})).kind, 'handled');
  assert.equal((await fritz.s.open('eva', mid, w.payload, () => {})).kind, 'plain');
  await fritz.s.open('eva', env(), REKEY, () => {}); // Server schickt „Schlüssel neu“ im Namen von Eva
  assert.equal((await fritz.s.open('eva', mid, w.payload, () => {})).kind, 'handled', 'gleicher Umschlag nochmal → ignoriert');
  let rk = 0;
  assert.equal((await fritz.s.open('eva', env(), w.before[0], () => rk++)).kind, 'handled', 'altes Willkommen → still verworfen');
  assert.equal(rk, 0, 'kein „Schlüssel neu“ dafür');
  assert.equal((await fritz.s.open('eva', env(), w.payload, () => {})).kind, 'failed', 'alte Nachricht → nicht lesbar');
});

await step('Willkommen erneut zugestellt, während die Verbindung läuft → abgelehnt, alte Nachricht nicht nochmal (0.140, Prüfung 03.12.)', async () => {
  const gus = phone('gus'), hana = phone('hana');
  await gus.upload(1); await hana.upload(1);
  for (const v of hana.own.values()) v.lastResort = true;
  const w = await gus.s.seal('hana', p0('erste'));
  assert.equal((await hana.s.open('gus', env(), w.before[0], () => {})).kind, 'handled');
  assert.equal((await hana.s.open('gus', env(), w.payload, () => {})).kind, 'plain');
  const w2 = await gus.s.seal('hana', p0('zweite'));
  assert.equal((await hana.s.open('gus', env(), w2.payload, () => {})).kind, 'plain');
  // Server spielt Willkommen + erste Nachricht mit neuen Kennungen erneut ein
  assert.equal((await hana.s.open('gus', env(), w.before[0], () => {})).kind, 'handled');
  assert.notEqual((await hana.s.open('gus', env(), w.payload, () => {})).kind, 'plain', 'alte Nachricht nicht nochmal lesbar');
  const w3 = await gus.s.seal('hana', p0('dritte'));
  assert.equal((await hana.s.open('gus', env(), w3.payload, () => {})).payload, p0('dritte'), 'Verbindung läuft normal weiter');
});

await step('Geprüft gilt nur für genau den geprüften Schlüssel; Hinweis trotz Sperre (Prüfung 0.160)', async () => {
  const ida = phone('ida'), jan = phone('jan'), evil = phone('jan');
  await ida.upload(1); await jan.upload(2);
  const w = await ida.s.seal('jan', p0('hallo'));
  await jan.s.open('ida', env(), w.before[0], () => {});
  const good = (await ida.s.fingerprint('jan')).theirs;
  // Server tauscht den Schlüssel von jan, bevor der Haken gesetzt wird
  await evil.upload(3);
  server.jan = server.jan.slice(-3);
  await ida.s.open('jan', env(), REKEY, () => {});
  await assert.rejects(ida.s.seal('jan', p0('an den Falschen')), 'neuer Schlüssel → nichts senden');
  assert.equal(await ida.s.setVerified('jan', true, good), false, 'anderer Schlüssel → kein Haken');
  const tr = await ida.s.trust('jan');
  assert.deepEqual([tr.verified, tr.changed, tr.held], [false, true, true]);
  assert.equal((await ida.s.seal('jan', p0('fester Hinweis'), true)).e2e, true, 'fester Hinweis darf raus');
  await assert.rejects(ida.s.seal('jan', p0('normal')), 'danach weiter gesperrt');
});

await step('Schutz vor Herunterstufen: war verschlüsselt → kein Klartext senden/annehmen', async () => {
  anna.peers.set('ben', JSON.stringify({...JSON.parse(anna.peers.get('ben')), groups: {}}));
  server.ben = [];
  await assert.rejects(anna.s.seal('ben', p0('bitte nicht im Klartext')), e => e instanceof DowngradeError);
  assert.equal((await anna.s.open('ben', env(), p0('gefälschter Klartext'), () => {})).kind, 'handled');
  // Gruppen in der Übergangszeit: Klartext wird angenommen, aber als unverschlüsselt markiert
  const g = await anna.s.open('ben', env(), p0('alte App in Gruppe'), () => {}, true);
  assert.deepEqual([g.kind, g.e2e], ['plain', false]);
});

console.log(`\nAlles gut: ${ok} Prüfungen bestanden ✓`);
