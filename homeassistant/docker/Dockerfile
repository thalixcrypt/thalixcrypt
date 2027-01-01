# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
# thalixcrypt für Home Assistant im Docker-Container – https://thalixcrypt.de/zuhause
FROM node:22-alpine
RUN mkdir /data && chown node:node /data
COPY bot.js /app/bot.js
COPY sounds /app/sounds
ENV THX_DOCKER=1 THX_DATA=/data NODE_ENV=production
USER node
VOLUME /data
CMD ["node", "/app/bot.js"]
