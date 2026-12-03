// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {useEffect, useState} from 'react';
import {media, openPhoto} from './photo';

// Profilbilder (0.37, User 13.10.): nur Kontakte sehen sie, Ende-zu-Ende verschlüsselt.
// Auf dem Handy liegt jedes Bild verschlüsselt im privaten App-Ordner ("av_<name>"), der Schlüssel im Chat-Speicher (meta).
// Angezeigt wird es nur entschlüsselt im Arbeitsspeicher.

export const AVATAR_SIDE = 320; // Pixel – klein genug für schnelles Verschicken, scharf genug für Kopf + Liste

// Dateiname zu einem Kontakt (Usernamen sind A-Z, 0-9, _ und . → Punkt wird -)
export const avatarFile = (key: string) => 'av_' + key.toLowerCase().replace(/\./g, '-');
export const MY_AVATAR = 'av__me';
// Gruppenbild (04.11.): von einem Admin gesetzt, bei allen Mitgliedern gleich
export const groupPicFile = (gid: string) => 'gp_' + gid.replace(/[^A-Za-z0-9_-]/g, '-');
// Eigenes Bild für einen Kontakt (0.84, User 24.10.): nur auf diesem Handy, ersetzt das Bild des Kontakts in der Anzeige
export const ownPicFile = (key: string) => 'ov_' + key.toLowerCase().replace(/\./g, '-');

const cache = new Map<string, string>(); // Datei → data:-Adresse
const listeners = new Set<() => void>();
let rev = 0;

export function forgetAvatar(file?: string) {
  if (file) {
    cache.delete(file);
  } else {
    cache.clear();
  }
  rev++;
  listeners.forEach(l => l());
}

async function load(file: string, key: string): Promise<string | null> {
  const hit = cache.get(file);
  if (hit) {
    return hit;
  }
  const sealed = await media.read(file);
  if (!sealed) {
    return null;
  }
  try {
    const uri = 'data:image/jpeg;base64,' + openPhoto(sealed, key);
    cache.set(file, uri);
    return uri;
  } catch {
    return null;
  }
}

// Bild zu Datei + Schlüssel; aktualisiert sich, wenn ein neues Bild ankommt
export function useAvatar(file?: string, key?: string): string | null {
  const [uri, setUri] = useState<string | null>(file ? cache.get(file) ?? null : null);
  const [r, setR] = useState(rev);
  useEffect(() => {
    const l = () => setR(rev);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  useEffect(() => {
    let alive = true;
    if (!file || !key) {
      setUri(null);
      return;
    }
    load(file, key).then(u => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [file, key, r]);
  return uri;
}
