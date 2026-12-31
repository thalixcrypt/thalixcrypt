// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
// Zuhause / Home Assistant (01.11., User-Entwurf docs/entwuerfe/zuhause-start.png).
// Gemeinsam für App und Add-on (homeassistant/src/main.ts): was vom Home Assistant in die App geht (kleiner „Stand“)
// und welche Befehle die App schicken darf. Alles läuft Ende-zu-Ende über den Bot-Kontakt (ha-req / ha-state / ha-cmd).

// g = Bereich auf der Seite, k = Art. Nur das Nötigste, damit die Nachricht klein bleibt.
export type HaItem = {
  id: string; // entity_id, z. B. media_player.tx_nr656
  n: string; // Name
  g: 'media' | 'net' | 'switch' | 'alarm' | 'opening' | 'climate' | 'weather' | 'fritz' | 'people' | 'cover' | 'lock';
  k: string; // media | door | window | motion | water (Wassersensor, 06.11.) | conn | switch | light | siren | alarm | climate | weather | info
  st: string; // Zustand (on/off/playing/open …)
  // Alarmo (24.12., Nutzer-Mail): Schild steuert Alarmo – ams = Modi, die Alarmo kann; code 1 = Code zum Ausschalten, 2 = auch zum Einschalten
  via?: 'alarmo'; ams?: string; code?: number;
  nx?: 'thermo' | 'off'; // Tür/Fenster zählt nicht (24.12.): thermo = Fenster-Erkennung eines Thermostats (automatisch), off = vom Verwalter ausgenommen
  vol?: number; // Lautstärke 0..1
  mute?: boolean; // stumm (User 02.11.: Stumm-Knopf bei allen Geräten mit Ton)
  src?: string; // aktuelle Quelle
  srcs?: string[]; // mögliche Quellen
  title?: string; // was läuft
  fav?: string[]; // gespeicherte Sender im Radio (Platz 1 = fav[0]), User 01.11.
  t?: number; // Temperatur
  h?: number; // Luftfeuchtigkeit
  v?: string; // freier Wert (z. B. „1.284“ blockiert)
  // FRITZ!Box (02.11., Entwurf docs/entwuerfe/zuhause-fritzbox-2.png): Internet-Karte k='inet'
  dn?: number; // gerade empfangen, MBit/s
  up?: number; // gerade gesendet, MBit/s
  dmax?: number; // Anschluss höchstens, MBit/s
  umax?: number;
  since?: number; // verbunden seit (ms)
  mon?: number; // diesen Monat empfangen, GB (zählt das Add-on mit)
  monU?: number; // diesen Monat gesendet, GB
  day?: number; // heute empfangen, GB
  from?: number; // seit wann das Add-on mitzählt (ms)
  // Pi-hole (02.11., Entwurf docs/entwuerfe/zuhause-pihole.png): k='pihole' (Schalter = Werbefilter)
  blk?: number; // heute geblockt
  pct?: number; // Anteil geblockt in %
  q?: number; // Anfragen heute
  cl?: number; // Geräte (Clients)
  upd?: number; // Anzahl verfügbarer Updates
  uv?: string[]; // welche Updates, z. B. „Core v6.5 → v6.6“ (01.12., ältere Add-ons schicken nur upd)
  bad?: number; // 1 = Pi-hole antwortet nicht
  a?: string; // Raum aus Home Assistant (02.11., Kategorien-Seiten sortieren danach)
  bat?: number; // Batterie in % (Fenster-/Türsensoren, Außenfühler)
  ts?: number; // Außenfühler (k 'out', 24.12.): letzte Messung (ms) bzw. seit wann er schweigt
  // Server-Puls (15.11., Entwurf docs/entwuerfe/zuhause-server-puls.png): k='srv', g='fritz' (ältere Apps überlesen es)
  ms?: number; // Antwortzeit der letzten Prüfung
  chk?: number; // Zeitpunkt der letzten Prüfung
  hb?: string; // 48 Zeichen = 24 h in halben Stunden: 0 erreichbar, 1 mind. ein Aussetzer, 2 keine Daten
  outs?: number[][]; // Ausfälle [von, bis] (bis 0 = läuft noch)
  // Alarmanlage des Add-ons (k 'thx', id thx.alarm, 19.12.): am = Modus, till = Zeit zum Rausgehen bzw. Ausschalten läuft bis
  am?: 'night' | 'away' | 'home'; // home nur bei Alarmo (24.12.)
  till?: number;
  ent?: string; // Eingangstür offen (Name) – Zeit zum Ausschalten läuft
  mo?: number; // 1 = Bewegungsmelder können mitzählen (Add-on kennt „Abwesend“)
  // Gerätearten (24.12., Entwurf docs/entwuerfe/geraetearten.png); ältere Apps zeigen Thermostate als Klima-Kachel, cover/lock gar nicht
  tt?: number; // Thermostat: Soll-Temperatur
  mn?: number; mx?: number; stp?: number; // Thermostat: kleinste/größte Soll-Temperatur, Schritt
  hm?: string; // Thermostat: Betriebsarten, z. B. „auto,heat,off“
  act?: string; // Thermostat: heizt gerade (heating) / idle / off
  wo?: number; // Thermostat: 1 = Fenster offen erkannt (pausiert)
  pos?: number; // Rollladen: Stellung 0 = zu … 100 = auf
  cf?: string; // Rollladen: p = Stellung setzbar, s = Stopp
  br?: number; // Licht: Helligkeit 0..100
  ct?: number; ct0?: number; ct1?: number; // Licht: Farbtemperatur in Kelvin + Bereich
  lf?: string; // Licht: b = dimmbar, t = warm/kalt, c = Farbe
};
// Geräteliste der FRITZ!Box (für „Internet sperren“ und „Wer ist zu Hause“), nur auf Anfrage (ha-net-req → ha-net)
export type HaNetDev = {id: string; n: string; home: boolean; sw?: string; ok?: boolean};
export type HaState = {at: number; items: HaItem[]};
export type HaCmd = {d: string; sv: string; e: string; x?: number | string}; // Bereich, Dienst, Gerät, Zusatzwert

