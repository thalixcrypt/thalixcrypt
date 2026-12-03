// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ./test/ts-resolve.mjs test/noteOrder.test.mjs — Anheften + Reihenfolge der Notizen (0.95)
import assert from 'node:assert/strict';
const {orderNotes} = await import('../src/notes/model.ts');
const n = (id, updated) => ({id, updated});
const notes = [n('a', 1), n('b', 5), n('c', 3), n('d', 9)];
const ids = r => [r.pinned.map(x => x.id), r.rest.map(x => x.id)];
assert.deepEqual(ids(orderNotes(notes)), [[], ['d', 'b', 'c', 'a']], 'ohne Reihenfolge: zuletzt geändert zuerst');
assert.deepEqual(ids(orderNotes(notes, ['c'])), [['c'], ['d', 'b', 'a']], 'angeheftet oben');
assert.deepEqual(ids(orderNotes(notes, [], ['a', 'c', 'b'])), [[], ['d', 'a', 'c', 'b']], 'feste Reihenfolge, neue (d) oben');
assert.deepEqual(ids(orderNotes(notes, ['b', 'zz'], ['a', 'c', 'b', 'd'])), [['b'], ['a', 'c', 'd']], 'gelöschte Kennungen stören nicht');
console.log('noteOrder: 4/4 ok');
