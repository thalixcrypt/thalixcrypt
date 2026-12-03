#!/usr/bin/with-contenv sh
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Djordje Pavlovic
# thalixcrypt Server (Add-on 1.0.0, User 30.11.: „Selfhosting umsetzen“)
# Startet den thalixcrypt-Server mit https. Ohne eigenes Zertifikat (certfile/keyfile in /ssl) wird beim ersten Start
# eines erzeugt; die App vertraut dann genau diesem einen Zertifikat (Fingerabdruck per QR-Code auf der Einrichtungsseite).
set -e
OPT=/data/options.json
PORT=$(jq -r '.port // 8790' $OPT)
PUSH=$(jq -r 'if .push_via_thalixcrypt == false then "false" else "true" end' $OPT)
SIGNUP=$(jq -r 'if .allow_signup == true then "true" else "false" end' $OPT) # 1.0.3: ohne Angabe aus
CERTFILE=$(jq -r '.certfile // ""' $OPT)
KEYFILE=$(jq -r '.keyfile // ""' $OPT)

mkdir -p /data/tls /data/server /data/updates /share/thalixcrypt-server
OWN=0
if [ -n "$CERTFILE" ] && [ -f "/ssl/$CERTFILE" ] && [ -n "$KEYFILE" ] && [ -f "/ssl/$KEYFILE" ]; then
  CERT="/ssl/$CERTFILE"
  KEY="/ssl/$KEYFILE"
  OWN=1
  echo "Zertifikat: eigenes aus /ssl/$CERTFILE"
else
  CERT=/data/tls/cert.pem
  KEY=/data/tls/key.pem
  if [ ! -f "$CERT" ] || [ ! -f "$KEY" ]; then
    echo "Zertifikat: wird erzeugt (einmalig)"
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -pkeyopt ec_param_enc:named_curve -nodes -days 3650 \
      -subj "/CN=thalixcrypt-server" \
      -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
      -addext "basicConstraints=critical,CA:TRUE" \
      -keyout "$KEY" -out "$CERT" 2>/dev/null
    chmod 600 "$KEY"
  fi
fi
FP=$(openssl x509 -in "$CERT" -outform der | sha256sum | cut -d' ' -f1)
echo "Fingerabdruck: $FP"

# Für das Zuhause-Add-on im selben Home Assistant: Leitung nur innerhalb des Geräts (127.0.0.1, nicht aus dem Heimnetz erreichbar)
cp "$CERT" /share/thalixcrypt-server/cert.pem
LOCAL_PORT=$((PORT + 2))
printf '{"url":"http://127.0.0.1:%s","fp":"%s","own":%s}\n' "$LOCAL_PORT" "$FP" "$OWN" > /share/thalixcrypt-server/info.json

export CIPHER_PORT="$PORT" CIPHER_LOCAL_PORT="$LOCAL_PORT" CIPHER_HOST="::" CIPHER_DATA_DIR=/data/server CIPHER_UPDATES_DIR=/data/updates \
  CIPHER_TLS_CERT="$CERT" CIPHER_TLS_KEY="$KEY" CIPHER_SELFHOST=1 \
  CIPHER_FIREBASE_KEY=/nicht/vorhanden CIPHER_APNS_KEY=/nicht/vorhanden CIPHER_REPORT_TO=-
[ "$SIGNUP" = "false" ] && export CIPHER_SIGNUP=0
[ "$PUSH" = "true" ] && export CIPHER_RELAY=https://thalixcrypt.de

THX_PORT="$PORT" THX_FP="$FP" THX_OWN="$OWN" THX_PUSH="$PUSH" node /app/setup.js &
exec node /app/server.js
