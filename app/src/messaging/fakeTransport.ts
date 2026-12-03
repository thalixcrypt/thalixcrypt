// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import * as Keychain from 'react-native-keychain';
import type {Transport, Contact, IncomingRequest, OutgoingRequest, Envelope, Inbox} from './transport';
import {open, seal} from './envelope';
import type {Result} from '../state/serverApi';

// =====================================================================================
//  NUR FÜR DEN SIMULATOR (Entwickler-Version)  –  wird in der Handy-Version nie benutzt.
//  Spielt den Server und ein paar Test-Partner ("Bots") nach, solange auf dem Mac noch der
//  alte Server (0.2) läuft. So lässt sich alles schon ausprobieren:
//   - "Mira_Test" schickt dir beim ersten Start eine Kontaktanfrage
//   - Anfrage an einen beliebigen Namen → nach 3 s angenommen, der Bot schreibt dir
//     (Namen, die mit "nein" anfangen, lehnen ab · "gibtsnicht" gibt es nicht)
//   - Jede Nachricht wird gelesen (✓✓) und beantwortet
//   - Einladungslink teilen → nach 8 s tritt "Freund_Test" über deinen Link bei
// =====================================================================================

type FakeState = {
  seeded: boolean;
  contacts: Record<string, Contact>;
  incoming: IncomingRequest[];
  outgoing: OutgoingRequest[];
  queue: Envelope[];
  rev: number;
  invites: Record<string, string>; // token -> id
  friendNo: number;
};

const STORE = 'cipher.devfake';
const rid = (n = 16) => {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  let s = '';
  for (let i = 0; i < n; i++) {
    s += abc[Math.floor(Math.random() * abc.length)];
  }
  return s;
};
const ok = <T,>(data: T): Result<T> => ({ok: true, data});
const fail = (error: string, status: number): Result<never> => ({ok: false, error, status});
const today = () => new Date().toISOString().slice(0, 10);

const REPLIES = [
  'Angekommen 👍',
  'Klingt gut!',
  'Haha, ja 😄',
  'Okay, machen wir so.',
  'Bin gerade unterwegs, melde mich später.',
  'Super, danke dir!',
];

