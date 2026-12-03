// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, Image, Pressable, StyleSheet, ActivityIndicator} from 'react-native';
import {colors, monoFont} from '../theme/colors';
import type {Message} from '../data/mockData';
import {media, openPhoto} from '../lib/photo';
import {audio, big, clockOf, playVideo, saveFile, sizeOf, AUTO_DOWNLOAD_BYTES} from '../lib/media';
import {FileIcon, PlayIcon} from './icons';
import {ProgressRing} from './ProgressRing';
import {t} from '../lib/i18n';

// Inhalt einer Sprechblase für Sprachnachricht, Datei oder Video (0.51).
// Entschlüsselt wird erst beim Antippen und nur im Arbeitsspeicher.
// Große Dateien (0.56): Android spielt/speichert direkt aus der verschlüsselten Datei; beim Hoch-/Herunterladen
// steht der Fortschritt in Prozent da, über 20 MB lädt der Empfänger erst nach Antippen („Laden“).

const INK = colors.onNeon;

async function decrypted(item: Message): Promise<string | null> {
  const p = item.photo;
  if (!p) {
    return null;
  }
  const sealed = await media.read(item.id);
  if (!sealed) {
    return null;
  }
  try {
    return openPhoto(sealed, p.k);
  } catch {
    return null;
  }
}

