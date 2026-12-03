#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# Eigener Test-Server für den iPhone-Simulator (22.10.): Port 8788, eigene Daten im Ordner testserver-data
# neben dem Projekt (getrennt vom echten Server, nur Test-Konten). Läuft im Vordergrund; beenden mit Strg+C.
DATA="$(cd "$(dirname "$0")/../.." && pwd)/testserver-data"
mkdir -p "$DATA"
cd "$(dirname "$0")/../../server"
CIPHER_PORT=8788 CIPHER_HOST=127.0.0.1 CIPHER_DATA_DIR="$DATA" CIPHER_UPDATES_DIR="$DATA/updates" exec node server.js
