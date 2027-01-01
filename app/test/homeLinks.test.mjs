// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/homeLinks.test.mjs – Familie mit einem Link ins Zuhause
import assert from 'node:assert/strict';
import {fromOwner, linksJoined} from '../src/home/homeLinks.ts';
const now = 1e12, no = () => false, L = {a: {r: 'fam', at: now}, b: {r: 'msg', at: now}};
assert.equal(linksJoined(L, [], [{username: 'max'}], no, now), null, 'nichts passiert → nichts schreiben');
let r = linksJoined(L, [], [{username: 'Ben', viaInvite: 'a'}, {username: 'max', viaInvite: 'zz'}], no, now);
assert.deepEqual(r.joins, [{u: 'ben', r: 'fam', at: now}]);
assert.deepEqual(Object.keys(r.links), ['b'], 'Link gilt einmal');
assert.equal(linksJoined(r.links, r.joins, [{username: 'Ben', viaInvite: 'a'}], no, now), null, 'zweiter Abgleich fragt nicht erneut');
assert.deepEqual(linksJoined(r.links, r.joins, [], no, now).joins, [], 'Kontakt weg → Nachfrage weg');
assert.equal(linksJoined(L, [], [{username: 'ben', viaInvite: 'b'}], () => true, now).joins[0].known, true);
assert.deepEqual(linksJoined(L, [], [{username: 'ben', viaInvite: 'a'}], no, now + 15 * 86400e3).joins, [], 'nach 14 Tagen vergessen');
const o = {o: 'Anna', at: now};
assert.ok(fromOwner('anna_zuhause', o, now) && fromOwner('anna_home2', o, now));
assert.ok(!fromOwner('hanna_zuhause', o, now) && !fromOwner('anna', o, now) && !fromOwner('anna_x_zuhause', o, now));
assert.ok(!fromOwner('anna_zuhause', o, now + 8 * 86400e3) && !fromOwner('anna_zuhause', null, now));
console.log('Familien-Link ok ✓');