// ---------- Add-on: aus Home Assistant den Stand bauen
type RawState = {entity_id: string; state: string; attributes: Record<string, any>};
type RegEntry = {entity_id: string; platform?: string; device_id?: string | null; area_id?: string | null; hidden_by?: string | null; disabled_by?: string | null; entity_category?: string | null; translation_key?: string | null; unique_id?: string};
type Device = {id: string; name?: string; name_by_user?: string | null; area_id?: string | null};
type Area = {area_id: string; name: string};

const num = (x: unknown) => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && x.trim() !== '' && isFinite(Number(x)) ? Number(x) : undefined);
const clip = (s: unknown, n = 60) => String(s ?? '').slice(0, n);

// Heizkörper-Thermostate (Nutzer-Mail 23.12.): viele melden ihre Fenster-offen-Erkennung (Temperatursturz) als Fenster-Sensor.
// Das ist kein Kontakt → nicht unter Fenster zeigen, keine „Fenster offen“-Meldung, löst nie die Alarmanlage aus.
// Erkannt am Gerät: hat es auch ein Thermostat (climate.*), ist sein Fenster-/Tür-Sensor die Erkennung des Thermostats.
export function thermoDevices(reg: RegEntry[]): Set<string> {
  return new Set(reg.filter(e => e.entity_id.startsWith('climate.') && e.device_id).map(e => e.device_id as string));
}
export function buildHaState(states: RawState[], reg: RegEntry[], devices: Device[], areas: Area[] = []): HaState {
  const thermo = thermoDevices(reg);
  const r = new Map(reg.map(e => [e.entity_id, e]));
  const devName = new Map(devices.map(d => [d.id, d.name_by_user || d.name || '']));
  const devArea = new Map(devices.map(d => [d.id, d.area_id || '']));
  const areaName = new Map(areas.map(x => [x.area_id, x.name]));
  // Raum: eigener Raum der Entität, sonst der des Geräts
  const roomOf = (id: string) => {
    const e = r.get(id);
    const n = areaName.get(e?.area_id || (e?.device_id && devArea.get(e.device_id)) || '');
    return n ? {a: clip(n, 30)} : {};
  };
  const battery = new Map<string, number>(); // Gerät → Batterie in %
  const winOpen = new Set<string>(); // Thermostat-Geräte, deren Fenster-Erkennung gerade „offen“ meldet
  for (const s of states) {
    const dev = r.get(s.entity_id)?.device_id;
    if (dev && thermo.has(dev) && s.entity_id.startsWith('binary_sensor.') && s.state === 'on' && ['window', 'opening', 'door'].includes(s.attributes?.device_class)) {
      winOpen.add(dev);
    }
  }
  const items: HaItem[] = [];
  const climate = new Map<string, HaItem>(); // Temperatur + Feuchte desselben Geräts zusammen
  const ph: {sw?: RawState; status?: RawState; blk?: number; pct?: number; q?: number; cl?: number; upd: number; uv: string[]} = {upd: 0, uv: []};
  const fritz: {conn?: RawState; dn?: number; up?: number; dmax?: number; umax?: number; since?: number; upd?: RawState; restart?: string; guest?: RawState; total: number; blocked: number} = {total: 0, blocked: 0};
  for (const s of states) {
    const e = r.get(s.entity_id);
    if (e?.platform === 'pi_hole' && !e.disabled_by && !e.hidden_by) {
      // Pi-hole (02.11.): eine Karte statt vieler Werte; Namen sind übersetzt → über translation_key erkennen
      const [d] = s.entity_id.split('.');
      const tk = e.translation_key || '';
      if (d === 'switch' && !ph.sw) {
        ph.sw = s;
      } else if (d === 'binary_sensor' && tk === 'status') {
        ph.status = s;
      } else if (tk === 'ads_blocked') {
        ph.blk = num(s.state);
      } else if (tk === 'percent_ads_blocked') {
        ph.pct = num(s.state);
      } else if (tk === 'dns_queries') {
        ph.q = num(s.state);
      } else if (tk === 'unique_clients') {
        ph.cl = num(s.state);
      } else if (d === 'update' && s.state === 'on') {
        ph.upd++;
        const a = s.attributes ?? {};
        const nm = String(a.title || a.friendly_name || '').replace(/^Pi-hole\s*/i, '').replace(/[-\s]*Update.*$/i, '');
        ph.uv.push(clip(`${nm ? nm + ' ' : ''}${a.installed_version ?? ''} → ${a.latest_version ?? ''}`.trim(), 40));
      }
      continue;
    }
    if (e?.platform === 'fritz' && !e.disabled_by) {
      // FRITZ!Box (02.11.): nicht einzeln zeigen, sondern zu Internet-Karte, Update-Hinweis, Neustart und „Sperren“ zusammenfassen
      const [d] = s.entity_id.split('.');
      const a = s.attributes || {};
      const v = num(s.state);
      const mbit = v === undefined ? undefined : a.unit_of_measurement === 'kB/s' ? (v * 8) / 1000 : a.unit_of_measurement === 'kbit/s' ? v / 1000 : v;
      const tk = e.translation_key || '';
      if (d === 'binary_sensor' && tk === 'is_connected') {
        fritz.conn = s;
      } else if (tk === 'kb_s_received') {
        fritz.dn = mbit;
      } else if (tk === 'kb_s_sent') {
        fritz.up = mbit;
      } else if (tk === 'max_kb_s_received') {
        fritz.dmax = mbit;
      } else if (tk === 'max_kb_s_sent') {
        fritz.umax = mbit;
      } else if (tk === 'connection_uptime') {
        const ms = Date.parse(s.state);
        fritz.since = isFinite(ms) ? ms : undefined;
      } else if (d === 'update') {
        fritz.upd = s;
      } else if (d === 'button' && a.device_class === 'restart' && tk !== 'reconnect' && !String(e.unique_id || '').endsWith('-reconnect')) {
        // „Neu verbinden“ hat dieselbe Geräteklasse, baut aber nur das Internet neu auf – gemeint ist „Neu starten“
        fritz.restart = s.entity_id;
      } else if (d === 'switch' && tk === 'internet_access') {
        fritz.total++;
        fritz.blocked += s.state === 'off' ? 1 : 0;
      } else if (d === 'switch' && /wi_?fi.*guest|guest.*wi_?fi/i.test(s.entity_id) && s.state !== 'unavailable') {
        fritz.guest = s; // Gäste-WLAN (User 14.11.: Schalter unter Netzwerk)
      }
      continue;
    }
    if (e?.device_id && s.entity_id.startsWith('sensor.') && s.attributes?.device_class === 'battery' && num(s.state) !== undefined) {
      battery.set(e.device_id, num(s.state) as number);
    }
    if (e?.hidden_by || e?.disabled_by || e?.entity_category || s.state === 'unavailable') {
      continue; // versteckte/abgeschaltete Geräte und Diagnose-Werte nicht zeigen
    }
    const [dom] = s.entity_id.split('.');
    const a = s.attributes || {};
    const n = clip(a.friendly_name || s.entity_id, 40);
    const plat = e?.platform || '';
    const net = plat === 'fritz' || plat === 'fritzbox' || plat === 'pi_hole';
    if (dom === 'media_player') {
      items.push({
        id: s.entity_id, n, g: 'media', k: 'media', st: s.state,
        ...(num(a.volume_level) !== undefined ? {vol: num(a.volume_level)} : {}),
        ...(typeof a.is_volume_muted === 'boolean' ? {mute: a.is_volume_muted} : {}),
        ...(a.source ? {src: clip(a.source, 40)} : {}),
        ...(Array.isArray(a.source_list) ? {srcs: a.source_list.slice(0, 20).map((x: unknown) => clip(x, 40))} : {}),
        ...(a.media_title || a.media_channel ? {title: clip([a.media_channel, a.media_title, a.media_artist].filter(Boolean).join(' – '), 80)} : {}),
      });
    } else if (dom === 'binary_sensor') {
      const dc = a.device_class;
      const k = dc === 'door' || dc === 'garage_door' ? 'door' : dc === 'window' ? 'window' : dc === 'motion' || dc === 'occupancy' || dc === 'presence' ? 'motion' : dc === 'moisture' ? 'water' : dc === 'connectivity' && net ? 'conn' : dc === 'opening' ? 'opening' : '';
      // 'opening' (24.11.): Kontakt meldet nur „Öffnung“ (neue Zigbee-Kontakte) → die App fragt die Familie, ob Tür oder Fenster (ha-kind)
      if (k) {
        const tw = (k === 'door' || k === 'window' || k === 'opening') && !!e?.device_id && thermo.has(e.device_id);
        items.push({id: s.entity_id, n, g: k === 'conn' ? 'net' : 'opening', k, st: s.state, ...(tw ? {nx: 'thermo' as const} : {})});
      }
    } else if (dom === 'sensor' && (a.device_class === 'temperature' || a.device_class === 'humidity') && !(e?.device_id && thermo.has(e.device_id))) {
      const key = e?.device_id || s.entity_id;
      const c = climate.get(key) ?? {id: s.entity_id, n: clip((e?.device_id && devName.get(e.device_id)) || n, 40), g: 'climate' as const, k: 'climate', st: ''};
      const v = num(s.state);
      if (v !== undefined) {
        if (a.device_class === 'temperature') {
          c.t = v;
        } else {
          c.h = v;
        }
      }
      climate.set(key, c);
    } else if (dom === 'sensor' && plat === 'pi_hole' && /blocked/i.test(s.entity_id) && /today|heute/i.test(s.entity_id + n)) {
      items.push({id: s.entity_id, n, g: 'net', k: 'info', st: s.state, v: clip(s.state, 20)});
    } else if (dom === 'weather') {
      items.push({id: s.entity_id, n, g: 'weather', k: 'weather', st: s.state, ...(num(a.temperature) !== undefined ? {t: num(a.temperature)} : {})});
    } else if (dom === 'alarm_control_panel') {
      items.push({id: s.entity_id, n, g: 'alarm', k: 'alarm', st: s.state});
    } else if (dom === 'siren') {
      items.push({id: s.entity_id, n, g: 'alarm', k: 'siren', st: s.state});
    } else if (dom === 'light') {
      const modes: string[] = Array.isArray(a.supported_color_modes) ? a.supported_color_modes : [];
      const lf = (modes.some(m => m !== 'onoff') ? 'b' : '') + (modes.includes('color_temp') ? 't' : '') + (modes.some(m => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m)) ? 'c' : '');
      const k0 = num(a.min_color_temp_kelvin);
      const k1 = num(a.max_color_temp_kelvin);
      items.push({
        id: s.entity_id, n, g: net ? 'net' : 'switch', k: 'light', st: s.state,
        ...(lf ? {lf} : {}),
        ...(num(a.brightness) !== undefined ? {br: Math.round(((num(a.brightness) as number) / 255) * 100)} : {}),
        ...(num(a.color_temp_kelvin) !== undefined ? {ct: Math.round(num(a.color_temp_kelvin) as number)} : {}),
        ...(lf.includes('t') && k0 && k1 ? {ct0: Math.round(k0), ct1: Math.round(k1)} : {}),
      });
    } else if (dom === 'switch' || dom === 'input_boolean') {
      items.push({id: s.entity_id, n, g: net ? 'net' : 'switch', k: 'switch', st: s.state});
    } else if (dom === 'climate') {
      const hm = (Array.isArray(a.hvac_modes) ? a.hvac_modes : []).filter((m: unknown) => ['auto', 'heat', 'heat_cool', 'cool', 'off'].includes(String(m)));
      items.push({
        id: s.entity_id, n: clip((e?.device_id && devName.get(e.device_id)) || n, 40), g: 'climate', k: 'thermo', st: s.state,
        ...(num(a.current_temperature) !== undefined ? {t: num(a.current_temperature)} : {}),
        ...(num(a.temperature) !== undefined ? {tt: num(a.temperature)} : {}),
        ...(num(a.min_temp) !== undefined ? {mn: num(a.min_temp)} : {}),
        ...(num(a.max_temp) !== undefined ? {mx: num(a.max_temp)} : {}),
        ...(num(a.target_temp_step) !== undefined ? {stp: num(a.target_temp_step)} : {}),
        ...(num(a.current_humidity) !== undefined ? {h: num(a.current_humidity)} : {}),
        ...(hm.length ? {hm: hm.join(',')} : {}),
        ...(typeof a.hvac_action === 'string' ? {act: clip(a.hvac_action, 12)} : {}),
        ...(e?.device_id && winOpen.has(e.device_id) ? {wo: 1} : {}),
      });
    } else if (dom === 'cover') {
      const f = num(a.supported_features) ?? 0;
      items.push({
        id: s.entity_id, n, g: 'cover', k: 'cover', st: s.state,
        ...(num(a.current_position) !== undefined ? {pos: num(a.current_position)} : {}),
        cf: (f & 4 ? 'p' : '') + (f & 8 ? 's' : ''),
      });
    } else if (dom === 'lock') {
      items.push({id: s.entity_id, n, g: 'lock', k: 'lock', st: s.state});
    }
    if (items.length > 80) {
      break; // Obergrenze, damit die Nachricht klein bleibt
    }
  }
  items.push(...[...climate.values()].filter(c => c.t !== undefined || c.h !== undefined));
  for (const i of items) {
    if (i.g !== 'fritz' && i.g !== 'weather') {
      Object.assign(i, roomOf(i.id));
    }
    const dev = r.get(i.id)?.device_id;
    if (i.g === 'opening' && dev && battery.has(dev)) {
      i.bat = Math.round(battery.get(dev) as number);
    }
  }
  const r1 = (x?: number) => (x === undefined ? undefined : Math.round(x * 10) / 10);
  if (fritz.conn && fritz.conn.state !== 'unavailable') {
    items.push({
      id: fritz.conn.entity_id, n: 'Internet', g: 'fritz', k: 'inet', st: fritz.conn.state,
      ...(fritz.dn !== undefined ? {dn: r1(fritz.dn)} : {}),
      ...(fritz.up !== undefined ? {up: r1(fritz.up)} : {}),
      ...(fritz.dmax !== undefined ? {dmax: Math.round(fritz.dmax)} : {}),
      ...(fritz.umax !== undefined ? {umax: Math.round(fritz.umax)} : {}),
      ...(fritz.since !== undefined ? {since: fritz.since} : {}),
    });
  }
  if (ph.sw) {
    // k='pihole' in g='net': ältere Apps zeigen weiter Schalter + „5 Min. aus“
    const bad = ph.status ? ph.status.state !== 'on' : ph.sw.state === 'unavailable';
    items.push({
      id: ph.sw.entity_id, n: 'Pi-hole', g: 'net', k: 'pihole', st: ph.sw.state === 'unavailable' ? 'off' : ph.sw.state,
      ...(ph.blk !== undefined ? {blk: ph.blk} : {}),
      ...(ph.pct !== undefined ? {pct: Math.round(ph.pct)} : {}),
      ...(ph.q !== undefined ? {q: ph.q} : {}),
      ...(ph.cl !== undefined ? {cl: ph.cl} : {}),
      ...(ph.upd ? {upd: ph.upd, uv: ph.uv.slice(0, 5)} : {}),
      ...(bad ? {bad: 1} : {}),
    });
  }
  if (fritz.upd?.state === 'on') {
    items.push({id: fritz.upd.entity_id, n: 'FRITZ!OS', g: 'fritz', k: 'update', st: 'on', v: clip(fritz.upd.attributes?.latest_version, 20)});
  }
  if (fritz.guest) {
    items.push({id: fritz.guest.entity_id, n: 'Gäste-WLAN', g: 'fritz', k: 'guest', st: fritz.guest.state});
  }
  if (fritz.restart) {
    items.push({id: fritz.restart, n: 'FRITZ!Box', g: 'fritz', k: 'restart', st: ''});
  }
  if (fritz.total) {
    items.push({id: 'fritz.block', n: 'block', g: 'fritz', k: 'block', st: '', v: `${fritz.total}/${fritz.blocked}`});
  }
  return {at: Date.now(), items};
}

