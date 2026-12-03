// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 Djordje Pavlovic
import React, {useEffect, useRef, useState} from 'react';
import {Text, Linking, StyleProp, TextStyle, Vibration} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {t} from '../lib/i18n';
import {splitMentions} from '../lib/mentions';

// Links in Nachrichten antippbar (0.63, User 19.10.): https://…, www.… und eigene Links (thalixcrypt://, Prüf-Links)
// werden unterstrichen. Webseiten öffnen sich im Browser, eigene Links in der App.
const LINK = /((?:https?|thalixcrypt|orbicrypt|cipher):\/\/[^\s<>"']+|www\.[^\s<>"']+\.[^\s<>"']+)/gi;
const TRAIL = /[.,!?;:)\]}"'»“]+$/; // Satzzeichen am Ende gehören nicht zum Link

export function splitLinks(text: string): {t: string; url?: string}[] {
  const out: {t: string; url?: string}[] = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    const raw = m[0];
    const link = raw.replace(TRAIL, '');
    const start = m.index ?? 0;
    if (start > last) {
      out.push({t: text.slice(last, start)});
    }
    out.push({t: link, url: /^www\./i.test(link) ? 'https://' + link : link});
    last = start + link.length;
  }
  if (last < text.length) {
    out.push({t: text.slice(last)});
  }
  return out;
}

// Langes Drücken auf einen Link (26.10., User): Link in die Zwischenablage, kurz „✓ Kopiert“ daneben (01.11.: größer).
// Seit 01.11. auch im Geheimen Bereich (User: „Kopieren ja, Screenshots nicht“). copy=false → langes Drücken öffnet das Nachrichten-Menü.
// mention (04.11.): in Gruppen „@username“ von Mitgliedern hervorheben – angezeigt mit dem eigenen Spitznamen
export type MentionLook = {name: (user: string) => string | null; isMe: (user: string) => boolean; style: StyleProp<TextStyle>; meStyle: StyleProp<TextStyle>};

export default function LinkText({text, style, copy = true, mention}: {text: string; style?: StyleProp<TextStyle>; copy?: boolean; mention?: MentionLook}) {
  const parts = splitLinks(text);
  const plain = (s: string, key: number) =>
    mention
      ? splitMentions(s, u => mention.name(u) !== null).map((p, j) =>
          p.user ? (
            <Text key={`${key}-${j}`} style={mention.isMe(p.user) ? mention.meStyle : mention.style}>
              {'@' + mention.name(p.user)}
            </Text>
          ) : (
            p.t
          ),
        )
      : s;
  const [copied, setCopied] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
  }, []);
  if (parts.length === 1 && !parts[0].url) {
    return <Text style={style}>{plain(text, 0)}</Text>;
  }
  const copyLink = (i: number, link: string) => {
    Clipboard.setString(link);
    Vibration.vibrate(30);
    setCopied(i);
    if (timer.current) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setCopied(-1), 2200);
  };
  return (
    <Text style={style}>
      {parts.map((p, i) =>
        p.url ? (
          <React.Fragment key={i}>
            <Text
              style={{textDecorationLine: 'underline'}}
              suppressHighlighting={false}
              accessibilityRole="link"
              onPress={() => Linking.openURL(p.url as string).catch(() => {})}
              onLongPress={copy ? () => copyLink(i, p.t) : undefined}>
              {p.t}
            </Text>
            {copied === i ? <Text style={{fontSize: 17, fontWeight: '800'}}>{'  ✓ ' + t('Kopiert')}</Text> : null}
          </React.Fragment>
        ) : (
          <React.Fragment key={i}>{plain(p.t, i)}</React.Fragment>
        ),
      )}
    </Text>
  );
}
