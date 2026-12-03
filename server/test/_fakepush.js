// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
'use strict';
// Nur für Selbsttests: ersetzt Google/Apple durch eine Attrappe, die jeden Weckruf in FAKE_PUSH_LOG schreibt.
const fs = require('node:fs');
const path = require('node:path');
const log = process.env.FAKE_PUSH_LOG;
const note = x => fs.appendFileSync(log, JSON.stringify(x) + '\n');
require.cache[path.join(__dirname, '..', 'push.js')] = {
  id: 'push', loaded: true,
  exports: {
    enabled: () => true,
    sendOne: async (t, kind, text, lang, badge, quiet) => (note({op: 'one', t, kind, text, lang, badge, quiet}), t === 'gone-token-xxxxxxxxxxxxxxx' ? 'gone' : 'ok'),
    sendCallRing: async t => (note({op: 'ring', t}), 'ok'),
  },
};
require.cache[path.join(__dirname, '..', 'voip.js')] = {
  id: 'voip', loaded: true,
  exports: {enabled: () => true, sendVoip: async t => (note({op: 'voip', t}), 'ok')},
};
