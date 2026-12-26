<p align="center">
  <img src="screenshots/icon.png" width="96" alt="thalixcrypt">
</p>

<h1 align="center">thalixcrypt</h1>

<p align="center">
  <b>Encrypted messenger + Home Assistant on your phone.</b><br>
  No phone number. No port forwarding. No cloud subscription.
</p>

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=de.thalixcrypt.app"><img src="https://img.shields.io/badge/Google_Play-get_it-3fb950" alt="Google Play"></a>
  <a href="https://apps.apple.com/app/id6824839217"><img src="https://img.shields.io/badge/Apple_App_Store-get_it-1f6feb" alt="Apple App Store"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-d29922" alt="AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/encryption-MLS_+_post--quantum-8957e5" alt="MLS + post-quantum">
</p>

<p align="center">
  <img src="screenshots/chats.jpg" width="185" alt="Chats">&nbsp;
  <img src="screenshots/home.jpg" width="185" alt="Your home">&nbsp;
  <img src="screenshots/alarm.jpg" width="185" alt="Alarm: time to leave">&nbsp;
  <img src="screenshots/water.jpg" width="185" alt="Water leak">
</p>
<p align="center"><sub>Chats · Your home · Alarm: time to leave · Water leak</sub></p>

<p align="center"><a href="https://thalixcrypt.de">thalixcrypt.de</a> · <a href="#deutsch">Deutsch</a></p>

## Why thalixcrypt?

- **Home Assistant from anywhere** – no VPN, no open ports, no Nabu Casa needed. One add-on, connect the app, done.
- **A real alarm system** – arm with one button, full-screen alarm on every family phone, “I'm on it” shows who reacts.
- **The whole family** – invite family members, choose who may control and who only gets alerts.
- **A messenger, too** – end-to-end encrypted chats, groups, calls, photos, voice messages. Username instead of phone number.
- **Blind server** – it only delivers encrypted messages and deletes them after delivery. Or run your own server as a Home Assistant add-on.

## Get started

