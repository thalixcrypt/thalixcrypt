// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Töne der Alarmanlage über Internetradios mit Frontier-Silicon-Chip (Kenwood, Hama, Medion, Roberts …), User 18.11.
// Home Assistant kann auf diesen Radios keine eigenen Töne abspielen (frontier_silicon nur Senderspeicher,
// dlna_dmr ohne Funktionen) → das Add-on macht es selbst: Radio per SSDP finden, Ton über den eingebauten
// UPnP-Abspieler (Port 8080) starten, Lautstärke/Stumm/Standby über fsapi (Port 80, PIN Werkseinstellung 1234).
// Ablauf wie im Test 18.11.: erst stumm, dann abspielen, Ton erst an, wenn das Radio wirklich spielt
// (sonst läuft kurz der zuletzt gehörte Sender), danach alten Zustand zurück.
// Radio kann KEIN WAV – nur MP3/AAC (GetProtocolInfo) → Dateien in sounds/ als m4a.
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {neighbors} from './netscan';

export type Sound = 'ein' | 'aus' | 'alarm' | 'tick' | 'tickfast' | 'feuer' | 'wasser'; // tick/tickfast = Countdown der Alarmanlage (19.12.), in Schleife
// feuer/wasser (22.12.): Rauch- bzw. Wasser-Alarm, in Schleife bis jemand reagiert – volle Lautstärke auch nachts (soll wecken)
type Radio = {ip: string};
type Log = (...a: unknown[]) => void;

