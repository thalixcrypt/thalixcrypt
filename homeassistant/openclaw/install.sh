#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# thalixcrypt für OpenClaw – Installation (User 25.10.2026: „OpenClaw / Hermes Agent Steuerung“)
#   curl -fsSL https://thalixcrypt.de/openclaw/install.sh | bash -s -- <Bot-Name> <dein-thalixcrypt-Name>[,<weitere>]
# Installiert den Kanal „thalixcrypt“ in OpenClaw, trägt Bot-Name und erlaubte Nutzer ein und startet das Gateway neu.
set -euo pipefail

NAME="${1:-}"
USERS="${2:-}"
SRC="${THX_SRC:-https://thalixcrypt.de/openclaw/thalixcrypt-openclaw.tgz}"

if [ -z "$NAME" ] || [ -z "$USERS" ]; then
  echo "Aufruf: ... | bash -s -- <Bot-Name> <dein-thalixcrypt-Name>[,<weitere Namen>]"
  echo "Beispiel: ... | bash -s -- Claw_Mueller anna,peter"
  exit 1
fi
if ! printf '%s' "$NAME" | grep -Eq '^[A-Za-z0-9_.]{3,20}$'; then
  echo "Bot-Name: 3–20 Zeichen, nur Buchstaben, Zahlen, _ und Punkt."
  exit 1
fi
command -v openclaw >/dev/null || { echo "openclaw nicht gefunden – bitte im selben Fenster ausführen, in dem du OpenClaw sonst bedienst."; exit 1; }

echo "1/3 Kanal laden und installieren …"
TMP=$(mktemp -d)
curl -fsSL "$SRC" -o "$TMP/thalixcrypt-openclaw.tgz"
openclaw plugins install "$TMP/thalixcrypt-openclaw.tgz" --force --accept-capabilities </dev/null

echo "2/3 Einstellungen …"
ALLOW=$(printf '%s' "$USERS" | sed 's/[^A-Za-z0-9_.,]//g; s/,/","/g')
openclaw config set channels.thalixcrypt "{\"botName\":\"$NAME\",\"allowFrom\":[\"$ALLOW\"]}" --strict-json </dev/null

echo "3/3 Gateway neu starten …"
openclaw gateway restart </dev/null || echo "   Bitte das OpenClaw-Gateway selbst neu starten."

cat <<EOF

Fertig. In thalixcrypt kommt gleich eine Kontaktanfrage von @$NAME – bitte annehmen.
Dann kannst du OpenClaw dort direkt schreiben.
Protokoll des Bots: ~/.openclaw/thalixcrypt/bot.log
EOF
