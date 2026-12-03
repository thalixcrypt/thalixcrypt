// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Schlanke Krypto-Grundbausteine für die Verschlüsselung (0.18, User-Entscheidung 11.10.: "Weg A").
//
// ts-mls (MLS-Verschlüsselung) erwartet die Browser-Kryptografie "crypto.subtle", die React Native fehlt.
// Gebraucht werden nur wenige Funktionen (beim Probelauf aufgezeichnet): SHA-2, HMAC, HKDF, AES-GCM,
// Ed25519-Prüfung. Diese bilden wir hier mit den noble-Bibliotheken nach (unabhängig geprüft, reines JS).
// Alles andere wirft absichtlich einen Fehler, damit nichts unbemerkt "irgendwie" läuft.
// Zufall kommt NICHT von hier, sondern aus react-native-get-random-values (echter Zufall des Handys).
// Selbsttest gegen die echte Kryptografie: node test/subtleShim.test.mjs

import {sha256, sha384, sha512} from '@noble/hashes/sha2.js';
import {hmac} from '@noble/hashes/hmac.js';
import {hkdf} from '@noble/hashes/hkdf.js';
import {gcm} from '@noble/ciphers/aes.js';
import {ed25519} from '@noble/curves/ed25519.js';

type Alg = string | {name: string; hash?: string | {name: string}; [k: string]: unknown};
type ShimKey = {
  type: 'secret' | 'public' | 'private';
  extractable: boolean;
  algorithm: {name: string; hash?: {name: string}; length?: number};
  usages: string[];
  _raw: Uint8Array;
};

const HASHES = {'SHA-256': sha256, 'SHA-384': sha384, 'SHA-512': sha512} as const;
type HashName = keyof typeof HASHES;

function notSupported(what: string): never {
  const e = new Error(`subtleShim: ${what} wird nicht unterstützt`);
  e.name = 'NotSupportedError';
  throw e;
}

function bytes(src: unknown): Uint8Array {
  if (src instanceof Uint8Array) {
    return src;
  }
  if (src instanceof ArrayBuffer) {
    return new Uint8Array(src);
  }
  if (ArrayBuffer.isView(src)) {
    return new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
  }
  return notSupported('Datenformat');
}

// Ed25519-Privatschlüssel im PKCS#8-Format (so tauscht ts-mls ihn aus): feste 16 Byte Kopf + 32 Byte Schlüssel
const PKCS8_ED25519_HEAD = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20]);

function randomBytes(n: number) {
  const g = globalThis as unknown as {crypto?: {getRandomValues?: (a: Uint8Array) => Uint8Array}};
  if (!g.crypto?.getRandomValues) {
    return notSupported('Zufall (react-native-get-random-values fehlt)');
  }
  return g.crypto.getRandomValues(new Uint8Array(n));
}

// eigene Kopie als ArrayBuffer (wie WebCrypto)
const out = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;

const algName = (a: Alg) => (typeof a === 'string' ? a : a.name).toUpperCase();

function hashOf(h: unknown): HashName {
  const n = (typeof h === 'string' ? h : (h as {name?: string})?.name ?? '').toUpperCase();
  if (n in HASHES) {
    return n as HashName;
  }
  return notSupported(`Hash ${n}`);
}

function need(key: ShimKey, name: string, usage: string) {
  if (!key || !key._raw || key.algorithm.name !== name || !key.usages.includes(usage)) {
    const e = new Error(`subtleShim: Schlüssel passt nicht (${name}/${usage})`);
    e.name = 'InvalidAccessError';
    throw e;
  }
}

function operationError(): never {
  const e = new Error('subtleShim: Entschlüsseln fehlgeschlagen');
  e.name = 'OperationError';
  throw e;
}

// gleich lange Bytefolgen in konstanter Zeit vergleichen
function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) {
    return false;
  }
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    d |= a[i] ^ b[i];
  }
  return d === 0;
}

