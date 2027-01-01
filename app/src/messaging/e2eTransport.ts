// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Verschlüsselungs-Schicht um die Server-Verbindung (Schritt 2: 0.18, Schritt 3 + Vertrauen: 0.19).
// Ausgehende Umschläge (p0:…) werden mit MLS verschlüsselt, ankommende entschlüsselt.
// Der Nachrichten-Motor (useMessenger) merkt davon fast nichts – er bekommt wie bisher "p0:…" zu sehen,
// zusätzlich e2e=true, wenn der Umschlag verschlüsselt ankam.
//
// Gruppen (0.19): Jede Gruppen-Nachricht wird für jedes Mitglied einzeln über die sichere Zweier-Verbindung
// (dieselbe wie im Einzelchat) verschlüsselt und in EINER Sendung an den Server gegeben ("payloads"),
// der jedem Mitglied nur seinen Teil zustellt. Vorteil: baut auf den erprobten Einzelchats auf, kein
// Durcheinander bei gleichzeitigen Mitglieder-Änderungen. Für Familien-/Freundesgruppen (bis 50) mehr als schnell genug.
// Im verschlüsselten Inhalt steht zusätzlich die Gruppen-Kennung ("g1:<gid>:") – so kann der Server eine
// Nachricht weder in eine andere Gruppe noch in den Einzelchat umleiten.

import type {Transport, Envelope} from './transport';
import {call} from '../state/serverApi';
import {makeSessions, DowngradeError, KeyChangedError, REKEY} from '../crypto/session';
import type {PeerState, Trust} from '../crypto/session';
import {findPackage, forgetPackage, loadStore, loadPeerState, savePeerState, ownGroupPackage} from '../crypto/mls';
import {safetyQrText} from '../crypto/safetyNumber';

export type E2ETransport = Transport & {
  hasSession(peer: string): Promise<boolean>;
  fingerprint(peer: string): Promise<{mine: Uint8Array; theirs: Uint8Array} | null>;
  forgetPeer(peer: string): Promise<void>;
  trust(peer: string): Promise<Trust>;
  setVerified(peer: string, on: boolean, expect?: Uint8Array): Promise<boolean>; // expect = genau dieser Schlüssel, sonst false
  sendNotice(to: string, id: string, payload: string): ReturnType<Transport['send']>; // fester Hinweis trotz Schlüsselwechsel
  ackChanged(peer: string): Promise<void>;
  checkCode(peer: string): Promise<string | null>; // Prüf-Code für den Prüf-Link (aus beiden Ausweis-Schlüsseln)
  groupE2E(gid: string): Promise<boolean>; // alle anderen Mitglieder verschlüsselt erreichbar?
};

export type E2EHooks = {
  // Der andere hat seine Schlüssel verloren (z.B. App neu installiert) → ungelesene Nachrichten neu schicken
  onRekey?(peer: string): void;
  // Schlüssel des anderen hat sich geändert → Warnung anzeigen
  onTrustChange?(peer: string): void;
  // Umschlag ließ sich wegen eines Fehlers (nicht: falscher Schlüssel) gar nicht verarbeiten, z.B. Speicher kaputt
  onOpenError?(e: unknown): void;
  // 0.140: false = bei Schlüsselwechsel ungeprüfter Kontakte nicht anhalten (Bots ohne Bildschirm: Zuhause-Add-on, Support –
  // die haben eigene Regeln bzw. niemanden, der „Hinweis ausblenden“ tippen könnte). Standard: anhalten.
  holdOnChange?: boolean;
};

const bind = (gid: string) => `g1:${gid}:`;
const GROUP_BOUND = 'g1:';
const lc = (s: string) => s.toLowerCase();

