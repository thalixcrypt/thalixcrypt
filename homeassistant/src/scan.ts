// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Geräte im Haus suchen (User 02.11., Entwurf docs/entwuerfe/zuhause-scan.png): das Add-on ruft im Heimnetz „Wer ist da?“
// (SSDP/UPnP, wie damals vom Mac aus, als die Kenwood-Radios gefunden wurden), fragt Pi-hole unter „pi.hole“ und nimmt dazu,
// was Home Assistant selbst schon entdeckt hat. Braucht host_network im Add-on (sonst kommt der Ruf nicht ins Heimnetz).
import dgram from 'node:dgram';
import type {ScanItem} from '../../app/src/home/haModel';
import {mdns, neighbors, tapo} from './netscan';

export type Found = ScanItem & {host?: string; domain?: string; flowId?: string};
export type Entry = {domain: string; title: string; name?: string; off?: boolean};
type Desc = {friendlyName?: string; manufacturer?: string; modelName?: string; deviceType?: string; fsapi?: boolean};

const tag = (xml: string, t: string) => (xml.match(new RegExp(`<${t}>([^<]*)</${t}>`, 'i')) || [])[1]?.trim();
async function get(url: string, ms = 2500): Promise<{status: number; text: string} | null> {
  try {
    const r = await fetch(url, {signal: AbortSignal.timeout(ms), redirect: 'manual'});
    return {status: r.status, text: (await r.text()).slice(0, 20000)};
  } catch {
    return null;
  }
}

// SSDP: „ssdp:all“ dreimal rufen, Antworten einige Sekunden sammeln → Beschreibungs-Adressen je Gerät
function ssdp(ms: number, onHost: (ip: string) => void): Promise<Map<string, string[]>> {
  return new Promise(res => {
    const found = new Map<string, string[]>();
    const s = dgram.createSocket({type: 'udp4', reuseAddr: true});
    s.on('message', (m, r) => {
      const loc = (m.toString().match(/^location:\s*(\S+)/im) || [])[1];
      const list = found.get(r.address) ?? [];
      if (loc && !list.includes(loc)) {
        list.push(loc);
      }
      if (!found.has(r.address)) {
        found.set(r.address, list);
        onHost(r.address);
      }
    });
    s.on('error', () => {});
    s.bind(() => {
      const q = 'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n';
      for (const d of [0, 800, 2000]) {
        setTimeout(() => s.send(q, 1900, '239.255.255.250'), d);
      }
    });
    setTimeout(() => {
      s.close();
      res(found);
    }, ms);
  });
}

async function describe(locs: string[]): Promise<Desc> {
  const d: Desc = {};
  for (const loc of locs.slice(0, 4)) {
    const r = await get(loc);
    if (!r || r.status !== 200) {
      continue;
    }
    d.friendlyName = d.friendlyName && d.friendlyName !== 'frname' ? d.friendlyName : tag(r.text, 'friendlyName');
    d.manufacturer = d.manufacturer || tag(r.text, 'manufacturer');
    d.modelName = d.modelName || tag(r.text, 'modelName');
    d.deviceType = d.deviceType || tag(r.text, 'deviceType');
    d.fsapi = d.fsapi || /<webfsapi>/i.test(r.text) || /frontier/i.test(r.text);
  }
  return d;
}

