// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {call, SERVER_URL} from '../state/serverApi';
import type {Result} from '../state/serverApi';

// Alles, was die App vom "Briefträger" (Server) braucht, um Nachrichten zuzustellen.
// Zwei Ausführungen:
//  - httpTransport: der echte cipher-Server (ab Version 0.3.0)
//  - fakeTransport: NUR in der Simulator-Version, solange der Server auf dem Mac noch alt ist.
//    Spielt Server + Test-Partner ("Bots") nach, damit man alles im Simulator ausprobieren kann.

export type IncomingRequest = {id: string; from: string; created: number};
export type OutgoingRequest = {id: string; to: string; created: number};
export type Contact = {username: string; since: string; viaInvite?: string};
export type GroupInfo = {id: string; members: string[]; admins: string[]};
export type Overview = {
  incoming: IncomingRequest[];
  outgoing: OutgoingRequest[];
  contacts: Contact[];
  groups?: GroupInfo[]; // ab Server 0.5.0
  rev: number;
};
// e2e = kam Ende-zu-Ende-verschlüsselt an (setzt e2eTransport nach dem Entschlüsseln, 0.18)
export type Envelope = {id: string; from: string; payload: string; sent: number; group?: string; e2e?: boolean};
export type Inbox = {messages: Envelope[]; rev: number};

export interface Transport {
  kind: 'server' | 'fake';
  overview(): Promise<Result<Overview>>;
  sendRequest(to: string): Promise<Result<{status: 'pending' | 'connected'; id?: string; username: string}>>;
  acceptRequest(id: string): Promise<Result<{status: 'connected'; username: string}>>;
  declineRequest(id: string, block: boolean): Promise<Result<{ok: boolean}>>;
  deleteContact(name: string): Promise<Result<{ok: boolean}>>;
  createInvite(home?: boolean): Promise<Result<{token: string; id: string; expires: number}>>;
  inviteInfo(token: string): Promise<Result<{from: string; own: boolean; alreadyContacts: boolean}>>;
  acceptInvite(token: string): Promise<Result<{status: 'connected'; username: string}>>;
  // push = Empfänger per Weckruf benachrichtigen (nur echte Nachrichten, nicht Lesebestätigungen)
  send(to: string, id: string, payload: string, push?: boolean | 'call' | 'sos' | 'alarm' | 'wx' | 'kat' | 'trap'): Promise<Result<{ok: boolean}>>; // 'trap' = lauter Weckruf, nur Melde-Konto (27.12.) // 'wx'/'kat' = leise Wetter-/Katastrophenwarnung vom Zuhause-Bot (06.12.) // 'sos' = „🆘 NOTFALL“ (26.10.), 'alarm' = Notfall vom Zuhause-Bot (03.11.) // 'call' = Weckruf „Eingehender Anruf“ (0.33)
  poll(rev: number | null, waitSeconds: number): Promise<Result<Inbox>>;
  ack(ids: string[]): Promise<Result<{ok: boolean}>>;
  // Gruppen (ab Server 0.5.0)
  createGroup(members: string[]): Promise<Result<GroupInfo>>;
  addGroupMember(gid: string, name: string): Promise<Result<GroupInfo>>;
  removeGroupMember(gid: string, name: string): Promise<Result<{ok: boolean}>>;
  makeGroupAdmin(gid: string, name: string): Promise<Result<GroupInfo>>;
  deleteGroup(gid: string): Promise<Result<{ok: boolean}>>;
  // einmal schicken, der Server verteilt; to = nur an diese Mitglieder
  sendGroup(gid: string, id: string, payload: string, push?: boolean, to?: string[]): Promise<Result<{ok: boolean}>>;
  // ab Server 0.7.0: jedes Mitglied bekommt seinen eigenen (für ihn verschlüsselten) Inhalt
  sendGroupPayloads(gid: string, id: string, payloads: Record<string, string>, push?: boolean): Promise<Result<{ok: boolean}>>;
}

const enc = encodeURIComponent;

export function httpTransport(token: string): Transport {
  const post = <T,>(path: string, body: object = {}) =>
    call<T>(path, {method: 'POST', body: JSON.stringify(body)}, token);
  return {
    kind: 'server',
    overview: () => call<Overview>('/api/requests', {}, token),
    sendRequest: to => post('/api/requests', {to}),
    acceptRequest: id => post(`/api/requests/${enc(id)}/accept`),
    declineRequest: (id, block) => post(`/api/requests/${enc(id)}/decline`, {block}),
    deleteContact: name => call(`/api/contacts/${enc(name)}`, {method: 'DELETE'}, token),
    createInvite: home => post('/api/invites', home ? {home: true} : {}), // home (31.12.): Familien-Link, 24 Std.
    inviteInfo: t => call(`/api/invites/${enc(t)}`, {}, token),
    acceptInvite: t => post(`/api/invites/${enc(t)}/accept`),
    send: (to, id, payload, push) => post('/api/messages', {to, id, payload, ...(push ? {push: push === 'call' || push === 'sos' || push === 'alarm' || push === 'wx' || push === 'kat' || push === 'trap' ? push : true} : {})}),
    poll: (rev, wait) =>
      call<Inbox>(`/api/messages?wait=${wait}${rev === null ? '' : `&rev=${rev}`}`, {}, token, (wait + 10) * 1000, true),
    ack: ids => post('/api/messages/ack', {ids}),
    createGroup: members => post('/api/groups', {members}),
    addGroupMember: (gid, name) => post(`/api/groups/${enc(gid)}/members`, {name}),
    removeGroupMember: (gid, name) => call(`/api/groups/${enc(gid)}/members/${enc(name)}`, {method: 'DELETE'}, token),
    makeGroupAdmin: (gid, name) => post(`/api/groups/${enc(gid)}/admins`, {name}),
    deleteGroup: gid => call(`/api/groups/${enc(gid)}`, {method: 'DELETE'}, token),
    sendGroup: (gid, id, payload, push, to) =>
      post(`/api/groups/${enc(gid)}/messages`, {id, payload, ...(push ? {push: true} : {}), ...(to ? {to} : {})}),
    sendGroupPayloads: (gid, id, payloads, push) =>
      post(`/api/groups/${enc(gid)}/messages`, {id, payloads, ...(push ? {push: true} : {})}),
  };
}

// Einladungslink: öffnet im Browser die Einladungs-Seite des Servers, die dann cipher startet.
// (Testphase: funktioniert nur im Heim-WLAN, weil der Server auf dem Mac mini läuft.)
export function inviteUrl(token: string) {
  return `${SERVER_URL}/i/${token}`;
}

// Erkennt Einladungen in eingefügtem Text: ".../i/TOKEN" oder "thalixcrypt://einladung/TOKEN" (alt: orbicrypt://, cipher://)
// Familien-Link ins Zuhause (31.12.): gleicher Einladungslink mit ?z=1 – ältere Apps sehen eine normale Einladung
export const isHomeLink = (text: string) => /einladung\/[A-Za-z0-9_-]+\?z=1|\/i\/[A-Za-z0-9_-]+\?z=1/.test(text);

// Geheimnis im Familien-Link (31.12.): steht hinter „#“, der Server bekommt es nicht zu sehen
export const inviteSecret = (text: string) => /\?z=1#([0-9a-f]{32})$/.exec(text.trim())?.[1];

export function parseInvite(text: string): string | null {
  const m = /(?:\/i\/|(?:cipher|orbicrypt|thalixcrypt):\/\/einladung\/)([A-Za-z0-9_-]{16,40})/.exec(text.trim());
  return m ? m[1] : null;
}