export function e2eTransport(inner: Transport, token: string, me: string, hooks: E2EHooks = {}): E2ETransport {
  const sessions = makeSessions({
    me,
    holdOnChange: hooks.holdOnChange,
    loadPeer: peer => loadPeerState<PeerState>(me, peer),
    savePeer: (peer, st) => savePeerState(me, peer, st),
    fetchKeyPackage: async peer => {
      const r = await call<{package: string}>(`/api/keypackages/${encodeURIComponent(peer)}`, {}, token);
      if (r.ok) {
        return r.data.package;
      }
      if (r.status === 404) {
        return null; // hat (noch) keine Schlüssel → alte App
      }
      throw new Error('Schlüssel-Paket nicht abrufbar: ' + r.error);
    },
    findOwnPackage: async ref => findPackage(await loadStore(me), ref),
    forgetOwnPackage: ref => forgetPackage(me, ref),
    newOwnPackage: () => ownGroupPackage(me),
    onTrustChange: peer => hooks.onTrustChange?.(peer),
  });

  // Gruppen-Mitglieder (aus der Übersicht, die useMessenger regelmäßig holt)
  const groups = new Map<string, string[]>();
  const overview: Transport['overview'] = async () => {
    const r = await inner.overview();
    if (r.ok && r.data.groups) {
      groups.clear();
      for (const g of r.data.groups) {
        groups.set(g.id, g.members);
      }
    }
    return r;
  };
  async function membersOf(gid: string): Promise<string[] | null> {
    if (!groups.has(gid)) {
      await overview();
    }
    const m = groups.get(gid);
    return m ? m.filter(x => lc(x) !== lc(me)) : null;
  }

  // Bremse (22.10.): höchstens eine Schlüssel-Anfrage pro Kontakt/Gruppe alle 20 s. Vorher schaukelten sich zwei
  // Handys auf (jede nicht lesbare Nachricht → Anfrage → Nachrichten neu → wieder nicht lesbar → …, 450 in 15 s).
  const lastRekey = new Map<string, number>();
  const rekeyDay = new Map<string, {since: number; n: number}>();
  const rekey = (peer: string, gid?: string) => {
    const k = lc(peer) + '|' + (gid ?? '');
    const now = Date.now();
    if (now - (lastRekey.get(k) ?? 0) < 20000) {
      return;
    }
    // 0.140 (Sicherheitsprüfung 03.12.): zusätzlich höchstens 20 pro Kontakt und Tag – kaputte Umschläge (z. B. vom Server
    // eingespielt) sollen nicht beliebig oft eine Neugründung erzwingen
    const day = rekeyDay.get(lc(peer));
    if (day && now - day.since < 86400000 && day.n >= 20) {
      return;
    }
    rekeyDay.set(lc(peer), day && now - day.since < 86400000 ? {since: day.since, n: day.n + 1} : {since: now, n: 1});
    lastRekey.set(k, now);
    const id = sessions.newEnvelopeId();
    (gid ? inner.sendGroup(gid, id, REKEY, false, [peer]) : inner.send(peer, id, REKEY)).catch(() => {});
  };

  const downgraded = {ok: false as const, status: 409, error: 'downgrade'};
  const held = {ok: false as const, status: 423, error: 'key_changed'}; // geprüfter Kontakt mit neuem Schlüssel (18.11.)

  async function checkCode(peer: string) {
    const f = await sessions.fingerprint(peer);
    if (!f) {
      return null;
    }
    return safetyQrText({name: me, key: f.mine}, {name: peer, key: f.theirs}).split(':').pop() as string;
  }

  async function sendOne(to: string, id: string, payload: string, push: Parameters<Transport['send']>[3], notice: boolean): ReturnType<Transport['send']> {
    if (!payload.startsWith('p0:')) {
      return inner.send(to, id, payload, push);
    }
    let sealed;
    try {
      sealed = await sessions.seal(to, payload, notice);
    } catch (e) {
      if (e instanceof DowngradeError) {
        return downgraded; // nie Klartext an jemanden, der schon verschlüsselt war
      }
      if (e instanceof KeyChangedError) {
        return held;
      }
      return {ok: false, error: 'offline'}; // später nochmal (z.B. Schlüssel-Paket nicht erreichbar)
    }
    for (const w of sealed.before) {
      const r = await inner.send(to, sessions.newEnvelopeId(), w, false);
      if (!r.ok) {
        await sessions.forget(to); // Willkommen nicht angekommen → Gruppe verwerfen, beim nächsten Mal neu
        return r;
      }
    }
    return inner.send(to, id, sealed.payload, push);
  }

  return {
    ...inner,
    overview,
    send: (to, id, payload, push) => sendOne(to, id, payload, push, false),
    sendNotice: (to, id, payload) => sendOne(to, id, payload, true, true),

    // Gruppe: für jedes Mitglied einzeln verschlüsseln, in einer Sendung abschicken
    async sendGroup(gid, id, payload, push, to) {
      if (!payload.startsWith('p0:')) {
        return inner.sendGroup(gid, id, payload, push, to);
      }
      const all = await membersOf(gid);
      if (!all) {
        return {ok: false, error: 'offline'};
      }
      const only = to ? new Set(to.map(lc)) : null;
      const targets = all.filter(m => !only || only.has(lc(m)));
      const welcomes: Record<string, string> = {};
      const msgs: Record<string, string> = {};
      let skipped = 0;
      for (const m of targets) {
        try {
          const s = await sessions.seal(m, bind(gid) + payload);
          if (s.before.length) {
            welcomes[m] = s.before[0]; // höchstens eine Willkommen-Nachricht pro Mitglied
          }
          if (!s.e2e) {
            skipped++; // seit 0.32 streng: alte App ohne Schlüssel bekommt nichts (nie Klartext, auch nicht in Gruppen)
            continue;
          }
          msgs[m] = s.payload;
        } catch (e) {
          if (e instanceof DowngradeError || e instanceof KeyChangedError) {
            skipped++; // dieses Mitglied bekommt die Nachricht nicht (kein Klartext bzw. neuer Schlüssel noch nicht bestätigt)
            continue;
          }
          return {ok: false, error: 'offline'};
        }
      }
      if (Object.keys(welcomes).length) {
        const r = await inner.sendGroupPayloads(gid, sessions.newEnvelopeId(), welcomes, false);
        if (!r.ok) {
          for (const m of Object.keys(welcomes)) {
            await sessions.forget(m);
          }
          return r;
        }
      }
      if (!Object.keys(msgs).length) {
        return skipped ? downgraded : {ok: true, data: {ok: true}};
      }
      return inner.sendGroupPayloads(gid, id, msgs, push);
    },

    async poll(rev, wait) {
      const r = await inner.poll(rev, wait);
      if (!r.ok) {
        return r;
      }
      if (!Array.isArray(r.data?.messages)) {
        // 02.12.: Antwort mittendrin abgebrochen (Leitung weg, Handy/Rechner kurz angehalten) → call() liefert „ok“ mit leerem
        // Inhalt. Wie ein Verbindungsfehler behandeln – vorher stürzte das Zuhause-Add-on hier ab.
        return {ok: false, error: 'offline', detail: 'unvollständige Antwort'};
      }
      const messages: Envelope[] = [];
      for (const env of r.data.messages) {
        // Seit 0.32 auch in Gruppen streng (User 13.10.): Klartext wird nie mehr angenommen.
        // 31.10. (Nutzerin, Huawei: kam gar nichts mehr an): warf open() (z.B. Lesefehler im Schlüssel-Speicher), riss das
        // die ganze Abholung ab – bei jedem Start wieder an derselben Nachricht. Jetzt: melden, Schlüssel neu anfordern,
        // Umschlag quittieren (der Absender schickt nach dem Rekey mit gleicher Kennung neu), weiter mit dem nächsten.
        let o: Awaited<ReturnType<typeof sessions.open>>;
        try {
          o = await sessions.open(env.from, env.id, env.payload, () => rekey(env.from, env.group), false);
        } catch (e) {
          hooks.onOpenError?.(e);
          rekey(env.from, env.group);
          o = {kind: 'failed'};
        }
        if (env.payload === REKEY) {
          hooks.onRekey?.(env.from);
        }
        let payload: string | null = null;
        if (o.kind === 'plain') {
          if (!o.e2e) {
            // Klartext: in Gruppen nie (0.32), seit 0.131 auch im Einzelchat nie mehr (Sicherheitsprüfung 16.11.: ein
            // manipulierter Server hätte sonst Lösch-Befehle unterschieben können; alle Apps ab 0.18 verschlüsseln)
            payload = null;
          } else if (env.group) {
            const b = bind(env.group);
            payload = o.payload.startsWith(b) ? o.payload.slice(b.length) : null; // falsche Gruppe → weg
          } else {
            payload = o.payload.startsWith(GROUP_BOUND) ? null : o.payload; // Gruppen-Nachricht im Einzelchat → weg
          }
        }
        // null = verarbeitet (Willkommen, Steuerung, verworfen); wird quittiert, aber nicht angezeigt
        messages.push(payload === null ? {...env, payload: 'x0:'} : {...env, payload, e2e: o.kind === 'plain' && o.e2e});
      }
      return {ok: true, data: {...r.data, messages}};
    },

    hasSession: peer => sessions.hasSession(peer),
    fingerprint: peer => sessions.fingerprint(peer),
    forgetPeer: peer => sessions.forget(peer),
    trust: peer => sessions.trust(peer),
    setVerified: (peer, on, expect) => sessions.setVerified(peer, on, expect),
    ackChanged: peer => sessions.ackChanged(peer),
    checkCode,
    async groupE2E(gid) {
      const m = await membersOf(gid);
      if (!m || !m.length) {
        return false;
      }
      for (const x of m) {
        if (!(await sessions.trust(x)).e2e) {
          return false;
        }
      }
      return true;
    },
  };
}