// Bekannte Gerätearten → Home-Assistant-Anbindung; add = ohne Passwort einbindbar
function classify(host: string, d: Desc): Found | null {
  const man = (d.manufacturer || '').toLowerCase();
  const name = (d.friendlyName || '').replace(/^\[TV\]\s*/, '');
  const model = d.modelName || '';
  if (d.fsapi) {
    return {key: 'fs:' + host, host, domain: 'frontier_silicon', n: name || 'Radio', sub: 'Radio', icon: '📻', how: 'add', model: d.friendlyName || model};
  }
  if (man.includes('samsung') && /tv|\[tv\]/i.test(d.friendlyName || '') && /mediarenderer/i.test(d.deviceType || '')) {
    return {key: 'tv:' + host, host, domain: 'samsungtv', n: name || 'Samsung TV', sub: 'Fernseher · am TV bestätigen', icon: '📺', how: 'add'};
  }
  if (man.includes('onkyo') || man.includes('pioneer')) {
    return {key: 'onkyo:' + host, host, domain: 'onkyo', n: model || name || 'Onkyo', sub: 'Verstärker', icon: '🔊', how: 'pw', note: 'in Home Assistant einrichten', model};
  }
  if (man.includes('sonos')) {
    return {key: 'sonos:' + host, host, domain: 'sonos', n: name || 'Sonos', sub: 'Lautsprecher', icon: '🔊', how: 'pw', note: 'in Home Assistant einrichten'};
  }
  if (man.includes('avm') && /fritz!box/i.test(model + name) && /internetgatewaydevice|fritzbox|avm/i.test((d.deviceType || '') + name)) {
    return {key: 'fritz', host, domain: 'fritz', n: model.startsWith('FRITZ') ? model : name || 'FRITZ!Box', sub: 'Router', icon: '📶', how: 'pw', note: 'in Home Assistant einrichten', help: 'fritz'};
  }
  return null;
}

// Von Home Assistant selbst entdeckte Geräte verständlich benennen
// help: Erklärung in der App, wie man es in Home Assistant einrichtet (02.11., Entwurf docs/entwuerfe/tuya-hinweis.png)
const FLOW_INFO: Record<string, {icon: string; sub: string; prefix?: string; name?: string; help?: ScanItem['help']}> = {
  fritz: {icon: '📶', sub: 'Router', prefix: 'FRITZ!Box', help: 'fritz'},
  pi_hole: {icon: '🛡️', sub: 'Werbefilter', help: 'pihole'},
  tuya: {icon: '🔌', sub: 'Tuya', name: 'Smart-Life-Gerät', help: 'tuya'},
  samsungtv: {icon: '📺', sub: 'Fernseher'},
  onkyo: {icon: '🔊', sub: 'Verstärker'},
  frontier_silicon: {icon: '📻', sub: 'Radio'},
  sonos: {icon: '🔊', sub: 'Lautsprecher'},
  cast: {icon: '🔊', sub: 'Lautsprecher'},
  hue: {icon: '💡', sub: 'Licht'},
  esphome: {icon: '🔌', sub: 'ESPHome'},
  homekit_controller: {icon: '🏠', sub: 'HomeKit-Gerät'},
  tplink: {icon: '🔌', sub: 'Tapo-Gerät', help: 'tapo'},
  shelly: {icon: '🔌', sub: 'Schalter'},
};

