// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import type {SosInfo} from '../data/mockData';
import {validPairMsg, type PairMsg} from '../home/haPair';
import {validDev, validKey, validRcView, type RcDev, type RcView} from '../home/haRemote';
// Inhalt eines "Umschlags" (das, was der Server zustellt, aber nicht lesen soll).
//
// "p0:" = der Inhalt als Text. Verschlüsselt wird er ab 0.18 (Einzelchats) bzw. 0.19 (Gruppen) in
// e2eTransport.ts mit MLS, bevor er das Handy verlässt – hier steht nur, WAS im Umschlag steht.

// sec = gehört in den Geheimen Bereich. Steht NUR im Umschlag-Inhalt (wird mit MLS verschlüsselt),
// der Server erfährt also nie, was geheim ist (ab 0.11; ältere Versionen ignorieren das Feld).
export type Content =
  | {t: 'msg'; text: string; ts: number; sec?: boolean; fwd?: boolean; ttl?: number; ta?: number; gp?: number; photo?: PhotoRef; att?: AttRef; r?: Quote; sos?: SosInfo; hal?: HomeAlarm} // Text/Foto (hal = Notfall-Meldung vom Zuhause-Bot, 03.11.) (fwd = weitergeleitet, ttl = verschwindet nach ms, 0.30)
  | {t: 'ttl'; ms: number; sec?: boolean; at?: number} // Zeit für verschwindende Nachrichten im Chat geändert (0.30); at/ta = wann (0.48)
  | {t: 'read'; ids: string[]} // Lesebestätigung (zwei Häkchen)
  | {t: 'del'; sec: boolean; at?: number} // nur diesen Chat für beide löschen (der Kontakt hat noch den anderen Bereich)
  | {t: 'clear'; sec: boolean; at: number; why?: 'kill' | 'pin'} // Kill-Switch (0.81): alle Nachrichten dieses Chats bis „at“ für beide weg – Kontakt bleibt; why (0.96): Totenkopf oder 3× falsche PIN → Hinweis beim Gegenüber
  | {t: 'move'; at: number} // Einzelchat für beide in den Geheimen Bereich verschoben (26.10., Tester): alles bis „at“ wandert von offen nach geheim
  | {t: 'unsend'; ids: string[]} // Nachrichten für alle löschen (langes Tippen, ab 0.15)
  | {t: 'gmeta'; name: string; sec: boolean} // Gruppe: Name + Bereich (steht nur im Umschlag, nie beim Server)
  | {t: 'edit'; id: string; text: string} // eigene Nachricht bearbeitet (0.16)
  | {t: 'react'; id: string; emoji: string} // Reaktion; leer = zurückgenommen (0.16)
  | {t: 'verify'; code: string; n?: string} // n = Zufallszahl aus dem Prüf-Link (0.131); Prüf-Link geöffnet, Codes stimmen überein → auch beim anderen grün (0.19)
  | {t: 'note'; n: unknown} // geteilte Notiz: ganzer Stand, wird in notes/model.ts geprüft (0.24)
  | {t: 'note-del'; id: string} // geteilte Notiz für alle gelöscht (0.24)
  | {t: 'avatar-req'} // „schick mir bitte dein Profilbild“ – falls es nie angekommen ist (0.46)
  | {t: 'gmeta-req'} // Gruppe: „wie heißt die Gruppe?“ – falls der Name nie angekommen ist (0.47)
  | {t: 'ha-req'; p?: string[]; l?: 'de' | 'en' | 'uk'} // l = App-Sprache (29.12., Meldungen des Zuhauses); Zuhause (01.11.): App bittet den Home-Assistant-Bot um den aktuellen Stand (= Nachhol-Weg, bei jedem Öffnen); p = Handys für „Zu Hause“ (02.11.)
  | {t: 'ha-net-req'} // App → Bot: Geräteliste der FRITZ!Box (02.11.), App fragt bei jedem Öffnen der Liste = Nachhol-Weg
  | {t: 'ha-net'; devs: HaNetDev[]} // Bot → App: Geräteliste (nicht gespeichert)
  | {t: 'ha-state'; s: HaState} // Bot → App: Stand der Geräte (wird nicht als Chat-Nachricht gespeichert)
  | {t: 'ha-cmd'; c: HaCmd} // App → Bot: Gerät schalten (Bot prüft gegen eine feste Liste, antwortet mit ha-state)
  | {t: 'ha-scan'} // App → Bot: Geräte im Haus suchen (02.11.)
  | {t: 'ha-add'; key: string} // App → Bot: gefundenes Gerät ohne Passwort einbinden
  | {t: 'ha-scan-res'; r: ScanResult} // Bot → App: Zwischenstand/Ergebnis der Suche (interaktiv, App fragt bei Bedarf neu)
  | {t: 'ha-rules-req'} // App → Bot: Benachrichtigungs-Regeln (03.11.), App fragt bei jedem Öffnen der Seite = Nachhol-Weg
  | {t: 'ha-rules'; r: HaRulesView} // Bot → App: Regeln + wer zur Auswahl steht (nicht gespeichert)
  | {t: 'ha-rules-set'; rules: HaRule[]; ac?: AlarmCfg} // ac = Einstellungen der Alarmanlage (19.12., nur Verwalter). App → Bot: geänderte Regeln; Bot antwortet mit ha-rules (App wiederholt, bis die neue Fassung da ist)
  | {t: 'ha-arm'; on: boolean; m?: ArmMode; code?: string} // code (24.12.) = Code für Alarmo, wird nicht gespeichert // m = Nacht/Abwesend (19.12., ältere Add-ons: immer Nacht). App → Bot: Alarmanlage ein/aus (03.11.); Antwort = ha-state mit Eintrag k 'thx' (App wiederholt bei Ausbleiben)
  | {t: 'ha-ack'; id: string; how: 'me' | 'false'} // App → Bot: „Ich kümmere mich“ / „Fehlalarm“ zu einer Notfall-Meldung; kommt die Wiederholung trotzdem, schickt die App es erneut
  | {t: 'ha-rc-req'} // App → Bot: Fernbedienung (03.11.) – welche Tasten gehen; App fragt bei jedem Öffnen und nach dem Anlernen = Nachhol-Weg
  | {t: 'ha-rc'; r: RcView} // Bot → App: Tasten pro Gerät + Ergebnis des Anlernens (nicht gespeichert)
  | {t: 'ha-rc-key'; d: RcDev; k: string} // App → Bot: Taste drücken (keine Antwort; geht sie verloren, drückt man nochmal)
  | {t: 'ha-rc-learn'; d: RcDev; k: string; n?: string} // App → Bot: Taste anlernen (n = Name einer eigenen Taste); Antwort ha-rc mit res
  | {t: 'ha-rc-del'; d: RcDev; k: string} // App → Bot: eigene Taste (x1–x8) entfernen (06.11.); Antwort ha-rc. Nachhol-Weg: steht sie danach noch drin, schickt die App erneut
  | {t: 'ha-fam-req'} // App → Bot: Familie (18.11.), App fragt bei jedem Öffnen der Zuhause-Seite = Nachhol-Weg
  | {t: 'ha-fam'; f: FamView} // Bot → App: Familie – Besitzer alle, andere nur sich selbst (nicht gespeichert)
  | {t: 'ha-fam-set'; s: FamSet} // App (nur Besitzer) → Bot: einladen/Art ändern/entfernen; Antwort ha-fam (App wiederholt, bis die Liste passt)
  | {t: 'ha-notes-req'} // App → Bot: Meldungen-Liste (19.11.), App fragt bei jedem Öffnen der Zuhause-Seite = Nachhol-Weg; der Bot merkt sich daran, dass diese App die Liste kennt
  | {t: 'ha-notes'; l: HomeNote[]} // Bot → App: die letzten Meldungen für mich (Hinweise der Stufe 3 kommen nur noch so, ohne Ton; nicht gespeichert)
  | {t: 'ha-say'; r: SayReq} // App → Bot: Durchsage (23.11.) – Aufnahme liegt verschlüsselt im Fotofach; ohne Antwort schickt die App nach 20 s erneut
  | {t: 'ha-say-req'} // App → Bot: Radios + Stand meiner Durchsage; bei jedem Öffnen der Zuhause-Seite und alle 15 s, solange sie läuft = Nachhol-Weg
  | {t: 'ha-say-stop'; id: string; by?: string} // App → Bot: Durchsage stoppen; by = Familienmitglied hat mir geschrieben → gilt als gehört
  | {t: 'ha-say-st'; v: SayView} // Bot → App: Radios + Stand (nicht gespeichert)
  | {t: 'ha-radio'; r: RadioSet} // App → Bot: Radio an/aus, umbenennen, neu suchen (24.11.); Antwort ha-say-st. Nachhol-Weg: zeigt die Liste die Änderung nicht, schickt die App erneut (max. 3)
  | {t: 'ha-kind'; id: string; k: 'door' | 'window' | 'motion'} // App → Bot: neuer Kontakt (meldet nur „Öffnung“) ist Tür/Fenster (24.11.), seit 24.12. auch Tür ↔ Fenster ändern (nur Verwalter); Antwort ha-state. Nachhol-Weg: steht er danach noch als Öffnung drin, schickt die App erneut (max. 3)
  | {t: 'ha-snd-test'; k: RuleKind} // App → Bot (25.12.): Probealarm im Haus, 3 Sek. leise (nur Verwalter); Antwort ha-snd-res
  | {t: 'ha-snd-res'; r: SndRes} // Bot → App: wo der Probealarm gespielt hat (kein Nachhol-Weg nötig, siehe haRules)
  | {t: 'ha-err'; e: HomeErrKind; n?: string; m?: string} // Bot → App (24.11.): ha = Add-on erreicht Home Assistant nicht (kommt bei jeder Anfrage erneut = Nachhol-Weg), cmd = Befehl fehlgeschlagen, deny = Befehl abgelehnt (beides nur Hinweis; geht er verloren, sieht man am Stand, dass sich nichts geändert hat)
  | {t: 'fam-sec'; s: string} // Besitzer → Familienmitglied (31.12.): Geheimnis, mit dem es sich beim Zuhause ausweist (home/homeFamKey.ts, alle 6 Std. erneut)
  | {t: 'ha-pair'; p: PairMsg} // beide Richtungen (31.12.): Schlüssel beim Verbinden prüfen, Ablauf + Nachhol-Weg siehe home/haPair.ts
  | {t: 'ha-mon-req'} // App → Bot: Überwachung intern (14.12.), App fragt bei jedem Öffnen der Seite = Nachhol-Weg
  | {t: 'ha-mon'; v: MonView} // Bot → App: Stand der Überwachung (nicht gespeichert)
  | {t: 'ha-mon-set'; s: MonSet} // App → Bot: Auswahl ändern; App schickt erneut, solange ha-mon die Änderung nicht zeigt (max. 3)
  | {t: 'ha-upd-req'} // App → Bot: Updates (Bereich Home Assistant, 21.12.), App fragt bei jedem Öffnen = Nachhol-Weg
  | {t: 'ha-upd'; v: UpdView} // Bot → App: offene Updates + Zeitplan (nicht gespeichert)
  | {t: 'ha-upd-set'; s: UpdSet} // App → Bot: einplanen/abbrechen; App schickt erneut, solange ha-upd die Änderung nicht zeigt (max. 3)
  | {t: 'ha-zb'; r: ZbReq} // App → Bot: Funk-Gerät koppeln (23.12.): start/stop/set; App fragt mit req alle paar Sekunden, solange die Seite offen ist = Nachhol-Weg
  | {t: 'ha-zb-st'; v: ZbView} // Bot → App: Kopplung läuft?, neu gefundene Geräte, Räume (nicht gespeichert)
  | {t: 'ha-flow'; r: FlowReq} // App → Bot: Gerät mit Anmeldung einrichten (23.12.): start/step/stop; App fragt mit req, solange das Fenster offen ist = Nachhol-Weg
  | {t: 'ha-flow-st'; v: FlowView} // Bot → App: aktueller Schritt/Ergebnis der Einrichtung (nicht gespeichert)
  | {t: 'ha-auto'; r: AutoReq} // App → Bot: Zeitpläne + Tasten-Regeln (24.12.); App fragt mit req, solange eine Regel-Seite offen ist, Änderungen bis zu 3× = Nachhol-Weg
  | {t: 'ha-auto-st'; v: AutoView} // Bot → App: alle Regeln + Anlernen (nicht gespeichert)
  | {t: 'ha-edit'; r: EditReq} // App → Bot: Namen, Räume, neu verbinden (24.12.); App fragt mit req beim Öffnen + solange Räume/Name offen, Änderungen bis zu 3× = Nachhol-Weg
  | {t: 'ha-edit-st'; v: EditView} // Bot → App: Räume, Geräte ohne Antwort (nicht gespeichert)
  | {t: 'ha-gone'} // Bot → App: du wurdest aus diesem Zuhause entfernt (Nachhol-Weg: Bot antwortet so auf jede Zuhause-Anfrage von dir)
  | CallSignal // Anruf-Vermittlung (0.33), nur Ende-zu-Ende angenommen
  | AvatarMsg // Profilbild (0.37): Fotofach-Kennung + Schlüssel, oder entfernt
  | GroupPicMsg // Gruppenbild (04.11.): nur von Admins angenommen
  | {t: 'gpic-req'}; // Gruppe: „schick mir das Gruppenbild“ – Nachhol-Weg, ausgelöst über msg.gp

