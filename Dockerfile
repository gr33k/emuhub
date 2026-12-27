# syntax=docker/dockerfile:1.7

FROM node:24-bookworm-slim AS frontend-build

WORKDIR /app

# Install frontend dependencies before copying app source so server-only edits
# do not invalidate the heavy npm ci layer.
COPY package.json package-lock.json ./
RUN npm ci

# Copy only the frontend build inputs. This keeps audit artifacts, screenshots,
# and unrelated runtime/server files from invalidating the Vite layer.
COPY components.json ./
COPY index.html ./
COPY vite.config.ts ./
COPY tsconfig.json ./
COPY tsconfig.app.json ./
COPY tsconfig.node.json ./
COPY tailwind.config.ts ./
COPY postcss.config.js ./
COPY eslint.config.js ./
COPY src ./src
COPY public ./public
COPY scripts/audit-core-sublanes.mjs ./scripts/audit-core-sublanes.mjs
COPY scripts/audit-player-contracts.mjs ./scripts/audit-player-contracts.mjs
RUN npm run build

FROM frontend-build AS netplay-client-build
COPY server/netplay ./server/netplay
COPY scripts/netplay/build-browser-client.mjs ./scripts/netplay/build-browser-client.mjs
RUN node scripts/netplay/build-browser-client.mjs /app/netplay-client

FROM node:24-bookworm-slim AS server-deps

WORKDIR /app/server

COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/netplay/package*.json ./netplay/
RUN npm --prefix ./netplay ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM debian:bookworm-slim AS rcheevos-hash-build

ARG RCHEEVOS_COMMIT=e9ca3694c862b61235595176dac4b22677848c93
ARG RCHEEVOS_TARBALL_SHA256=75ebe331c5ae0f80d736b11e76a46ad6c59e942c2c9a8c4f41236f3b41a741a5

WORKDIR /build

RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl gcc libc6-dev && \
    rm -rf /var/lib/apt/lists/*

RUN curl -fsSL --retry 3 \
      "https://github.com/RetroAchievements/rcheevos/archive/${RCHEEVOS_COMMIT}.tar.gz" \
      -o rcheevos.tar.gz && \
    echo "${RCHEEVOS_TARBALL_SHA256}  rcheevos.tar.gz" | sha256sum -c - && \
    mkdir rcheevos && \
    tar -xzf rcheevos.tar.gz --strip-components=1 -C rcheevos

COPY server/retroachievements-hash-helper.c ./
COPY server/screenscraper-credential-embedder.c ./

RUN gcc -O2 -D_LARGEFILE64_SOURCE -D_FILE_OFFSET_BITS=64 \
      -Ircheevos/include -Ircheevos/src -Ircheevos/src/rhash \
      retroachievements-hash-helper.c \
      rcheevos/src/rc_compat.c \
      rcheevos/src/rhash/hash.c \
      rcheevos/src/rhash/hash_rom.c \
      rcheevos/src/rhash/hash_disc.c \
      rcheevos/src/rhash/hash_zip.c \
      rcheevos/src/rhash/hash_encrypted.c \
      rcheevos/src/rhash/aes.c \
      rcheevos/src/rhash/cdreader.c \
      rcheevos/src/rhash/md5.c \
      -lm -o /usr/local/bin/emuhub-rcheevos-hash && \
    /usr/local/bin/emuhub-rcheevos-hash 25 retroachievements-hash-helper.c >/tmp/hash && \
    grep -Eq '^[0-9a-f]{32}$' /tmp/hash

RUN gcc -O2 screenscraper-credential-embedder.c -o /usr/local/bin/screenscraper-credential-embedder

RUN --mount=type=secret,id=screenscraper_dev_id,required=true \
    --mount=type=secret,id=screenscraper_dev_pass,required=true \
    --mount=type=secret,id=screenscraper_softname,required=true \
    --mount=type=tmpfs,target=/tmp/screenscraper-build \
    mkdir -p /usr/local/libexec && \
    screenscraper-credential-embedder \
      /run/secrets/screenscraper_dev_id \
      /run/secrets/screenscraper_dev_pass \
      /run/secrets/screenscraper_softname \
      /tmp/screenscraper-build/compiled-credentials.c && \
    gcc -Os -s -fPIE -pie -fstack-protector-strong -D_FORTIFY_SOURCE=2 -Wl,-z,relro,-z,now /tmp/screenscraper-build/compiled-credentials.c \
      -o /usr/local/libexec/emuhub-screenscraper-credentials && \
    screenscraper-credential-embedder --verify \
      /run/secrets/screenscraper_dev_id \
      /run/secrets/screenscraper_dev_pass \
      /run/secrets/screenscraper_softname \
      /usr/local/libexec/emuhub-screenscraper-credentials && \
    chmod 0555 /usr/local/libexec/emuhub-screenscraper-credentials

FROM node:24-bookworm-slim

LABEL maintainer="EmuHub"
LABEL description="EmuHub — Hyperspin-style browser emulation frontend"

ENV FRONTEND_PORT=80
ENV MANAGEMENT_PORT=3000
ENV DATA_DIR=/data
ENV ROMS_DIR=/roms
ENV CONFIG_DIR=/config
ENV TZ=America/Los_Angeles
ENV NODE_ENV=production

WORKDIR /app

# Install only the runtime OS packages the server actually uses.
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      ffmpeg \
      imagemagick \
      p7zip-full \
      jlha-utils \
      pngquant \
      python3 \
      python3-pycryptodome \
      unar \
      zip \
      unzip \
      openssl \
      mame-tools && \
    rm -rf /var/lib/apt/lists/*

COPY --from=server-deps /app/server/node_modules /app/server/node_modules
COPY --from=server-deps /app/server/netplay/node_modules /app/server/netplay/node_modules
COPY --from=rcheevos-hash-build /usr/local/bin/emuhub-rcheevos-hash /usr/local/bin/emuhub-rcheevos-hash
COPY --from=rcheevos-hash-build /usr/local/libexec/emuhub-screenscraper-credentials /usr/local/libexec/emuhub-screenscraper-credentials
COPY server/ /app/server/
COPY verified-media-adapter/adapter.js verified-media-adapter/package.json verified-media-adapter/preview.js verified-media-adapter/providers.js /app/verified-media-adapter/
COPY public/emulator-player.html /app/public/emulator-player.html
COPY public/dreamcast-player.html /app/public/dreamcast-player.html
COPY public/quake-player.html /app/public/quake-player.html
COPY public/dolphin-player.html /app/public/dolphin-player.html
COPY public/segacd-player.html /app/public/segacd-player.html
COPY public/3do-player.html /app/public/3do-player.html
COPY public/cdi-player.html /app/public/cdi-player.html
COPY public/pcecd-player.html /app/public/pcecd-player.html
COPY public/pcfx-player.html /app/public/pcfx-player.html
COPY --from=frontend-build /app/dist /app/server/dist
COPY --from=netplay-client-build /app/netplay-client/qualification.js /app/server/netplay/qualification.js
COPY --from=netplay-client-build /app/netplay-client/qualification.html /app/server/netplay/qualification.html
COPY --from=netplay-client-build /app/netplay-client/netplay-emblem.png /app/server/dist/netplay-emblem.png

# Create volume directories with open permissions so mounted volumes work.
# Avoid recursively chowning /app here: after npm ci this walks thousands of
# dependency files and can add several minutes on NAS-backed Docker storage.
RUN command -v convert && command -v identify && \
    node -e "require('/app/server/switch2-package-inventory.js'); require('/app/server/switch2-media-preview-bridge.js'); require('/app/server/switch2-source-scrape-job.js')" && \
    mkdir -p /data /roms /config && \
    chmod 777 /data /config

# Official builds pass the same tag used in scripts/release/compose-releases.txt.
# Leave source builds unversioned rather than comparing them to public images.
ARG EMUHUB_RELEASE=""
ENV EMUHUB_RELEASE=${EMUHUB_RELEASE}
LABEL org.opencontainers.image.version="${EMUHUB_RELEASE}"

EXPOSE 80
EXPOSE 3000
EXPOSE 8443
EXPOSE 3443

WORKDIR /app/server

CMD ["node", "server.js"]
