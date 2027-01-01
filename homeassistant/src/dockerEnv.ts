// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Home Assistant im Docker-Container (30.12., Frage aus der Facebook-Gruppe): dort gibt es keine Add-ons und keinen Supervisor.
// thalixcrypt läuft dann als eigener Container (Ordner docker/) mit HA_URL + HA_TOKEN aus der Datei .env.
// Übersetzt die Einstellungen aus der Umgebung in das, was der Bot schon kennt. Im Add-on (SUPERVISOR_TOKEN) ohne Wirkung.
export type EnvOptions = {server?: string; alarm_sound?: boolean; radio_pin?: string; radio_ignore?: string[]};

// http://192.168.1.10:8123[/…] → ws://192.168.1.10:8123/api/websocket (Unterordner einer Umleitung bleibt erhalten)
export function wsUrl(v: string): string | null {
  const s = v.trim();
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'http://' + s);
    if (!/^(https?|wss?):$/.test(u.protocol) || !u.hostname) {
      return null;
    }
    const p = u.pathname.replace(/\/+$/, '').replace(/\/api(\/websocket)?$/, '');
    return `${/^(https|wss):$/.test(u.protocol) ? 'wss' : 'ws'}://${u.host}${p}/api/websocket`;
  } catch {
    return null;
  }
}

export function dockerEnv(env: Record<string, string | undefined>): {url?: string; token?: string; opts: EnvOptions; error?: string} | null {
  if (env.SUPERVISOR_TOKEN || env.THX_DOCKER !== '1') {
    return null;
  }
  const clean = (v?: string) => (v || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  const url = wsUrl(clean(env.HA_URL));
  const token = clean(env.HA_TOKEN).replace(/^Bearer\s+/i, '');
  const opts: EnvOptions = {};
  if (clean(env.THALIXCRYPT_SERVER)) {
    opts.server = clean(env.THALIXCRYPT_SERVER);
  }
  if (/^(0|false|no|nein|off|aus)$/i.test(clean(env.ALARM_SOUND))) {
    opts.alarm_sound = false;
  }
  if (clean(env.RADIO_PIN)) {
    opts.radio_pin = clean(env.RADIO_PIN);
  }
  const ign = clean(env.RADIO_IGNORE).split(',').map(x => x.trim()).filter(Boolean);
  if (ign.length) {
    opts.radio_ignore = ign;
  }
  if (!clean(env.HA_URL) || !url) {
    return {opts, error: 'HA_URL fehlt oder ist ungültig – Beispiel: HA_URL=http://192.168.1.10:8123 / HA_URL is missing or invalid'};
  }
  if (token.length < 20) {
    return {opts, error: 'HA_TOKEN fehlt – in Home Assistant: Profil → Sicherheit → Langlebige Zugangstoken / HA_TOKEN is missing (profile → Security → Long-lived access tokens)'};
  }
  // 31.12.: im Test stand statt des Schlüssels ein kopierter Befehl in der Datei
  if (!/^[\w.-]+$/.test(token)) {
    return {opts, error: 'HA_TOKEN ist kein Zugangsschlüssel (falsch kopiert?) – bitte neu eintragen / HA_TOKEN does not look like an access token'};
  }
  return {url, token, opts};
}
