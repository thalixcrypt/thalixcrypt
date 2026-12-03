// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Einrichtungsseite des Add-ons „thalixcrypt Server“ (1.0.0, User 30.11.) – erscheint in Home Assistant links als
// „thalixcrypt Server“ (Ingress). Zeigt, unter welchen Adressen die App den Server erreicht, mit QR-Code:
// thalixcrypt://server?u=<adresse>&fp=<fingerabdruck>. Die App vertraut danach genau diesem Zertifikat.
// Nur über Home Assistant erreichbar (Anfragen kommen vom Ingress-Gateway 172.30.32.2), nicht aus dem Heimnetz.
import http from 'node:http';
import os from 'node:os';
import {makeQr, qrPath} from '../../app/src/lib/qr';

const PORT = Number(process.env.THX_PORT) || 8790;
const FP = (process.env.THX_FP || '').toLowerCase();
const OWN = process.env.THX_OWN === '1';
const PUSH = process.env.THX_PUSH !== 'false';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]!);

type Addr = {url: string; kind: 'home' | 'ts' | 'other'};
function addresses(): Addr[] {
  const out: Addr[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.internal || a.family !== 'IPv4' || /^(docker|hassio|veth)/.test(name) || a.address.startsWith('172.30.')) {
        continue;
      }
      const ts = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) || name.startsWith('tailscale');
      const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      out.push({url: `https://${a.address}:${PORT}`, kind: ts ? 'ts' : home ? 'home' : 'other'});
    }
  }
  return out.sort((a, b) => (a.kind === 'home' ? -1 : 1) - (b.kind === 'home' ? -1 : 1));
}

function qrSvg(text: string): string {
  const g = makeQr(text);
  const n = g.length;
  return `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges"><rect x="-3" y="-3" width="${n + 6}" height="${n + 6}" fill="#fff"/><path d="${qrPath(g)}" fill="#000"/></svg>`;
}

const T = {
  de: {
    title: 'Dein thalixcrypt-Server läuft',
    lead: 'So verbindest du die App: In thalixcrypt auf der Anmelde-Seite unten „Server · ändern“ tippen (bestehende Konten: Einstellungen → Server) und den QR-Code scannen.',
    home: 'Im Heimnetz',
    ts: 'Über Tailscale (auch unterwegs)',
    other: 'Weitere Adresse',
    fp: 'Fingerabdruck des Zertifikats',
    fpHint: 'Die App vertraut nur einem Server mit genau diesem Fingerabdruck. Wer den QR-Code nicht scannen kann, vergleicht die ersten und letzten Zeichen.',
    own: 'Du nutzt ein eigenes Zertifikat. Gib in der App die Adresse ein, für die es ausgestellt ist (z. B. https://zuhause.example.de:' + PORT + ').',
    pushOn: 'Benachrichtigungen: über thalixcrypt.de – nur „Neue Nachricht“, ohne Inhalt, ohne Absender, ohne Namen.',
    pushOff: 'Benachrichtigungen: aus. Dein Server spricht nicht mit thalixcrypt.de. Neue Nachrichten siehst du, wenn du die App öffnest.',
    away: 'Von unterwegs erreichst du den Server nur über eine eigene Verbindung ins Heimnetz, z. B. das Add-on „Tailscale“ oder dein VPN. Portfreigaben im Router sind nicht nötig.',
    none: 'Keine Adresse gefunden – ist Home Assistant mit dem Netzwerk verbunden?',
  },
  en: {
    title: 'Your thalixcrypt server is running',
    lead: 'To connect the app: on the thalixcrypt sign-in screen tap “Server · change” at the bottom (existing accounts: Settings → Server) and scan the QR code.',
    home: 'In your home network',
    ts: 'Via Tailscale (also on the go)',
    other: 'Other address',
    fp: 'Certificate fingerprint',
    fpHint: 'The app only trusts a server with exactly this fingerprint. If you can’t scan, compare the first and last characters.',
    own: 'You use your own certificate. Enter the address it was issued for in the app (e.g. https://home.example.com:' + PORT + ').',
    pushOn: 'Notifications: via thalixcrypt.de – only “New message”, no content, no sender, no names.',
    pushOff: 'Notifications: off. Your server never talks to thalixcrypt.de. You see new messages when you open the app.',
    away: 'On the go, the server is only reachable through your own connection into your home network, e.g. the “Tailscale” add-on or your VPN. No port forwarding needed.',
    none: 'No address found – is Home Assistant connected to the network?',
  },
};

function page(lang: 'de' | 'en'): string {
  const t = T[lang];
  const fpShow = FP.match(/.{1,4}/g)?.join(' ') ?? '';
  const cards = addresses()
    .map(a => {
      const link = `thalixcrypt://server?u=${encodeURIComponent(a.url)}${OWN ? '' : `&fp=${FP}`}`;
      return `<div class="card"><h2>${t[a.kind]}</h2><div class="qr">${qrSvg(link)}</div><div class="addr">${esc(a.url)}</div></div>`;
    })
    .join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>thalixcrypt Server</title><style>
body{margin:0;background:#0E0E0C;color:#F2F2EE;font-family:system-ui,-apple-system,sans-serif;padding:24px 18px 40px}
h1{font-size:26px;margin:0 0 6px}h1 i{display:inline-block;width:11px;height:11px;background:#BDFC4D;border-radius:3px;margin-right:10px}
p{color:#cfd0c8;line-height:1.5;max-width:760px}
.grid{display:flex;flex-wrap:wrap;gap:16px;margin:18px 0}
.card{background:#1b1c17;border:1px solid #2c2e25;border-radius:18px;padding:16px;width:260px}
.card h2{font-size:15px;margin:0 0 10px;color:#BDFC4D;letter-spacing:.3px}
.qr svg{width:100%;height:auto;border-radius:10px;display:block}
.addr{font-family:ui-monospace,Menlo,monospace;font-size:13px;margin-top:10px;word-break:break-all}
.fp{font-family:ui-monospace,Menlo,monospace;font-size:14px;background:#1b1c17;border-radius:12px;padding:12px;max-width:740px;word-spacing:4px;line-height:1.7}
.note{background:#1d2410;border-radius:12px;padding:12px 14px;max-width:740px;color:#dfe9c8}
.off{background:#2b2012;color:#f0c98a}
</style></head><body><h1><i></i>${t.title}</h1><p>${t.lead}</p>
<div class="grid">${cards || `<p>${t.none}</p>`}</div>
${OWN ? `<p class="note">${t.own}</p>` : `<h3>${t.fp}</h3><div class="fp">${fpShow}</div><p>${t.fpHint}</p>`}
<p class="note ${PUSH ? '' : 'off'}">${PUSH ? t.pushOn : t.pushOff}</p>
<p>${t.away}</p></body></html>`;
}

http
  .createServer((req, res) => {
    const from = req.socket.remoteAddress || '';
    if (!/^(::ffff:)?172\.30\.32\.2$/.test(from) && !/^(::ffff:)?127\.0\.0\.1$|^::1$/.test(from)) {
      res.writeHead(403).end();
      return;
    }
    const lang = /^de\b/i.test(String(req.headers['accept-language'] || '')) ? 'de' : 'en';
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    res.end(page(lang));
  })
  .listen(8791, () => console.log('Einrichtungsseite bereit (Home Assistant → thalixcrypt Server)'));