export const subtleShim = {
  async digest(alg: Alg, data: unknown): Promise<ArrayBuffer> {
    return out(HASHES[hashOf(alg)](bytes(data)));
  },

  async importKey(format: string, keyData: unknown, alg: Alg, extractable: boolean, usages: string[]): Promise<ShimKey> {
    const name = algName(alg);
    if (format === 'pkcs8' && name === 'ED25519') {
      const der = bytes(keyData);
      if (der.length !== 48 || !sameBytes(der.slice(0, 16), PKCS8_ED25519_HEAD)) {
        notSupported('PKCS#8-Aufbau');
      }
      return {type: 'private', extractable, algorithm: {name: 'Ed25519'}, usages, _raw: der.slice(16)};
    }
    if (format !== 'raw') {
      notSupported(`importKey-Format ${format}`);
    }
    const raw = bytes(keyData).slice();
    switch (name) {
      case 'HMAC': {
        const hash = hashOf((alg as {hash?: unknown}).hash);
        return {type: 'secret', extractable, algorithm: {name, hash: {name: hash}, length: raw.length * 8}, usages, _raw: raw};
      }
      case 'AES-GCM':
        if (![16, 24, 32].includes(raw.length)) {
          notSupported(`AES-Schlüssellänge ${raw.length}`);
        }
        return {type: 'secret', extractable, algorithm: {name, length: raw.length * 8}, usages, _raw: raw};
      case 'HKDF':
        return {type: 'secret', extractable: false, algorithm: {name}, usages, _raw: raw};
      case 'ED25519':
        if (raw.length !== 32) {
          notSupported('Ed25519-Schlüssellänge');
        }
        return {type: 'public', extractable, algorithm: {name: 'Ed25519'}, usages, _raw: raw};
      default:
        return notSupported(`importKey ${name}`);
    }
  },

  async sign(alg: Alg, key: ShimKey, data: unknown): Promise<ArrayBuffer> {
    if (algName(alg) === 'ED25519') {
      need(key, 'Ed25519', 'sign');
      return out(ed25519.sign(bytes(data), key._raw));
    }
    if (algName(alg) !== 'HMAC') {
      notSupported(`sign ${algName(alg)}`);
    }
    need(key, 'HMAC', 'sign');
    return out(hmac(HASHES[key.algorithm.hash!.name as HashName], key._raw, bytes(data)));
  },

  async verify(alg: Alg, key: ShimKey, signature: unknown, data: unknown): Promise<boolean> {
    const name = algName(alg);
    if (name === 'HMAC') {
      need(key, 'HMAC', 'verify');
      const mac = hmac(HASHES[key.algorithm.hash!.name as HashName], key._raw, bytes(data));
      return sameBytes(mac, bytes(signature));
    }
    if (name === 'ED25519') {
      need(key, 'Ed25519', 'verify');
      try {
        return ed25519.verify(bytes(signature), bytes(data), key._raw, {zip215: false}); // streng nach RFC 8032
      } catch {
        return false;
      }
    }
    return notSupported(`verify ${name}`);
  },

  async encrypt(alg: Alg, key: ShimKey, data: unknown): Promise<ArrayBuffer> {
    const a = alg as {name: string; iv: unknown; additionalData?: unknown; tagLength?: number};
    if (algName(alg) !== 'AES-GCM' || (a.tagLength ?? 128) !== 128) {
      notSupported('encrypt (nur AES-GCM mit 128-Bit-Prüfsumme)');
    }
    need(key, 'AES-GCM', 'encrypt');
    const aad = a.additionalData === undefined ? undefined : bytes(a.additionalData);
    return out(gcm(key._raw, bytes(a.iv), aad).encrypt(bytes(data)));
  },

  async decrypt(alg: Alg, key: ShimKey, data: unknown): Promise<ArrayBuffer> {
    const a = alg as {name: string; iv: unknown; additionalData?: unknown; tagLength?: number};
    if (algName(alg) !== 'AES-GCM' || (a.tagLength ?? 128) !== 128) {
      notSupported('decrypt (nur AES-GCM mit 128-Bit-Prüfsumme)');
    }
    need(key, 'AES-GCM', 'decrypt');
    const aad = a.additionalData === undefined ? undefined : bytes(a.additionalData);
    try {
      return out(gcm(key._raw, bytes(a.iv), aad).decrypt(bytes(data)));
    } catch {
      return operationError(); // manipuliert oder falscher Schlüssel
    }
  },

  async deriveBits(alg: Alg, key: ShimKey, length: number): Promise<ArrayBuffer> {
    const a = alg as {name: string; hash: unknown; salt: unknown; info: unknown};
    if (algName(alg) !== 'HKDF' || length % 8 !== 0) {
      notSupported('deriveBits (nur HKDF in ganzen Bytes)');
    }
    need(key, 'HKDF', 'deriveBits');
    return out(hkdf(HASHES[hashOf(a.hash)], key._raw, bytes(a.salt), bytes(a.info), length / 8));
  },

  // nur Ed25519-Schlüsselpaare (Signatur-Schlüssel für MLS)
  async generateKey(alg: Alg, extractable: boolean, usages: string[]) {
    if (!alg || algName(alg) !== 'ED25519') {
      return notSupported('generateKey (nur Ed25519)');
    }
    const secret = randomBytes(32);
    const pub = ed25519.getPublicKey(secret);
    return {
      privateKey: {type: 'private', extractable, algorithm: {name: 'Ed25519'}, usages: usages.filter(u => u === 'sign'), _raw: secret} as ShimKey,
      publicKey: {type: 'public', extractable: true, algorithm: {name: 'Ed25519'}, usages: usages.filter(u => u === 'verify'), _raw: pub} as ShimKey,
    };
  },
  async exportKey(format: string, key: ShimKey): Promise<ArrayBuffer> {
    if (!key?.extractable || key.algorithm?.name !== 'Ed25519') {
      return notSupported('exportKey (nur Ed25519)');
    }
    if (format === 'raw' && key.type === 'public') {
      return out(key._raw);
    }
    if (format === 'pkcs8' && key.type === 'private') {
      const der = new Uint8Array(48);
      der.set(PKCS8_ED25519_HEAD, 0);
      der.set(key._raw, 16);
      return out(der);
    }
    return notSupported(`exportKey ${format}`);
  },
  async deriveKey(): Promise<never> {
    return notSupported('deriveKey');
  },
  async wrapKey(): Promise<never> {
    return notSupported('wrapKey');
  },
  async unwrapKey(): Promise<never> {
    return notSupported('unwrapKey');
  },
};

// In der App einmal beim Start: crypto.subtle bereitstellen, falls es fehlt (React Native).
// Muss NACH 'react-native-get-random-values' laufen (das liefert crypto.getRandomValues).
export function installSubtleShim() {
  const g = globalThis as unknown as {crypto?: {subtle?: unknown; getRandomValues?: unknown}};
  if (!g.crypto) {
    g.crypto = {};
  }
  if (!g.crypto.subtle) {
    g.crypto.subtle = subtleShim;
  }
}