// ---------- Erlaubte Befehle (Add-on prüft jeden Befehl dagegen; nur Geräte aus dem eigenen Stand)
const ALLOWED: Record<string, string[]> = {
  media_player: ['turn_on', 'turn_off', 'media_play_pause', 'volume_up', 'volume_down', 'volume_set', 'volume_mute', 'select_source', 'play_preset'],
  switch: ['turn_on', 'turn_off', 'toggle'],
  light: ['turn_on', 'turn_off', 'toggle'],
  climate: ['set_temperature', 'set_hvac_mode'],
  cover: ['open_cover', 'close_cover', 'stop_cover', 'set_cover_position'],
  lock: ['lock', 'unlock'], // nie „open“ (Tür aufziehen); entsperren in der App nur mit 3 s halten
  input_boolean: ['turn_on', 'turn_off', 'toggle'],
  siren: ['turn_on', 'turn_off'],
  alarm_control_panel: ['alarm_arm_away', 'alarm_arm_home', 'alarm_disarm'],
  pi_hole: ['disable'],
  button: ['press'], // nur FRITZ!Box-Neustart (Eintrag k='restart' im Stand), 2 s halten in der App
  update: ['install'], // FRITZ!OS aktualisieren (k='update'), 2 s halten
};

// Liefert die Home-Assistant-Dienstdaten oder null, wenn der Befehl nicht erlaubt ist
// extra = weitere erlaubte Schalter, die nicht im Stand stehen (FRITZ!Box „Internetzugang“ pro Gerät, nur an/aus)
export function haServiceCall(cmd: HaCmd, st: HaState | null, extra: string[] = []): {domain: string; service: string; data: Record<string, unknown>} | null {
  if (!cmd || typeof cmd.d !== 'string' || typeof cmd.sv !== 'string' || typeof cmd.e !== 'string' || !ALLOWED[cmd.d]?.includes(cmd.sv)) {
    return null;
  }
  const inStand = st?.items.find(i => i.id === cmd.e);
  const isExtra = cmd.d === 'switch' && (cmd.sv === 'turn_on' || cmd.sv === 'turn_off') && extra.includes(cmd.e);
  if (!inStand && !isExtra) {
    return null; // nur Geräte, die die App auch angezeigt bekommt
  }
  if ((cmd.d === 'button' && inStand?.k !== 'restart') || (cmd.d === 'update' && inStand?.k !== 'update')) {
    return null;
  }
  const [dom] = cmd.e.split('.');
  if (cmd.d === 'pi_hole' ? dom !== 'switch' : dom !== cmd.d) {
    return null;
  }
  const data: Record<string, unknown> = {entity_id: cmd.e};
  if (cmd.sv === 'volume_set') {
    const v = num(cmd.x);
    if (v === undefined || v < 0 || v > 1) {
      return null;
    }
    data.volume_level = Math.round(v * 100) / 100;
  } else if (cmd.sv === 'select_source') {
    if (typeof cmd.x !== 'string' || !st?.items.find(i => i.id === cmd.e)?.srcs?.includes(cmd.x)) {
      return null;
    }
    data.source = cmd.x;
  } else if (cmd.sv === 'play_preset') {
    // Favorit Nr. x (ab 1) – das Add-on schaltet ggf. erst ein und startet dann den Sender (kein echter HA-Dienst)
    const n = num(cmd.x);
    const favs = st?.items.find(i => i.id === cmd.e)?.fav ?? [];
    if (n === undefined || !Number.isInteger(n) || n < 1 || n > favs.length) {
      return null;
    }
    data.preset = n;
  } else if (cmd.sv === 'set_temperature') {
    const v = num(cmd.x);
    const it = inStand;
    if (v === undefined || v < (it?.mn ?? 5) || v > (it?.mx ?? 35)) {
      return null;
    }
    data.temperature = Math.round(v * 10) / 10;
  } else if (cmd.sv === 'set_hvac_mode') {
    if (typeof cmd.x !== 'string' || !(inStand?.hm ?? '').split(',').includes(cmd.x)) {
      return null;
    }
    data.hvac_mode = cmd.x;
  } else if (cmd.sv === 'set_cover_position') {
    const v = num(cmd.x);
    if (v === undefined || v < 0 || v > 100 || !inStand?.cf?.includes('p')) {
      return null;
    }
    data.position = Math.round(v);
  } else if (cmd.d === 'light' && cmd.sv === 'turn_on' && cmd.x !== undefined) {
    // x = „b50“ Helligkeit %, „k3000“ Farbtemperatur, „h120“ Farbe (Farbton, volle Sättigung)
    const m = typeof cmd.x === 'string' ? /^([bkh])(\d{1,5})$/.exec(cmd.x) : null;
    const lf = inStand?.lf ?? '';
    const v = m ? Number(m[2]) : NaN;
    if (!m) {
      return null;
    } else if (m[1] === 'b' && lf.includes('b') && v >= 1 && v <= 100) {
      data.brightness_pct = v;
    } else if (m[1] === 'k' && lf.includes('t') && v >= (inStand?.ct0 ?? 1500) && v <= (inStand?.ct1 ?? 9000)) {
      data.color_temp_kelvin = v;
    } else if (m[1] === 'h' && lf.includes('c') && v <= 360) {
      data.hs_color = [v, 100];
    } else {
      return null;
    }
  } else if (cmd.sv === 'volume_mute') {
    data.is_volume_muted = cmd.x === 1 || cmd.x === '1';
  } else if (cmd.d === 'pi_hole') {
    data.duration = '00:05:00';
  }
  return {domain: cmd.d, service: cmd.sv, data};
}

