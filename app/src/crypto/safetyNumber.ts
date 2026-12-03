// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Sicherheitsnummer (0.18): aus den echten Signatur-Schlüsseln beider Handys (MLS, Ed25519).
// Prinzip wie bei Signal: pro Person 30 Ziffern aus 5200-fach gehashtem Schlüssel + Name,
// beide Hälften nach Name sortiert → beide Handys errechnen dieselben 60 Ziffern (12 Blöcke à 5).
// Stimmen die Zahlen überein, hat niemand (auch nicht der Server) andere Schlüssel untergeschoben.
import {sha256, sha512} from '@noble/hashes/sha2.js';
import {toHex} from './b64';

declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
const ITER = 5200;

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function half(name: string, key: Uint8Array): string[] {
  let h: Uint8Array = concat(new Uint8Array([0, 1]), key, new TextEncoder().encode(name.toLowerCase()));
  for (let i = 0; i < ITER; i++) {
    h = sha512(concat(h, key));
  }
  const blocks: string[] = [];
  for (let i = 0; i < 6; i++) {
    let v = 0;
    for (let j = 0; j < 5; j++) {
      v = v * 256 + h[i * 5 + j]; // 40 Bit passen genau in eine JS-Zahl
    }
    blocks.push(String(v % 100000).padStart(5, '0'));
  }
  return blocks;
}

type Side = {name: string; key: Uint8Array};
const sorted = (a: Side, b: Side) => (a.name.toLowerCase() <= b.name.toLowerCase() ? [a, b] : [b, a]);

export function safetyNumber(a: Side, b: Side): string[] {
  const [x, y] = sorted(a, b);
  return [...half(x.name, x.key), ...half(y.name, y.key)];
}

// Inhalt des QR-Codes (zum späteren Scannen): Prüfwert über beide Schlüssel
export function safetyQrText(a: Side, b: Side): string {
  const [x, y] = sorted(a, b);
  return 'orbicrypt:sn:1:' + toHex(sha256(concat(x.key, y.key))).slice(0, 48);
}
