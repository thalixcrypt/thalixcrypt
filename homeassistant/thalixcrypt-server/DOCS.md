# thalixcrypt Server

Dein eigener thalixcrypt-Server in Home Assistant. Nachrichten, Konten und dein Zuhause laufen dann über dein Home Assistant statt über thalixcrypt.de.

## So geht's
1. Add-on starten.
2. Links in Home Assistant auf **thalixcrypt Server** tippen – dort steht ein QR-Code.
3. In der App: Anmelde-Seite → unten **Server · ändern** (bestehende Konten: **Einstellungen → Server**) → QR-Code scannen.
4. Konto auf deinem Server anlegen. Die Familie macht dasselbe.

## Gut zu wissen
- Konten auf deinem Server und auf thalixcrypt.de sind getrennt. Mit deinem Konto schreibst du nur mit Konten auf deinem Server.
- Von unterwegs erreichst du den Server nur über eine eigene Verbindung ins Heimnetz (z. B. Add-on „Tailscale“ oder VPN).
- **Benachrichtigungen über thalixcrypt.de** (Schalter): Dein Server schickt dabei nur „weck das Handy auf“ – ohne Inhalt, Absender oder Namen. Aus = gar keine Verbindung zu uns, dafür keine Benachrichtigungen bei geschlossener App.
- **Du willst nur dein Zuhause mit der App verbinden? Dann brauchst du dieses Add-on nicht**, das Add-on **thalixcrypt** reicht.
- Soll dein Zuhause über diesen Server laufen: im Add-on **thalixcrypt** unter Konfiguration **Eigenen Server benutzen** einschalten und neu starten (vor dem ersten Verbinden).
- Sicherung: Konten und Nachrichten-Warteschlange liegen im Add-on-Ordner und sind in den normalen Home-Assistant-Sicherungen enthalten.