// ---------- App: Prüfen, was vom Add-on kommt
export function validHaState(x: any): HaState | null {
  if (!x || typeof x !== 'object' || !Array.isArray(x.items)) {
    return null;
  }
  const G = ['media', 'net', 'switch', 'alarm', 'opening', 'climate', 'weather', 'fritz', 'people', 'cover', 'lock'];
  const items: HaItem[] = [];
  for (const i of x.items.slice(0, 120)) {
    if (!i || typeof i.id !== 'string' || typeof i.n !== 'string' || !G.includes(i.g) || typeof i.k !== 'string' || typeof i.st !== 'string') {
      continue;
    }
    items.push({
      id: i.id.slice(0, 100), n: i.n.slice(0, 40), g: i.g, k: i.k.slice(0, 12), st: i.st.slice(0, 30),
      ...(num(i.vol) !== undefined ? {vol: Math.min(1, Math.max(0, num(i.vol) as number))} : {}),
      ...(typeof i.mute === 'boolean' ? {mute: i.mute} : {}),
      ...(typeof i.src === 'string' ? {src: i.src.slice(0, 40)} : {}),
      ...(Array.isArray(i.srcs) ? {srcs: i.srcs.filter((s: unknown) => typeof s === 'string').slice(0, 20).map((s: string) => s.slice(0, 40))} : {}),
      ...(typeof i.title === 'string' ? {title: i.title.slice(0, 80)} : {}),
      ...(Array.isArray(i.fav) ? {fav: i.fav.filter((s: unknown) => typeof s === 'string').slice(0, 20).map((s: string) => s.slice(0, 40))} : {}),
      ...(num(i.t) !== undefined ? {t: num(i.t)} : {}),
      ...(num(i.h) !== undefined ? {h: num(i.h)} : {}),
      ...(typeof i.v === 'string' ? {v: i.v.slice(0, 20)} : {}),
      ...(typeof i.a === 'string' && i.a ? {a: i.a.slice(0, 30)} : {}),
      ...(i.nx === 'thermo' || i.nx === 'off' ? {nx: i.nx} : {}),
      ...(typeof i.hm === 'string' && /^[a-z_]{2,9}(,[a-z_]{2,9}){0,5}$/.test(i.hm) ? {hm: i.hm} : {}),
      ...(typeof i.act === 'string' ? {act: i.act.slice(0, 12)} : {}),
      ...(typeof i.cf === 'string' && /^p?s?$/.test(i.cf) ? {cf: i.cf} : {}),
      ...(typeof i.lf === 'string' && /^b?t?c?$/.test(i.lf) ? {lf: i.lf} : {}),
      ...(i.am === 'night' || i.am === 'away' || i.am === 'home' ? {am: i.am} : {}),
      ...(i.via === 'alarmo' ? {via: 'alarmo' as const} : {}),
      ...(typeof i.ams === 'string' && /^(away|home|night)(,(away|home|night)){0,2}$/.test(i.ams) ? {ams: i.ams} : {}),
      ...(typeof i.ent === 'string' ? {ent: i.ent.slice(0, 40)} : {}),
      ...(Array.isArray(i.uv) ? {uv: i.uv.filter((s: unknown) => typeof s === 'string').slice(0, 5).map((s: string) => s.slice(0, 40))} : {}),
      ...(typeof i.hb === 'string' && /^[012]{1,96}$/.test(i.hb) ? {hb: i.hb} : {}),
      ...(Array.isArray(i.outs) ? {outs: i.outs.filter((o: unknown) => Array.isArray(o) && o.length === 2 && o.every(v => num(v) !== undefined)).slice(-30).map((o: unknown[]) => o.map(v => num(v) as number))} : {}),
      ...Object.fromEntries((['dn', 'up', 'dmax', 'umax', 'since', 'mon', 'monU', 'day', 'from', 'blk', 'pct', 'q', 'cl', 'upd', 'bad', 'bat', 'ms', 'chk', 'till', 'mo', 'code', 'tt', 'mn', 'mx', 'stp', 'wo', 'pos', 'br', 'ct', 'ct0', 'ct1', 'ts'] as const).filter(k => num(i[k]) !== undefined).map(k => [k, num(i[k])])),
    });
  }
  return {at: num(x.at) ?? Date.now(), items};
}
export function validHaNet(x: any): HaNetDev[] | null {
  if (!Array.isArray(x)) {
    return null;
  }
  return x
    .slice(0, 150)
    .filter(d => d && typeof d.id === 'string' && typeof d.n === 'string')
    .map(d => ({
      id: d.id.slice(0, 100), n: d.n.slice(0, 40), home: d.home === true,
      ...(typeof d.sw === 'string' ? {sw: d.sw.slice(0, 100)} : {}),
      ...(typeof d.ok === 'boolean' ? {ok: d.ok} : {}),
    }));
}

