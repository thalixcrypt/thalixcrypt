// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zuhause – Fernbedienung (03.11., User-Entwurf docs/entwuerfe/zuhause-fernbedienung-4.png). Gemeinsam für App und Add-on.
// Oben wählt man das Gerät; die Tasten gehen an dieses Gerät (Lautstärke + Stumm immer an den Onkyo).
// Pro Taste gilt: per BroadLink angelernt (Infrarot) → das; sonst, wenn möglich, übers WLAN (Fernseher, Onkyo).
// Angelernte Tasten merkt sich das Add-on (remote.json), die Codes selbst liegen in Home Assistant (BroadLink-Speicher).

export type RcDev = 'tv' | 'onkyo' | 'sat' | 'firetv';
export const RC_DEVS: RcDev[] = ['tv', 'onkyo', 'sat', 'firetv'];
export const RC_DEV_NAME: Record<RcDev, string> = {tv: 'Fernseher', onkyo: 'Onkyo', sat: 'SAT-Receiver', firetv: 'Fire TV'};

// feste Tasten (eigene Tasten heißen x1 … x8)
export const RC_KEYS = [
  'power', 'mute', 'back', 'home', 'input', 'menu',
  'rew', 'pause', 'play', 'stop', 'ff',
  'up', 'down', 'left', 'right', 'ok',
  'volup', 'voldn', 'chup', 'chdn',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'epg', 'info', 'red', 'green', 'yellow', 'blue', 'text', 'exit', 'list', 'source',
  'in_cbl', 'in_tv', // Onkyo: Eingang SAT-Receiver (CBL/SAT) bzw. Fernseher (User 03.11.)
] as const;
export type RcKey = (typeof RC_KEYS)[number];
export const RC_KEY_NAME: Record<RcKey, string> = {
  power: 'Power', mute: 'Stumm', back: 'Zurück', home: 'Home', input: 'CBL/TV', menu: 'Menü',
  rew: 'Zurückspulen', pause: 'Pause', play: 'Abspielen', stop: 'Stop', ff: 'Vorspulen',
  up: 'Pfeil hoch', down: 'Pfeil runter', left: 'Pfeil links', right: 'Pfeil rechts', ok: 'OK',
  volup: 'Lauter', voldn: 'Leiser', chup: 'Programm +', chdn: 'Programm −',
  0: '0', 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9',
  epg: 'EPG', info: 'Info', red: 'Rot', green: 'Grün', yellow: 'Gelb', blue: 'Blau', text: 'Text', exit: 'Exit', list: 'Liste', source: 'Quelle',
  in_cbl: 'CBL', in_tv: 'TV',
};
export const MAX_CUSTOM = 8;
export const validKey = (k: unknown): k is string => typeof k === 'string' && ((RC_KEYS as readonly string[]).includes(k) || /^x[1-8]$/.test(k));
export const validDev = (d: unknown): d is RcDev => typeof d === 'string' && (RC_DEVS as string[]).includes(d);
// Diese Tasten gehen immer an den Onkyo (User 03.11.: „immer Onkyo“)
export const ONKYO_ALWAYS = ['volup', 'voldn', 'mute'];