// count: wie viele Einträge einer Anbindung es schon gibt, titles: deren Namen (für den Abgleich „schon in der App“)
export async function scanHome(opts: {flows: any[]; entries: Entry[]; onCount: (n: number) => void}): Promise<Found[]> {
  // alle drei Wege gleichzeitig; gezählt wird jede Adresse, die irgendwo auftaucht
  const ips = new Set<string>();
  const saw = (ip: string) => {
    if (!ips.has(ip)) {
      ips.add(ip);
      opts.onCount(ips.size);
    }
  };
  const [hosts, near, svc, tp] = await Promise.all([
    ssdp(7000, saw),
    neighbors().then(l => (l.forEach(x => saw(x.ip)), l)).catch(() => []),
    mdns().then(l => (l.forEach(x => x.ip && saw(x.ip)), l)).catch(() => []),
    tapo().then(l => (l.forEach(x => saw(x.ip)), l)).catch(() => []),
  ]);
  // Radios im Standby antworten oft nicht auf den Ruf – darum jedes Gerät aus der Nachbar-Liste kurz nach
  // der Radio-Beschreibung fragen (Frontier/UNDOK: :8080/dd.xml bzw. /device)
  await Promise.all(
    near
      .filter(x => !hosts.has(x.ip))
      .map(async x => {
        for (const loc of [`http://${x.ip}:8080/dd.xml`, `http://${x.ip}/device`]) {
          const r = await get(loc, 1500);
          if (r?.status === 200 && /webfsapi|frontier|undok/i.test(r.text)) {
            hosts.set(x.ip, [loc]);
            return;
          }
        }
      }),
  );
  const out: Found[] = [];
  const seen = new Set<string>();
  await Promise.all(
    [...hosts].map(async ([host, locs]) => {
      const f = classify(host, await describe(locs));
      if (f && !seen.has(f.key)) {
        seen.add(f.key);
        out.push(f);
      }
    }),
  );
  const hasHost = (ip?: string) => !!ip && out.some(o => o.host === ip);
  // mDNS-Dienste (Bonjour)
  for (const h of svc) {
    const nm = (h.txt.fn || h.txt.md || h.txt.name || h.instance).replace(/-[0-9a-f]{6,}$/i, '').slice(0, 40);
    let f: Found | null = null;
    if (h.type === '_hue._tcp') {
      f = {key: 'hue:' + h.ip, domain: 'hue', n: 'Philips Hue Bridge', sub: 'Licht', icon: '💡', how: 'pw', note: 'in Home Assistant einrichten'};
    } else if (h.type === '_shelly._tcp') {
      f = {key: 'shelly:' + h.ip, domain: 'shelly', n: nm || 'Shelly', sub: 'Schalter', icon: '🔌', how: 'pw', note: 'in Home Assistant einrichten'};
    } else if (h.type === '_googlecast._tcp') {
      f = {key: 'cast:' + h.ip, domain: 'cast', n: nm || 'Chromecast', sub: 'Lautsprecher/TV', icon: '🔊', how: 'pw', note: 'in Home Assistant einrichten'};
    } else if (h.type === '_sonos._tcp') {
      f = {key: 'sonos:' + h.ip, domain: 'sonos', n: nm || 'Sonos', sub: 'Lautsprecher', icon: '🔊', how: 'pw', note: 'in Home Assistant einrichten'};
    } else if (h.type === '_esphomelib._tcp') {
      f = {key: 'esphome:' + h.ip, domain: 'esphome', n: nm || 'ESPHome', sub: 'ESPHome', icon: '🔌', how: 'pw', note: 'in Home Assistant einrichten'};
    } else if (h.type === '_hap._tcp' && h.txt.sf === '1' && !/hass|home assistant/i.test(h.txt.md || '')) {
      // HomeKit: nur noch nicht gekoppelte Geräte (sf=1), keine HomeKit-Brücke von Home Assistant selbst
      f = {key: 'hap:' + h.ip, domain: 'homekit_controller', n: nm || 'HomeKit-Gerät', sub: 'HomeKit-Gerät', icon: '🏠', how: 'pw', note: 'in Home Assistant einrichten'};
    }
    if (f && !hasHost(h.ip) && !seen.has(f.key)) {
      f.host = h.ip;
      seen.add(f.key);
      out.push(f);
    }
  }
  // TP-Link Tapo: braucht E-Mail + Passwort des Tapo-Kontos (in Home Assistant einzugeben)
  for (const x of tp) {
    const plug = /PLUG/i.test(x.type);
    const bulb = /BULB/i.test(x.type);
    out.push({
      key: 'tapo:' + x.ip, host: x.ip, domain: 'tplink', n: ('Tapo ' + (x.model || '')).trim(), icon: bulb ? '💡' : '🔌',
      sub: plug ? 'Steckdose' : bulb ? 'Lampe' : 'Tapo-Gerät', how: 'pw', note: 'in Home Assistant einrichten', help: 'tapo',
    });
  }
  // Gerätekennung (MAC) bekannter Hersteller – Tuya-Geräte zusammengefasst in einer Zeile
  const tuya = near.filter(x => x.vendor === 'tuya');
  if (tuya.length) {
    out.push({key: 'tuya', domain: 'tuya', n: tuya.length === 1 ? 'Smart-Life-Gerät' : `Smart-Life-Geräte (${tuya.length})`, sub: 'Tuya', icon: '🔌', how: 'pw', note: 'in Home Assistant einrichten', help: 'tuya'});
  }
  for (const x of near) {
    if (x.vendor === 'hue' && !out.some(o => o.domain === 'hue')) {
      out.push({key: 'hue:' + x.ip, host: x.ip, domain: 'hue', n: 'Philips Hue Bridge', sub: 'Licht', icon: '💡', how: 'pw', note: 'in Home Assistant einrichten'});
    } else if (x.vendor === 'shelly' && !hasHost(x.ip)) {
      out.push({key: 'shelly:' + x.ip, host: x.ip, domain: 'shelly', n: 'Shelly', sub: 'Schalter', icon: '🔌', how: 'pw', note: 'in Home Assistant einrichten'});
    }
  }
  // Pi-hole antwortet unter „pi.hole“ (wenn er der DNS-Server ist)
  const ph = await get('http://pi.hole/admin/', 3000);
  if (ph && (ph.status === 200 || ph.status === 301 || ph.status === 302)) {
    out.push({key: 'pihole', domain: 'pi_hole', host: 'pi.hole', n: 'Pi-hole', sub: 'Werbefilter', icon: '🛡️', how: 'pw', note: 'in Home Assistant einrichten', help: 'pihole'});
  }
  // Was Home Assistant schon selbst entdeckt hat und noch auf Einrichtung wartet
  for (const fl of opts.flows) {
    const dom = String(fl.handler);
    const nm = String(fl.context?.title_placeholders?.name || dom);
    if (['upnp', 'dlna_dms', 'dlna_dmr', 'fritzbox'].includes(dom) || out.some(o => o.domain === dom)) {
      continue; // doppelt bzw. Nebensachen der FRITZ!Box/des Fernsehers
    }
    const info = FLOW_INFO[dom];
    out.push({
      key: 'flow:' + fl.flow_id, flowId: fl.flow_id, domain: dom, how: 'pw', note: 'in Home Assistant einrichten',
      n: (info?.name && nm === dom ? info.name : (info?.prefix && !nm.includes(info.prefix) ? info.prefix + ' ' : '') + nm).slice(0, 40),
      sub: info?.sub || 'von Home Assistant entdeckt', icon: info?.icon || '🔌',
      ...(info?.help ? {help: info.help} : {}),
    });
  }
  // Schon eingebunden? Gleiche Anbindung + gleiches Modell, so oft wie es Einträge gibt
  const used = new Map<string, number>();
  for (const f of out) {
    // Anbindungen mit EINEM Eintrag für alle Geräte (Konto bzw. Netz-Suche): schon eingerichtet = alles bekannt
    if (['tuya', 'cast', 'sonos'].includes(f.domain || '') && opts.entries.some(e => e.domain === f.domain)) {
      f.how = 'known';
      f.note = undefined;
      f.help = undefined;
      continue;
    }
    const all = opts.entries.filter(e => e.domain === f.domain && (!f.model || e.title === f.model || f.domain === 'fritz' || f.domain === 'pi_hole' || f.domain === 'onkyo'));
    // gefunden = eingeschaltet: Einträge, die Home Assistant gerade als nicht verfügbar meldet, scheiden für Namen aus
    const on = all.filter(e => !e.off);
    const same = [...on, ...all.filter(e => e.off)];
    const k = f.domain + '|' + (f.model || '');
    const n = used.get(k) ?? 0;
    if (n < same.length) {
      used.set(k, n + 1);
      f.how = 'known';
      f.note = undefined;
      f.help = undefined;
      // Name aus Home Assistant zeigen („Radio Küche“), das Modell darunter – nur wenn eindeutig: HA verrät nicht,
      // welcher Eintrag zu welcher Adresse gehört. Eindeutig = nur ein eingeschaltetes Gerät dieser Art, oder alle
      // eingeschalteten gefunden (dann evtl. vertauscht, aber beide nur „schon in der App“).
      const nm = same[n].name;
      const found = out.filter(o => o.domain === f.domain && (o.model || '') === (f.model || '')).length;
      if (nm && nm !== f.n && n < on.length && (on.length === 1 || found === on.length)) {
        f.sub = f.model || f.n;
        f.n = nm.slice(0, 40);
      }
    }
  }
  return out.sort((a, b) => a.n.localeCompare(b.n));
}