// ---------- Geräte im Haus suchen (User 02.11., Entwurf docs/entwuerfe/zuhause-scan.png)
// how: add = mit einem Tipp hinzufügen, pw = braucht Passwort/PIN → in Home Assistant einrichten, known = schon eingebunden
export type ScanItem = {key: string; n: string; sub?: string; icon?: string; how: 'add' | 'pw' | 'known'; note?: string; model?: string; help?: 'tuya' | 'fritz' | 'pihole' | 'tapo'};
export type ScanResult = {running: boolean; count: number; items: ScanItem[]; msg?: string};
export function validScan(x: any): ScanResult | null {
  if (!x || typeof x !== 'object') {
    return null;
  }
  const items: ScanItem[] = [];
  for (const i of Array.isArray(x.items) ? x.items.slice(0, 60) : []) {
    if (i && typeof i.key === 'string' && typeof i.n === 'string' && ['add', 'pw', 'known'].includes(i.how)) {
      items.push({
        key: i.key.slice(0, 80), n: i.n.slice(0, 40), how: i.how,
        ...(typeof i.sub === 'string' ? {sub: i.sub.slice(0, 50)} : {}),
        ...(typeof i.icon === 'string' ? {icon: [...i.icon].slice(0, 2).join('')} : {}),
        ...(typeof i.note === 'string' ? {note: i.note.slice(0, 80)} : {}),
        ...(['tuya', 'fritz', 'pihole', 'tapo'].includes(i.help) ? {help: i.help} : {}),
      });
    }
  }
  return {running: x.running === true, count: num(x.count) ?? items.length, items, ...(typeof x.msg === 'string' ? {msg: x.msg.slice(0, 120)} : {})};
}