// Fernseher (Samsung) übers WLAN: Tastennamen für remote.send_command der Samsung-Anbindung
export const TV_KEYS: Partial<Record<RcKey, string>> = {
  power: 'KEY_POWER', back: 'KEY_RETURN', home: 'KEY_HOME', input: 'KEY_SOURCE', menu: 'KEY_MENU',
  rew: 'KEY_REWIND', pause: 'KEY_PAUSE', play: 'KEY_PLAY', stop: 'KEY_STOP', ff: 'KEY_FF',
  up: 'KEY_UP', down: 'KEY_DOWN', left: 'KEY_LEFT', right: 'KEY_RIGHT', ok: 'KEY_ENTER',
  chup: 'KEY_CHUP', chdn: 'KEY_CHDOWN',
  0: 'KEY_0', 1: 'KEY_1', 2: 'KEY_2', 3: 'KEY_3', 4: 'KEY_4', 5: 'KEY_5', 6: 'KEY_6', 7: 'KEY_7', 8: 'KEY_8', 9: 'KEY_9',
  epg: 'KEY_GUIDE', info: 'KEY_INFO', red: 'KEY_RED', green: 'KEY_GREEN', yellow: 'KEY_YELLOW', blue: 'KEY_CYAN',
  text: 'KEY_TTX_MIX', exit: 'KEY_EXIT', list: 'KEY_CH_LIST', source: 'KEY_SOURCE',
};
// Fire TV übers WLAN (05.11.): Android-Tastencodes für androidtv.adb_command „input keyevent <n>“; Power macht das Add-on per turn_on/turn_off
export const FIRETV_KEYS: Partial<Record<RcKey, number>> = {
  back: 4, home: 3, menu: 82,
  rew: 89, pause: 85, play: 85, stop: 86, ff: 90,
  up: 19, down: 20, left: 21, right: 22, ok: 23,
  chup: 166, chdn: 167,
  0: 7, 1: 8, 2: 9, 3: 10, 4: 11, 5: 12, 6: 13, 7: 14, 8: 15, 9: 16,
  epg: 172, info: 165, red: 183, green: 184, yellow: 185, blue: 186,
};
// Onkyo übers WLAN (Home-Assistant-Befehle)
export const ONKYO_NET = ['power', 'volup', 'voldn', 'mute', 'in_cbl', 'in_tv'];
// Onkyo-Eingänge: passender Eintrag aus der Quellenliste von Home Assistant (z. B. „VIDEO2 ··· CBL/SAT“, „TV“)
export const ONKYO_INPUT: Record<string, RegExp> = {in_cbl: /CBL/i, in_tv: /^TV$/i};

// Was die App vom Bot bekommt. devs = vorhandene Geräte: net = geht übers WLAN, ir = angelernt, on = Gerät ist an;
// x = eigene Tasten; bl = BroadLink vorhanden (Anlernen möglich); res = Ergebnis des letzten Anlernens
export type RcDevView = {net: string[]; ir: string[]; on?: boolean};
export type RcCustom = {k: string; n: string};
export type RcView = {v: number; bl: boolean; devs: Partial<Record<RcDev, RcDevView>>; x: Partial<Record<RcDev, RcCustom[]>>; res?: {d: RcDev; k: string; ok: boolean; at: number}};

const keys = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter(validKey))].slice(0, 60) : []);
export function validRcView(x: any): RcView | null {
  if (!x || typeof x !== 'object' || typeof x.v !== 'number' || typeof x.bl !== 'boolean' || !x.devs || typeof x.devs !== 'object') {
    return null;
  }
  const devs: RcView['devs'] = {};
  const cx: RcView['x'] = {};
  for (const d of RC_DEVS) {
    const v = x.devs[d];
    if (v && typeof v === 'object') {
      devs[d] = {net: keys(v.net), ir: keys(v.ir), ...(typeof v.on === 'boolean' ? {on: v.on} : {})};
    }
    const c = x.x?.[d];
    if (Array.isArray(c)) {
      cx[d] = c.filter((e: any) => e && /^x[1-8]$/.test(e.k) && typeof e.n === 'string').slice(0, MAX_CUSTOM).map((e: any) => ({k: e.k, n: e.n.slice(0, 20)}));
    }
  }
  const r = x.res;
  const res = r && validDev(r.d) && validKey(r.k) && typeof r.ok === 'boolean' && typeof r.at === 'number' ? {d: r.d, k: r.k, ok: r.ok, at: r.at} : undefined;
  return {v: x.v, bl: x.bl, devs, x: cx, ...(res ? {res} : {})};
}
// Taste verfügbar? (übers WLAN oder angelernt). Fernseher-Power übers WLAN geht nur zum AUSschalten.
export function canSend(view: RcView, d: RcDev, k: string): boolean {
  const v = view.devs[d];
  if (!v) {
    return false;
  }
  if (v.ir.includes(k)) {
    return true;
  }
  if (d === 'tv' && k === 'power') {
    return !!v.on && v.net.includes(k);
  }
  return v.net.includes(k);
}
