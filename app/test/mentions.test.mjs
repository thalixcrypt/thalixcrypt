// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// @-Erwähnen (04.11.): node --import ./test/ts-resolve.mjs test/mentions.test.mjs
import assert from 'node:assert/strict';
import {splitMentions, toWire, toDisplay, mentionQuery, filterMembers} from '../src/lib/mentions.ts';

const ms = [{user: 'Probe_Partner', nick: 'Lena'}, {user: 'Probe_Dritte', nick: 'Max Mustermann'}, {user: 'ben', nick: 'ben'}, {user: 'max.k', nick: 'Max'}];
const isM = u => ms.some(m => m.user.toLowerCase() === u.toLowerCase());

assert.equal(toWire('Kannst du @Lena?', ms), 'Kannst du @Probe_Partner?');
assert.equal(toWire('@Max Mustermann und @Max.', ms), '@Probe_Dritte und @max.k.');
assert.equal(toWire('@Lenas Auto', ms), '@Lenas Auto'); // kein halbes Wort
assert.equal(toWire('hallo @ben', ms), 'hallo @ben');

assert.deepEqual(splitMentions('Hi @probe_partner.', isM), [{t: 'Hi '}, {t: '@probe_partner', user: 'probe_partner'}, {t: '.'}]);
assert.deepEqual(splitMentions('mail@fremd.de @unbekannt', isM), [{t: 'mail@fremd.de @unbekannt'}]);
assert.deepEqual(splitMentions('@max.k!', isM), [{t: '@max.k', user: 'max.k'}, {t: '!'}]);

assert.equal(toDisplay('Kannst du @Probe_Partner?', ms), 'Kannst du @Lena?');
assert.equal(toWire(toDisplay('@Probe_Dritte @max.k', ms), ms), '@Probe_Dritte @max.k');

assert.deepEqual(mentionQuery('Kannst du @', 11), {start: 10, q: ''});
assert.deepEqual(mentionQuery('Kannst du @Le', 13), {start: 10, q: 'Le'});
assert.equal(mentionQuery('mail@x', 6), null);
assert.equal(mentionQuery('@Lena ist', 9), null);
assert.deepEqual(filterMembers(ms, 'ma').map(m => m.user), ['Probe_Dritte', 'max.k']);
assert.deepEqual(filterMembers(ms, 'part').map(m => m.user), ['Probe_Partner']);
console.log('mentions ok');
