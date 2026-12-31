# thalixcrypt-Server

Der „Briefträger“ für die thalixcrypt-App: Konten, Kontaktanfragen, Zustellung verschlüsselter Nachrichten
(nach Abholung sofort gelöscht, sonst nach 4 Wochen), Schlüssel-Pakete, Fotofach für verschlüsselte Dateien,
Weckrufe. Er kann keine Inhalte lesen. Node.js ab Version 22, keine Zusatzpakete.

## Starten

    node server.js

Standard: http://127.0.0.1:8787. Wichtige Einstellungen (Umgebungsvariablen):

| Variable | Bedeutung |
|---|---|
| `CIPHER_PORT`, `CIPHER_HOST` | Port und Adresse |
| `CIPHER_DATA_DIR` | Datenordner (Standard `data/`) |
| `CIPHER_TLS_CERT`, `CIPHER_TLS_KEY` | https direkt im Server (für den Selbstbetrieb) |
| `CIPHER_SELFHOST=1`, `CIPHER_SIGNUP=0` | eigener Server; neue Konten nur fürs erste Konto bzw. per Kopplung |
| `CIPHER_RELAY` | Weckrufe ohne Inhalt über einen anderen Server weiterreichen |
| `CIPHER_SOURCE_URL` | Adresse des Quelltexts – `/source` leitet dorthin (AGPL §13) |

Benachrichtigungen brauchen eigene Firebase-/APNs-Schlüssel (nicht enthalten); ohne sie läuft alles, nur ohne Weckruf.

## Selbsttest

Jeder Test startet einen eigenen Probe-Server mit leerem Datenordner (echte Daten bleiben unberührt):

    node test/stage2.test.js
    node test/security.test.js   # usw., alle Dateien in test/

## Gut zu wissen
- Daten liegen in `data/db.json` (Passwörter nur als scrypt-Prüfwert), wartende Nachrichten verschlüsselt in `data/queue/`. Für eine Sicherung immer den ganzen Ordner `data/` mitnehmen.
- Protokoll ohne Usernamen und IP-Adressen.
- Die Webseite (`web/`) ist nicht Teil dieses Pakets; ohne sie liefert der Server nur die Schnittstelle.
