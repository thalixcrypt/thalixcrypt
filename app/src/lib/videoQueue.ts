// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import {useSyncExternalStore} from 'react';
import {videoJob, type PickedFile} from './media';

// Videos, die nach der Auswahl noch vorbereitet werden (0.124, User 07.11., Entwurf docs/entwuerfe/video-fortschritt.png).
// Nur im Arbeitsspeicher: Der Chat zeigt dafür Platzhalter-Blasen mit Fortschritt; ist ein Video fertig, geht es über
// `send` als normale Nachricht raus (ab da zeigt die Video-Blase selbst das Hochladen). Läuft weiter, wenn man den Chat verlässt.
export type PrepVideo = {name: string; chatId: string; stage: 'wait' | 'load' | 'prep'; pct: number; thumb?: string};
type Ok = Extract<PickedFile, {status: 'ok'}>;
type Entry = PrepVideo & {send: (r: Ok, name: string) => void; fail: (why: 'toolarge' | 'fail') => void};

let items: Entry[] = [];
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let busy = false;

const emit = () => subs.forEach(f => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
const snapshot = () => items;

export function addVideos(chatId: string, names: string[], send: Entry['send'], fail: Entry['fail']) {
  items = [...items, ...names.map(name => ({name, chatId, stage: 'wait' as const, pct: 0, send, fail}))];
  emit();
  if (!timer) {
    timer = setInterval(poll, 500);
  }
}

export function cancelVideo(name: string) {
  videoJob.end(name);
  items = items.filter(x => x.name !== name);
  emit();
}

async function poll() {
  if (busy) {
    return;
  }
  busy = true;
  try {
    let changed = false;
    for (const it of items) {
      const s = await videoJob.get(it.name);
      if (!s || !items.includes(it)) {
        continue;
      }
      if (s.stage === 'done' || s.stage === 'fail' || s.stage === 'toolarge' || s.stage === 'gone') {
        items = items.filter(x => x !== it);
        changed = true;
        videoJob.end(it.name);
        if (s.stage === 'done' && s.result?.status === 'ok') {
          it.send(s.result, it.name);
        } else if (s.stage !== 'gone') {
          it.fail(s.stage === 'toolarge' ? 'toolarge' : 'fail');
        }
        continue;
      }
      const pct = Math.max(0, Math.min(99, Math.floor(s.pct * 100)));
      if (s.stage !== it.stage || pct !== it.pct || (s.thumb && !it.thumb)) {
        items = items.map(x => (x === it ? {...x, stage: s.stage as PrepVideo['stage'], pct, thumb: x.thumb || s.thumb} : x));
        changed = true;
      }
    }
    if (changed) {
      emit();
    }
    if (!items.length && timer) {
      clearInterval(timer);
      timer = null;
    }
  } finally {
    busy = false;
  }
}

export function usePrepVideos(chatId: string): PrepVideo[] {
  const all = useSyncExternalStore(subscribe, snapshot);
  return all.filter(x => x.chatId === chatId);
}