const VOLUME: Record<Sound, number> = {ein: 0.5, aus: 0.5, alarm: 0.75, tick: 0.45, tickfast: 0.55, feuer: 1, wasser: 0.85};
const LOOP: Partial<Record<Sound, number>> = {alarm: 30 * 60e3, tick: 3 * 60e3, tickfast: 2 * 60e3, feuer: 30 * 60e3, wasser: 30 * 60e3}; // in Schleife bis Stopp, höchstens so lange // User 18.11.: Alarm 3/4, Beeps halbe Lautstärke
const PORT = 8796;
const FRONTIER_OUI = ['305890', '002261'];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// off(): Radios, die nie mitspielen sollen – Einträge sind Kennung des Radios (radioId), Adresse oder Name, klein geschrieben
// (24.11.: in der App unter „Radios verwalten“ schaltbar, gespeichert vom Add-on in radios.json)
export function radioSound(opts: {pin?: string; dir: string; log: Log; off?: () => string[]}) {
  const pin = encodeURIComponent(opts.pin || '1234');
  const files = new Map<string, Buffer>();
  for (const s of ['ein', 'aus', 'alarm', 'gong', 'tick', 'tickfast', 'feuer', 'wasser']) {
    try {
      files.set(s, fs.readFileSync(path.join(opts.dir, s + '.m4a')));
    } catch {}
  }
  const token = randomBytes(12).toString('hex'); // Adresse nur fürs Radio, nicht zu erraten
  let server: http.Server | null = null;
  let radios: Radio[] = []; // spielen mit
  let all: Radio[] = [];
  let lastFind = 0; // alle gefundenen, auch abgeschaltete (für „Radios verwalten“)
  let found = 0;
  const lastMode = new Map<string, number>(); // zuletzt gesehene echte Betriebsart je Radio
  let job = 0; // laufender Ton; ein neuer bricht den alten ab
  let busy: Promise<void> = Promise.resolve();

  const serve = () => {
    if (server || !files.size) {
      return;
    }
    server = http.createServer((q, s) => {
      const m = /^\/([0-9a-f]+)\/(\w+)\.m4a$/.exec(q.url || '');
      const f = m && m[1] === token ? files.get(m[2]) : undefined;
      if (!f || (q.method !== 'GET' && q.method !== 'HEAD')) {
        s.writeHead(404).end();
        return;
      }
      const h: Record<string, string | number> = {
        'Content-Type': 'audio/mp4',
        'Accept-Ranges': 'bytes',
        'transferMode.dlna.org': 'Streaming',
        'contentFeatures.dlna.org': 'DLNA.ORG_OP=01;DLNA.ORG_FLAGS=01700000000000000000000000000000',
      };
      let a = 0;
      let b = f.length - 1;
      const r = /bytes=(\d*)-(\d*)/.exec(q.headers.range || '');
      if (r) {
        a = r[1] ? +r[1] : 0;
        b = r[2] ? Math.min(+r[2], b) : b;
        h['Content-Range'] = `bytes ${a}-${b}/${f.length}`;
      }
      h['Content-Length'] = b - a + 1;
      s.writeHead(r ? 206 : 200, h);
      s.end(q.method === 'HEAD' ? undefined : f.subarray(a, b + 1));
    });
    server.on('error', e => {
      opts.log('Töne: Server-Fehler', e.message);
      server = null;
    });
    server.listen(PORT, '0.0.0.0');
  };

  // Frontier-Radios melden sich auf diese SSDP-Suche (wie bei der Home-Assistant-Einbindung frontier_silicon)
  const discover = () =>
    new Promise<Radio[]>(done => {
      const ips = new Set<string>();
      const s = dgram.createSocket({type: 'udp4', reuseAddr: true});
      s.on('message', (_m, r) => ips.add(r.address));
      s.on('error', () => null);
      s.bind(() => {
        const q = 'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-frontier-silicon-com:undok:fsapi:1\r\n\r\n';
        s.send(q, 1900, '239.255.255.250');
        setTimeout(() => s.send(q, 1900, '239.255.255.250'), 600);
      });
      setTimeout(() => {
        s.close();
        done([...ips].sort().map(ip => ({ip})));
      }, 3500);
    });
  // Manche Radios antworten nicht auf die SSDP-Suche (20.11.) → zusätzlich Nachbar-Liste nach Frontier-Kennung
  // (MAC beginnt mit 30:58:90 bzw. 00:22:61) durchsehen und per fsapi prüfen, ob es wirklich ein Radio mit dieser PIN ist
  const byArp = async (): Promise<Radio[]> => {
    const cand = (await neighbors().catch(() => [])).filter(n => FRONTIER_OUI.includes(n.mac.replace(/:/g, '').slice(0, 6).toLowerCase()));
    const ok = await Promise.all(cand.map(n => fsapi(n.ip, 'GET', 'sys.power').then(() => n.ip, () => null)));
    return ok.filter((ip): ip is string => !!ip).map(ip => ({ip}));
  };
  // nur zum Testen am Mac (23.11.): THX_RADIOS=ip,ip → nur diese Radios benutzen, nie die echten im Haus
  const only = (process.env.THX_RADIOS || '').split(',').map(x => x.trim()).filter(Boolean);
  // Kennung + Name je Adresse (Kennung bleibt, auch wenn das Radio eine neue Adresse bekommt oder umbenannt wird)
  const rids = new Map<string, string>();
  const isOff = (ip: string) => {
    const off = (opts.off?.() || []).map(x => x.trim().toLowerCase()).filter(Boolean);
    return off.length > 0 && [ip, rids.get(ip) || '', (names.get(ip) || '').toLowerCase()].some(k => k && off.includes(k));
  };
  const apply = () => {
    radios = all.filter(r => !isOff(r.ip));
  };
  const refresh = async () => {
    const [a, b] = await Promise.all([discover().catch(() => []), byArp()]);
    const ips = [...new Set([...a, ...b].map(x => x.ip))].filter(ip => !only.length || only.includes(ip)).sort();
    await Promise.all(ips.map(async ip => {
      if (!rids.has(ip)) {
        const id = (await fsapiText(ip, 'sys.info.radioId').catch(() => '')).toLowerCase();
        if (id) {
          rids.set(ip, id);
        }
      }
      if (!names.has(ip)) {
        const n = await fsapiText(ip, 'sys.info.friendlyName').catch(() => '');
        if (n) {
          names.set(ip, n);
        }
      }
    }));
    if (ips.length || Date.now() - found > 6 * 3600e3) {
      all = ips.map(ip => ({ip}));
    }
    const r = all.filter(x => !isOff(x.ip));
    if (r.length || Date.now() - found > 6 * 3600e3) {
      if (r.map(x => x.ip).join() !== radios.map(x => x.ip).join()) {
        opts.log(`Töne: ${r.length ? 'Radio gefunden: ' + r.map(x => x.ip).join(', ') : 'kein Radio im Netz'}`);
      }
      radios = r;
      if (r.length) {
        found = Date.now();
      }
    }
  };

  const fsapi = async (ip: string, op: 'GET' | 'SET', node: string, v?: number) => {
    const r = await fetch(`http://${ip}/fsapi/${op}/netRemote.${node}?pin=${pin}${v !== undefined ? '&value=' + v : ''}`, {signal: AbortSignal.timeout(5000)});
    const t = await r.text();
    if (!/<status>FS_OK/.test(t)) {
      throw new Error(`${node}: ${(/<status>(\w+)/.exec(t) || [])[1] || r.status}`);
    }
    return Number((/<value><\w+>([^<]*)/.exec(t) || [])[1]);
  };
  const soap = async (ip: string, act: string, body = '') => {
    const r = await fetch(`http://${ip}:8080/AVTransport/control`, {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: {'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"urn:schemas-upnp-org:service:AVTransport:1#${act}"`},
      body: `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${act} xmlns:u="urn:schemas-upnp-org:service:AVTransport:1"><InstanceID>0</InstanceID>${body}</u:${act}></s:Body></s:Envelope>`,
    });
    const t = await r.text();
    if (r.status !== 200) {
      throw new Error(`${act}: ${r.status}`);
    }
    return t;
  };
  // eigene Adresse im Netz des Radios (Add-on läuft mit host_network)
  const myIp = (ip: string) => {
    const pre = ip.split('.').slice(0, 3).join('.') + '.';
    for (const l of Object.values(os.networkInterfaces())) {
      for (const a of l || []) {
        if (a.family === 'IPv4' && !a.internal && a.address.startsWith(pre)) {
          return a.address;
        }
      }
    }
    return '';
  };
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  type Before = {power: number; mode: number; vol: number; mute: number};
  // alten Zustand zurück (aus playOn herausgezogen 23.11., gleich für Töne und Durchsage)
  const restore = async (r: Radio, before: Before, my: number) => {
    await soap(r.ip, 'Stop').catch(() => null);
    await sleep(800);
    await fsapi(r.ip, 'SET', 'sys.audio.mute', 1).catch(() => null);
    await fsapi(r.ip, 'SET', 'sys.audio.volume', before.vol).catch(() => null);
    if (!before.power) {
      // User 18.11.: sonst bleibt im Standby „Local Music – Wiedergabe-Puffer“ stehen statt der Uhr, und beim nächsten
      // Einschalten käme der Musikabspieler. Darum stumm zurück auf die normale Betriebsart (Standard Internetradio = 0)
      await fsapi(r.ip, 'SET', 'sys.mode', lastMode.get(r.ip) ?? 0).catch(() => null);
      // Test 18.11.: nach 1,5 s blieb das alte Bild stehen, nach 6 s kam die Uhr. 19.11. 06:05 reichten 6 s nicht (Sender
      // noch nicht verbunden → „Local Music – Wiedergabe-Puffer“ blieb im Standby stehen). Darum warten, bis das Radio
      // wirklich spielt (play.status 2), höchstens 25 s, dann noch kurz, damit das Bild wechselt
      let playing = false;
      for (let i = 0; i < 25 && !playing; i++) {
        await sleep(1000);
        playing = (await fsapi(r.ip, 'GET', 'play.status').catch(() => 0)) === 2;
      }
      await sleep(2000);
      if (!playing) {
        opts.log(`Töne: ${r.ip} hat den Sender nach 25 s nicht gespielt – schalte trotzdem aus.`);
      }
      await fsapi(r.ip, 'SET', 'sys.power', 0).catch(() => null);
    } else if (before.mode !== 4294967295) {
      await fsapi(r.ip, 'SET', 'sys.mode', before.mode).catch(() => null); // lief vorher z. B. Internetradio
    }
    await fsapi(r.ip, 'SET', 'sys.audio.mute', before.mute ? 1 : 0).catch(() => null);
    // User 18.11.: Radio stand danach wieder an („Local Music – Wiedergabe-Puffer“) → es lädt den Ton von selbst
    // nach. War es vorher aus: noch ein paar Mal nachsehen und wieder ausschalten (nicht, wenn schon ein neuer Ton läuft).
    if (!before.power) {
      for (let s = 1; s <= 30 && job === my; s++) {
        await sleep(1000); // sekundenweise, damit ein neuer Ton nicht warten muss
        if ((s === 3 || s === 10 || s === 30) && job === my && (await fsapi(r.ip, 'GET', 'sys.power').catch(() => 0)) === 1) {
          opts.log(`Töne: ${r.ip} hat sich wieder eingeschaltet – schalte aus.`);
          await soap(r.ip, 'Stop').catch(() => null);
          await fsapi(r.ip, 'SET', 'sys.power', 0).catch(() => null);
        }
      }
    }
  };
  const readBefore = async (r: Radio): Promise<Before> => {
    const before = {
      power: await fsapi(r.ip, 'GET', 'sys.power'),
      mode: await fsapi(r.ip, 'GET', 'sys.mode'),
      vol: await fsapi(r.ip, 'GET', 'sys.audio.volume'),
      mute: await fsapi(r.ip, 'GET', 'sys.audio.mute'),
    };
    if (before.power && before.mode !== 4294967295) {
      lastMode.set(r.ip, before.mode);
    }
    return before;
  };

  // o = Probealarm (25.12.): nur ms lang, mit eigener (leiser) Lautstärke, ohne Schleife
  const playOn = async (r: Radio, sound: Sound, my: number, o?: {ms: number; vol: number}): Promise<boolean> => {
    const me = myIp(r.ip);
    if (!me) {
      throw new Error('eigene Adresse unbekannt');
    }
    const url = `http://${me}:${PORT}/${token}/${sound}.m4a`;
    const before = await readBefore(r);
    const steps = (await fsapi(r.ip, 'GET', 'sys.caps.volumeSteps').catch(() => 33)) || 33;
    let started = false;
    try {
      await fsapi(r.ip, 'SET', 'sys.audio.mute', 1);
      const meta = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="1" parentID="0" restricted="1"><dc:title>thalixcrypt</dc:title><upnp:class>object.item.audioItem.musicTrack</upnp:class><res protocolInfo="http-get:*:audio/mp4:*">${url}</res></item></DIDL-Lite>`;
      await soap(r.ip, 'SetAVTransportURI', `<CurrentURI>${url}</CurrentURI><CurrentURIMetaData>${esc(meta)}</CurrentURIMetaData>`);
      await sleep(1500);
      await soap(r.ip, 'Play', '<Speed>1</Speed>');
      let state = '';
      for (let i = 0; i < 10 && state !== 'PLAYING' && job === my; i++) {
        await sleep(1000);
        state = (/<CurrentTransportState>(\w+)/.exec(await soap(r.ip, 'GetTransportInfo')) || [])[1] || '';
      }
      if (state !== 'PLAYING') {
        throw new Error(job === my ? 'Radio spielt nicht' : 'abgebrochen');
      }
      started = true;
      await fsapi(r.ip, 'SET', 'sys.audio.volume', Math.round((steps - 1) * (o ? o.vol : VOLUME[sound])));
      await fsapi(r.ip, 'SET', 'sys.audio.mute', 0);
      // bis der Ton zu Ende ist oder ein neuer Ton/Stopp kommt. Sirene läuft immer wieder von vorn, bis jemand
      // reagiert (User 18.11.: „nach 3 Minuten hat der Einbrecher freie Bahn“), zur Sicherheit max. 30 Min. (Urlaub, Handys aus)
      const loop = o ? undefined : LOOP[sound];
      const until = Date.now() + (o ? o.ms : loop ?? 10e3); // Beeps ~4 s inkl. 2 s Stille vorweg
      let tick = 0;
      while (job === my && Date.now() < until) {
        await sleep(1000);
        if (!loop || ++tick % 3 === 0) {
          const st = (/<CurrentTransportState>(\w+)/.exec(await soap(r.ip, 'GetTransportInfo').catch(() => '')) || [])[1];
          if (st && st !== 'PLAYING' && st !== 'TRANSITIONING') {
            if (!loop) {
              break;
            }
            await soap(r.ip, 'Play', '<Speed>1</Speed>').catch(() => null); // Datei zu Ende → nochmal
          }
        }
      }
    } finally {
      await restore(r, before, my);
      opts.log(`Töne: ${sound}${o ? ' (Probe)' : ''} auf ${r.ip} ${started ? 'gespielt' : 'nicht gespielt'}, Radio zurückgesetzt.`);
    }
    return started;
  };

  // ---------- Durchsage (23.11., User: „ich spreche eine Nachricht und diese spielt zuhause ab“)
  const names = new Map<string, string>();
  const fsapiText = async (ip: string, node: string) => {
    const r = await fetch(`http://${ip}/fsapi/GET/netRemote.${node}?pin=${pin}`, {signal: AbortSignal.timeout(5000)});
    const t = await r.text();
    return /<status>FS_OK/.test(t) ? ((/<value><c8_array>([^<]*)/.exec(t) || [])[1] || '').trim() : '';
  };
  // Liste für die App: alle gefundenen Radios mit dem Namen, den das Radio selbst trägt; off = spielt nicht mit,
  // sb = steht auf Standby (nur Anzeige)
  const radioList = async () => {
    if (!all.length) {
      await refresh();
    }
    const out: {id: string; n: string; off?: boolean; sb?: boolean}[] = [];
    for (const r of all) {
      const pw = await fsapi(r.ip, 'GET', 'sys.power').catch(() => -1);
      out.push({id: r.ip, n: names.get(r.ip) || 'Radio ' + r.ip.split('.').pop(), ...(isOff(r.ip) ? {off: true} : {}), ...(pw === 0 ? {sb: true} : {})});
    }
    // gleiche Namen (z. B. zweimal „KENWOOD CR-ST100S“) unterscheidbar machen
    return out.map(x => (out.filter(y => y.n === x.n).length > 1 ? {...x, n: `${x.n} (${x.id.split('.').pop()})`} : x));
  };
  // Einträge, mit denen ein Radio in der Abschalt-Liste steht (zum Wieder-Einschalten alle entfernen)
  const keysOf = (ip: string) => [ip, rids.get(ip) || '', (names.get(ip) || '').toLowerCase()].filter(Boolean);
  // umbenennen: Name wird im Radio selbst gespeichert (wie in der Radio-App UNDOK)
  const rename = async (ip: string, n: string) => {
    if (!all.some(r => r.ip === ip)) {
      throw new Error('Radio unbekannt');
    }
    const r = await fetch(`http://${ip}/fsapi/SET/netRemote.sys.info.friendlyName?pin=${pin}&value=${encodeURIComponent(n)}`, {signal: AbortSignal.timeout(5000)});
    if (!/<status>FS_OK/.test(await r.text())) {
      throw new Error('Radio lehnt den Namen ab');
    }
    names.set(ip, n);
  };
  const state = async (ip: string) => (/<CurrentTransportState>(\w+)/.exec(await soap(ip, 'GetTransportInfo').catch(() => '')) || [])[1] || '';
  // eine Datei abspielen und warten, bis sie zu Ende ist. false = Radio wurde dabei ausgeschaltet (Standby gedrückt)
  const playFile = async (r: Radio, name: string, maxMs: number, vol: number, my: number, first: boolean, alive: () => boolean) => {
    const url = `http://${myIp(r.ip)}:${PORT}/${token}/${name}.m4a`;
    if (first) {
      await fsapi(r.ip, 'SET', 'sys.audio.mute', 1); // erst stumm, sonst läuft kurz der zuletzt gehörte Sender
      // Test 23.11.: ein Radio im Standby spielt die Datei zwar ab, meldet aber weiter „aus“ → das galt als „Standby
      // gedrückt“ und die Durchsage brach nach dem Gong ab. Darum vorher richtig einschalten (stumm).
      if ((await fsapi(r.ip, 'GET', 'sys.power').catch(() => 1)) === 0) {
        await fsapi(r.ip, 'SET', 'sys.power', 1).catch(() => null);
        await sleep(2500);
        await fsapi(r.ip, 'SET', 'sys.audio.mute', 1).catch(() => null);
      }
    }
    const meta = `<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/"><item id="1" parentID="0" restricted="1"><dc:title>thalixcrypt</dc:title><upnp:class>object.item.audioItem.musicTrack</upnp:class><res protocolInfo="http-get:*:audio/mp4:*">${url}</res></item></DIDL-Lite>`;
    await soap(r.ip, 'SetAVTransportURI', `<CurrentURI>${url}</CurrentURI><CurrentURIMetaData>${esc(meta)}</CurrentURIMetaData>`);
    await sleep(1200);
    await soap(r.ip, 'Play', '<Speed>1</Speed>');
    let st = '';
    for (let i = 0; i < 10 && st !== 'PLAYING' && job === my; i++) {
      await sleep(1000);
      st = await state(r.ip);
    }
    if (st !== 'PLAYING') {
      throw new Error(job === my ? 'Radio spielt nicht' : 'abgebrochen');
    }
    if (first) {
      await fsapi(r.ip, 'SET', 'sys.audio.volume', vol);
      await fsapi(r.ip, 'SET', 'sys.audio.mute', 0);
    }
    const until = Date.now() + maxMs + 8000;
    let seenOn = false; // „aus“ zählt nur, wenn das Radio vorher als „an“ gemeldet war (= wirklich Standby gedrückt)
    while (job === my && alive() && Date.now() < until) {
      await sleep(1000);
      const p = await fsapi(r.ip, 'GET', 'sys.power').catch(() => -1);
      if (p === 1) {
        seenOn = true;
      } else if (p === 0 && seenOn) {
        return false;
      }
      const s2 = await state(r.ip);
      if (s2 && s2 !== 'PLAYING' && s2 !== 'TRANSITIONING') {
        break;
      }
    }
    return true;
  };
  const GONG_MS = 4700;
  type SayCb = {round: (n: number, next: number | undefined, radios: string[]) => void; heard: (ip: string) => void; end: (why: 'heard' | 'none' | 'stop' | 'err', err?: string) => void};
  let sayStop: ((why: 'heard' | 'stop') => void) | null = null;
  // Sprachnachricht (m4a) mit Gong vorweg auf den gewählten Radios, `rounds`-mal, dazwischen `pause` ab dem Ende der Runde
  // (23.11.: vorher 60 s von Anfang zu Anfang – bei kurzer Nachricht viel zu lange Wartezeit).
  // Standby am Radio (während der Wiedergabe oder in der Pause dazwischen – das Radio bleibt dafür an) = gehört.
  // Ein Alarm-Ton (play) hat Vorrang und beendet die Durchsage.
  const announce = (data: Buffer, o: {ids?: string[]; rounds: number; pause: number; ms: number; vol: number}, cb: SayCb) => {
    const my = ++job;
    const prev = busy;
    let why: 'heard' | 'stop' | null = null;
    sayStop = w => {
      why = why ?? w;
    };
    busy = (async () => {
      await prev;
      if (job !== my) {
        cb.end('stop');
        return;
      }
      await refresh(); // immer frisch suchen: ein Radio kann beim letzten Suchen stromlos gewesen sein
      const sel = radios.filter(r => !o.ids?.length || o.ids.includes(r.ip)).filter(r => myIp(r.ip));
      if (!sel.length || !files.has('gong')) {
        cb.end('err', sel.length ? 'Gong fehlt' : 'kein Radio erreichbar');
        return;
      }
      files.set('say', data);
      serve();
      const before = new Map<string, Before>();
      const steps = new Map<string, number>();
      const live = new Set<string>();
      for (const r of sel) {
        try {
          before.set(r.ip, await readBefore(r));
          steps.set(r.ip, (await fsapi(r.ip, 'GET', 'sys.caps.volumeSteps').catch(() => 33)) || 33);
          live.add(r.ip);
        } catch (e: any) {
          opts.log(`Durchsage: ${r.ip} nicht erreichbar – ${e?.message || e}`);
        }
      }
      let heardIp = '';
      const off = (ip: string) => {
        if (!heardIp) {
          heardIp = ip;
          opts.log(`Durchsage: Standby an ${ip} gedrückt – gehört.`);
          cb.heard(ip);
        }
      };
      try {
        for (let n = 1; n <= o.rounds && job === my && !why && !heardIp && live.size; n++) {
          const use = sel.filter(r => live.has(r.ip));
          // geschätzt: Gong (~4,7 s) + Nachricht + Pause; nach der Runde kommt die genaue Zeit
          cb.round(n, n < o.rounds ? Date.now() + GONG_MS + o.ms + o.pause : undefined, use.map(r => r.ip));
          await Promise.all(use.map(async r => {
            try {
              const vol = Math.round(((steps.get(r.ip) ?? 33) - 1) * o.vol);
              const alive = () => !why && !heardIp; // Knopf/Nachricht/Stopp oder Standby an einem anderen Radio → sofort aufhören
              if (!(await playFile(r, 'gong', 4000, vol, my, n === 1, alive)) || (alive() && !(await playFile(r, 'say', o.ms, vol, my, false, alive)))) {
                off(r.ip);
              }
              await soap(r.ip, 'Stop').catch(() => null);
            } catch (e: any) {
              if (job === my) {
                opts.log(`Durchsage: Runde ${n} auf ${r.ip} ging nicht – ${e?.message || e}`);
                live.delete(r.ip);
              }
            }
          }));
          // Pause bis zur nächsten Runde: Radio bleibt an (still), damit Standby als „gehört“ erkannt wird
          const t1 = Date.now() + o.pause;
          if (n < o.rounds && job === my && !why && !heardIp && live.size) {
            cb.round(n, t1, use.filter(r => live.has(r.ip)).map(r => r.ip));
          }
          while (n < o.rounds && job === my && !why && !heardIp && Date.now() < t1) {
            await sleep(1000);
            for (const r of use) {
              if (live.has(r.ip) && (await fsapi(r.ip, 'GET', 'sys.power').catch(() => 1)) === 0) {
                off(r.ip);
              }
            }
          }
        }
      } finally {
        files.delete('say');
        sayStop = null;
        // Ergebnis gleich melden (das Zurücksetzen dauert bis zu 30 s)
        const w = why as 'heard' | 'stop' | null;
        cb.end(heardIp || w === 'heard' ? 'heard' : w === 'stop' || job !== my ? 'stop' : live.size ? 'none' : 'err', live.size ? undefined : 'kein Radio hat gespielt');
        // alter Zustand zurück; wer Standby gedrückt hat, bleibt aus (wie ein vorher ausgeschaltetes Radio)
        await Promise.all(sel.filter(r => before.has(r.ip)).map(r => {
          const b = before.get(r.ip) as Before;
          return restore(r, r.ip === heardIp ? {...b, power: 0} : b, my).catch(() => null);
        }));
      }
    })();
  };

  return {
    start() {
      if (!files.size) {
        opts.log('Töne: keine Ton-Dateien gefunden – Radio-Töne aus.');
        return;
      }
      serve();
      refresh();
      setInterval(refresh, 10 * 60e3); // 23.11.: 30 Min. waren zu lang (Radio wieder am Strom, aber noch nicht gefunden)
    },
    // spielt den Ton auf allen gefundenen Radios; ein neuer Ton (oder stop) beendet den alten
    play(sound: Sound) {
      if (!files.size) {
        return;
      }
      const my = ++job;
      const prev = busy;
      busy = (async () => {
        await prev; // alter Ton muss erst sein Radio zurückgesetzt haben
        if (job !== my) {
          return;
        }
        if (!radios.length) {
          await refresh();
        }
        await Promise.all(radios.map(r => playOn(r, sound, my).catch(e => opts.log(`Töne: ${sound} auf ${r.ip} ging nicht – ${e?.message || e}`))));
      })();
    },
    stop() {
      job++;
    },
    // Probealarm (25.12.): Ton kurz und leise auf allen mitspielenden Radios; Antwort = Namen, wo er lief / nicht lief
    async test(sound: Sound, ms: number, vol: number): Promise<{ok: string[]; no: string[]}> {
      const list = await radioList().catch(() => []);
      const name = (ip: string) => list.find(x => x.id === ip)?.n || 'Radio ' + ip.split('.').pop();
      if (!files.size || !radios.length) {
        return {ok: [], no: radios.map(r => name(r.ip))};
      }
      const my = ++job;
      const prev = busy;
      const res = {ok: [] as string[], no: [] as string[]};
      const run = (async () => {
        await prev;
        await Promise.all(radios.map(r => playOn(r, sound, my, {ms, vol}).then(ok => res[ok ? 'ok' : 'no'].push(name(r.ip))).catch(e => {
          res.no.push(name(r.ip));
          opts.log(`Töne: Probe auf ${r.ip} ging nicht – ${e?.message || e}`);
        })));
      })();
      busy = run;
      await run;
      return res;
    },
    radioList,
    count: () => radios.length, // mitspielende Radios (für die Zeile „laufen im Haus“ auf der Karte)
    rename,
    keysOf,
    ridOf: (ip: string) => rids.get(ip) || '',
    // nach Änderung der Abschalt-Liste: sofort neu einteilen (ohne neue Suche)
    reapply: apply,
    // „Neu suchen“ aus der App: höchstens alle 20 s wirklich suchen
    async find() {
      if (Date.now() - lastFind > 20e3) {
        lastFind = Date.now();
        await refresh();
      }
    },
    announce,
    // Durchsage beenden: 'heard' (Knopf in Home Assistant / Nachricht an den Rufer) oder 'stop' (Rufer)
    sayEnd(why: 'heard' | 'stop') {
      sayStop?.(why);
    },
  };
}
