// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {askConfirm} from '../components/ConfirmSheet';
import {t} from './i18n';

// Kontaktanfrage an ein Gruppenmitglied, das noch kein Kontakt ist (31.10.; seit 04.11. per Tipp, auch in den Gruppen-Infos).
// quiet = bei schon bestehendem Kontakt nichts melden (normaler Tipp auf einen Namen)
type Messenger = {
  contacts: {partner?: string}[];
  outgoing: {to: string}[];
  startChat(name: string, area: 'open' | 'secret'): Promise<{ok: boolean; status?: string; reason?: string}>;
};
export function askContactRequest(messenger: Messenger, me: string, name: string, area: 'open' | 'secret', toast: (s: string) => void, quiet = false) {
  const k = name.toLowerCase();
  if (k === me.toLowerCase()) {
    return;
  }
  if (messenger.contacts.some(c => c.partner?.toLowerCase() === k)) {
    if (!quiet) {
      toast(t('@{name} ist schon in deinen Kontakten.', {name}));
    }
    return;
  }
  if (messenger.outgoing.some(o => o.to.toLowerCase() === k)) {
    toast(t('Deine Anfrage an @{name} wartet noch auf Antwort.', {name}));
    return;
  }
  askConfirm({
    title: t('Kontaktanfrage senden?'),
    text: t('@{name} ist noch nicht in deinen Kontakten. Sobald die Anfrage angenommen ist, könnt ihr auch allein schreiben.', {name}),
    actions: [
      {
        label: t('Anfrage senden'),
        onPress: async () => {
          const r = await messenger.startChat(name, area);
          toast(
            r.ok
              ? r.status === 'pending'
                ? t('Anfrage an @{name} ist raus.', {name})
                : t('@{name} ist schon in deinen Kontakten.', {name})
              : r.reason === 'offline'
                ? t('Keine Verbindung zum Server. Bist du im WLAN?')
                : r.reason === 'too_many'
                  ? t('Zu viele Anfragen in kurzer Zeit. Bitte später nochmal.')
                  : t('Hat nicht geklappt. Bitte nochmal versuchen.'),
          );
        },
      },
      {label: t('Abbrechen'), style: 'cancel' as const},
    ],
  });
}
