// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Das eine Verschlüsselungs-Verfahren von thalixcrypt: MLS mit X-Wing (X25519 + ML-KEM-768), AES-256-GCM, SHA-512,
// Ed25519-Signaturen. Rein JavaScript (noble), siehe subtleShim.ts.
import * as mls from 'ts-mls';

export const SUITE = 'MLS_256_XWING_AES256GCM_SHA512_Ed25519';
let implP: Promise<mls.CiphersuiteImpl> | null = null;
export const suite = () =>
  (implP ??= mls.getCiphersuiteImpl(mls.getCiphersuiteFromName(SUITE), mls.nobleCryptoProvider));
