# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 Djordje Pavlovic
ARG BUILD_FROM
FROM $BUILD_FROM

RUN apk add --no-cache nodejs

COPY bot.js /app/bot.js
COPY sounds /app/sounds
ENV THX_DATA=/data
# 1.21.2 (Sicherheitsprüfung 03.12.): stürzt der Bot ab, startet er nach 10 s neu – Home Assistant selbst startet ein beendetes
# Add-on ohne Netzwerk-Port nicht wieder, das Zuhause wäre sonst bis zum nächsten HA-Neustart stumm
CMD ["/usr/bin/with-contenv", "sh", "-c", "while :; do node /app/bot.js; echo \"thalixcrypt: beendet (Code $?) – Neustart in 10 s\"; sleep 10; done"]
