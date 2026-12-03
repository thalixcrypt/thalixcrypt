# SPDX-License-Identifier: AGPL-3.0-only
# © 2026 thalixcrypt
ARG BUILD_FROM
FROM $BUILD_FROM

RUN apk add --no-cache nodejs openssl jq

COPY app /app
COPY run.sh /run.sh
RUN chmod +x /run.sh
CMD ["/run.sh"]
