#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# thalixcrypt für Hermes Agent – Installation (User 25.10.2026: „ersetzen, auch chatten“)
#   curl -fsSL https://thalixcrypt.de/hermes/install.sh | bash -s -- <Bot-Name> <dein-thalixcrypt-Name>[,<weitere>]
# Legt das Plugin nach ~/.hermes/plugins/thalixcrypt, trägt die Einstellungen in ~/.hermes/.env ein,
# schaltet Telegram ab (Sicherung: .env.vor-thalixcrypt) und startet das Gateway neu.
set -euo pipefail

NAME="${1:-}"
USERS="${2:-}"
HH="${HERMES_HOME:-$HOME/.hermes}"
SRC="${THX_SRC:-https://thalixcrypt.de/hermes/thalixcrypt-hermes.tgz}"

if [ -z "$NAME" ] || [ -z "$USERS" ]; then
  echo "Aufruf: ... | bash -s -- <Bot-Name> <dein-thalixcrypt-Name>[,<weitere Namen>]"
  echo "Beispiel: ... | bash -s -- Hermes_Mueller anna,peter"
  exit 1
fi
if ! printf '%s' "$NAME" | grep -Eq '^[A-Za-z0-9_.]{3,20}$'; then
  echo "Bot-Name: 3–20 Zeichen, nur Buchstaben, Zahlen, _ und Punkt."
  exit 1
fi
command -v hermes >/dev/null || { echo "hermes nicht gefunden – bitte im selben Fenster ausführen, in dem du Hermes sonst bedienst."; exit 1; }
command -v node >/dev/null || { echo "Node.js fehlt: sudo apt install nodejs"; exit 1; }
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "Node.js $(node -v) ist zu alt – mindestens Version 18 nötig."
  exit 1
fi

echo "1/4 Plugin laden …"
mkdir -p "$HH/plugins/thalixcrypt"
curl -fsSL "$SRC" | tar -xz -C "$HH/plugins/thalixcrypt"

echo "2/4 Einstellungen in $HH/.env …"
ENVF="$HH/.env"
touch "$ENVF"
chmod 600 "$ENVF"
[ -e "$ENVF.vor-thalixcrypt" ] || cp "$ENVF" "$ENVF.vor-thalixcrypt"
set_env() {
  if grep -q "^$1=" "$ENVF"; then
    sed -i.tmp "s|^$1=.*|$1=$2|" "$ENVF" && rm -f "$ENVF.tmp"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENVF"
  fi
}
set_env THALIXCRYPT_BOT_NAME "$NAME"
set_env THALIXCRYPT_ALLOWED_USERS "$USERS"
set_env THALIXCRYPT_HOME_CHANNEL "${USERS%%,*}"

echo "3/4 Plugin einschalten, Telegram abschalten …"
hermes plugins enable thalixcrypt </dev/null
if grep -q "^TELEGRAM_BOT_TOKEN=" "$ENVF"; then
  sed -i.tmp "s|^TELEGRAM_BOT_TOKEN=|#TELEGRAM_BOT_TOKEN=|" "$ENVF" && rm -f "$ENVF.tmp"
  echo "   Telegram ist aus (zurück: in $ENVF das # vor TELEGRAM_BOT_TOKEN entfernen)."
fi

echo "4/4 Gateway neu starten …"
hermes gateway restart </dev/null || echo "   Bitte das Hermes-Gateway selbst neu starten."

cat <<EOF

Fertig. In thalixcrypt kommt gleich eine Kontaktanfrage von @$NAME – bitte annehmen.
Danach schreib Hermes dort zum Beispiel:
  "Stelle alle meine geplanten Aufgaben (Cron-Jobs) auf Zustellung über thalixcrypt um."
Protokoll des Bots: $HH/thalixcrypt/bot.log
EOF