// ---------- Außenfühler (24.12., Entwurf docs/entwuerfe/aussenfuehler-2.png „Passt“)
// Ein Thermometer, das draußen hängt, wird zum Eintrag g 'weather' k 'out' (st on = misst, off = schweigt seit ts).
// Ältere Apps kennen k 'out' nicht: sie zeigen weiter die Vorhersage (k 'weather') und den Fühler wie bisher als Thermometer.
// out = Wahl des Verwalters: 'auto' (am Namen erkennen), 'none' (nur Vorhersage) oder die Temperatur-Entität.
export const OUT_NAME = /au(ss|ß)en|draußen|draussen|outdoor|outside|exterior|garten|garden|balkon|balcony|terrasse|terrace|patio/i;
export const OUT_STALE_MS = 2 * 3600e3; // so lange ohne Messung = „meldet sich nicht“
type RawS = RawState & {last_changed?: string; last_updated?: string; last_reported?: string};
export type OutCand = {id: string; n: string; t?: number};
export function outCandidates(states: RawS[], reg: RegEntry[], devices: Device[]): OutCand[] {
  const thermo = thermoDevices(reg);
  const r = new Map(reg.map(e => [e.entity_id, e]));
  const devName = new Map(devices.map(d => [d.id, d.name_by_user || d.name || '']));
  const seen = new Set<string>();
  const out: OutCand[] = [];
  for (const s of states) {
    const e = r.get(s.entity_id);
    if (!s.entity_id.startsWith('sensor.') || s.attributes?.device_class !== 'temperature' || !e || e.hidden_by || e.disabled_by || e.entity_category) {
      continue;
    }
    if (e.device_id && (thermo.has(e.device_id) || seen.has(e.device_id))) {
      continue;
    }
    if (e.device_id) {
      seen.add(e.device_id);
    }
    const t = num(s.state);
    out.push({id: s.entity_id, n: clip((e.device_id && devName.get(e.device_id)) || s.attributes?.friendly_name || s.entity_id, 40), ...(t !== undefined ? {t} : {})});
  }
  return out.slice(0, 40);
}
export function outPick(cands: OutCand[], out: string): OutCand | undefined {
  if (out === 'none') {
    return undefined;
  }
  return out !== 'auto' ? cands.find(c => c.id === out) : cands.find(c => OUT_NAME.test(c.n));
}
export function applyOut(items: HaItem[], states: RawS[], reg: RegEntry[], devices: Device[], out: string, now = Date.now()): HaItem[] {
  const pick = outPick(outCandidates(states, reg, devices), out);
  if (!pick) {
    return items;
  }
  const r = new Map(reg.map(e => [e.entity_id, e]));
  const dev = r.get(pick.id)?.device_id;
  const sameDev = (id: string) => (dev ? r.get(id)?.device_id === dev : id === pick.id);
  const ofDev = (dc: string) => states.find(x => sameDev(x.entity_id) && x.entity_id.startsWith('sensor.') && x.attributes?.device_class === dc);
  const ts = states.find(x => x.entity_id === pick.id) as RawS | undefined;
  const t = num(ts?.state);
  const h = num(ofDev('humidity')?.state);
  const bat = num(ofDev('battery')?.state);
  const last = Date.parse(ts?.last_reported || ts?.last_updated || '') || 0;
  const since = Date.parse(ts?.last_changed || '') || last;
  const fresh = t !== undefined && now - last < OUT_STALE_MS;
  const item: HaItem = {
    id: pick.id, n: pick.n, g: 'weather', k: 'out', st: fresh ? 'on' : 'off', ts: fresh ? last : t === undefined ? since : last,
    ...(fresh ? {t} : {}), ...(fresh && h !== undefined ? {h} : {}), ...(bat !== undefined ? {bat: Math.round(bat)} : {}),
  };
  return [...items.filter(i => !(i.g === 'climate' && sameDev(i.id))), item];
}
