// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Zwei weitere Such-Wege für „Geräte im Haus suchen“ (02.11., User: „tuya war immer da, wird aber erst jetzt gefunden“):
// 1. Nachbar-Liste: jede Adresse im eigenen /24-Netz einmal kurz anstoßen, dann die ARP-Liste lesen → Hersteller
//    an der Gerätekennung (MAC). Findet Geräte, die auf keinen Ruf antworten (Tuya-Steckdosen, Hue-Bridge, Shelly).
// 2. mDNS/Bonjour: Frage nach bekannten Diensten (Hue, Shelly, Chromecast, Sonos, ESPHome, HomeKit).
import dgram from 'node:dgram';
import os from 'node:os';
import {readFileSync} from 'node:fs';
import {execFile} from 'node:child_process';

// Hersteller-Kennungen (erste 3 Bytes der MAC, Quelle: IEEE-Liste über Wireshark „manuf“)
const OUI: Record<string, 'tuya' | 'hue' | 'shelly'> = {};
for (const p of (
  '00337A 105A17 10D561 1869D8 18DE50 1C90FF 20F1B2 2CB471 30487D 381F8D 382CE5 38A5C9 3C0B59 4CA919 508A06 508BB9 68572D 708976 ' +
  '7CF666 80647C 84E342 A09208 A88055 A8DDBC ACF878 B8060D BC351E C0F853 C482E1 CC8CBF D032E7 D082E8 D082EB D4A651 D81F12 D8C80C ' +
  'D8D668 D8FC92 E4AEE4 F8172D FC3CD7 FC671F'
).split(' ')) {
  OUI[p] = 'tuya';
}
for (const p of ['001788', 'ECB5FA', 'C42996', 'FC268C']) {
  OUI[p] = 'hue';
}
OUI['8400EC'] = 'shelly';

export type Neighbor = {ip: string; mac: string; vendor?: 'tuya' | 'hue' | 'shelly'};

function myNets(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      // nur private Heimnetze, nur /24 oder kleiner (sonst zu viele Adressen)
      if (a.family === 'IPv4' && !a.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address) && a.netmask === '255.255.255.0') {
        out.push(a.address.split('.').slice(0, 3).join('.'));
      }
    }
  }
  return [...new Set(out)].filter(n => !n.startsWith('172.30.') && !n.startsWith('172.17.')); // Docker-/Supervisor-Netze weglassen
}

const normMac = (m: string) =>
  m
    .split(/[:-]/)
    .map(x => x.padStart(2, '0'))
    .join(':')
    .toUpperCase();

function readArp(): Promise<{ip: string; mac: string}[]> {
  try {
    // Linux (Add-on): /proc/net/arp – Spalten IP, HW-Typ, Flags, MAC, Maske, Gerät; Flags 0x0 = unvollständig
    const rows = readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1);
    return Promise.resolve(
      rows
        .map(r => r.trim().split(/\s+/))
        .filter(c => c.length >= 4 && c[2] !== '0x0' && c[3] !== '00:00:00:00:00:00')
        .map(c => ({ip: c[0], mac: normMac(c[3])})),
    );
  } catch {
    // macOS (Test auf dem Mac): „arp -an“
    return new Promise(res =>
      execFile('arp', ['-an'], (err, out) => {
        if (err) {
          return res([]);
        }
        const list: {ip: string; mac: string}[] = [];
        for (const m of out.matchAll(/\((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f:]+) /gi)) {
          list.push({ip: m[1], mac: normMac(m[2])});
        }
        res(list);
      }),
    );
  }
}

export async function neighbors(waitMs = 2500): Promise<Neighbor[]> {
  const nets = myNets();
  if (nets.length) {
    // jede Adresse einmal anstoßen (1 Byte an Port 9 „discard“) → das System fragt per ARP nach der Gerätekennung
    const s = dgram.createSocket('udp4');
    s.on('error', () => {});
    await new Promise<void>(r => s.bind(() => r()));
    for (const n of nets) {
      for (let i = 1; i < 255; i++) {
        s.send(Buffer.from([0]), 9, `${n}.${i}`, () => {});
      }
    }
    await new Promise(r => setTimeout(r, waitMs));
    s.close();
  }
  return (await readArp())
    .filter(x => nets.some(n => x.ip.startsWith(n + '.')))
    .map(x => ({...x, vendor: OUI[x.mac.replace(/:/g, '').slice(0, 6)]}));
}

// ---------- mDNS (eigene kleine Umsetzung, nur das Nötigste: Frage senden, PTR/SRV/TXT/A lesen)
export const MDNS_TYPES = ['_hue._tcp', '_shelly._tcp', '_googlecast._tcp', '_sonos._tcp', '_esphomelib._tcp', '_hap._tcp'];
export type MdnsHit = {type: string; instance: string; ip?: string; txt: Record<string, string>};

