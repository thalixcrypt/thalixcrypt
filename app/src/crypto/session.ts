// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Ende-zu-Ende-Verschlüsselung für Einzelchats (Schritt 2, 0.18).
//
// Jeder Kontakt = eine kleine MLS-Gruppe aus 2 Personen (Verfahren X-Wing, siehe mls.ts).
//  - Wer zuerst schreibt, holt beim Server ein Schlüssel-Paket des anderen, gründet die Gruppe und schickt
//    eine "Willkommen"-Nachricht (w1:). Danach gehen alle Inhalte verschlüsselt (m1:).
//  - Schreiben beide gleichzeitig zum ersten Mal, entstehen zwei Gruppen. Das ist kein Problem: Wir können
//    in allen Gruppen lesen; geschrieben wird immer in derselben (Gründer mit dem "kleineren" Namen gewinnt).
//  - Kann eine Nachricht nicht entschlüsselt werden (z.B. App neu installiert → Schlüssel weg), schicken wir
//    "k1:rekey": der andere vergisst die alten Gruppen und gründet beim nächsten Senden eine neue.
//  - Hat der andere noch eine alte App ohne Schlüssel-Pakete, geht die Nachricht (Testphase) unverschlüsselt.
//    ABER (0.19, Schutz vor "Herunterstufen"): War ein Kontakt schon einmal verschlüsselt, wird mit ihm nie wieder
//    Klartext geschickt oder angenommen – sonst könnte ein manipulierter Server einfach "der hat keine Schlüssel" sagen.
//  - Vertrauen (0.19): Jedes Handy hat einen festen Ausweis-Schlüssel (mls.ts). Den Schlüssel des Gegenübers merken
//    wir uns beim ersten Kontakt ("pin"). Taucht später ein anderer auf (neues Handy – oder ein Angreifer), wird
//    "changed" gesetzt (orangefarbene Warnung) und eine frühere Verifizierung aufgehoben.
//
// Wichtig: Der neue Zustand wird IMMER gespeichert, bevor eine verschlüsselte Nachricht das Handy verlässt
// (sonst könnte derselbe Schlüssel zweimal benutzt werden).
// Diese Datei kennt weder Server noch Tresor direkt – beides wird übergeben (deps). So ist sie am Mac testbar:
// node test/session.test.mjs

import * as mls from 'ts-mls';
import {makeKeyPackageRef} from 'ts-mls/keyPackage.js';
import {defaultClientConfig} from 'ts-mls/clientConfig.js';
import {getGroupMembers} from 'ts-mls/clientState.js';
import {suite} from './suite';
import {fromB64, toB64, toHex} from './b64';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

export type GroupRec = {state: string; creator: string; created: number};
export type PeerState = {
  groups: Record<string, GroupRec>;
  seen: string[];
  pin?: string; // Ausweis-Schlüssel des Gegenübers (hex), beim ersten Kontakt gemerkt
  verified?: string; // dieser Schlüssel wurde geprüft (Prüf-Link / Sicherheitsnummer)
  changed?: boolean; // Schlüssel hat sich geändert → Warnung, bis neu geprüft oder bestätigt
  e2e?: boolean; // war schon verschlüsselt → nie wieder Klartext
  past?: string[]; // Kennungen früherer Gruppen – nie wieder beitreten (alte Willkommen einspielen, 18.11.)
  held?: boolean; // war grün geprüft, dann neuer Schlüssel → nichts senden, bis bestätigt (Sicherheitsprüfung 18.11.)
};
export type Trust = {e2e: boolean; verified: boolean; changed: boolean; held?: boolean};

export type OwnPackage = {
  publicPackage: mls.KeyPackage;
  privatePackage: mls.PrivateKeyPackage;
  lastResort: boolean;
};

export type SessionDeps = {
  me: string;
  loadPeer(peer: string): Promise<PeerState | null>;
  savePeer(peer: string, st: PeerState): Promise<void>;
  fetchKeyPackage(peer: string): Promise<string | null>; // Base64 oder null (hat keine)
  findOwnPackage(refHex: string): Promise<OwnPackage | null>;
  forgetOwnPackage(refHex: string): Promise<void>;
  // eigenes Paket (mit dem festen Ausweis-Schlüssel) zum Gründen einer Gruppe
  newOwnPackage(): Promise<{publicPackage: mls.KeyPackage; privatePackage: mls.PrivateKeyPackage}>;
  onTrustChange?(peer: string): void; // Schlüssel des Gegenübers hat sich geändert
  holdOnChange?: boolean; // false: nur geprüfte Kontakte anhalten (Bots ohne Bildschirm), Standard: jeden Wechsel anhalten
};

