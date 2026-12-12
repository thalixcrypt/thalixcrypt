# thalixcrypt

Verschlüsselter Messenger ohne Telefonnummer – und Home Assistant sicher aufs Handy.
*Encrypted messenger without a phone number – and Home Assistant safely on your phone. (English below)*

Website: https://thalixcrypt.de · Google Play · Apple App Store

## Was ist hier drin?

| Ordner | Inhalt |
|---|---|
| `app/` | Die App für Android und iPhone (React Native, TypeScript, eigene Teile in Kotlin und Swift) |
| `server/` | Der Server („Briefträger“): Node.js ohne Zusatzpakete. Er stellt verschlüsselte Nachrichten zu und kann sie nicht lesen. |
| `homeassistant/` | Zwei Home-Assistant-Add-ons: **Zuhause** (verbindet Home Assistant mit der App) und **thalixcrypt Server** (der Server zum Selbstbetreiben), dazu Anbindungen für die KI-Agenten Hermes und OpenClaw |

## Verschlüsselung in Kürze

- Ende-zu-Ende mit **MLS** (RFC 9420) über [ts-mls](https://github.com/LukaJCB/ts-mls), Schlüsselaustausch **X-Wing** (X25519 + ML-KEM-768, Schutz gegen spätere Quantenrechner).
- Krypto-Grundfunktionen aus den [noble](https://paulmillr.com/noble/)-Bibliotheken.
- Fotos, Dateien und Sprachnachrichten: AES-256-GCM mit eigenem Schlüssel pro Datei, der Schlüssel reist nur in der verschlüsselten Nachricht.
- Auf dem Handy: Ablage verschlüsselt (AES-256-GCM, Schlüssel im Schlüsselbund bzw. Android Keystore).
- Der Server kennt nur Benutzernamen, Kontakte und Gruppen-Mitglieder (für die Zustellung) – keine Inhalte, keine Telefonnummer, keine E-Mail.

Eine unabhängige Sicherheitsprüfung gibt es noch nicht. Hinweise auf Schwachstellen bitte wie in [SECURITY.md](SECURITY.md) beschrieben melden.

## Bauen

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

## KI-Agenten: Hermes und OpenClaw

Deine eigene KI schreibt dir verschlüsselt über thalixcrypt, statt über Telegram. Die Anbindung startet einen eigenen thalixcrypt-Kontakt für deine KI, der nur mit den Benutzern spricht, die du freigibst.

- **Hermes Agent:** `curl -fsSL https://thalixcrypt.de/hermes/install.sh | bash -s -- <Bot-Name> <Benutzer>`
- **OpenClaw** (braucht Node ≥ 24.22): `curl -fsSL https://thalixcrypt.de/openclaw/install.sh | bash -s -- <Bot-Name> <Benutzer>`

Code: `homeassistant/hermes/` und `homeassistant/openclaw/`. Mehr dazu: https://thalixcrypt.de/ki-agent

## Veröffentlichung mit Verzögerung

Der Code einer Version erscheint hier, wenn die **nächste** Version herauskommt (spätestens etwa acht Wochen später). Behebungen von Sicherheitslücken erscheinen erst, wenn die meisten Nutzer aktualisiert haben. Die Fassungen in den Stores können deshalb neuer sein als dieser Stand.

## Mitmachen

Fehlermeldungen, Hinweise und Ideen sind sehr willkommen (Issues oder `@support` in der App). Fremden Code nehmen wir vorerst **nicht** an – bitte keine Pull Requests mit Code.

## Lizenz

Code: **GNU Affero General Public License v3.0** – siehe [LICENSE](LICENSE).
Wer einen veränderten Server für andere betreibt, muss ihnen den Quelltext anbieten (AGPL §13) – der Server leitet dafür `/source` auf die Adresse aus `CIPHER_SOURCE_URL` um.
Name und Logo „thalixcrypt“ (auch die Logo-Bilddateien) sind davon ausgenommen – siehe [TRADEMARK.md](TRADEMARK.md).

Verwendete Bausteine anderer Projekte stehen unter MIT, Apache 2.0, BSD, ISC oder ähnlichen freien Lizenzen; die vollständige Liste zeigt die App unter Einstellungen → Open-Source-Lizenzen.

---

## English

thalixcrypt is an end-to-end encrypted messenger (MLS with X-Wing post-quantum key exchange) that needs no phone number, plus a secure bridge between Home Assistant and your phone. This repository contains the app (`app/`, React Native), the server (`server/`, Node.js, no dependencies) and the Home Assistant add-ons (`homeassistant/`).

**AI agents: Hermes and OpenClaw** – Your own AI messages you end-to-end encrypted via thalixcrypt instead of Telegram. The integration runs a separate thalixcrypt contact for your AI that only talks to the users you allow.

- **Hermes Agent:** `curl -fsSL https://thalixcrypt.de/hermes/install.sh | bash -s -- <bot-name> <user>`
- **OpenClaw** (needs Node ≥ 24.22): `curl -fsSL https://thalixcrypt.de/openclaw/install.sh | bash -s -- <bot-name> <user>`

Code: `homeassistant/hermes/` and `homeassistant/openclaw/`. More: https://thalixcrypt.de/ai-agent

- Code is published with a delay: a version's source appears when the next version is released (at most about eight weeks later); security fixes once most users have updated.
- Bug reports and ideas are welcome; we do not accept code contributions for now.
- License: AGPL-3.0. The name and logo “thalixcrypt” are not covered by the license – see [TRADEMARK.md](TRADEMARK.md).
- Code comments are mostly in German.
- Security issues: see [SECURITY.md](SECURITY.md).
