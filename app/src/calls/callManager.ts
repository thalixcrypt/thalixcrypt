// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {useEffect, useState} from 'react';
import {AppState, NativeModules, PermissionsAndroid, Platform} from 'react-native';
import {RTCPeerConnection, RTCSessionDescription, mediaDevices, MediaStream} from 'react-native-webrtc';
import {t} from '../lib/i18n';
import {withExternal} from '../lib/externalDialog';
// Videoanrufe (0.51): gleiche Verbindung, zusätzlich Kamera; Bild läuft ebenfalls verschlüsselt (DTLS-SRTP) von Handy zu Handy

// Sprachanrufe (0.33, User 13.10.: erst nur Sprache, nur Einzelanrufe, nur Heim-WLAN).
//
// Das Gespräch läuft mit WebRTC direkt von Handy zu Handy und ist immer verschlüsselt (DTLS-SRTP).
// Der Verbindungsaufbau ("Vermittlung": Angebot/Antwort mit den Verbindungsdaten) geht als
// Ende-zu-Ende-verschlüsselte Nachricht über unseren Server – er sieht also weder Inhalt noch Verbindungsdaten.
// Damit niemand dazwischen kann, stecken die Fingerabdrücke der Gesprächs-Schlüssel in genau diesen Daten.
//
// Ohne Vermittlungs-Server (TURN) geht es vorerst nur, wenn beide Handys im selben WLAN sind.

export type CallSignal =
  | {t: 'call'; a: 'offer'; cid: string; sdp: string; ts: number; sec?: boolean; v?: boolean}
  | {t: 'call'; a: 'answer'; cid: string; sdp: string}
  | {t: 'call'; a: 'end' | 'decline' | 'busy'; cid: string};

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'active' | 'ended';
export type CallState = {
  phase: CallPhase;
  peer: string; // Username des Gegenübers
  chatId: string;
  incoming: boolean;
  startedAt: number; // Gespräch läuft seit (ms), 0 = noch nicht
  muted: boolean;
  speaker: boolean;
  endText: string; // z.B. "Keine Antwort", "Besetzt"
  video: boolean; // Videoanruf (0.51)
  camOff: boolean; // eigene Kamera aus
  localUrl: string; // eigenes Kamerabild (für RTCView)
  remoteUrl: string; // Bild des Gegenübers
  remoteVideo: boolean; // kommt beim Gegenüber Bild an?
};

type Sink = {
  ice: () => Promise<Array<{urls: string[]; username?: string; credential?: string}>>; // Vermittlungs-Server (0.36)
  send: (to: string, c: CallSignal, push?: 'call') => Promise<boolean>;
  log: (chatId: string, text: string, call?: {out: boolean; secs?: number; missed?: boolean}) => void; // Hinweiszeile im Chat + Anrufliste
  name?: (peer: string) => string; // Spitzname fürs iPhone-Anruffenster (16.11.)
};

const RING_MS = 45000; // so lange klingelt es höchstens
const OFFER_MAX_AGE = 40000; // ältere Angebote = verpasster Anruf
const audio = NativeModules.CallAudio as
  | {ring(): void; ringback(): void; stopRing(): void; start(): void; stop(): void; speaker(on: boolean): void; overLock?(on: boolean): void}
  | undefined;

// iPhone (16.11., User: im Tesla ließ sich der Anruf weder annehmen noch ablehnen): Anrufe laufen zusätzlich über
// Apples Anruf-System (CallKit) → Auto-Display, AirPods, Sperrbildschirm. Geheime Anrufe zeigen dort nur „thalixcrypt“.
// Bei geschlossener/gesperrter App weckt ein VoIP-Weckruf das iPhone; es klingelt sofort als „thalixcrypt“, die App
// übernimmt diesen Anruf (claimPush), sobald das verschlüsselte Angebot angekommen ist.
type CallKitApi = {
  reportIncoming(id: string, name: string, video: boolean): Promise<boolean>;
  startOutgoing(id: string, name: string, video: boolean): Promise<boolean>;
  rename(id: string, name: string, video: boolean): void;
  connected(id: string): void;
  answer(id: string): void;
  setMuted(id: string, muted: boolean): void;
  end(id: string, reason: number): void;
  take(): Promise<Array<{e: 'answer' | 'end' | 'mute' | 'audio'; id?: string; muted?: boolean}>>;
  claimPush(): Promise<{id: string; answered: boolean; ended: boolean} | null>;
  hasPushCall(): Promise<boolean>;
};
// Simulator hat keine Anruf-Oberfläche – CallKit legt dort sofort auf → wie bisher nur in der App
const IOS_SIM = !!(NativeModules.Photo as {isSimulator?: boolean} | undefined)?.isSimulator;
const ck = Platform.OS === 'ios' && !IOS_SIM ? (NativeModules.CallKit as CallKitApi | undefined) : undefined;
let ckId = ''; // UUID des Anrufs bei CallKit, leer = nicht über CallKit
let ckPoll: ReturnType<typeof setInterval> | null = null;
let ckAnswerVideo = true;

