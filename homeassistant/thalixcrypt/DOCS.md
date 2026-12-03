# thalixcrypt für Home Assistant

Dein Zuhause bekommt ein eigenes thalixcrypt-Konto und schickt dir Nachrichten aufs Handy –
Ende-zu-Ende-verschlüsselt, wie jeder andere Chat in thalixcrypt. Du kannst ihm auch antworten
und damit Automationen auslösen.

## Einrichten

1. Add-on starten – einstellen musst du nichts.
2. In Home Assistant erscheint die Mitteilung **„Mit thalixcrypt verbinden“** (Glocke im Seitenmenü).
   Auf dem Handy auf **„In thalixcrypt öffnen“** tippen und bestätigen. Am Computer: den Code aus der
   Mitteilung in thalixcrypt unter **Zuhause → Code eingeben** eintippen. Ein Code gilt 30 Minuten.
3. Fertig – dein Zuhause heißt `deinname_zuhause` und meldet sich sofort. Schreib **ping**, um die Verbindung zu testen.

Anleitung am Handy: https://thalixcrypt.de/zuhause

Für Profis: Unter **Erlaubte Nutzer** lassen sich weitere Usernamen von Hand eintragen. Den **Namen** nur setzen,
wenn du das Zuhause ohne Verbinden per Tipp betreiben willst – und danach nicht mehr ändern.
Konto und Schlüssel liegen nur im Add-on-Ordner.

## Nachricht schicken (Home Assistant → Handy)

Aktion **Ereignis auslösen** (`event`) mit dem Ereignis `thalixcrypt_send`:

```yaml
alias: Fenster Küche offen
triggers:
  - trigger: state
    entity_id: binary_sensor.fenster_kueche
    to: "on"
    for: "00:10:00"
actions:
  - event: thalixcrypt_send
    event_data:
      message: "Fenster Küche ist seit 10 Minuten offen"
```

Ohne `to` geht die Nachricht an alle erlaubten Nutzer. Nur an einen: `to: anna` (oder eine Liste).

## Befehle empfangen (Handy → Home Assistant)

Jede Nachricht eines erlaubten Nutzers löst das Ereignis `thalixcrypt_message` aus
(`from` = Username, `text` = Nachricht):

```yaml
alias: Licht aus per thalixcrypt
triggers:
  - trigger: event
    event_type: thalixcrypt_message
    event_data:
      text: "Licht aus"
actions:
  - action: light.turn_off
    target:
      entity_id: all
  - event: thalixcrypt_send
    event_data:
      to: "{{ trigger.event.data.from }}"
      message: "Alle Lichter sind aus."
```

Nachrichten von anderen Nutzern werden ignoriert.

---

thalixcrypt ist ein unabhängiges Projekt von Home-Assistant-Fans und kein offizielles Produkt von Home Assistant. Es ist nicht mit Nabu Casa oder der Open Home Foundation verbunden und wird von ihnen weder unterstützt noch geprüft. „Home Assistant“ ist eine Marke der Open Home Foundation und wird hier nur verwendet, um zu beschreiben, womit das Add-on zusammenarbeitet.
