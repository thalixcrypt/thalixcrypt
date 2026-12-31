# thalixcrypt for Home Assistant

*Deutsche Anleitung weiter unten.*

Your home gets its own thalixcrypt account and sends messages to your phone – end-to-end encrypted, like any other
chat in thalixcrypt. You can reply to it and trigger automations.

## Set up

1. Start the add-on – there is nothing to configure.
2. Home Assistant shows the notification **“Connect with thalixcrypt”** (bell in the side menu).
   On your phone, tap **“Open in thalixcrypt”** and confirm. On a computer: type the code from the notification into
   thalixcrypt under **Home → Enter code**. A code is valid for 30 minutes.
3. Done – your home is called `yourname_home` and reports right away. Write **ping** to test the connection.

Guide on your phone: https://thalixcrypt.de/home/setup

For experts: **Allowed users** lets you add more usernames by hand. Only set the **name** if you want to run the home
without connecting by tap – and don’t change it afterwards. Account and keys are stored only in the add-on folder.

## Send a message (Home Assistant → phone)

Fire the event `thalixcrypt_send`:

```yaml
alias: Kitchen window open
triggers:
  - trigger: state
    entity_id: binary_sensor.kitchen_window
    to: "on"
    for: "00:10:00"
actions:
  - event: thalixcrypt_send
    event_data:
      message: "The kitchen window has been open for 10 minutes"
```

Without `to` the message goes to all allowed users. To send it to one person: `to: username` (or a list).

## Receive commands (phone → Home Assistant)

Every message from an allowed user fires the event `thalixcrypt_message` (`from` = username, `text` = message).
Messages from other users are ignored.

---

thalixcrypt is an independent project by Home Assistant fans and not an official Home Assistant product. It is not
affiliated with, endorsed or reviewed by Nabu Casa or the Open Home Foundation. “Home Assistant” is a trademark of the
Open Home Foundation and is only used to describe what the add-on works with.

---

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
