// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Hermes (JavaScript auf dem Handy) hat TextEncoder, aber keinen TextDecoder. ts-mls braucht ihn.
// Kleiner UTF-8-Decoder nach WHATWG-Regeln: ungültige Bytefolgen werden zu U+FFFD (wie im Browser).
// Selbsttest gegen den echten TextDecoder: node test/textDecoder.test.mjs

function toBytes(input?: unknown): Uint8Array {
  if (input === undefined) {
    return new Uint8Array(0);
  }
  if (input instanceof Uint8Array) {
    return input;
  }
  if (input instanceof ArrayBuffer) {
    return new Uint8Array(input);
  }
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  throw new TypeError('TextDecoder: kein Byte-Puffer');
}

export function decodeUtf8(input?: unknown): string {
  const b = toBytes(input);
  let out = '';
  let chunk: number[] = [];
  const push = (cp: number) => {
    if (cp > 0xffff) {
      cp -= 0x10000;
      chunk.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      chunk.push(cp);
    }
    if (chunk.length > 8000) {
      out += String.fromCharCode(...chunk);
      chunk = [];
    }
  };
  let i = 0;
  // BOM am Anfang überspringen (wie TextDecoder ohne ignoreBOM)
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    i = 3;
  }
  while (i < b.length) {
    const c = b[i];
    if (c < 0x80) {
      push(c);
      i++;
      continue;
    }
    let need = 0;
    let cp = 0;
    let lower = 0x80;
    let upper = 0xbf;
    if (c >= 0xc2 && c <= 0xdf) {
      need = 1;
      cp = c & 0x1f;
    } else if (c >= 0xe0 && c <= 0xef) {
      need = 2;
      cp = c & 0x0f;
      if (c === 0xe0) {
        lower = 0xa0;
      } else if (c === 0xed) {
        upper = 0x9f;
      }
    } else if (c >= 0xf0 && c <= 0xf4) {
      need = 3;
      cp = c & 0x07;
      if (c === 0xf0) {
        lower = 0x90;
      } else if (c === 0xf4) {
        upper = 0x8f;
      }
    } else {
      push(0xfffd);
      i++;
      continue;
    }
    let j = 1;
    for (; j <= need; j++) {
      const n = b[i + j];
      if (n === undefined || n < lower || n > upper) {
        break;
      }
      cp = (cp << 6) | (n & 0x3f);
      lower = 0x80;
      upper = 0xbf;
    }
    if (j <= need) {
      push(0xfffd); // unvollständige Folge: ein Ersatzzeichen, weiter beim ersten ungültigen Byte
      i += j;
      continue;
    }
    push(cp);
    i += need + 1;
  }
  return out + String.fromCharCode(...chunk);
}

export class TextDecoderShim {
  readonly encoding = 'utf-8';
  readonly fatal = false;
  readonly ignoreBOM = false;
  constructor(label = 'utf-8') {
    if (!/^utf-?8$/i.test(label)) {
      throw new RangeError('TextDecoder: nur UTF-8');
    }
  }
  decode(input?: unknown): string {
    return decodeUtf8(input);
  }
}

export function installTextDecoder() {
  const g = globalThis as unknown as {TextDecoder?: unknown};
  if (typeof g.TextDecoder === 'undefined') {
    g.TextDecoder = TextDecoderShim;
  }
}