import type {CallSignal} from '../calls/callManager';
import {validHaNet, validHaState, validScan, type HaNetDev, type HaState, type HaCmd, type ScanResult} from '../home/haModel';
import {validFamSet, validFamView, type FamSet, type FamView} from '../home/haFamily';
import {validRadioSet, validSayReq, validSayView, type RadioSet, type SayReq, type SayView} from '../home/haSay';
import {validMonSet, validMonView, type MonSet, type MonView} from '../home/haMon';
import {validUpdSet, validUpdView, type UpdSet, type UpdView} from '../home/haUpd';
import {validAutoReq, validAutoView, type AutoReq, type AutoView} from '../home/haAuto';
import {validEditReq, validEditView, type EditReq, type EditView} from '../home/haEdit';
import {validFlowReq, validFlowView, validZbReq, validZbView, type FlowReq, type FlowView, type ZbReq, type ZbView} from '../home/haSetup';
import type {HomeErrKind} from '../home/homeStore';
import {HOUSE_SOUND, validAlarmCfg, validHomeAlarm, validHomeNotes, validRules, validRulesView, validSndRes, type AlarmCfg, type ArmMode, type HaRule, type HaRulesView, type HomeAlarm, type HomeNote, type RuleKind, type SndRes} from '../home/haRules';