1. Install the app ([Google Play](https://play.google.com/store/apps/details?id=de.thalixcrypt.app) / [Apple App Store](https://apps.apple.com/app/id6824839217)).
2. Home Assistant → Add-on Store → ⋮ Repositories → add `https://thalixcrypt.de/homeassistant` → install **Zuhause**.
3. Open the app → Home → connect with the code from Home Assistant.

Step-by-step with pictures: https://thalixcrypt.de/home/setup

## What's inside?

| Folder | Content |
|---|---|
| `app/` | The app for Android and iPhone (React Native, TypeScript, native parts in Kotlin and Swift) |
| `server/` | The server (Node.js, no dependencies). It delivers encrypted messages and cannot read them. |
| `homeassistant/` | Two Home Assistant add-ons: **Zuhause** (connects Home Assistant to the app) and **thalixcrypt Server** (run the server yourself), plus integrations for the AI agents Hermes and OpenClaw |

Encryption: **MLS** (RFC 9420) via [ts-mls](https://github.com/LukaJCB/ts-mls) with **X-Wing** key exchange (X25519 + ML-KEM-768), primitives from [noble](https://paulmillr.com/noble/). Files: AES-256-GCM with a key per file. There has been no independent security audit yet – please report issues as described in [SECURITY.md](SECURITY.md).

**AI agents: Hermes and OpenClaw** – Your own AI messages you end-to-end encrypted via thalixcrypt instead of Telegram. The integration runs a separate thalixcrypt contact for your AI that only talks to the users you allow.

- **Hermes Agent:** `curl -fsSL https://thalixcrypt.de/hermes/install.sh | bash -s -- <bot-name> <user>`
- **OpenClaw** (needs Node ≥ 24.22): `curl -fsSL https://thalixcrypt.de/openclaw/install.sh | bash -s -- <bot-name> <user>`

Code: `homeassistant/hermes/` and `homeassistant/openclaw/`. More: https://thalixcrypt.de/ai-agent

## Good to know

- Code is published with a delay: a version's source appears when the next version is released (at most about eight weeks later); security fixes once most users have updated.
- Bug reports and ideas are welcome (issues or `@support` in the app); we do not accept code contributions for now.
- License: AGPL-3.0. The name and logo “thalixcrypt” are not covered by the license – see [TRADEMARK.md](TRADEMARK.md).
- Postcode and district data for warnings: GeoNames (CC BY 4.0, geonames.org).
- Code comments are mostly in German. Build instructions: see the German section below.

---

## Deutsch

Verschlüsselter Messenger ohne Telefonnummer – und Home Assistant sicher aufs Handy.
Webseite: https://thalixcrypt.de

### Was ist hier drin?

| Ordner | Inhalt |
|---|---|
| `app/` | Die App für Android und iPhone (React Native, TypeScript, eigene Teile in Kotlin und Swift) |
| `server/` | Der Server („Briefträger“): Node.js ohne Zusatzpakete. Er stellt verschlüsselte Nachrichten zu und kann sie nicht lesen. |
| `homeassistant/` | Zwei Home-Assistant-Add-ons: **Zuhause** (verbindet Home Assistant mit der App) und **thalixcrypt Server** (der Server zum Selbstbetreiben), dazu Anbindungen für die KI-Agenten Hermes und OpenClaw |

### Verschlüsselung in Kürze

- Ende-zu-Ende mit **MLS** (RFC 9420) über [ts-mls](https://github.com/LukaJCB/ts-mls), Schlüsselaustausch **X-Wing** (X25519 + ML-KEM-768, Schutz gegen spätere Quantenrechner).
- Krypto-Grundfunktionen aus den [noble](https://paulmillr.com/noble/)-Bibliotheken.
- Fotos, Dateien und Sprachnachrichten: AES-256-GCM mit eigenem Schlüssel pro Datei, der Schlüssel reist nur in der verschlüsselten Nachricht.
- Auf dem Handy: Ablage verschlüsselt (AES-256-GCM, Schlüssel im Schlüsselbund bzw. Android Keystore).
- Der Server kennt nur Benutzernamen, Kontakte und Gruppen-Mitglieder (für die Zustellung) – keine Inhalte, keine Telefonnummer, keine E-Mail.

Eine unabhängige Sicherheitsprüfung gibt es noch nicht. Hinweise auf Schwachstellen bitte wie in [SECURITY.md](SECURITY.md) beschrieben melden.

### Bauen

**App** (`app/`): Node.js ≥ 22, Android Studio bzw. Xcode.

    cd app && npm install
    npx react-native run-android --mode webDebug     # Android
    cd ios && ../tools/pod.sh install                # iPhone, danach in Xcode öffnen

Benachrichtigungen brauchen ein eigenes Firebase-Projekt (`android/app/google-services.json`, `ios/cipher/GoogleService-Info.plist`). Android läuft ohne die Datei, nur ohne Weckruf. Für das iPhone ohne Datei Firebase in `react-native.config.js` abschalten.
Signaturschlüssel sind nicht enthalten: die Webseiten-Fassung (`web`) unterschreibt Gradle mit dem öffentlichen React-Native-Übungsschlüssel (`debug.keystore`), die Play-Fassung bleibt unsigniert.

Test-Partner für Nachrichten (`app/tools/e2e-bot.mjs`): Passwort der Test-Konten über `CIPHER_BOT_PASSWORD`; für Anrufe vorher `cd app/tools/callbot && npm install`.

**Server** (`server/`): `node server.js` (Port 8787). Tests: `node test/stage2.test.js` usw.

**Add-ons** (`homeassistant/`): `npm install && node build.mjs` – erzeugt `thalixcrypt/bot.js` und `thalixcrypt-server/app/`. Braucht `app/` daneben (gemeinsamer Verschlüsselungs-Kern).

Interne Namen wie `cipher` oder `com.cipher` stammen aus der Anfangszeit des Projekts.

### KI-Agenten: Hermes und OpenClaw

Deine eigene KI schreibt dir verschlüsselt über thalixcrypt, statt über Telegram. Die Anbindung startet einen eigenen thalixcrypt-Kontakt für deine KI, der nur mit den Benutzern spricht, die du freigibst.

- **Hermes Agent:** `curl -fsSL https://thalixcrypt.de/hermes/install.sh | bash -s -- <Bot-Name> <Benutzer>`
- **OpenClaw** (braucht Node ≥ 24.22): `curl -fsSL https://thalixcrypt.de/openclaw/install.sh | bash -s -- <Bot-Name> <Benutzer>`

Code: `homeassistant/hermes/` und `homeassistant/openclaw/`. Mehr dazu: https://thalixcrypt.de/ki-agent

### Veröffentlichung mit Verzögerung

Der Code einer Version erscheint hier, wenn die **nächste** Version herauskommt (spätestens etwa acht Wochen später). Behebungen von Sicherheitslücken erscheinen erst, wenn die meisten Nutzer aktualisiert haben. Die Fassungen in den Stores können deshalb neuer sein als dieser Stand.

### Mitmachen

Fehlermeldungen, Hinweise und Ideen sind sehr willkommen (Issues oder `@support` in der App). Fremden Code nehmen wir vorerst **nicht** an – bitte keine Pull Requests mit Code.

### Lizenz

Code: **GNU Affero General Public License v3.0** – siehe [LICENSE](LICENSE).
Wer einen veränderten Server für andere betreibt, muss ihnen den Quelltext anbieten (AGPL §13) – der Server leitet dafür `/source` auf die Adresse aus `CIPHER_SOURCE_URL` um.
Name und Logo „thalixcrypt“ (auch die Logo-Bilddateien) sind davon ausgenommen – siehe [TRADEMARK.md](TRADEMARK.md).

Verwendete Bausteine anderer Projekte stehen unter MIT, Apache 2.0, BSD, ISC oder ähnlichen freien Lizenzen; die vollständige Liste zeigt die App unter Einstellungen → Open-Source-Lizenzen. Postleitzahlen und Landkreise für die Warnungen: GeoNames (CC BY 4.0, geonames.org).
