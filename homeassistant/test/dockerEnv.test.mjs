// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// node --import ../cipher/test/ts-resolve.mjs test/dockerEnv.test.mjs
import assert from 'node:assert/strict';
import {dockerEnv, wsUrl} from '../src/dockerEnv.ts';
assert.equal(wsUrl('http://192.168.1.10:8123'), 'ws://192.168.1.10:8123/api/websocket');
assert.equal(wsUrl('192.168.1.10:8123/'), 'ws://192.168.1.10:8123/api/websocket');
assert.equal(wsUrl('https://ha.example.de/'), 'wss://ha.example.de/api/websocket');
assert.equal(wsUrl('http://nas/ha/api/'), 'ws://nas/ha/api/websocket');
assert.equal(wsUrl('ftp://x'), null);
assert.equal(wsUrl(''), null);
const T = 'x'.repeat(180);
assert.equal(dockerEnv({SUPERVISOR_TOKEN: 'a', THX_DOCKER: '1', HA_URL: 'http://x'}), null, 'im Add-on ohne Wirkung');
assert.equal(dockerEnv({HA_URL: 'http://x', HA_TOKEN: T}), null, 'nur im eigenen Container');
assert.match(dockerEnv({THX_DOCKER: '1', HA_TOKEN: T}).error, /HA_URL/);
assert.match(dockerEnv({THX_DOCKER: '1', HA_URL: 'http://x:8123', HA_TOKEN: ''}).error, /HA_TOKEN/);
assert.match(dockerEnv({THX_DOCKER: '1', HA_URL: 'http://x:8123', HA_TOKEN: 'pbpaste | ssh irgendwas umask 077'}).error, /kein Zugangsschlüssel/);
const ok = dockerEnv({THX_DOCKER: '1', HA_URL: '"http://x:8123"', HA_TOKEN: `'Bearer ${T}'`, ALARM_SOUND: 'false', RADIO_IGNORE: 'Radio Büro, 1.2.3.4'});
assert.deepEqual(ok, {url: 'ws://x:8123/api/websocket', token: T, opts: {alarm_sound: false, radio_ignore: ['Radio Büro', '1.2.3.4']}});
console.log('Docker-Einstellungen ok ✓');