const PREFIX = 'p0:';

// Foto (0.30): Kennung im Fotofach des Servers + eigener Schlüssel (Base64, 32 Byte) + Größe in Pixeln
// Antwort/Zitat (0.40): auf welche Nachricht sich eine Nachricht bezieht (Text gekürzt, Foto nur als Hinweis)
export type Quote = {id?: string; from: string; text: string; photo?: boolean};
function validQuote(q: unknown): Quote | undefined {
  const x = q as Quote | null;
  if (!x || typeof x.from !== 'string' || typeof x.text !== 'string' || !/^[A-Za-z0-9_.]{1,40}$/.test(x.from)) {
    return undefined;
  }
  return {
    ...(typeof x.id === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(x.id) ? {id: x.id} : {}),
    from: x.from,
    text: x.text.slice(0, 300),
    ...(x.photo === true ? {photo: true} : {}),
  };
}

// Profilbild (0.37): v = Version (Zeitstempel), del = Bild entfernt
export type GroupPicMsg = {t: 'gpic'; v: number; id?: string; k?: string; del?: boolean};
export type AvatarMsg = {t: 'avatar'; v: number; id?: string; k?: string; del?: boolean};

export type PhotoRef = {id: string; k: string; w: number; h: number; c?: string}; // c = Bildunterschrift (0.32)
function validPhoto(p: unknown): PhotoRef | undefined {
  const x = p as PhotoRef | null;
  const size = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 10000;
  return x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{24}$/.test(x.id) && typeof x.k === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(x.k) && size(x.w) && size(x.h)
    ? {id: x.id, k: x.k, w: x.w, h: x.h, ...(typeof x.c === 'string' && x.c.trim() ? {c: x.c.slice(0, 2000)} : {})}
    : undefined;
}

