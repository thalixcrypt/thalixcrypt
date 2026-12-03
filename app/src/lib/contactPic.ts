// SPDX-License-Identifier: AGPL-3.0-only
// © 2026 thalixcrypt
import {askConfirm} from '../components/ConfirmSheet';
import {pickPhoto, PHOTO_TEXTS} from './photo';
import {t} from './i18n';

// Profilbild eines Kontakts nur für mich ändern (0.84, User 24.10.: „falls es mir nicht gefällt“).
// Eigenes Bild (aus der Galerie, im Kreis zugeschnitten), keins oder zurück zu seinem. Der Kontakt erfährt davon nichts.
type Nav = {navigate: (screen: 'AvatarCrop', p: {data: string; w: number; h: number; contact: string}) => void};

export function askContactPic(
  name: string,
  handle: string,
  hasOwn: boolean,
  nav: Nav,
  set: (handle: string, pic: string | 'none' | null) => Promise<void>,
  toast: (msg: string) => void,
) {
  askConfirm({
    title: t('Profilbild von {name}', {name}),
    text: t('Nur auf deinem Handy – {name} erfährt davon nichts.', {name}),
    actions: [
      {
        label: t('Eigenes Bild wählen'),
        onPress: async () => {
          const r = await pickPhoto(false);
          if (r.status === 'ok') {
            nav.navigate('AvatarCrop', {data: r.data, w: r.width, h: r.height, contact: handle});
          } else if (r.status === 'denied' || r.status === 'unavailable') {
            toast(PHOTO_TEXTS[r.status]);
          }
        },
      },
      {label: t('Kein Bild anzeigen'), onPress: () => set(handle, 'none')},
      ...(hasOwn ? [{label: t('Wieder das Bild von {name}', {name}), onPress: () => set(handle, null)}] : []),
      {label: t('Abbrechen'), style: 'cancel' as const},
    ],
  });
}
