// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Tresor-Schlüssel: node --import ./test/ts-resolve.mjs test/vaultKey.test.mjs
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true});
const v = await import('../src/notes/vaultKey.ts');
const t0 = Date.now();
const key = v.newVaultKey();
const w = await v.wrapKey(key, 'Mein Hund heißt Bello 2026!');
const ms = Date.now() - t0;
assert.deepEqual([...(await v.unwrapKey(w, 'Mein Hund heißt Bello 2026!'))], [...key], 'richtiges Passwort öffnet');
assert.equal(await v.unwrapKey(w, 'falsches passwort'), null, 'falsches Passwort öffnet nicht');
const p = {id: 'abcdefgh12', title: 'Bank', user: 'max', password: 'geheim', url: '', note: '', updated: 5};
const s = v.sealPw(key, p);
assert.ok(!s.s.includes('geheim') && !JSON.stringify(s).includes('Bank'), 'nichts lesbar');
assert.deepEqual(v.openPw(key, s), p, 'Eintrag kommt zurück');
assert.equal(v.openPw(v.newVaultKey(), s), null, 'anderer Schlüssel geht nicht');
assert.equal(v.openPw(key, {...s, id: 'zzzzzzzz12'}), null, 'Kennung vertauscht → abgelehnt');
const w2 = await v.wrapKey(key, 'ganz neues Passwort 9');
assert.deepEqual([...(await v.unwrapKey(w2, 'ganz neues Passwort 9'))], [...key], 'Passwort ändern: gleicher Schlüssel');
assert.equal(v.passwordStrength('kurz'), 1);
assert.ok(v.passwordStrength('Mein Hund heißt Bello 2026!') === 4);
console.log(`Tresor-Schlüssel ok ✓ (Verpacken mit ${v.VAULT_ITER} Runden: ${ms} ms auf dem Mac)`);