// Anhang (0.51): Sprachnachricht, Datei oder Video – eigenes Feld, damit ältere Apps es nicht als Foto anzeigen
// (die sehen nur den Text, z.B. „🎤 Sprachnachricht (0:12)“)
export type AttRef = {id: string; k: string; m: 'voice' | 'file' | 'video'; d?: number; n?: string; mt?: string; sz?: number; w?: number; h?: number; th?: string};
function validAtt(p: unknown): AttRef | undefined {
  const x = p as AttRef | null;
  // id mit 32 Zeichen = große Datei (0.56) – ältere Apps lehnen sie ab und zeigen nur den Text
  if (!x || typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{24}(?:[A-Za-z0-9_-]{8})?$/.test(x.id) || typeof x.k !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(x.k)) {
    return undefined;
  }
  if (x.m !== 'voice' && x.m !== 'file' && x.m !== 'video') {
    return undefined;
  }
  const num = (n: unknown, max: number) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : undefined);
  const d = num(x.d, 6 * 3600 * 1000);
  const sz = num(x.sz, 110 * 1024 * 1024);
  const w = num(x.w, 10000);
  const h = num(x.h, 10000);
  return {
    id: x.id,
    k: x.k,
    m: x.m,
    ...(d !== undefined ? {d} : {}),
    ...(typeof x.n === 'string' && x.n.trim() ? {n: x.n.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 120)} : {}),
    ...(typeof x.mt === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(x.mt) ? {mt: x.mt.slice(0, 100)} : {}),
    ...(sz !== undefined ? {sz} : {}),
    ...(w ? {w} : {}),
    ...(h ? {h} : {}),
    ...(typeof x.th === 'string' && x.th.length < 40000 && /^[A-Za-z0-9+/=]+$/.test(x.th) ? {th: x.th} : {}),
  };
}

