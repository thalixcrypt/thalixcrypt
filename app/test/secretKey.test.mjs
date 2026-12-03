// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Schlüssel des Geheimen Bereichs: node --import ./test/ts-resolve.mjs test/secretKey.test.mjs
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
Object.defineProperty(globalThis, 'crypto', {value: webcrypto, configurable: true});
const s = await import('../src/crypto/secretKey.ts');

const t0 = Date.now();
const {rec, master} = await s.createSecret('1397', 'pin4');
const ms = Date.now() - t0;
assert.equal(rec.kind, 'pin4');
assert.ok(!JSON.stringify(rec).includes('1397'), 'PIN steht nirgends');
assert.deepEqual([...(await s.openSecret(rec, '1397'))], [...master], 'richtige PIN öffnet');
assert.equal(await s.openSecret(rec, '1398'), null, 'falsche PIN öffnet nicht');
assert.equal(await s.openSecret({...rec, dev: Buffer.alloc(32, 7).toString('base64')}, '1397'), null, 'ohne Geräte-Geheimnis geht nichts');
assert.ok(s.masterFits(rec, master));
assert.ok(!s.masterFits(rec, new Uint8Array(32)));

// Einwerfen bei geschlossenem Bereich
const drop = s.sealTo(rec.pub, {t: 'msg', text: 'geheim hallo'});
assert.ok(!drop.includes('geheim'), 'nichts lesbar');
assert.deepEqual(s.openDrop(master, drop), {t: 'msg', text: 'geheim hallo'});
assert.equal(s.openDrop(new Uint8Array(32).fill(1), drop), null, 'anderer Schlüssel geht nicht');
assert.notEqual(s.sealTo(rec.pub, 1), s.sealTo(rec.pub, 1), 'jedes Mal anders');

// Art ändern: gleiches Geheimnis, neue Verpackung
const rec2 = await s.rewrapSecret(rec, master, 'Bello2026!', 'pw');
assert.equal(rec2.kind, 'pw');
assert.equal(rec2.pub, rec.pub, 'Einwurf-Schlüssel bleibt');
assert.equal(rec2.dev, rec.dev, 'Geräte-Geheimnis bleibt');
assert.deepEqual([...(await s.openSecret(rec2, 'Bello2026!'))], [...master]);
assert.equal(await s.openSecret(rec2, '1397'), null, 'alte PIN geht nicht mehr');
assert.deepEqual([...s.storeKey(master)], [...s.storeKey(await s.openSecret(rec2, 'Bello2026!'))], 'Ablage-Schlüssel gleich → Daten bleiben lesbar');

assert.ok(s.validSecret('pin4', '0000') && !s.validSecret('pin4', '00000') && !s.validSecret('pin4', '12a4'));
assert.ok(s.validSecret('pin6', '123456') && !s.validSecret('pin6', '1234'));
assert.ok(s.validSecret('pw', 'abcdefgh') && !s.validSecret('pw', 'abc'));
console.log(`Geheimer-Bereich-Schlüssel ok ✓ (${s.SECRET_ITER} Runden: ${ms} ms auf dem Mac)`);