function encName(n: string): Buffer {
  const parts = n.split('.').filter(Boolean).map(p => Buffer.concat([Buffer.from([Buffer.byteLength(p)]), Buffer.from(p)]));
  return Buffer.concat([...parts, Buffer.from([0])]);
}
function query(names: string[]): Buffer {
  const head = Buffer.alloc(12);
  head.writeUInt16BE(names.length, 4);
  // Typ PTR (12), Klasse IN mit „Antwort direkt an mich“ (0x8001)
  return Buffer.concat([head, ...names.map(n => Buffer.concat([encName(n + '.local'), Buffer.from([0, 12, 0x80, 1])]))]);
}
function readName(b: Buffer, off: number, depth = 0): [string, number] {
  const labels: string[] = [];
  let pos = off;
  let end = -1;
  while (pos < b.length && depth < 20) {
    const len = b[pos];
    if (len === 0) {
      pos++;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      if (end < 0) {
        end = pos + 2;
      }
      pos = ((len & 0x3f) << 8) | b[pos + 1];
      depth++;
      continue;
    }
    labels.push(b.toString('utf8', pos + 1, pos + 1 + len));
    pos += 1 + len;
  }
  return [labels.join('.'), end >= 0 ? end : pos];
}
function parse(b: Buffer) {
  const recs: {name: string; type: number; data: Buffer; off: number}[] = [];
  if (b.length < 12) {
    return recs;
  }
  const qd = b.readUInt16BE(4);
  const rr = b.readUInt16BE(6) + b.readUInt16BE(8) + b.readUInt16BE(10);
  let off = 12;
  // 1.21.2 (Sicherheitsprüfung 03.12.): kaputte Antwort eines Geräts im Heimnetz ließ readUInt16BE werfen – außerhalb jedes try →
  // Add-on beendet, Zuhause stumm. Jetzt: was bis dahin lesbar war, zählt; der Rest wird verworfen.
  try {
    for (let i = 0; i < qd; i++) {
      off = readName(b, off)[1] + 4;
    }
    for (let i = 0; i < rr && off + 10 <= b.length; i++) {
      const [name, o] = readName(b, off);
      if (o + 10 > b.length) {
        break;
      }
      const type = b.readUInt16BE(o);
      const len = b.readUInt16BE(o + 8);
      recs.push({name, type, data: b.subarray(o + 10, o + 10 + len), off: o + 10});
      off = o + 10 + len;
    }
  } catch {
    // unvollständig – nehmen, was da ist
  }
  return recs;
}

export function mdns(ms = 4000): Promise<MdnsHit[]> {
  return new Promise(res => {
    const hits = new Map<string, MdnsHit>();
    const addr = new Map<string, string>(); // Rechnername → IPv4
    const target = new Map<string, string>(); // Eintrag → Rechnername
    const s = dgram.createSocket({type: 'udp4', reuseAddr: true});
    s.on('error', () => {});
    s.on('message', (m, rinfo) => {
      for (const r of parse(m)) {
        try {
          const type = MDNS_TYPES.find(tp => r.name.endsWith(tp + '.local') || r.name.includes('.' + tp + '.'));
          if (r.type === 12 && type) {
            const inst = readName(m, r.off)[0];
            if (!hits.has(inst)) {
              hits.set(inst, {type, instance: inst.split('.' + type)[0], ip: rinfo.address, txt: {}});
            }
          } else if (r.type === 33) {
            target.set(r.name, readName(m, r.off + 6)[0]);
          } else if (r.type === 16) {
            const txt: Record<string, string> = {};
            for (let p = 0; p < r.data.length; ) {
              const l = r.data[p];
              const kv = r.data.toString('utf8', p + 1, p + 1 + l);
              const eq = kv.indexOf('=');
              if (eq > 0) {
                txt[kv.slice(0, eq).toLowerCase()] = kv.slice(eq + 1);
              }
              p += 1 + l;
            }
            const h = hits.get(r.name);
            if (h) {
              h.txt = {...h.txt, ...txt};
            } else {
              hits.set(r.name, {type: MDNS_TYPES.find(tp => r.name.includes('.' + tp + '.')) || '', instance: r.name.split('._')[0], ip: rinfo.address, txt});
            }
          } else if (r.type === 1 && r.data.length === 4) {
            addr.set(r.name, [...r.data].join('.'));
          }
        } catch {
          // kaputtes Paket – überspringen
        }
      }
    });
    s.bind(() => {
      const q = query(MDNS_TYPES);
      for (const d of [0, 1000]) {
        setTimeout(() => s.send(q, 5353, '224.0.0.251', () => {}), d);
      }
    });
    setTimeout(() => {
      s.close();
      for (const [inst, h] of hits) {
        const host = target.get(inst);
        if (host && addr.get(host)) {
          h.ip = addr.get(host);
        }
      }
      res([...hits.values()].filter(h => h.type));
    }, ms);
  });
}

// ---------- TP-Link Tapo (02.11.): Tapo-Geräte antworten auf eine feste 16-Byte-Frage an UDP 20002 (wie python-kasa)
export type TapoHit = {ip: string; model: string; type: string};
export function tapo(ms = 3000): Promise<TapoHit[]> {
  return new Promise(res => {
    const hits = new Map<string, TapoHit>();
    const s = dgram.createSocket('udp4');
    s.on('error', () => {});
    s.on('message', (m, r) => {
      try {
        const j = JSON.parse(m.subarray(16).toString('utf8')).result;
        if (j && typeof j.device_type === 'string') {
          hits.set(r.address, {ip: r.address, model: String(j.device_model || '').replace(/\(.*\)$/, ''), type: j.device_type});
        }
      } catch {
        // keine Tapo-Antwort
      }
    });
    s.bind(() => {
      s.setBroadcast(true);
      const q = Buffer.from('020000010000000000000000463cb5d3', 'hex');
      for (const n of myNets()) {
        for (const d of [0, 1000]) {
          setTimeout(() => s.send(q, 20002, `${n}.255`, () => {}), d);
        }
      }
    });
    setTimeout(() => {
      s.close();
      res([...hits.values()]);
    }, ms);
  });
}
