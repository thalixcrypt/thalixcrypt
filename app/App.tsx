// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import React, {useEffect, useState} from 'react';
import {StatusBar, Platform, AppState, NativeModules} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import {colors} from './src/theme/colors';

// iPhone (21.10.): Weckt eine Benachrichtigung die App nur im Hintergrund (womöglich bei gesperrtem Handy),
// startet sie NICHT – sonst liest sie Anmeldung und Schlüssel, solange das Handy gesperrt ist, und hält sich für
// abgemeldet. Erst wenn man die App wirklich öffnet, geht es los.
const ready0 = !(Platform.OS === 'ios' && AppState.currentState === 'background'); // nur ein echter Hintergrund-Start wartet

export default function App() {
  const [ready, setReady] = useState(ready0);
  useEffect(() => {
    if (ready) {
      return;
    }
    const sub = AppState.addEventListener('change', st => st === 'active' && setReady(true));
    // Ausnahme (16.11.): Anruf per VoIP-Weckruf – dann muss die App das verschlüsselte Angebot holen, auch gesperrt
    const ck = NativeModules.CallKit as {hasPushCall?(): Promise<boolean>} | undefined;
    const poll = setInterval(() => {
      ck?.hasPushCall?.()
        .then(yes => yes && setReady(true))
        .catch(() => {});
    }, 300);
    return () => {
      sub.remove();
      clearInterval(poll);
    };
  }, [ready]);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={colors.statusBar} />
      {ready ? <RootNavigator /> : null}
    </SafeAreaProvider>
  );
}