export async function fakeTransport(me: string): Promise<Transport> {
  let st: FakeState = {seeded: false, contacts: {}, incoming: [], outgoing: [], queue: [], rev: 1, invites: {}, friendNo: 1};
  try {
    const r = await Keychain.getGenericPassword({service: STORE});
    if (r) {
      st = {...st, ...JSON.parse(r.password)};
    }
  } catch {
    // neu anfangen
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      Keychain.setGenericPassword('cipher', JSON.stringify(st), {
        service: STORE,
        storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
      }).catch(() => {});
    }, 300);
  };

  let waiters: Array<() => void> = [];
  const wake = () => {
    const w = waiters;
    waiters = [];
    w.forEach(fn => fn());
  };
  const changed = () => {
    st.rev += 1;
    save();
    wake();
  };
  const botSays = (from: string, text: string, delay: number) =>
    setTimeout(() => {
      if (!st.contacts[from.toLowerCase()]) {
        return;
      }
      st.queue.push({id: rid(), from, payload: seal({t: 'msg', text, ts: Date.now()}), sent: Date.now()});
      save();
      wake();
    }, delay);
  const connect = (name: string, viaInvite?: string) => {
    st.contacts[name.toLowerCase()] = {username: name, since: today(), viaInvite};
    st.incoming = st.incoming.filter(r => r.from.toLowerCase() !== name.toLowerCase());
    st.outgoing = st.outgoing.filter(r => r.to.toLowerCase() !== name.toLowerCase());
    changed();
    botSays(name, `Hi ${me}! Ich bin ein Test-Bot 🤖 Schreib mir was – ich antworte.`, 1500);
  };

  if (!st.seeded) {
    st.seeded = true;
    setTimeout(() => {
      st.incoming.push({id: rid(), from: 'Mira_Test', created: Date.now()});
      changed();
    }, 4000);
  }

  const t: Transport = {
    kind: 'fake',
    overview: async () =>
      ok({incoming: st.incoming, outgoing: st.outgoing, contacts: Object.values(st.contacts), rev: st.rev}),

    sendRequest: async to => {
      const name = to.trim();
      const key = name.toLowerCase();
      if (key === me.toLowerCase()) {
        return fail('self', 400);
      }
      if (!/^[A-Za-z0-9_.]{3,20}$/.test(name) || key === 'gibtsnicht') {
        return fail('user_not_found', 404);
      }
      if (st.contacts[key]) {
        return fail('already_contacts', 409);
      }
      const existing = st.outgoing.find(r => r.to.toLowerCase() === key);
      if (existing) {
        return ok({status: 'pending' as const, id: existing.id, username: existing.to});
      }
      const id = rid();
      st.outgoing.push({id, to: name, created: Date.now()});
      changed();
      setTimeout(() => {
        if (!st.outgoing.some(r => r.id === id)) {
          return; // zurückgezogen
        }
        if (key.startsWith('nein')) {
          st.outgoing = st.outgoing.filter(r => r.id !== id);
          changed();
        } else {
          connect(name);
        }
      }, 3000);
      return ok({status: 'pending' as const, id, username: name});
    },

    acceptRequest: async id => {
      const r = st.incoming.find(x => x.id === id);
      if (!r) {
        return fail('request_not_found', 404);
      }
      connect(r.from);
      return ok({status: 'connected' as const, username: r.from});
    },

    declineRequest: async id => {
      st.incoming = st.incoming.filter(x => x.id !== id);
      st.outgoing = st.outgoing.filter(x => x.id !== id);
      changed();
      return ok({ok: true});
    },

    deleteContact: async name => {
      delete st.contacts[name.toLowerCase()];
      st.queue = st.queue.filter(m => m.from.toLowerCase() !== name.toLowerCase());
      changed();
      return ok({ok: true});
    },

    createInvite: async () => {
      const token = rid(22);
      const id = rid();
      st.invites[token] = id;
      save();
      // so tun, als hätte ein Freund den Link geöffnet
      setTimeout(() => {
        if (!st.invites[token]) {
          return;
        }
        delete st.invites[token];
        connect(`Freund_Test${st.friendNo++}`, id);
      }, 8000);
      return ok({token, id, expires: Date.now() + 7 * 86400000});
    },

    inviteInfo: async token => {
      if (st.invites[token]) {
        return ok({from: me, own: true, alreadyContacts: false});
      }
      return ok({from: 'Einlader_Test', own: false, alreadyContacts: !!st.contacts.einlader_test});
    },

    acceptInvite: async token => {
      if (st.invites[token]) {
        return fail('own_invite', 400);
      }
      if (!st.contacts.einlader_test) {
        connect('Einlader_Test');
      }
      return ok({status: 'connected' as const, username: 'Einlader_Test'});
    },

    send: async (to, id, payload) => {
      const partner = st.contacts[to.toLowerCase()];
      if (!partner) {
        return fail('not_contacts', 403);
      }
      const c = open(payload);
      if (c && c.t === 'msg') {
        setTimeout(() => {
          if (!st.contacts[to.toLowerCase()]) {
            return;
          }
          st.queue.push({id: rid(), from: partner.username, payload: seal({t: 'read', ids: [id]}), sent: Date.now()});
          save();
          wake();
        }, 1500);
        const reply =
          c.text.trim().endsWith('?') ? 'Gute Frage 🤔 – ich bin nur ein Test-Bot.' : REPLIES[Math.floor(Math.random() * REPLIES.length)];
        botSays(partner.username, reply, 3500);
      }
      return ok({ok: true});
    },

    // Gruppen gibt es nur mit dem echten Server (ab 0.5.0)
    createGroup: async () => fail('not_supported', 400),
    addGroupMember: async () => fail('not_supported', 400),
    removeGroupMember: async () => fail('not_supported', 400),
    makeGroupAdmin: async () => fail('not_supported', 400),
    deleteGroup: async () => fail('not_supported', 400),
    sendGroup: async () => fail('not_supported', 400),
    sendGroupPayloads: async () => fail('not_supported', 400),

    poll: (rev, wait) =>
      new Promise<Result<Inbox>>(resolve => {
        const answer = () => resolve(ok({messages: st.queue.slice(0, 200), rev: st.rev}));
        if (st.queue.length || (rev !== null && rev !== st.rev) || wait <= 0) {
          return answer();
        }
        const timer = setTimeout(() => {
          waiters = waiters.filter(w => w !== done);
          answer();
        }, wait * 1000);
        const done = () => {
          clearTimeout(timer);
          answer();
        };
        waiters.push(done);
      }),

    ack: async ids => {
      st.queue = st.queue.filter(m => !ids.includes(m.id));
      save();
      return ok({ok: true});
    },
  };
  return t;
}

// Testdaten löschen (beim Abmelden / Kill-Switch)
export async function resetFake() {
  try {
    await Keychain.resetGenericPassword({service: STORE});
  } catch {
    // egal
  }
}