// Verschwindende Nachrichten (User 12.10.): 1 Std · 1 Tag · 1 Woche · 4 Wochen (Standard)
export const TTL_OPTIONS = [3600000, 86400000, 7 * 86400000, 28 * 86400000];
export const TTL_DEFAULT = 28 * 86400000;
// Zeitpunkt einer Timer-Änderung (0.48) – nur plausible Werte
function validAt(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 1.7e12 && v < Date.now() + 86400000 ? v : undefined;
}

export function validTtl(v: unknown): number | undefined {
  return typeof v === 'number' && TTL_OPTIONS.includes(v) ? v : undefined;
}
export function ttlLabel(ms: number | undefined): string {
  return ms === 3600000 ? '1 Stunde' : ms === 86400000 ? '1 Tag' : ms === 7 * 86400000 ? '1 Woche' : '4 Wochen';
}

// SOS-Notruf (26.10.): nur Zahlen in sinnvollen Grenzen
function validSos(x: any): SosInfo | undefined {
  if (!x || typeof x !== 'object') {
    return undefined;
  }
  if (x.end === true) {
    return {end: true};
  }
  const ok = typeof x.lat === 'number' && typeof x.lon === 'number' && Math.abs(x.lat) <= 90 && Math.abs(x.lon) <= 180;
  return ok ? {lat: x.lat, lon: x.lon, ...(typeof x.acc === 'number' && x.acc > 0 && x.acc < 1e6 ? {acc: x.acc} : {})} : {};
}

export function seal(c: Content): string {
  return PREFIX + JSON.stringify(c);
}

