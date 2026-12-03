// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {View, Text, Pressable, StyleSheet, Modal} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Svg, {Path} from 'react-native-svg';
import {RTCView} from 'react-native-webrtc';
import {colors, monoFont} from '../theme/colors';
import {useAppState} from '../state/AppState';
import {chatIdOf} from '../messaging/useMessenger';
import {LockLineIcon, ChatBubbleIcon} from '../components/icons';
import {callReplies} from '../lib/quickReplies';
import {getTurn} from '../state/serverApi';
import {
  useCall,
  setCallSink,
  onCallSignal,
  acceptCall,
  declineCall,
  hangUp,
  toggleMute,
  toggleSpeaker,
  toggleCamera,
  switchCamera,
} from './callManager';
import {t} from '../lib/i18n';

// Anruf-Bildschirm (0.33): liegt über allem, sobald ein Anruf läuft oder klingelt.
export default function CallOverlay() {
  const {messenger, sessionToken, nameOf} = useAppState();
  const call = useCall();
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(Date.now());
  const [replyOpen, setReplyOpen] = useState(false); // „Mit Nachricht ablehnen“ (31.10.)

  // Vermittlung mit dem Nachrichten-Motor verbinden
  const {sendCallSignal, addInfo, setCallHandler} = messenger;
  useEffect(() => {
    setCallSink({
      send: sendCallSignal,
      log: addInfo,
      name: nameOf,
      ice: async () => {
        const r = sessionToken ? await getTurn(sessionToken) : null;
        return r && r.ok ? r.data.iceServers : [];
      },
    });
    setCallHandler((from, c) => onCallSignal(from, c, secret => chatIdOf(from, secret ? 'secret' : 'open')));
    return () => setCallSink(null);
  }, [sendCallSignal, addInfo, setCallHandler, sessionToken, nameOf]);

  useEffect(() => {
    if (call.phase !== 'active') {
      return;
    }
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [call.phase]);

  if (call.phase === 'idle') {
    return null;
  }
  // ablehnen + Text als normale Nachricht in den Chat des Anrufers
  const declineWith = (text: string) => {
    const chatId = call.chatId;
    setReplyOpen(false);
    declineCall();
    messenger.sendText(chatId, text);
  };
  const secs = call.startedAt ? Math.floor((now - call.startedAt) / 1000) : 0;
  const status =
    call.phase === 'outgoing'
      ? t('Ruft an …')
      : call.phase === 'incoming'
        ? t('Eingehender Anruf')
        : call.phase === 'connecting'
          ? t('Verbindet …')
          : call.phase === 'active'
            ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
            : call.endText;
  const initials = call.peer.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
  const showRemote = call.video && call.remoteVideo && (call.phase === 'active' || call.phase === 'connecting');
  const selfOn = call.video && !!call.localUrl && !call.camOff && call.phase !== 'ended';

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={() => {}}>
      {/* Videoanruf (0.51): Bild des Gegenübers groß, eigenes klein */}
      {showRemote ? <RTCView streamURL={call.remoteUrl} style={StyleSheet.absoluteFill} objectFit="cover" zOrder={0} /> : null}
      {/* eigenes Bild: klein in der Ecke, solange noch kein Bild vom Gegenüber da ist als ganzer Hintergrund */}
      {selfOn && showRemote ? (
        <View style={[styles.selfView, {top: insets.top + 16}]}>
          <RTCView streamURL={call.localUrl} style={StyleSheet.absoluteFill} objectFit="cover" mirror zOrder={1} />
        </View>
      ) : selfOn ? (
        <RTCView streamURL={call.localUrl} style={StyleSheet.absoluteFill} objectFit="cover" mirror zOrder={0} />
      ) : null}
      <View style={[styles.root, (showRemote || selfOn) && styles.rootVideo, selfOn && !showRemote && styles.rootDim, {paddingTop: insets.top + 40, paddingBottom: insets.bottom + 40}]}>
        <View style={styles.e2e}>
          <LockLineIcon size={14} color={colors.neonGreen} />
          <Text style={styles.e2eText}>{t('Ende-zu-Ende verschlüsselt')}</Text>
        </View>
        {showRemote || selfOn ? null : (
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
        )}
        <Text style={[styles.name, (showRemote || selfOn) && styles.shadow]}>@{call.peer}</Text>
        {call.video && !showRemote && call.phase !== 'ended' ? <Text style={styles.videoHint}>{t('Videoanruf')}</Text> : null}
        <Text style={[styles.status, call.phase === 'active' && styles.statusActive, (showRemote || selfOn) && styles.shadow]}>{status}</Text>

        <View style={styles.flex} />

        {call.phase === 'incoming' ? (
          <View style={styles.row}>
            <RoundButton label={t('Ablehnen')} color={colors.dangerBright} onPress={declineCall} icon={<HangIcon />} />
            <RoundButton label={t('Nachricht')} color="transparent" onPress={() => setReplyOpen(true)} icon={<ChatBubbleIcon size={32} color={colors.neonGreen} />} />
            {call.video ? (
              <RoundButton label={t('Nur Ton')} color="#2A2C27" onPress={() => acceptCall(false)} icon={<PhoneIcon color={colors.textPrimary} />} />
            ) : null}
            <RoundButton
              label={call.video ? t('Mit Video') : t('Annehmen')}
              color={colors.neonGreen}
              onPress={() => acceptCall(true)}
              icon={call.video ? <CamIcon color={colors.onNeon} off={false} /> : <PhoneIcon color={colors.onNeon} />}
            />
          </View>
        ) : call.phase === 'ended' ? null : (
          <>
          {call.video ? (
            <View style={[styles.row, styles.rowTop]}>
              <RoundButton label={call.camOff ? t('Kamera an') : t('Kamera aus')} color={call.camOff ? colors.textPrimary : colors.line} onPress={toggleCamera} icon={<CamIcon color={call.camOff ? colors.onNeon : colors.textPrimary} off={call.camOff} />} />
              <RoundButton label={t('Wechseln')} color="#2A2C27" onPress={switchCamera} icon={<FlipIcon />} />
            </View>
          ) : null}
          <View style={styles.row}>
            <RoundButton label={call.muted ? t('Stumm an') : t('Stumm')} color={call.muted ? colors.textPrimary : colors.line} onPress={toggleMute} icon={<MicIcon color={call.muted ? colors.onNeon : colors.textPrimary} off={call.muted} />} />
            <RoundButton label={t('Auflegen')} color={colors.dangerBright} onPress={hangUp} icon={<HangIcon />} />
            <RoundButton label={t('Lautsprecher')} color={call.speaker ? colors.textPrimary : colors.line} onPress={toggleSpeaker} icon={<SpeakerIcon color={call.speaker ? colors.onNeon : colors.textPrimary} />} />
          </View>
          </>
        )}
      </View>
      {/* kein zweites Modal über diesem (iOS öffnet es nicht) → eigene Ebene */}
      {replyOpen && call.phase === 'incoming' ? (
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={styles.dim} onPress={() => setReplyOpen(false)} />
          <View style={[styles.sheet, {paddingBottom: insets.bottom + 20}]}>
            <View style={styles.grab} />
            <Text style={styles.sheetTitle}>{t('Mit Nachricht ablehnen')}</Text>
            <Text style={styles.sheetSub}>{t('{name} bekommt die Nachricht sofort im Chat', {name: call.peer})}</Text>
            {callReplies().map(r => (
              <Pressable key={r} onPress={() => declineWith(r)} style={({pressed}) => [styles.reply, pressed && styles.replyPressed]}>
                <Text style={styles.replyText}>{r}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setReplyOpen(false)} style={({pressed}) => [styles.cancel, pressed && styles.pressed]}>
              <Text style={styles.cancelText}>{t('Abbrechen')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

function RoundButton({label, color, onPress, icon}: {label: string; color: string; onPress: () => void; icon: React.ReactNode}) {
  return (
    <View style={styles.btnWrap}>
      <Pressable onPress={onPress} accessibilityLabel={label} style={({pressed}) => [styles.btn, {backgroundColor: color}, pressed && styles.pressed]}>
        {icon}
      </Pressable>
      <Text style={styles.btnLabel}>{label}</Text>
    </View>
  );
}

const PhoneIcon = ({color = '#fff'}: {color?: string}) => (
  <Svg width={30} height={30} viewBox="0 0 24 24" fill="none">
    <Path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" stroke={color} strokeWidth={2} strokeLinejoin="round" />
  </Svg>
);
const HangIcon = () => (
  <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
    <Path d="M3 14.5c5-4.7 13-4.7 18 0l-2.2 2.6-3.6-1.4v-2.6a12 12 0 00-6.4 0v2.6l-3.6 1.4z" stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
  </Svg>
);
const MicIcon = ({color, off}: {color: string; off: boolean}) => (
  <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
    <Path d="M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3" stroke={color} strokeWidth={2} strokeLinecap="round" />
    {off ? <Path d="M4 4l16 16" stroke={color} strokeWidth={2} strokeLinecap="round" /> : null}
  </Svg>
);
const CamIcon = ({color, off}: {color: string; off: boolean}) => (
  <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
    <Path d="M3 7h12v10H3zM15 10l6-3v10l-6-3" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    {off ? <Path d="M3 3l18 18" stroke={color} strokeWidth={2} strokeLinecap="round" /> : null}
  </Svg>
);
const FlipIcon = () => (
  <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
    <Path d="M4 8h11l-3-3M20 16H9l3 3" stroke="#F0F3EC" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
const SpeakerIcon = ({color}: {color: string}) => (
  <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
    <Path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.background, alignItems: 'center', paddingHorizontal: 24},
  rootVideo: {backgroundColor: 'transparent', alignItems: 'flex-start'},
  selfView: {position: 'absolute', right: 16, width: 110, height: 160, borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(240,243,236,0.6)', zIndex: 2, backgroundColor: '#000'},
  rootDim: {backgroundColor: 'rgba(0,0,0,0.35)'},
  shadow: {textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 6, textShadowOffset: {width: 0, height: 1}},
  videoHint: {color: colors.neonGreen, fontSize: 14, marginTop: 6, fontFamily: monoFont},
  rowTop: {marginBottom: 22},
  flex: {flex: 1},
  e2e: {flexDirection: 'row', alignItems: 'center', marginBottom: 40},
  e2eText: {color: colors.neonGreen, fontSize: 13, marginLeft: 6, fontFamily: monoFont},
  avatar: {width: 120, height: 120, borderRadius: 40, backgroundColor: colors.avBg2, alignItems: 'center', justifyContent: 'center'},
  avatarText: {color: colors.avFg2, fontSize: 42, fontWeight: '800'},
  name: {color: colors.textPrimary, fontSize: 28, fontWeight: '800', marginTop: 22},
  status: {color: colors.textSecondary, fontSize: 17, marginTop: 8},
  statusActive: {color: colors.neonGreen, fontFamily: monoFont},
  row: {flexDirection: 'row', justifyContent: 'space-evenly', alignSelf: 'stretch'},
  btnWrap: {alignItems: 'center', flex: 1, maxWidth: 100}, // bis zu 4 Knöpfe (Video: + Nachricht + Nur Ton)
  btn: {width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center'},
  btnLabel: {color: colors.textSecondary, fontSize: 13, marginTop: 8, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 5},
  pressed: {opacity: 0.8, transform: [{scale: 0.95}]},
  dim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.6)'},
  sheet: {backgroundColor: colors.card, borderTopLeftRadius: 26, borderTopRightRadius: 26, borderTopWidth: 1, borderColor: colors.line, paddingTop: 12},
  grab: {width: 40, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center', marginBottom: 12},
  sheetTitle: {color: colors.textPrimary, fontSize: 19, fontWeight: '900', textAlign: 'center'},
  sheetSub: {color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 4, marginBottom: 10, paddingHorizontal: 20},
  reply: {paddingHorizontal: 20, paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line},
  replyPressed: {backgroundColor: colors.cardAlt},
  replyText: {color: colors.textPrimary, fontSize: 16},
  cancel: {marginHorizontal: 16, marginTop: 12, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center'},
  cancelText: {color: colors.textPrimary, fontSize: 16, fontWeight: '700'},
});