// gleichmäßige, aber pro Nachricht andere „Wellenform“ (echte Lautstärke kennt der Empfänger nicht)
function bars(id: string, n: number): number[] {
  let h = 0;
  for (const ch of id) {
    h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return Array.from({length: n}, (_, i) => {
    h = (h * 1103515245 + 12345 + i) >>> 0;
    return 6 + ((h >>> 8) % 22);
  });
}

export function MediaBody({
  item,
  light,
  accent,
  secret,
  onToast,
  onLoad,
  onLongPress,
}: {
  item: Message;
  light: boolean; // farbige Blase → dunkle Schrift
  accent: string;
  secret: boolean;
  onToast: (t: string) => void;
  onLoad?: () => void; // große Datei laden (0.56)
  onLongPress?: () => void; // Menü (User 21.11.: Video ließ sich nicht weiterleiten – die innere Tipp-Fläche schluckte das lange Drücken)
}) {
  const p = item.photo;
  const ready = !!p && (item.fromMe || !!p.ok);
  const gone = !!p?.failed;
  const ink = light ? INK : colors.textPrimary;
  const sub = light ? 'rgba(14,14,12,0.6)' : colors.textSecondary;
  const [busy, setBusy] = useState(false);

  // ---------- große Datei (0.56): Fortschritt beim Hoch-/Herunterladen
  const isBig = !!p?.big;
  const transferring = isBig && !gone && (item.fromMe ? item.status === 'sending' : !p?.ok && (!!p?.want || (p?.sz ?? 0) <= AUTO_DOWNLOAD_BYTES));
  const askLoad = isBig && !item.fromMe && !p?.ok && !gone && !p?.want && (p?.sz ?? 0) > AUTO_DOWNLOAD_BYTES;
  const [pct, setPct] = useState(-1);
  useEffect(() => {
    if (!transferring) {
      setPct(-1);
      return;
    }
    const iv = setInterval(async () => {
      const v = await big.progress(item.id);
      setPct(v >= 0 ? Math.min(99, Math.floor(v * 100)) : -1);
    }, 600);
    return () => clearInterval(iv);
  }, [transferring, item.id]);
  const pctText = pct >= 0 ? `${pct} %` : '';

  // ---------- Sprachnachricht
  const [pos, setPos] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [drag, setDrag] = useState<number | null>(null); // Vorspulen (12.11.): Finger auf der Wellenlinie, 0…1
  const waveW = useRef(1);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(
    () => () => {
      if (poll.current) {
        clearInterval(poll.current);
      }
    },
    [],
  );
  const watch = () => {
    if (poll.current) {
      clearInterval(poll.current);
    }
    poll.current = setInterval(async () => {
      const s = await audio.status();
      if (!s || s.id !== item.id) {
        setPlaying(false);
        setPos(0);
        if (poll.current) {
          clearInterval(poll.current);
          poll.current = null;
        }
        return;
      }
      setPlaying(s.playing);
      setPos(s.pos);
    }, 200);
  };

  if (!p) {
    return null;
  }

  const notReady = !ready ? (
    gone ? (
      <Text style={[styles.note, {color: sub}]}>{t('Nicht mehr verfügbar')}</Text>
    ) : askLoad ? (
      <Text style={[styles.note, styles.load, {color: p.m === 'video' ? '#fff' : ink}]}>{t('Laden')}</Text>
    ) : pctText ? (
      <Text style={[styles.note, styles.load, {color: p.m === 'video' ? '#fff' : sub}]}>{pctText}</Text>
    ) : (
      <ActivityIndicator color={sub} />
    )
  ) : null;

  if (p.m === 'voice') {
    const wave = bars(item.id, 26);
    const dur = p.d || 0;
    const done = drag ?? (dur ? Math.min(1, pos / dur) : 0);
    const start = async (at = 0) => {
      setBusy(true);
      const data = await decrypted(item);
      setBusy(false);
      if (!data) {
        onToast(t('Sprachnachricht konnte nicht geöffnet werden.'));
        return;
      }
      const r = await audio.play(data, item.id);
      if (r < 0) {
        onToast(t('Abspielen hat nicht geklappt.'));
        return;
      }
      if (at > 0) {
        await audio.seek(at);
        setPos(at);
      }
      setPlaying(true);
      watch();
    };
    const toggle = async () => {
      if (!ready || busy) {
        return;
      }
      if (playing || (pos > 0 && poll.current)) {
        await audio.pause();
        return;
      }
      await start();
    };
    // Tipp/Ziehen auf der Wellenlinie = an diese Stelle springen; noch nicht gestartet → von dort abspielen
    const fracOf = (x: number) => Math.max(0, Math.min(1, x / waveW.current));
    const jump = async (f: number) => {
      setDrag(null);
      if (!ready || busy || !dur) {
        return;
      }
      const at = Math.round(f * dur);
      const s = await audio.status();
      if (s && s.id === item.id) {
        await audio.seek(at);
        setPos(at);
        return;
      }
      await start(at);
    };
    return (
      <View style={styles.voice}>
        <Pressable
          onPress={toggle}
          delayLongPress={350}
          onLongPress={onLongPress}
          hitSlop={8}
          style={[styles.playBtn, {backgroundColor: light ? INK : accent}]}
          accessibilityLabel={playing ? t('Pause') : t('Sprachnachricht abspielen')}>
          {!ready || busy ? (
            notReady ?? <ActivityIndicator color={light ? accent : INK} size="small" />
          ) : playing ? (
            <View style={styles.pauseIcon}>
              <View style={[styles.pauseBar, {backgroundColor: light ? accent : INK}]} />
              <View style={[styles.pauseBar, {backgroundColor: light ? accent : INK}]} />
            </View>
          ) : (
            <PlayIcon size={16} color={light ? accent : INK} />
          )}
        </Pressable>
        <View
          style={styles.wave}
          pointerEvents="box-only"
          hitSlop={{top: 12, bottom: 12}}
          onLayout={e => {
            waveW.current = Math.max(1, e.nativeEvent.layout.width);
          }}
          onStartShouldSetResponder={() => ready && !!dur}
          onMoveShouldSetResponder={() => ready && !!dur}
          onResponderTerminationRequest={() => false}
          onResponderGrant={e => setDrag(fracOf(e.nativeEvent.locationX))}
          onResponderMove={e => setDrag(fracOf(e.nativeEvent.locationX))}
          onResponderRelease={e => jump(fracOf(e.nativeEvent.locationX))}
          onResponderTerminate={() => setDrag(null)}>
          {wave.map((h, i) => (
            <View
              key={i}
              style={[styles.waveBar, {height: h, backgroundColor: i / wave.length < done ? ink : light ? 'rgba(14,14,12,0.3)' : colors.line}]}
            />
          ))}
        </View>
        <Text style={[styles.voiceTime, {color: sub}]}>{clockOf(drag !== null ? drag * dur : playing || pos ? pos : dur)}</Text>
      </View>
    );
  }

  if (p.m === 'video') {
    const maxW = 220;
    const w = p.w > 1 ? p.w : 16;
    const h = p.h > 1 ? p.h : 9;
    const scale = Math.min(maxW / w, 280 / h);
    const open = async () => {
      if (askLoad) {
        onLoad?.();
        return;
      }
      if (!ready || busy) {
        return;
      }
      if (isBig) {
        if (!(await big.play(item.id, p.k, !secret, p.mt || 'video/mp4'))) {
          onToast(t('Video konnte nicht geöffnet werden.'));
        }
        return;
      }
      setBusy(true);
      const data = await decrypted(item);
      setBusy(false);
      if (!data || !(await playVideo(data, !secret, p.mt || 'video/mp4'))) {
        onToast(t('Video konnte nicht geöffnet werden.'));
      }
    };
    return (
      <Pressable onPress={open} delayLongPress={350} onLongPress={onLongPress} style={[styles.video, {width: Math.round(w * scale), height: Math.round(h * scale)}]} accessibilityLabel={t('Video abspielen')}>
        {p.th ? <Image source={{uri: 'data:image/jpeg;base64,' + p.th}} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={ready ? 0 : 6} /> : null}
        <View style={styles.videoShade} />
        {!ready || busy ? notReady ?? <ActivityIndicator color="#fff" /> : item.fromMe && pctText ? (
          // Hochladen (0.124): Ring wie beim Vorbereiten (Entwurf docs/entwuerfe/video-fortschritt.png)
          <View style={styles.sendBox}>
            <ProgressRing pct={pct} color={accent} />
            <Text style={[styles.note, styles.load, styles.sendPct]}>{pctText}</Text>
            <Text style={styles.sendLabel}>{t('Wird gesendet')}</Text>
          </View>
        ) : (
          <View style={[styles.videoPlay, {backgroundColor: accent}]}>
            <PlayIcon size={20} color={INK} />
          </View>
        )}
        {item.fromMe && pctText ? null : (
          <Text style={styles.videoTime}>
            {p.d ? clockOf(p.d) : ''}
            {p.sz ? ` · ${sizeOf(p.sz)}` : ''}
          </Text>
        )}
      </Pressable>
    );
  }

  // Datei
  const save = async () => {
    if (askLoad) {
      onLoad?.();
      return;
    }
    if (!ready || busy) {
      return;
    }
    if (secret) {
      onToast(t('Im Geheimen Bereich können Dateien nicht gespeichert werden.'));
      return;
    }
    if (isBig) {
      if (await big.save(item.id, p.k, p.n || t('Datei'), p.mt || 'application/octet-stream')) {
        onToast(t('Gespeichert.'));
      }
      return;
    }
    setBusy(true);
    const data = await decrypted(item);
    setBusy(false);
    if (!data) {
      onToast(t('Datei konnte nicht geöffnet werden.'));
      return;
    }
    const ok = await saveFile(data, p.n || t('Datei'), p.mt || 'application/octet-stream');
    if (ok) {
      onToast(t('Gespeichert.'));
    }
  };
  return (
    <Pressable onPress={save} delayLongPress={350} onLongPress={onLongPress} style={styles.file} accessibilityLabel={t('Datei speichern')}>
      <View style={[styles.fileIcon, {backgroundColor: light ? 'rgba(14,14,12,0.12)' : colors.cardAlt}]}>
        {!ready || busy ? notReady ?? <ActivityIndicator color={ink} size="small" /> : <FileIcon size={20} color={ink} />}
      </View>
      <View style={styles.fileTexts}>
        <Text style={[styles.fileName, {color: ink}]} numberOfLines={2}>
          {p.n || t('Datei')}
        </Text>
        <Text style={[styles.fileInfo, {color: sub}]}>
          {p.sz ? sizeOf(p.sz) + ' · ' : ''}
          {askLoad ? t('Tippen zum Laden') : pctText ? pctText : secret ? t('verschlüsselt') : t('Tippen zum Speichern')}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: {fontSize: 12.5},
  load: {fontWeight: '800', fontFamily: monoFont, fontSize: 13.5},
  voice: {flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 220, paddingVertical: 2},
  playBtn: {width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center'},
  pauseIcon: {flexDirection: 'row', gap: 4},
  pauseBar: {width: 4, height: 14, borderRadius: 1.5},
  wave: {flex: 1, flexDirection: 'row', alignItems: 'center', height: 34},
  waveBar: {width: 3, borderRadius: 1.5, marginHorizontal: 1},
  voiceTime: {fontSize: 12, fontFamily: monoFont, fontWeight: '700', minWidth: 34, textAlign: 'right'},
  video: {borderRadius: 14, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', marginTop: 2},
  sendBox: {alignItems: 'center'},
  sendPct: {color: '#fff', marginTop: 6},
  sendLabel: {color: '#ddd', fontSize: 12.5, marginTop: 2},
  videoShade: {position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)'},
  videoPlay: {width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center'},
  videoTime: {position: 'absolute', left: 8, bottom: 6, color: '#fff', fontSize: 11.5, fontFamily: monoFont, fontWeight: '700'},
  file: {flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200, paddingVertical: 2},
  fileIcon: {width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  fileTexts: {flexShrink: 1},
  fileName: {fontSize: 14.5, fontWeight: '700'},
  fileInfo: {fontSize: 11.5, fontFamily: monoFont, marginTop: 3},
});