export type Opened =
  | {kind: 'plain'; payload: string; e2e: boolean} // Inhalt (wie bisher "p0:…")
  | {kind: 'handled'} // Willkommen/Steuerung verarbeitet – nichts anzuzeigen
  | {kind: 'failed'}; // konnte nicht entschlüsselt werden (Rekey wurde angestoßen)

export type Sealed = {before: string[]; payload: string; e2e: boolean};

// Kontakt hat einen neuen Schlüssel → erst senden, wenn der Nutzer ihn bestätigt (bis 0.139 nur bei geprüften Kontakten). Sonst könnte
// jemand mit Server-Zugang einen eigenen Schlüssel unterschieben und die Nachrichten landen bei ihm, bevor man die Warnung sieht.
export class KeyChangedError extends Error {
  constructor() {
    super('Schlüssel des Kontakts hat sich geändert');
    this.name = 'KeyChangedError';
  }
}

// Willkommen für eine Verbindung, die es schon gibt bzw. gab → wiedereingespielt, still verwerfen (0.140)
class OldWelcomeError extends Error {
  constructor() {
    super('altes Willkommen');
    this.name = 'OldWelcomeError';
  }
}

// Gegenüber war schon verschlüsselt, hat jetzt aber angeblich keine Schlüssel → nicht im Klartext senden
export class DowngradeError extends Error {
  constructor() {
    super('Gegenüber war verschlüsselt, Server liefert keine Schlüssel');
    this.name = 'DowngradeError';
  }
}

const key = (n: string) => n.trim().toLowerCase();
const SEEN_MAX = 300;
const randomBytes = (n: number) =>
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(new Uint8Array(n));
const rid = () => toHex(randomBytes(16));

export const WELCOME = 'w1:';
export const MESSAGE = 'm1:';
export const REKEY = 'k1:rekey';