// Muss die App auch im Hintergrund Nachrichten abholen? (10.12., Tesla: iPhone gesperrt in der Jacke → es klingelte per
// VoIP-Weckruf, aber die Abhol-Schleife ruhte im Hintergrund → Angebot kam nie an, Annehmen im Auto blieb stumm)
export async function callNeedsNet(): Promise<boolean> {
  if (state.phase !== 'idle' && state.phase !== 'ended') {
    return true;
  }
  return ck ? await ck.hasPushCall().catch(() => false) : false;
}

// aus der Anruf-Kennung (24 Hex-Zeichen) eine feste UUID machen
const uuidOf = (c: string) => {
  const h = (c + '0'.repeat(32)).slice(0, 32);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`.toUpperCase();
};
const ckName = (peer: string, secret: boolean) => (secret ? 'thalixcrypt' : sink?.name?.(peer) || peer);

// Rückmeldungen vom iPhone (annehmen/auflegen/stumm im Auto, am Sperrbildschirm …) während des Anrufs abholen
function ckWatch() {
  if (!ck || ckPoll) {
    return;
  }
  ckPoll = setInterval(() => {
    ck.take()
      .then(list => list.forEach(ckEvent))
      .catch(() => {});
  }, 250);
}

function ckStop(reason: number) {
  if (ckPoll) {
    clearInterval(ckPoll);
    ckPoll = null;
  }
  if (ck && ckId) {
    ck.end(ckId, reason);
  }
  ckId = '';
}

function ckEvent(ev: {e: string; id?: string; muted?: boolean}) {
  if (!ckId || (ev.id && ev.id !== ckId)) {
    return;
  }
  if (ev.e === 'answer') {
    doAccept(ckAnswerVideo).catch(() => {});
  } else if (ev.e === 'end') {
    ckId = ''; // CallKit hat schon beendet – nicht nochmal melden
    if (state.phase === 'incoming') {
      declineCall();
    } else {
      hangUp();
    }
  } else if (ev.e === 'mute' && ev.muted !== state.muted) {
    local?.getAudioTracks().forEach(tr => (tr.enabled = !ev.muted));
    set({muted: !!ev.muted});
  }
}

const IDLE: CallState = {phase: 'idle', peer: '', chatId: '', incoming: false, startedAt: 0, muted: false, speaker: false, endText: '', video: false, camOff: false, localUrl: '', remoteUrl: '', remoteVideo: false};
let state: CallState = IDLE;
const listeners = new Set<(s: CallState) => void>();
let sink: Sink | null = null;
let pc: RTCPeerConnection | null = null;
let local: MediaStream | null = null;
let cid = '';
let pendingOffer: string | null = null;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let sec = false;

function set(p: Partial<CallState>) {
  state = {...state, ...p};
  listeners.forEach(l => l(state));
}

export function setCallSink(s: Sink | null) {
  sink = s;
}

export function getCallState() {
  return state;
}

export function useCall(): CallState {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}

const newId = () => {
  const b = new Uint8Array(12);
  (globalThis as unknown as {crypto: {getRandomValues(a: Uint8Array): Uint8Array}}).crypto.getRandomValues(b);
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
};

const duration = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

async function camAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  const r = await withExternal(() => PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA));
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

async function micAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  const r = await withExternal(() => PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO));
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

// Verbindung aufbauen; alle Verbindungsdaten werden gesammelt und in EINER Nachricht verschickt
async function makePeer(video = false): Promise<RTCPeerConnection> {
  // Seit 0.36 mit eigenem Vermittlungs-Server (thalixcrypt.de) → auch unterwegs. Ohne ihn: nur im selben WLAN.
  // Er leitet nur verschlüsselte Gesprächsdaten weiter (kann nicht mithören).
  const iceServers = sink ? await sink.ice().catch(() => []) : [];
  const p = new RTCPeerConnection({iceServers});
  local = await mediaDevices.getUserMedia({
    audio: true,
    video: video ? {facingMode: 'user', width: 640, height: 480, frameRate: 24} : false,
  });
  local.getTracks().forEach(t => p.addTrack(t, local as MediaStream));
  if (video) {
    set({localUrl: local.toURL()});
  }
  // Bild/Ton des Gegenübers
  (p as unknown as {addEventListener(e: string, f: (ev: {streams: MediaStream[]; track: unknown}) => void): void}).addEventListener(
    'track',
    ev => {
      const track = ev.track as {kind: string};
      if (pc !== p || track.kind !== 'video') {
        return;
      }
      // manche Gegenstellen schicken das Bild ohne „Stream“ → selbst einen bauen
      const s = ev.streams?.[0] ?? new MediaStream([ev.track as never]);
      set({remoteUrl: s.toURL(), remoteVideo: true});
    },
  );
  on(p, 'connectionstatechange', () => {
    if (pc !== p) {
      return;
    }
    if (p.connectionState === 'connected' && state.phase !== 'active') {
      audio?.stopRing();
      if (ck && ckId && !state.incoming) {
        ck.connected(ckId);
      }
      set({phase: 'active', startedAt: Date.now()});
    } else if (p.connectionState === 'failed') {
      finish('Verbindung nicht möglich', true);
    } else if (p.connectionState === 'disconnected') {
      // kurz weg (z.B. WLAN-Wechsel) – nach 8 s ohne Rückkehr auflegen
      setTimeout(() => pc === p && p.connectionState === 'disconnected' && finish('Verbindung abgebrochen', true), 8000);
    }
  });
  pc = p;
  return p;
}

// (die Typen von react-native-webrtc kennen addEventListener nicht, vorhanden ist es aber)
const on = (p: RTCPeerConnection, ev: string, fn: () => void) =>
  (p as unknown as {addEventListener(e: string, f: () => void): void}).addEventListener(ev, fn);

function gathered(p: RTCPeerConnection): Promise<void> {
  return new Promise(resolve => {
    if (p.iceGatheringState === 'complete') {
      return resolve();
    }
    const t = setTimeout(resolve, 4000); // mit Vermittlungs-Server dauert das Sammeln etwas länger
    on(p, 'icegatheringstatechange', () => {
      if (p.iceGatheringState === 'complete') {
        clearTimeout(t);
        resolve();
      }
    });
  });
}

function cleanup() {
  if (ringTimer) {
    clearTimeout(ringTimer);
    ringTimer = null;
  }
  audio?.stop();
  audio?.overLock?.(false); // nicht mehr über dem Sperrbildschirm (0.51)
  local?.getTracks().forEach(t => t.stop());
  local = null;
  pc?.close();
  pc = null;
  pendingOffer = null;
}

// Ende: Hinweis im Chat, kurz "beendet" zeigen, dann weg
function finish(endText: string, notify: boolean) {
  if (state.phase === 'idle' || state.phase === 'ended') {
    return;
  }
  const s = state;
  // CallKit: 0 = selbst beendet, 1 = Fehler, 2 = Gegenüber hat aufgelegt, 3 = nicht angenommen
  ckStop(
    notify || endText === 'Abgelehnt' || endText === 'Abgebrochen' || endText === t('Abgebrochen') || endText === t('Beendet')
      ? 0
      : endText === 'Verpasst' || endText === t('Verpasst') || endText === 'Keine Antwort'
        ? 3
        : /nicht möglich|abgebrochen|Kein Mikrofon|Nicht erreichbar/.test(endText)
          ? 1
          : 2,
  );
  if (notify && sink && s.peer) {
    sink.send(s.peer, {t: 'call', a: 'end', cid}).catch(() => {});
  }
  cleanup();
  const talked = s.startedAt ? duration(Date.now() - s.startedAt) : '';
  const secs = s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : undefined;
  sink?.log(
    s.chatId,
    talked
      ? (s.incoming ? t('📞 Eingehender Anruf · {d}', {d: talked}) : t('📞 Ausgehender Anruf · {d}', {d: talked}))
      : s.incoming
        ? endText === t('Abgelehnt')
          ? t('📞 Anruf abgelehnt')
          : t('📞 Verpasster Anruf')
        : '📞 ' + t(endText || t('Anruf beendet')),
    {out: !s.incoming, ...(secs !== undefined ? {secs} : {}), ...(s.incoming && !talked && endText !== t('Abgelehnt') ? {missed: true} : {})},
  );
  set({phase: 'ended', endText: talked ? t('Beendet · {d}', {d: talked}) : t(endText || t('Beendet'))});
  setTimeout(() => state.phase === 'ended' && set(IDLE), 1800);
}

// ---------------------------------------------------------------- Bedienung
export async function startCall(peer: string, chatId: string, secret: boolean, video = false): Promise<string | null> {
  if (!sink) {
    return t('Anrufe gehen gerade nicht.');
  }
  if (state.phase !== 'idle' && state.phase !== 'ended') {
    return t('Es läuft schon ein Anruf.');
  }
  if (!(await micAllowed())) {
    return t('Ohne Mikrofon-Erlaubnis geht kein Anruf. Du kannst sie in den Handy-Einstellungen bei thalixcrypt einschalten.');
  }
  if (video && !(await camAllowed())) {
    return t('Ohne Kamera-Erlaubnis geht kein Videoanruf. Du kannst sie in den Handy-Einstellungen bei thalixcrypt einschalten.');
  }
  cid = newId();
  sec = secret;
  set({...IDLE, phase: 'outgoing', peer, chatId, incoming: false, video, speaker: video});
  if (ck) {
    const id = uuidOf(cid);
    ckId = id;
    ckWatch();
    await ck.startOutgoing(id, ckName(peer, secret), video).catch(() => {
      if (ckId === id) {
        ckId = ''; // CallKit will nicht → Anruf läuft wie bisher nur in der App
      }
    });
  }
  try {
    const p = await makePeer(video);
    await p.setLocalDescription(await p.createOffer({}));
    await gathered(p);
    const sdp = p.localDescription?.sdp ?? '';
    if (getCallState().phase !== 'outgoing') {
      return null; // inzwischen aufgelegt
    }
    const ok = await sink.send(peer, {t: 'call', a: 'offer', cid, sdp, ts: Date.now(), ...(sec ? {sec: true} : {}), ...(video ? {v: true} : {})}, 'call');
    if (!ok) {
      finish('Nicht erreichbar', false);
      return null;
    }
    audio?.start();
    if (video) {
      audio?.speaker(true);
    }
    audio?.ringback();
    ringTimer = setTimeout(() => state.phase === 'outgoing' && finish('Keine Antwort', true), RING_MS);
  } catch {
    finish('Anruf nicht möglich', false);
  }
  return null;
}

// withVideo: false = Videoanruf nur mit Ton annehmen
export async function acceptCall(withVideo = true) {
  if (state.phase !== 'incoming' || !pendingOffer || !sink) {
    return;
  }
  if (ck && ckId) {
    // über CallKit annehmen → kommt als „answer“ zurück (Auto/Sperrbildschirm wissen dann Bescheid)
    ckAnswerVideo = withVideo;
    ck.answer(ckId);
    return;
  }
  await doAccept(withVideo);
}

async function doAccept(withVideo: boolean) {
  if (state.phase !== 'incoming' || !pendingOffer || !sink) {
    return;
  }
  audio?.stopRing();
  if (!(await micAllowed())) {
    finish('Kein Mikrofon', true);
    return;
  }
  const video = state.video && withVideo && AppState.currentState === 'active' && (await camAllowed()); // gesperrt/im Auto: nur Ton
  set({phase: 'connecting', video: state.video, camOff: state.video && !video, speaker: state.video});
  try {
    const p = await makePeer(video);
    await p.setRemoteDescription(new RTCSessionDescription({type: 'offer', sdp: pendingOffer}));
    await p.setLocalDescription(await p.createAnswer());
    await gathered(p);
    audio?.start();
    if (state.video) {
      audio?.speaker(true);
    }
    await sink.send(state.peer, {t: 'call', a: 'answer', cid, sdp: p.localDescription?.sdp ?? ''});
  } catch {
    finish('Anruf nicht möglich', true);
  }
}

export function declineCall() {
  if (state.phase === 'incoming') {
    sink?.send(state.peer, {t: 'call', a: 'decline', cid}).catch(() => {});
    finish('Abgelehnt', false);
  }
}

export function hangUp() {
  finish(state.phase === 'outgoing' ? t('Abgebrochen') : t('Beendet'), true);
}

export function toggleMute() {
  const m = !state.muted;
  local?.getAudioTracks().forEach(t => (t.enabled = !m));
  set({muted: m});
  if (ck && ckId) {
    ck.setMuted(ckId, m); // Stumm-Anzeige im Auto/am Sperrbildschirm mitziehen
  }
}

// eigene Kamera aus/an (Bild wird dann schwarz, Verbindung bleibt)
export function toggleCamera() {
  const off = !state.camOff;
  local?.getVideoTracks().forEach(t => (t.enabled = !off));
  set({camOff: off});
}

// vordere/hintere Kamera
export function switchCamera() {
  local?.getVideoTracks().forEach(t => (t as unknown as {_switchCamera?: () => void})._switchCamera?.());
}

export function toggleSpeaker() {
  const s = !state.speaker;
  audio?.speaker(s);
  set({speaker: s});
}

// ---------------------------------------------------------------- ankommende Vermittlungs-Nachrichten
// chatIdFor: welcher Chat gehört dazu (offener/geheimer Bereich steht verschlüsselt im Angebot)
export function onCallSignal(from: string, c: CallSignal, chatIdFor: (secret: boolean) => string) {
  const same = state.peer.toLowerCase() === from.toLowerCase() && c.cid === cid;
  if (c.a === 'offer') {
    onOffer(from, c, chatIdFor).catch(() => {});
    return;
  }
  if (!same) {
    return;
  }
  if (c.a === 'answer' && state.phase === 'outgoing' && pc) {
    if (ringTimer) {
      clearTimeout(ringTimer);
      ringTimer = null;
    }
    audio?.stopRing();
    set({phase: 'connecting'});
    pc.setRemoteDescription(new RTCSessionDescription({type: 'answer', sdp: c.sdp})).catch(() => finish('Anruf nicht möglich', true));
  } else if (c.a === 'decline') {
    finish('Abgelehnt', false);
  } else if (c.a === 'busy') {
    finish('Besetzt', false);
  } else if (c.a === 'end') {
    finish(state.phase === 'incoming' ? t('Verpasst') : t('Beendet'), false);
  }
}

async function onOffer(from: string, c: Extract<CallSignal, {a: 'offer'}>, chatIdFor: (secret: boolean) => string) {
  const chatId = chatIdFor(!!c.sec);
  // Hat der VoIP-Weckruf schon einen Anruf („thalixcrypt“) gemeldet? Dann gehört dieses Angebot dazu.
  const pushed = ck && (state.phase === 'idle' || state.phase === 'ended') ? await ck.claimPush().catch(() => null) : null;
  if (Date.now() - c.ts > OFFER_MAX_AGE) {
    if (pushed) {
      ck?.end(pushed.id, 3);
    }
    sink?.log(chatId, t('📞 Verpasster Anruf'), {out: false, missed: true});
    return;
  }
  if (state.phase !== 'idle' && state.phase !== 'ended') {
    sink?.send(from, {t: 'call', a: 'busy', cid: c.cid}).catch(() => {});
    sink?.log(chatId, t('📞 Verpasster Anruf (du hast gerade telefoniert)'), {out: false, missed: true});
    return;
  }
  cid = c.cid;
  sec = !!c.sec;
  pendingOffer = c.sdp;
  set({...IDLE, phase: 'incoming', peer: from, chatId, incoming: true, video: !!c.v});
  audio?.overLock?.(true); // Klingeln auch bei gesperrtem Handy sichtbar (0.51)
  if (ck && pushed) {
    ckId = pushed.id;
    ckAnswerVideo = true;
    ck.rename(pushed.id, ckName(from, sec), !!c.v); // erst „thalixcrypt“, jetzt (bei offenen Chats) der Name
    if (pushed.ended) {
      declineCall(); // schon am Sperrbildschirm/im Auto abgelehnt, bevor die App so weit war
      return;
    }
    ckWatch();
    if (pushed.answered) {
      doAccept(true).catch(() => {});
    }
  } else if (ck) {
    const id = uuidOf(c.cid);
    ckId = id;
    ckAnswerVideo = true;
    ckWatch();
    ck.reportIncoming(id, ckName(from, sec), !!c.v).catch(() => {
      // z. B. „Nicht stören“ oder Sperre durch iOS → wie bisher selbst klingeln
      if (ckId === id && state.phase === 'incoming') {
        ckId = '';
        audio?.ring();
      }
    });
  } else {
    audio?.ring();
  }
  ringTimer = setTimeout(() => state.phase === 'incoming' && finish('Verpasst', false), Math.max(5000, RING_MS - (Date.now() - c.ts)));
}
