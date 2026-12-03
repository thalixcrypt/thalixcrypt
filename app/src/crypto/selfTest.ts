// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
// Selbsttest der Verschlüsselung auf dem Handy (nur Simulator-Version, Profil-Seite):
// zwei Probe-Personen tauschen per MLS (X-Wing = X25519 + ML-KEM) eine Nachricht aus.
// TextEncoder/TextDecoder bringt Hermes mit; die TypeScript-Einstellungen kennen sie nur nicht
declare const TextEncoder: {new (): {encode(s: string): Uint8Array}};
declare const TextDecoder: {new (): {decode(b: Uint8Array): string}};

export async function cryptoSelfTest(): Promise<string> {
  const t0 = Date.now();
  try {
    const m = await import('ts-mls');
    const impl = await m.getCiphersuiteImpl(
      m.getCiphersuiteFromName('MLS_256_XWING_AES256GCM_SHA512_Ed25519'),
      m.nobleCryptoProvider,
    );
    const enc = (s: string) => new TextEncoder().encode(s);
    const kp = (n: string) =>
      m.generateKeyPackage({credentialType: 'basic', identity: enc(n)}, m.defaultCapabilities(), m.defaultLifetime, [], impl);
    const a = await kp('anna');
    const b = await kp('ben');
    const tKeys = Date.now() - t0;
    let ag = await m.createGroup(enc('selbsttest'), a.publicPackage, a.privatePackage, [], impl);
    const c = await m.createCommit({state: ag, cipherSuite: impl}, {extraProposals: [{proposalType: 'add', add: {keyPackage: b.publicPackage}}]});
    ag = c.newState;
    const bg = await m.joinGroup(c.welcome!, b.publicPackage, b.privatePackage, m.emptyPskIndex, impl, ag.ratchetTree);
    const t1 = Date.now();
    const r = await m.createApplicationMessage(ag, enc('Hallo Ben 🔒'), impl);
    const wire = m.encodeMlsMessage({privateMessage: r.privateMessage, wireformat: 'mls_private_message', version: 'mls10'});
    const pm = m.decodeMlsMessage(wire, 0)![0] as {privateMessage: Parameters<typeof m.processPrivateMessage>[1]};
    const res = await m.processPrivateMessage(bg, pm.privateMessage, m.emptyPskIndex, impl);
    const text = new TextDecoder().decode((res as {message: Uint8Array}).message);
    const tMsg = Date.now() - t1;
    return text === 'Hallo Ben 🔒'
      ? `OK · Schlüssel ${tKeys} ms · Nachricht ${tMsg} ms · gesamt ${Date.now() - t0} ms`
      : `FEHLER: falscher Text "${text}"`;
  } catch (e) {
    return 'FEHLER: ' + String((e as Error)?.message ?? e).slice(0, 200);
  }
}
