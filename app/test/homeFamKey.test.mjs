// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Schlüssel der Familie: node --import ./test/ts-resolve.mjs test/homeFamKey.test.mjs
import assert from 'node:assert/strict';
import {webcrypto, randomBytes} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true});
const k = await import('../src/home/homeFamKey.ts'), f = await import('../src/home/haFamily.ts'), p = await import('../src/home/haPair.ts');
const B = 'papa', never = () => false, all = () => true, set = (fam, x) => f.applyFamSet(fam, f.validFamSet(x), B, B, 1);
const view = (fam, to = B) => f.validFamView(JSON.parse(JSON.stringify(f.famView(fam, B, to, k.secretTag))));
const key = () => new Uint8Array(randomBytes(32));
{ // Bestand: Besitzer verteilt von selbst, Mitglied weist sich aus, danach ist Ruhe
  let fam = {v: 1, m: {anna: {r: 'fam', st: 'ok', at: 1}}, gone: []};
  let r = k.ownerSteps(view(fam), {}, all, never, p.randomLinkSecret, 1e12);
  assert.equal(r.home.length, 1); assert.equal(r.member.length, 1);
  assert.equal(r.home[0].s, r.member[0].s);
  const again = k.ownerSteps(view(fam), r.secs, all, never, p.randomLinkSecret, 1e12 + 60e3);
  assert.equal(again.home[0].s, r.home[0].s, 'ging verloren → dasselbe Geheimnis nochmal');
  assert.equal(again.member.length, 0, 'Mitglied höchstens alle 6 Std.');
  assert.equal(k.ownerSteps(view(fam), r.secs, all, never, p.randomLinkSecret, 1e12 + 6 * 60e3).member.length, 1, 'Zuhause hat es noch nicht → nach 5 Min. auch dem Mitglied erneut');
  fam = set(fam, r.home[0]);
  r = k.ownerSteps(view(fam), r.secs, all, never, p.randomLinkSecret, 1e12 + 60e3);
  assert.equal(r.home.length, 0, 'Zuhause hat es');
  // Besitzer hat die App neu installiert: neues Geheimnis ersetzt das alte an beiden Stellen
  const neu = k.ownerSteps(view(fam), {}, all, never, p.randomLinkSecret, 1e12);
  assert.equal(neu.home.length, 1); assert.equal(neu.member[0].s, neu.home[0].s);
  const mine = k.keepSecret({}, 'Papa', r.secs.anna.s, false, 1e12), ms = k.memberSecret(view(fam, 'anna'), 'Anna', mine, 'papa_zuhause'), sec = ms.s;
  assert.deepEqual(ms, {s: r.secs.anna.s, sure: true});
  const c = {home: 'papa_zuhause', owner: 'anna', hk: key(), ok: key()};
  const app = p.appProver('f', sec, c), home = p.homeProver(q => (q === 'f' ? fam.m.anna.s : null));
  const fin = app.check(home.y1(app.first, c));
  assert.equal(home.fin(fin).a, 'ok');
  assert.deepEqual(home.provenKey('f'), c.ok);
  fam = f.famProven(fam, 'anna');
  assert.equal(k.memberSecret(view(fam, 'anna'), 'anna', mine, 'papa_zuhause'), null);
  assert.deepEqual(k.ownerSteps(view(fam), r.secs, all, never, p.randomLinkSecret, 1e12), {secs: {}, home: [], member: []});
  // Server schiebt dem Zuhause einen eigenen Schlüssel als „anna“ unter: Beweis scheitert auf beiden Seiten
  const h2 = p.homeProver(() => sec), a2 = p.appProver('f', sec, c);
  assert.equal(a2.check(h2.y1(a2.first, {...c, ok: key()})), null);
  assert.equal(h2.provenKey('f'), undefined);
}
{ // Familien-Link: Geheimnis geht NICHT über den Chat und wird dort auch nicht ersetzt
  const s = p.randomLinkSecret(), fam = {v: 1, m: {ben: {r: 'fam', st: 'ok', at: 1, s, lim: true}}, gone: []};
  const r = k.ownerSteps(view(fam), {ben: {s, at: 1, link: true}}, all, never, p.randomLinkSecret, 1e12);
  assert.deepEqual([r.home, r.member], [[], []]);
  let l = k.keepSecret({}, 'papa', s, true, 1e12);
  l = k.keepSecret(l, 'papa', p.randomLinkSecret(), false, 1e12 + 1);
  assert.equal(l.papa.s, s);
}
{ // älteres Add-on (kein sk), kein Kontakt, eigene Änderung unterwegs → nichts tun
  const fam = {v: 1, m: {cem: {r: 'fam', st: 'ok', at: 1}}, gone: []};
  assert.deepEqual(k.ownerSteps(f.famView(fam, B, B), {}, all, never, p.randomLinkSecret, 1).home, []);
  assert.deepEqual(k.ownerSteps(view(fam), {}, never, never, p.randomLinkSecret, 1).home, []);
  assert.deepEqual(k.ownerSteps(view(fam), {}, all, all, p.randomLinkSecret, 1).home, []);
  assert.equal(k.memberSecret(view(fam, 'cem'), 'cem', JSON.parse('{"__proto__":{"s":"x"}}'), 'papa_home'), null);
}
{ // Prüfung 01.01.2027: falsches Zuhause nennt sich einen eigenen Besitzer → kein grünes Schild
  const s = p.randomLinkSecret(), v = {v: 1, owner: 'zz_server', sk: 1, list: [{u: 'anna', r: 'fam', st: 'ok', at: 1}]};
  const l = k.keepSecret({}, 'zz_server', s, false, 1e12);
  assert.equal(k.memberSecret(v, 'anna', l, 'papa_zuhause').sure, false);
  assert.equal(k.memberSecret(v, 'anna', l, 'haus').sure, false);
  // Link-Geheimnis: bleibt bei einer Flut aus Chats; ein neues aus dem Chat hilft beim Ausweisen, gibt aber kein Schild
  const a = p.randomLinkSecret(), b = p.randomLinkSecret();
  let m = k.keepSecret({}, 'papa', a, true, 1e12);
  for (let i = 0; i < 9; i++) m = k.keepSecret(m, 'x' + i, p.randomLinkSecret(), false, 1e12);
  assert.equal(m.papa.s, a); assert.equal(Object.keys(m).length, 5);
  m = k.keepSecret(m, 'papa', b, false, 1e12 + 1);
  const at = x => view({v: 1, m: {anna: {r: 'fam', st: 'ok', at: 1, s: x, lim: true}}, gone: []}, 'anna');
  assert.deepEqual(k.memberSecret(at(a), 'anna', m, 'papa_zuhause'), {s: a, sure: true});
  assert.deepEqual(k.memberSecret(at(b), 'anna', m, 'papa_zuhause'), {s: b, sure: false});
  assert.equal(k.memberSecret(at(p.randomLinkSecret()), 'anna', m, 'papa_zuhause'), null);
}
{ // erneut einladen ohne Geheimnis → nur Meldungen; automatische Nachricht lädt niemanden neu ein
  const s = p.randomLinkSecret();
  let fam = set({v: 1, m: {}, gone: []}, {u: 'anna', r: 'fam', s});
  assert.equal(fam.sk, true);
  fam = {...fam, m: {anna: {r: 'fam', st: 'no', at: 1}}};
  assert.equal(f.famCanControl(set(fam, {u: 'anna', r: 'fam'}), 'anna'), false);
  assert.equal(set(fam, {u: 'anna', r: 'fam', s, only: true}), null);
  fam = set(fam, {u: 'anna', del: true});
  assert.equal(fam.sk, true);
  assert.equal(set(fam, {u: 'anna', r: 'fam', s, only: true}), null);
  assert.equal(f.famCanControl(set({v: 1, m: {}, gone: []}, {u: 'anna', r: 'fam'}), 'anna'), true, 'ältere App des Besitzers: wie bisher');
}
console.log('ok  homeFamKey');
