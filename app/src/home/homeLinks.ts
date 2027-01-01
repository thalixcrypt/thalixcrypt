// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Familie mit einem Link ins Zuhause (31.12., Entwurf docs/entwuerfe/familie-link.png): Der Besitzer erzeugt einen Einladungslink
// (einmal, 24 Std.) und merkt sich dessen Kennzeichen samt Rolle nur auf seinem Handy. Kommt darüber ein Kontakt zustande,
// fragt die App den Besitzer; erst sein „Ja“ schickt die Einladung (ha-fam-set) an das Zuhause.
import type {FamRole} from './haFamily';
import {ownHome} from './homeFamKey';

export type HomeLinks = Record<string, {r: FamRole; at: number; s?: string}>; // s = Geheimnis hinter „#“ im Link
export type HomeJoin = {u: string; r: FamRole; at: number; known?: boolean; s?: string}; // known = war schon vorher Kontakt
const KEEP = 14 * 86400e3; // so lange darf das Handy des Besitzers aus sein

export function linksJoined(
  links: HomeLinks,
  joins: HomeJoin[],
  contacts: {username: string; viaInvite?: string}[],
  known: (u: string) => boolean,
  now: number,
): {links: HomeLinks; joins: HomeJoin[]} | null {
  const next: HomeLinks = {};
  let changed = false;
  for (const [id, l] of Object.entries(links)) {
    if (now - l.at < KEEP) {
      next[id] = l;
    } else {
      changed = true;
    }
  }
  let list = joins;
  for (const c of contacts) {
    const l = c.viaInvite && Object.prototype.hasOwnProperty.call(next, c.viaInvite) ? next[c.viaInvite] : undefined;
    if (!l || !c.viaInvite) {
      continue;
    }
    delete next[c.viaInvite]; // gilt einmal
    const u = c.username.toLowerCase();
    list = [...list.filter(j => j.u !== u), {u, r: l.r, at: now, ...(l.s ? {s: l.s} : {}), ...(known(u) ? {known: true} : {})}];
    changed = true;
  }
  // Kontakt inzwischen weg → Nachfrage hinfällig
  const names = new Set(contacts.map(c => c.username.toLowerCase()));
  const alive = list.filter(j => names.has(j.u));
  if (alive.length !== list.length) {
    changed = true;
  }
  return changed ? {links: next, joins: alive} : null;
}

// Eingeladener: Kontaktanfrage von <besitzer>_zuhause bzw. _home passt zu dem Link, den ich gerade angenommen habe?
export function fromOwner(bot: string, owner: {o: string; at: number} | null, now: number): boolean {
  return !!owner && now - owner.at < 7 * 86400e3 && ownHome(bot, owner.o);
}
