// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// node --import ./test/ts-resolve.mjs test/haFamily.test.mjs
import assert from 'node:assert/strict';
import {applyFamSet, famView, validFamSet, validFamView, famCanControl, MAX_FAMILY} from '../src/home/haFamily.ts';

const empty = {v: 1, m: {}, gone: []};
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log('✓', name);
};

ok('Besitzer lädt ein → wartet', () => {
  const f = applyFamSet(empty, {u: 'lena', r: 'fam'}, 'ANNA', 'anna', 5);
  assert.deepEqual(f, {v: 2, m: {lena: {r: 'fam', st: 'inv', at: 5}}, gone: []});
});
ok('andere dürfen nicht einladen', () => {
  assert.equal(applyFamSet(empty, {u: 'lena', r: 'fam'}, 'ben', 'anna', 5), null);
  assert.equal(applyFamSet(empty, {u: 'lena', r: 'fam'}, 'x', '', 5), null);
});
ok('sich selbst oder ein Zuhause nicht einladbar', () => {
  assert.equal(applyFamSet(empty, {u: 'anna', r: 'msg'}, 'anna', 'anna', 5), null);
  assert.equal(applyFamSet(empty, {u: 'max_zuhause', r: 'msg'}, 'anna', 'anna', 5), null);
  assert.equal(applyFamSet(empty, {u: 'max_home2', r: 'msg'}, 'anna', 'anna', 5), null);
});
ok('Art ändern behält angenommen', () => {
  const f = {v: 3, m: {lena: {r: 'fam', st: 'ok', at: 1}}, gone: []};
  const g = applyFamSet(f, {u: 'lena', r: 'msg'}, 'anna', 'anna', 9);
  assert.deepEqual(g.m.lena, {r: 'msg', st: 'ok', at: 1});
  assert.equal(g.v, 4);
  assert.equal(applyFamSet(g, {u: 'lena', r: 'msg'}, 'anna', 'anna', 9), null, 'schon so');
  assert.equal(famCanControl(g, 'lena'), false);
  assert.equal(famCanControl(g, 'anna'), true);
});
ok('nach Ablehnen erneut einladen', () => {
  const f = {v: 3, m: {lena: {r: 'fam', st: 'no', at: 1}}, gone: []};
  assert.deepEqual(applyFamSet(f, {u: 'lena', r: 'fam'}, 'anna', 'anna', 9).m.lena, {r: 'fam', st: 'inv', at: 9});
});
ok('entfernen merkt gone, erneut einladen nimmt es raus', () => {
  const f = {v: 3, m: {lena: {r: 'fam', st: 'ok', at: 1}}, gone: []};
  const g = applyFamSet(f, {u: 'lena', del: true}, 'anna', 'anna', 9);
  assert.deepEqual(g, {v: 4, m: {}, gone: ['lena']});
  assert.deepEqual(applyFamSet(g, {u: 'lena', r: 'msg'}, 'anna', 'anna', 10).gone, []);
  assert.equal(applyFamSet(g, {u: 'lena', del: true}, 'anna', 'anna', 9), null);
});
ok('höchstens MAX_FAMILY', () => {
  const m = Object.fromEntries(Array.from({length: MAX_FAMILY}, (_, i) => ['p' + String(i).padStart(3, '0'), {r: 'fam', st: 'ok', at: 1}]));
  assert.equal(applyFamSet({v: 1, m, gone: []}, {u: 'neu_1', r: 'fam'}, 'anna', 'anna', 1), null);
});
ok('Ansicht: Besitzer alles, andere nur sich', () => {
  const f = {v: 7, m: {lena: {r: 'fam', st: 'ok', at: 1}, max: {r: 'msg', st: 'inv', at: 2, req: 3}}, gone: []};
  assert.equal(famView(f, 'anna', 'ANNA').list.length, 2);
  assert.deepEqual(famView(f, 'anna', 'lena').list, [{u: 'lena', r: 'fam', st: 'ok', at: 1}]);
});
ok('Prüfung eingehender Daten', () => {
  assert.equal(validFamSet({u: 'A b', r: 'fam'}), null);
  assert.equal(validFamSet({u: 'lena', r: 'boss'}), null);
  assert.deepEqual(validFamSet({u: '@Lena', del: true}), {u: 'lena', del: true});
  assert.deepEqual(validFamView({v: 2, owner: 'ANNA', list: [{u: 'lena', r: 'fam', st: 'ok', at: 1}, {u: '!', r: 'fam', st: 'ok'}]}), {v: 2, owner: 'anna', list: [{u: 'lena', r: 'fam', st: 'ok', at: 1}]});
  assert.equal(validFamView({v: 'x'}), null);
});
console.log(`${n} Prüfungen ok`);