export function makeSessions(deps: SessionDeps) {
  const locks = new Map<string, Promise<unknown>>();
  // pro Kontakt immer nur eine Aktion gleichzeitig (Zustand darf sich nicht überholen)
  function withLock<T>(peer: string, fn: () => Promise<T>): Promise<T> {
    const k = key(peer);
    const prev = locks.get(k) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    locks.set(
      k,
      run.catch(() => {}),
    );
    return run;
  }

  const load = async (peer: string): Promise<PeerState> => (await deps.loadPeer(key(peer))) ?? {groups: {}, seen: []};
  const save = (peer: string, st: PeerState) => deps.savePeer(key(peer), st);
  // Gruppen vergessen, Vertrauen (pin/verified/changed/e2e) behalten. Die Liste gesehener Umschläge bleibt (Sicherheitsprüfung
  // 18.11.: sonst ließen sich nach einem „Schlüssel neu“ alte Umschläge noch einmal einspielen)
  const reset = (st: PeerState): PeerState => ({...st, groups: {}});

  // Schlüssel des Gegenübers prüfen (beim Gründen/Beitreten einer Gruppe). true = hat sich geändert.
  // Gruppen mit dem alten Schlüssel werden verworfen – so passt die Sicherheitsnummer immer zum gemerkten Schlüssel.
  function notePeerKey(st: PeerState, k: Uint8Array): boolean {
    const hex = toHex(k);
    if (!st.pin) {
      st.pin = hex;
      return false;
    }
    if (st.pin === hex) {
      return false;
    }
    // 0.140 (Sicherheitsprüfung 03.12.): bei JEDEM Schlüsselwechsel erst anhalten (vorher nur bei geprüften Kontakten). Sonst konnte ein
    // manipulierter Server mit einer gefälschten „Schlüssel neu“-Bitte seinen eigenen Schlüssel unterschieben – und die App schickte
    // sofort alles (samt Nachsenden der letzten 3 Tage) an ihn. Weiter erst nach „Hinweis ausblenden“ bzw. Prüfen (ackChanged/setVerified).
    if (deps.holdOnChange !== false || (st.verified && st.verified === st.pin)) {
      st.held = true;
    }
    st.pin = hex;
    st.changed = true;
    st.verified = undefined;
    st.groups = {};
    return true;
  }

  async function decodeState(rec: GroupRec): Promise<mls.ClientState> {
    const r = mls.decodeGroupState(fromB64(rec.state), 0);
    if (!r) {
      throw new Error('Gruppenzustand kaputt');
    }
    return {...r[0], clientConfig: defaultClientConfig} as mls.ClientState;
  }
  const encodeState = (s: mls.ClientState) => toB64(mls.encodeGroupState(s));

  // Schreib-Gruppe: Gründer mit kleinstem Namen, bei Gleichstand kleinste Gruppen-Kennung
  function preferred(st: PeerState): string | null {
    const ids = Object.keys(st.groups);
    if (!ids.length) {
      return null;
    }
    return ids.sort((a, b) => {
      const ca = st.groups[a].creator;
      const cb = st.groups[b].creator;
      return ca === cb ? (a < b ? -1 : 1) : ca < cb ? -1 : 1;
    })[0];
  }

  // Nur Mitglieder "ich" und "peer" erlaubt (Name steckt im Schlüssel-Paket, vom Server nicht fälschbar
  // ohne dass es spätestens bei der Sicherheitsnummer auffällt)
  function checkMembers(state: mls.ClientState, peer: string) {
    const names = getGroupMembers(state)
      .map(l => new TextDecoder().decode((l.credential as {identity: Uint8Array}).identity));
    const want = [key(deps.me), key(peer)].sort().join(',');
    if (names.map(key).sort().join(',') !== want) {
      throw new Error('fremde Mitglieder in der Gruppe');
    }
  }

  async function createWith(peer: string, st: PeerState, notice = false): Promise<string | null> {
    const kpB64 = await deps.fetchKeyPackage(peer);
    if (!kpB64) {
      return null;
    }
    const cs = await suite();
    const msg = mls.decodeMlsMessage(fromB64(kpB64), 0)?.[0];
    if (!msg || msg.wireformat !== 'mls_key_package') {
      throw new Error('Schlüssel-Paket ungültig');
    }
    const theirs = msg.keyPackage;
    const ident = new TextDecoder().decode((theirs.leafNode.credential as {identity: Uint8Array}).identity);
    if (key(ident) !== key(peer)) {
      throw new Error('Schlüssel-Paket gehört jemand anderem');
    }
    const changed = notePeerKey(st, theirs.leafNode.signaturePublicKey);
    if (st.held && !notice) {
      await save(peer, st); // Warnung merken, aber mit dem neuen Schlüssel noch nichts anfangen
      if (changed) {
        deps.onTrustChange?.(key(peer));
      }
      throw new KeyChangedError();
    }
    const mine = await deps.newOwnPackage();
    const gid = randomBytes(16);
    let state = await mls.createGroup(gid, mine.publicPackage, mine.privatePackage, [], cs);
    const commit = await mls.createCommit(
      {state, cipherSuite: cs},
      {extraProposals: [{proposalType: 'add', add: {keyPackage: theirs}}], ratchetTreeExtension: true},
    );
    state = commit.newState;
    checkMembers(state, peer);
    const gidHex = toHex(gid);
    st.groups[gidHex] = {state: encodeState(state), creator: key(deps.me), created: Date.now()};
    st.past = [...(st.past ?? []), gidHex].slice(-200);
    await save(peer, st);
    if (changed) {
      deps.onTrustChange?.(key(peer));
    }
    return WELCOME + toB64(mls.encodeMlsMessage({welcome: commit.welcome!, wireformat: 'mls_welcome', version: 'mls10'}));
  }

  // Klartext-Umschlag (p0:…) verschlüsseln. before = vorher zu sendende Umschläge (Willkommen).
  // e2e=false heißt: der andere hat (noch) keine Schlüssel → Testphase, unverschlüsselt.
  // notice = fester Hinweis ohne Vertrauliches („dein Schlüssel hat sich geändert“, Zuhause-Add-on) – darf trotz Sperre raus.
  function seal(peer: string, plain: string, notice = false): Promise<Sealed> {
    return withLock(peer, async () => {
      const st = await load(peer);
      if (st.held && !notice) {
        throw new KeyChangedError();
      }
      const before: string[] = [];
      let gid = preferred(st);
      if (!gid) {
        const w = await createWith(peer, st, notice);
        if (!w) {
          // 0.131 (Sicherheitsprüfung 16.11.): nie mehr Klartext – auch nicht an Kontakte ohne Schlüssel. Sonst könnte ein
          // manipulierter Server die Schlüssel-Pakete zurückhalten und so unverschlüsselte Nachrichten erzwingen.
          throw new DowngradeError();
        }
        before.push(w);
        gid = preferred(st)!;
      }
      const cs = await suite();
      const state = await decodeState(st.groups[gid]);
      const r = await mls.createApplicationMessage(state, new TextEncoder().encode(plain), cs);
      st.groups[gid] = {...st.groups[gid], state: encodeState(r.newState)};
      st.e2e = true;
      await save(peer, st); // ERST speichern, dann senden
      const wire = mls.encodeMlsMessage({privateMessage: r.privateMessage, wireformat: 'mls_private_message', version: 'mls10'});
      return {before, payload: MESSAGE + toB64(wire), e2e: true};
    });
  }

  async function join(peer: string, b64: string, st: PeerState) {
    const cs = await suite();
    const msg = mls.decodeMlsMessage(fromB64(b64), 0)?.[0];
    if (!msg || msg.wireformat !== 'mls_welcome') {
      throw new Error('Willkommen ungültig');
    }
    for (const sec of msg.welcome.secrets) {
      const ref = toHex(sec.newMember);
      const own = await deps.findOwnPackage(ref);
      if (!own) {
        continue;
      }
      const state = await mls.joinGroup(msg.welcome, own.publicPackage, own.privatePackage, mls.emptyPskIndex, cs);
      checkMembers(state, peer);
      const gidHex = toHex(state.groupContext.groupId);
      if (st.past?.includes(gidHex) || st.groups[gidHex]) {
        // schon einmal beigetreten (auch: Verbindung läuft noch) → wiedereingespielt. 0.140 (Sicherheitsprüfung 03.12.): vorher galt das nur
        // für verworfene Gruppen – ein erneut zugestelltes Willkommen setzte eine laufende Verbindung zurück, alte Umschläge wirkten neu.
        throw new OldWelcomeError();
      }
      const leaf = getGroupMembers(state).find(
        l => key(new TextDecoder().decode((l.credential as {identity: Uint8Array}).identity)) === key(peer),
      )!;
      const changed = notePeerKey(st, leaf.signaturePublicKey);
      st.groups[gidHex] = {state: encodeState(state), creator: key(peer), created: Date.now()};
      st.past = [...(st.past ?? []).filter(x => x !== gidHex), gidHex].slice(-200);
      st.e2e = true;
      await save(peer, st);
      if (!own.lastResort) {
        await deps.forgetOwnPackage(ref); // Einmal-Paket verbraucht
      }
      if (changed) {
        deps.onTrustChange?.(key(peer));
      }
      return;
    }
    throw new Error('kein passendes eigenes Schlüssel-Paket');
  }

  // Ankommenden Umschlag öffnen. Klartext (p0:…) von alten Apps wird durchgereicht (e2e=false).
  // allowPlain: Klartext auch von Kontakten annehmen, die schon verschlüsselt waren (Gruppen in der
  // Übergangszeit: Mitglieder mit älterer App schicken Gruppen-Nachrichten noch unverschlüsselt).
  function open(peer: string, envId: string, payload: string, sendRekey: () => void, allowPlain = false): Promise<Opened> {
    if (payload === REKEY) {
      return withLock(peer, async () => {
        await save(peer, reset(await load(peer))); // der andere hat seine Schlüssel verloren → neu anfangen
        return {kind: 'handled'} as Opened;
      });
    }
    if (!payload.startsWith(WELCOME) && !payload.startsWith(MESSAGE)) {
      // Klartext nur von Kontakten, mit denen es noch nie Verschlüsselung gab (alte App)
      return withLock(peer, async () =>
        (await load(peer)).e2e && !allowPlain ? ({kind: 'handled'} as Opened) : ({kind: 'plain', payload, e2e: false} as Opened),
      );
    }
    return withLock(peer, async () => {
      const st = await load(peer);
      if (st.seen.includes(envId)) {
        return {kind: 'handled'} as Opened; // doppelt abgeholt
      }
      const mark = () => {
        st.seen = [...st.seen, envId].slice(-SEEN_MAX);
      };
      try {
        if (payload.startsWith(WELCOME)) {
          await join(peer, payload.slice(WELCOME.length), st);
          mark();
          await save(peer, st);
          return {kind: 'handled'} as Opened;
        }
        const cs = await suite();
        const m = mls.decodeMlsMessage(fromB64(payload.slice(MESSAGE.length)), 0)?.[0];
        if (!m || m.wireformat !== 'mls_private_message') {
          throw new Error('Nachricht ungültig');
        }
        const gid = toHex(m.privateMessage.groupId);
        const rec = st.groups[gid];
        if (!rec) {
          throw new Error('unbekannte Gruppe');
        }
        const res = await mls.processPrivateMessage(await decodeState(rec), m.privateMessage, mls.emptyPskIndex, cs);
        if (res.kind !== 'applicationMessage') {
          st.groups[gid] = {...rec, state: encodeState(res.newState)};
          mark();
          await save(peer, st);
          return {kind: 'handled'} as Opened;
        }
        st.groups[gid] = {...rec, state: encodeState(res.newState)};
        st.e2e = true;
        mark();
        await save(peer, st);
        return {kind: 'plain', payload: new TextDecoder().decode(res.message), e2e: true} as Opened;
      } catch (e) {
        if (e instanceof OldWelcomeError) {
          mark(); // still verwerfen – kein „Schlüssel neu“, sonst ließe sich damit jederzeit eine Neugründung erzwingen
          await save(peer, st);
          return {kind: 'handled'} as Opened;
        }
        // NICHT als gesehen merken: nach dem Rekey kommt dieselbe Nachricht (gleiche Kennung) neu verschlüsselt
        sendRekey();
        return {kind: 'failed'} as Opened;
      }
    });
  }

  const hasSession = async (peer: string) => !!preferred(await load(peer));
  const forget = (peer: string) => withLock(peer, async () => save(peer, reset(await load(peer))));

  async function trust(peer: string): Promise<Trust> {
    const st = await load(peer);
    return {e2e: !!st.e2e || !!preferred(st), verified: !!st.pin && st.verified === st.pin, changed: !!st.changed, held: !!st.held};
  }
  // Verifiziert (Prüf-Link / Sicherheitsnummer) oder aufheben. Nur möglich, wenn ein Schlüssel bekannt ist.
  // expect (Prüfung 0.160): genau der Schlüssel, der gerade geprüft wurde. Gilt inzwischen ein anderer (Server hat während der
  // Prüfung getauscht), wird nichts bestätigt – sonst bekäme der untergeschobene Schlüssel den Haken.
  function setVerified(peer: string, on: boolean, expect?: Uint8Array): Promise<boolean> {
    return withLock(peer, async () => {
      const st = await load(peer);
      if (!st.pin && on) {
        // 21.10. (User: „bei Testerin ein Haken, bei mir nicht“): Schlüssel noch nicht gemerkt, aber eine Verbindung
        // besteht → den aktuellen Schlüssel des Gegenübers jetzt merken (der Code wurde gerade damit verglichen)
        const fp = await fingerprintOf(st, peer);
        if (fp) {
          st.pin = toHex(fp.theirs);
        }
      }
      if (!st.pin || (on && expect && st.pin !== toHex(expect))) {
        return false;
      }
      st.verified = on ? st.pin : undefined;
      if (on) {
        st.changed = false;
        st.held = false;
      }
      await save(peer, st);
      return true;
    });
  }
  // Warnung "Schlüssel geändert" gesehen und bestätigt (ohne zu prüfen)
  const ackChanged = (peer: string) =>
    withLock(peer, async () => {
      const st = await load(peer);
      st.changed = false;
      st.held = false; // neuen Schlüssel bewusst angenommen → wieder senden
      await save(peer, st);
    });

  // Sicherheitsnummer: beide Signatur-Schlüssel der Schreib-Gruppe (für die Anzeige)
  async function fingerprint(peer: string): Promise<{mine: Uint8Array; theirs: Uint8Array} | null> {
    return fingerprintOf(await load(peer), peer);
  }
  async function fingerprintOf(st: PeerState, peer: string): Promise<{mine: Uint8Array; theirs: Uint8Array} | null> {
    const gid = preferred(st);
    if (!gid) {
      return null;
    }
    const state = await decodeState(st.groups[gid]);
    let mine: Uint8Array | null = null;
    let theirs: Uint8Array | null = null;
    for (const l of getGroupMembers(state)) {
      const n = key(new TextDecoder().decode((l.credential as {identity: Uint8Array}).identity));
      if (n === key(deps.me)) {
        mine = l.signaturePublicKey;
      } else if (n === key(peer)) {
        theirs = l.signaturePublicKey;
      }
    }
    return mine && theirs ? {mine, theirs} : null;
  }

  return {seal, open, hasSession, forget, fingerprint, trust, setVerified, ackChanged, newEnvelopeId: rid};
}

export type Sessions = ReturnType<typeof makeSessions>;

// Hilfe für Tests/Abgleich: Kennung eines Schlüssel-Pakets
export async function packageRef(kp: mls.KeyPackage) {
  return toHex(await makeKeyPackageRef(kp, (await suite()).hash));
}
