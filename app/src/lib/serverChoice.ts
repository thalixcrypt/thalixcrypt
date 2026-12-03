// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import { NativeModules } from 'react-native';
import { createMMKV } from 'react-native-mmkv';

// Eigener Server (30.11., User: „Selfhosting umsetzen“, Entwürfe docs/entwuerfe/selfhosted-app.png + selfhosted-wechsel.png).
// Gewählt wird nur abgemeldet (Anmelde-Seite unten) oder über Einstellungen → Server (= abmelden + neu anmelden).
// Nur https. Selbst erzeugtes Zertifikat des Add-ons → Fingerabdruck (SHA-256) aus dem QR-Code, die App vertraut dann
// genau diesem Zertifikat (Android com.cipher.net.ServerTrust, iPhone ServerTrust.m). Gespeichert in cipher.ui `server`.
export const MAIN_SERVER = 'https://thalixcrypt.de';
export type ServerChoice = { u: string; fp?: string };

const ui = createMMKV({ id: 'cipher.ui' });
const native = NativeModules.ServerTrust as
  | {
      setPin(fp: string): Promise<boolean>;
      probe?(url: string, fp: string): Promise<{ status: number; body: string }>;
    }
  | undefined;

export function serverChoice(): ServerChoice | null {
  try {
    const c = JSON.parse(
      ui.getString('server') || 'null',
    ) as ServerChoice | null;
    return c && typeof c.u === 'string' && normalizeServer(c.u) === c.u
      ? c
      : null;
  } catch {
    return null;
  }
}

export const isOwnServer = () => !!serverChoice();

// Anzeige: „thalixcrypt.de“ bzw. Adresse ohne https://
export function serverLabel(c: ServerChoice | null = serverChoice()): string {
  return (c?.u ?? MAIN_SERVER).replace(/^https:\/\//, '');
}

// null = zurück zu thalixcrypt.de. Danach muss die App neu starten (Adresse wird beim Start gelesen).
export async function setServerChoice(c: ServerChoice | null) {
  if (c && normalizeServer(c.u) !== MAIN_SERVER) {
    ui.set(
      'server',
      JSON.stringify({
        u: normalizeServer(c.u),
        ...(c.fp ? { fp: c.fp.toLowerCase() } : {}),
      }),
    );
  } else {
    ui.remove('server');
  }
  await native?.setPin(c?.fp ?? '').catch(() => false);
}

// Eingabe → https://host[:port] (ohne Pfad), sonst null. „http://“ gibt es nicht (User 30.11.: nur https).
export function normalizeServer(input: string): string | null {
  let s = input.trim();
  if (!s) {
    return null;
  }
  if (!/^[a-z]+:\/\//i.test(s)) {
    s = 'https://' + s;
  }
  try {
    const u = new URL(s);
    if (
      u.protocol !== 'https:' ||
      !u.hostname ||
      u.username ||
      u.password ||
      (u.pathname && u.pathname !== '/') ||
      u.search ||
      u.hash
    ) {
      return null;
    }
    return `https://${u.hostname.toLowerCase()}${u.port ? ':' + u.port : ''}`;
  } catch {
    return null;
  }
}

export const validFp = (fp: string | undefined) =>
  !fp || /^[0-9a-f]{64}$/i.test(fp);

// thalixcrypt://server?u=<adresse>&fp=<fingerabdruck>  (QR-Code auf der Einrichtungsseite des Add-ons)
export function parseServerLink(text: string): ServerChoice | null {
  const m = /^thalixcrypt:\/\/server\?(.+)$/i.exec(text.trim());
  if (!m) {
    return null;
  }
  const q: Record<string, string> = {};
  for (const part of m[1].split('&')) {
    const [k, v = ''] = part.split('=');
    try {
      q[k] = decodeURIComponent(v);
    } catch {
      return null;
    }
  }
  const u = normalizeServer(q.u || '');
  if (!u || !validFp(q.fp)) {
    return null;
  }
  return { u, ...(q.fp ? { fp: q.fp.toLowerCase() } : {}) };
}

// Fingerabdruck zum Vergleichen: „a1b2 c3d4 … “
export const fpGroups = (fp: string) => fp.match(/.{1,4}/g)?.join(' ') ?? '';

export type Probe =
  | {
      ok: true;
      version: string;
      own: boolean;
      push: 'relay' | 'off' | 'main';
      signup: boolean;
    }
  | { ok: false; reason: 'offline' | 'cert' | 'notThalix' };

// Antwortet dort ein thalixcrypt-Server? Läuft nativ über eine FRISCHE Verbindung, die nur dem Fingerabdruck aus dem
// QR-Code vertraut (fetch würde eine schon geprüfte Verbindung weiterbenutzen und einen falschen Fingerabdruck nicht
// bemerken, 01.12. im iPhone-Simulator gesehen).
export async function probeServer(c: ServerChoice): Promise<Probe> {
  let status = 0;
  let text = '';
  try {
    if (!native?.probe) {
      return { ok: false, reason: 'offline' };
    }
    const r = await native.probe(c.u + '/api/health', c.fp ?? '');
    status = r.status;
    text = r.body;
  } catch (e) {
    return {
      ok: false,
      reason: (e as { code?: string })?.code === 'cert' ? 'cert' : 'offline',
    };
  }
  let b: {
    ok?: boolean;
    version?: string;
    selfhost?: boolean;
    push?: string;
    signup?: boolean;
  } | null = null;
  try {
    b = JSON.parse(text);
  } catch {}
  if (status !== 200 || !b?.ok || typeof b.version !== 'string') {
    return { ok: false, reason: 'notThalix' };
  }
  return {
    ok: true,
    version: b.version,
    own: !!b.selfhost,
    push: b.selfhost ? (b.push === 'relay' ? 'relay' : 'off') : 'main',
    signup: b.signup !== false,
  };
}

// QR-Code/Link thalixcrypt://server?… geöffnet, während niemand angemeldet ist → Anmelde-Seite zeigt die Auswahl
let pendingLink: ServerChoice | null = null;
const linkSubs = new Set<() => void>();
export function offerServerLink(c: ServerChoice) {
  pendingLink = c;
  linkSubs.forEach(f => f());
}
export function takeServerLink(): ServerChoice | null {
  const c = pendingLink;
  pendingLink = null;
  return c;
}
export function onServerLink(f: () => void) {
  linkSubs.add(f);
  return () => {
    linkSubs.delete(f);
  };
}

// Android liefert den Start-Link nach jedem Neustart der App erneut (auch nach dem Wechsel) → derselbe Link wird
// 15 Minuten lang nur einmal ausgewertet (cipher.ui `serverLinkSeen`)
export function firstTimeLink(url: string): boolean {
  try {
    const seen = JSON.parse(ui.getString('serverLinkSeen') || 'null') as {u: string; at: number} | null;
    if (seen && seen.u === url && Date.now() - seen.at < 15 * 60000) {
      return false;
    }
  } catch {}
  ui.set('serverLinkSeen', JSON.stringify({u: url, at: Date.now()}));
  return true;
}