export function open(payload: string): Content | null {
  try {
    if (!payload.startsWith(PREFIX)) {
      return null; // unbekanntes Format (z.B. von einer neueren App-Version)
    }
    const c = JSON.parse(payload.slice(PREFIX.length));
    if (c && c.t === 'msg' && typeof c.text === 'string') {
      return {t: 'msg', text: c.text.slice(0, 20000), ts: Number(c.ts) || Date.now(), sec: c.sec === true, fwd: c.fwd === true, ttl: validTtl(c.ttl), ta: validAt(c.ta), gp: validAt(c.gp), photo: validPhoto(c.photo), att: validAtt(c.att), r: validQuote(c.r), sos: validSos(c.sos), hal: validHomeAlarm(c.hal)};
    }
    if (c && c.t === 'ttl' && validTtl(c.ms)) {
      return {t: 'ttl', ms: validTtl(c.ms) as number, sec: c.sec === true, at: validAt(c.at)};
    }
    if (c && c.t === 'del') {
      return {t: 'del', sec: c.sec === true, ...(validAt(c.at) ? {at: validAt(c.at)} : {})};
    }
    if (c && c.t === 'clear' && validAt(c.at)) {
      return {t: 'clear', sec: c.sec === true, at: validAt(c.at) as number, ...(c.why === 'kill' || c.why === 'pin' ? {why: c.why} : {})};
    }
    if (c && c.t === 'move' && validAt(c.at)) {
      return {t: 'move', at: validAt(c.at) as number};
    }
    if (c && c.t === 'unsend' && Array.isArray(c.ids)) {
      return {t: 'unsend', ids: c.ids.filter((x: unknown) => typeof x === 'string').slice(0, 500)};
    }
    if (c && c.t === 'gmeta' && typeof c.name === 'string') {
      return {t: 'gmeta', name: c.name.trim().slice(0, 40) || 'Gruppe', sec: c.sec === true};
    }
    if (c && c.t === 'edit' && typeof c.id === 'string' && typeof c.text === 'string' && c.text.trim()) {
      return {t: 'edit', id: c.id, text: c.text.slice(0, 20000)};
    }
    if (c && c.t === 'react' && typeof c.id === 'string' && typeof c.emoji === 'string') {
      return {t: 'react', id: c.id, emoji: [...c.emoji].slice(0, 8).join('')}; // ein Emoji (auch zusammengesetzte)
    }
    if (c && c.t === 'verify' && typeof c.code === 'string' && /^[0-9a-f]{16,64}$/.test(c.code)) {
      return {t: 'verify', code: c.code, ...(typeof c.n === 'string' && /^[0-9a-f]{16}$/.test(c.n) ? {n: c.n} : {})};
    }
    if (c && c.t === 'note' && c.n && typeof c.n === 'object') {
      return {t: 'note', n: c.n};
    }
    if (c && c.t === 'note-del' && typeof c.id === 'string' && c.id.length <= 40) {
      return {t: 'note-del', id: c.id};
    }
    if (c && c.t === 'call' && typeof c.cid === 'string' && /^[0-9a-f]{24}$/.test(c.cid)) {
      if (c.a === 'offer' && typeof c.sdp === 'string' && c.sdp.length < 40000) {
        return {t: 'call', a: 'offer', cid: c.cid, sdp: c.sdp, ts: Number(c.ts) || 0, sec: c.sec === true, ...(c.v === true ? {v: true} : {})}; // v = Video (0.51)
      }
      if (c.a === 'answer' && typeof c.sdp === 'string' && c.sdp.length < 40000) {
        return {t: 'call', a: 'answer', cid: c.cid, sdp: c.sdp};
      }
      if (c.a === 'end' || c.a === 'decline' || c.a === 'busy') {
        return {t: 'call', a: c.a, cid: c.cid};
      }
      return null;
    }
    if (c && c.t === 'avatar' && typeof c.v === 'number' && c.v >= 0 && c.v < Date.now() + 86400000) { // 0.140: keine Fantasie-Versionen (sonst nie mehr ein neues Bild)
      if (c.del === true) {
        return {t: 'avatar', v: c.v, del: true};
      }
      if (typeof c.id === 'string' && /^[A-Za-z0-9_-]{24}$/.test(c.id) && typeof c.k === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(c.k)) {
        return {t: 'avatar', v: c.v, id: c.id, k: c.k};
      }
      return null;
    }
    if (c && c.t === 'gmeta-req') {
      return {t: 'gmeta-req'};
    }
    if (c && c.t === 'gpic' && typeof c.v === 'number' && c.v >= 0 && c.v < Date.now() + 86400000) { // 0.140: keine Fantasie-Versionen (sonst nie mehr ein neues Bild)
      if (c.del === true) {
        return {t: 'gpic', v: c.v, del: true};
      }
      if (typeof c.id === 'string' && /^[A-Za-z0-9_-]{24}$/.test(c.id) && typeof c.k === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(c.k)) {
        return {t: 'gpic', v: c.v, id: c.id, k: c.k};
      }
      return null;
    }
    if (c && c.t === 'gpic-req') {
      return {t: 'gpic-req'};
    }
    if (c && c.t === 'ha-req') {
      const p = Array.isArray(c.p) ? c.p.filter((x: unknown) => typeof x === 'string').slice(0, 12).map((x: string) => x.slice(0, 100)) : null;
      const l = c.l === 'de' || c.l === 'en' || c.l === 'uk' ? {l: c.l as 'de' | 'en' | 'uk'} : {};
      return p?.length ? {t: 'ha-req', p, ...l} : {t: 'ha-req', ...l};
    }
    if (c && c.t === 'ha-net-req') {
      return {t: 'ha-net-req'};
    }
    if (c && c.t === 'ha-net') {
      const devs = validHaNet(c.devs);
      return devs ? {t: 'ha-net', devs} : null;
    }
    if (c && c.t === 'ha-scan') {
      return {t: 'ha-scan'};
    }
    if (c && c.t === 'ha-add' && typeof c.key === 'string') {
      return {t: 'ha-add', key: c.key.slice(0, 80)};
    }
    if (c && c.t === 'ha-scan-res') {
      const r = validScan(c.r);
      return r ? {t: 'ha-scan-res', r} : null;
    }
    if (c && c.t === 'ha-rules-req') {
      return {t: 'ha-rules-req'};
    }
    if (c && c.t === 'ha-rules') {
      const r = validRulesView(c.r);
      return r ? {t: 'ha-rules', r} : null;
    }
    if (c && c.t === 'ha-rules-set' && Array.isArray(c.rules)) {
      // Personen prüft der Bot gegen seine Liste; hier nur Form und Größe
      return {t: 'ha-rules-set', rules: validRules(c.rules, [...new Set(c.rules.flatMap((r: any) => (Array.isArray(r?.u) ? r.u : [])).filter((x: unknown) => typeof x === 'string').map((x: string) => x.toLowerCase().slice(0, 30)))].slice(0, 20) as string[], ''), ...(c.ac ? {ac: validAlarmCfg(c.ac)} : {})};
    }
    if (c && c.t === 'ha-arm' && typeof c.on === 'boolean') {
      return {t: 'ha-arm', on: c.on, ...(c.m === 'away' || c.m === 'night' || c.m === 'home' ? {m: c.m} : {}), ...(typeof c.code === 'string' && /^[A-Za-z0-9]{1,20}$/.test(c.code) ? {code: c.code} : {})};
    }
    if (c && c.t === 'ha-ack' && typeof c.id === 'string' && (c.how === 'me' || c.how === 'false')) {
      return {t: 'ha-ack', id: c.id.slice(0, 40), how: c.how};
    }
    if (c && c.t === 'ha-rc-req') {
      return {t: 'ha-rc-req'};
    }
    if (c && c.t === 'ha-rc') {
      const r = validRcView(c.r);
      return r ? {t: 'ha-rc', r} : null;
    }
    if (c && c.t === 'ha-rc-key' && validDev(c.d) && validKey(c.k)) {
      return {t: 'ha-rc-key', d: c.d, k: c.k};
    }
    if (c && c.t === 'ha-fam-req') {
      return {t: 'ha-fam-req'};
    }
    if (c && c.t === 'ha-fam') {
      const f = validFamView(c.f);
      return f ? {t: 'ha-fam', f} : null;
    }
    if (c && c.t === 'ha-fam-set') {
      const fs = validFamSet(c.s);
      return fs ? {t: 'ha-fam-set', s: fs} : null;
    }
    if (c && c.t === 'ha-gone') {
      return {t: 'ha-gone'};
    }
    if (c && c.t === 'ha-say') {
      const r = validSayReq(c.r);
      return r ? {t: 'ha-say', r} : null;
    }
    if (c && c.t === 'ha-say-req') {
      return {t: 'ha-say-req'};
    }
    if (c && c.t === 'ha-say-stop' && typeof c.id === 'string' && c.id.length <= 40) {
      return {t: 'ha-say-stop', id: c.id, ...(typeof c.by === 'string' && /^[a-z0-9_.]{3,30}$/.test(c.by) ? {by: c.by} : {})};
    }
    if (c && c.t === 'ha-radio') {
      const r = validRadioSet(c.r);
      return r ? {t: 'ha-radio', r} : null;
    }
    if (c && c.t === 'ha-snd-test' && HOUSE_SOUND.includes(c.k)) {
      return {t: 'ha-snd-test', k: c.k};
    }
    if (c && c.t === 'ha-snd-res') {
      const r = validSndRes(c.r);
      return r ? {t: 'ha-snd-res', r} : null;
    }
    if (c && c.t === 'ha-kind' && typeof c.id === 'string' && /^binary_sensor\.[a-z0-9_]{1,80}$/.test(c.id) && (c.k === 'door' || c.k === 'window' || c.k === 'motion')) {
      return {t: 'ha-kind', id: c.id, k: c.k};
    }
    if (c && c.t === 'ha-zb') {
      const r = validZbReq(c.r);
      return r ? {t: 'ha-zb', r} : null;
    }
    if (c && c.t === 'ha-zb-st') {
      const v = validZbView(c.v);
      return v ? {t: 'ha-zb-st', v} : null;
    }
    if (c && c.t === 'ha-flow') {
      const r = validFlowReq(c.r);
      return r ? {t: 'ha-flow', r} : null;
    }
    if (c && c.t === 'ha-flow-st') {
      const v = validFlowView(c.v);
      return v ? {t: 'ha-flow-st', v} : null;
    }
    if (c && c.t === 'ha-auto') {
      const r = validAutoReq(c.r);
      return r ? {t: 'ha-auto', r} : null;
    }
    if (c && c.t === 'ha-auto-st') {
      const v = validAutoView(c.v);
      return v ? {t: 'ha-auto-st', v} : null;
    }
    if (c && c.t === 'ha-edit') {
      const r = validEditReq(c.r);
      return r ? {t: 'ha-edit', r} : null;
    }
    if (c && c.t === 'ha-edit-st') {
      const v = validEditView(c.v);
      return v ? {t: 'ha-edit-st', v} : null;
    }
    if (c && c.t === 'ha-upd-req') {
      return {t: 'ha-upd-req'};
    }
    if (c && c.t === 'ha-upd') {
      const v = validUpdView(c.v);
      return v ? {t: 'ha-upd', v} : null;
    }
    if (c && c.t === 'ha-upd-set') {
      const u = validUpdSet(c.s);
      return u ? {t: 'ha-upd-set', s: u} : null;
    }
    if (c && c.t === 'ha-mon-req') {
      return {t: 'ha-mon-req'};
    }
    if (c && c.t === 'ha-mon') {
      const v = validMonView(c.v);
      return v ? {t: 'ha-mon', v} : null;
    }
    if (c && c.t === 'ha-mon-set') {
      const m = validMonSet(c.s);
      return m ? {t: 'ha-mon-set', s: m} : null;
    }
    if (c && c.t === 'fam-sec') {
      return typeof c.s === 'string' && /^[0-9a-f]{32}$/.test(c.s) ? {t: 'fam-sec', s: c.s} : null;
    }
    if (c && c.t === 'ha-pair') {
      const m = validPairMsg(c.p);
      return m ? {t: 'ha-pair', p: m} : null;
    }
    if (c && c.t === 'ha-err' && (c.e === 'ha' || c.e === 'cmd' || c.e === 'deny')) {
      return {t: 'ha-err', e: c.e, ...(typeof c.n === 'string' ? {n: c.n.slice(0, 40)} : {}), ...(typeof c.m === 'string' ? {m: c.m.slice(0, 120)} : {})};
    }
    if (c && c.t === 'ha-say-st') {
      const v = validSayView(c.v);
      return v ? {t: 'ha-say-st', v} : null;
    }
    if (c && c.t === 'ha-notes-req') {
      return {t: 'ha-notes-req'};
    }
    if (c && c.t === 'ha-notes') {
      const l = validHomeNotes(c.l);
      return l ? {t: 'ha-notes', l} : null;
    }
    if (c && c.t === 'ha-rc-del' && validDev(c.d) && typeof c.k === 'string' && /^x[1-8]$/.test(c.k)) {
      return {t: 'ha-rc-del', d: c.d, k: c.k};
    }
    if (c && c.t === 'ha-rc-learn' && validDev(c.d) && validKey(c.k)) {
      return {t: 'ha-rc-learn', d: c.d, k: c.k, ...(typeof c.n === 'string' && c.n.trim() ? {n: c.n.trim().slice(0, 20)} : {})};
    }
    if (c && c.t === 'ha-state') {
      const st = validHaState(c.s);
      return st ? {t: 'ha-state', s: st} : null;
    }
    if (c && c.t === 'ha-cmd' && c.c && typeof c.c === 'object') {
      const x = c.c;
      return typeof x.d === 'string' && typeof x.sv === 'string' && typeof x.e === 'string'
        ? {t: 'ha-cmd', c: {d: x.d.slice(0, 40), sv: x.sv.slice(0, 40), e: x.e.slice(0, 100), ...(typeof x.x === 'number' || typeof x.x === 'string' ? {x: typeof x.x === 'string' ? x.x.slice(0, 40) : x.x} : {})}}
        : null;
    }
    if (c && c.t === 'avatar-req') {
      return {t: 'avatar-req'};
    }
    if (c && c.t === 'read' && Array.isArray(c.ids)) {
      return {t: 'read', ids: c.ids.filter((x: unknown) => typeof x === 'string').slice(0, 500)};
    }
    return null;
  } catch {
    return null;
  }
}
