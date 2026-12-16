# Solvarium web app image. Build context = the repository root (see ../.dockerignore):
#   docker build -f deploy/Dockerfile --build-arg COMMIT=$(git rev-parse HEAD) -t schedmate:local .
#
# Stage 1 (build) installs exactly what package-lock.json says (npm ci), builds app/dist and precompresses it.
# Stage 2 (run) keeps only dist/, the two API modules and what they import, plus deploy/serve.mjs. No npm
# dependencies, no vite, no tests, no git history. It runs as the unprivileged `node` user.
#
# The commit stamp: vite.config.js bakes buildinfo.mjs into the JS (footer: "version · commit"). buildinfo.mjs
# asks git when no commit is given, and .git is not in the build context, so deploy.sh / local.sh pass COMMIT.
# Without it the footer says "dev" (the build still works).
#
# Nothing secret is built in: provider keys (model-setup.local.json) live in the /data volume at run time and
# the folder library is off unless a folder is mounted and SCHEDMATE_LIBRARY_DIR is set.
ARG NODE_IMAGE=node:24-alpine

# ---------------------------------------------------------------- wasm
# RS-WASM.3: the Rust engine the app runs by default (app/src/engine/engineApi.js), the same two commands as
# app/scripts/build-engine-wasm.mjs. A failure here fails the image: no silent JS-only build. wasm-bindgen must equal
# the crate's pinned version (engine-rs/crates/solvarium-wasm/Cargo.toml); the tarball is checked against its published sha256.
FROM rust:1.99.1-slim-bookworm AS wasm
ARG TARGETARCH
WORKDIR /src
RUN rustup target add wasm32-unknown-unknown \
 && apt-get update && apt-get install -y --no-install-recommends wget && rm -rf /var/lib/apt/lists/* \
 && case "${TARGETARCH:-amd64}" in \
      amd64) t=x86_64-unknown-linux-musl; sum=9687f3bb551b9f66f37ed32a40d7913a00f7962db653054e56857bc306c3227f ;; \
      arm64) t=aarch64-unknown-linux-musl; sum=99ffc93ce80081b91632e2b539b782821a8f3439ab0fddc645287462b2f55d3d ;; \
      *) echo "no wasm-bindgen binary for $TARGETARCH" >&2; exit 1 ;; \
    esac \
 && wget -q -O /tmp/wb.tar.gz "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/0.2.130/wasm-bindgen-0.2.130-$t.tar.gz" \
 && echo "$sum  /tmp/wb.tar.gz" | sha256sum -c - \
 && tar xzf /tmp/wb.tar.gz -C /tmp && mv "/tmp/wasm-bindgen-0.2.130-$t/wasm-bindgen" /usr/local/bin/ && rm -rf /tmp/wb.tar.gz /tmp/wasm-bindgen-*
COPY engine-rs/ ./engine-rs/
RUN cargo build --locked --manifest-path engine-rs/Cargo.toml -p solvarium-wasm --release --target wasm32-unknown-unknown \
 && wasm-bindgen --target web --no-typescript --out-dir /pkg engine-rs/target/wasm32-unknown-unknown/release/solvarium_wasm.wasm

# ---------------------------------------------------------------- build
FROM ${NODE_IMAGE} AS build
WORKDIR /src/app
ENV CI=true NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false

# dependencies first: this layer is reused until package-lock.json changes.
# Behind a TLS-inspecting proxy, hand its CA in as a build secret (never stored in the image):
#   docker build --secret id=cacert,src=/path/to/ca.pem ...
COPY app/package.json app/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=cacert,required=false \
    if [ -s /run/secrets/cacert ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/cacert; fi; \
    npm ci

COPY app/ ./
# src/help/HelpHost.jsx imports ../../../CHANGELOG.md?raw: the one file the app build reads from outside app/
COPY CHANGELOG.md /src/CHANGELOG.md
COPY NOTICE-ai-capabilities.md /src/NOTICE-ai-capabilities.md
# src/landing/LoginPage.jsx imports ../../../server/passwordRule.mjs (the shared password rule, no imports of its own)
COPY server/passwordRule.mjs /src/server/passwordRule.mjs
COPY deploy/serve.mjs /src/deploy/serve.mjs
COPY --from=wasm /pkg ./src/engine/wasm/pkg
ARG COMMIT=
ENV SCHEDMATE_COMMIT=${COMMIT}
ENV NODE_OPTIONS=--max-old-space-size=4096
RUN npm run build \
 && ls dist/assets/*.wasm > /dev/null || { echo "the Rust engine (.wasm) is missing from the build" >&2; exit 1; } \
 && node /src/deploy/serve.mjs --precompress /src/app/dist \
 && if [ -n "$COMMIT" ]; then grep -rlq "$(printf '%s' "$COMMIT" | cut -c1-7)" dist/assets || { echo "commit stamp missing from the build" >&2; exit 1; }; fi \
 && test ! -e dist/data

# ---------------------------------------------------------------- api
# The accounts API (server/index.mjs) for AUTH_MODE=accounts (docker-compose.accounts.yml builds this target). It imports app/src
# modules and pg, so it keeps the app sources and the production dependencies (npm ci --omit=dev), never dist/ or dev tools.
# Defined before `run` so a plain `docker build` (no --target) still gives the web app image.
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false NPM_CONFIG_FUND=false NPM_CONFIG_AUDIT=false
WORKDIR /srv/app
COPY app/package.json app/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm --mount=type=secret,id=cacert,required=false \
    if [ -s /run/secrets/cacert ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/cacert; fi; \
    npm ci --omit=dev --ignore-scripts
COPY --from=build /src/app/src ./src
COPY --from=build /src/app/vendor ./vendor
COPY --from=build /src/app/scripts ./scripts
COPY --from=build /src/app/autoresearch/train.mjs ./autoresearch/train.mjs
COPY --from=build /src/app/*.mjs ./
COPY server/ /srv/server/
ARG COMMIT=
ENV SCHEDMATE_COMMIT=${COMMIT} PORT=33034 HOST=0.0.0.0
RUN mkdir -p /data && chown node:node /data
USER node
WORKDIR /srv
EXPOSE 33034
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:33034/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# PostgreSQL when DATABASE_URL is set (docker-compose.postgres.yml), else SQLite in the /data volume
CMD ["node", "server/index.mjs", "/data/accounts.db"]

# ---------------------------------------------------------------- run
FROM ${NODE_IMAGE} AS run
ARG COMMIT=
ARG BUILD_DATE=
LABEL org.opencontainers.image.title="Solvarium" \
      org.opencontainers.image.revision="${COMMIT}" \
      org.opencontainers.image.created="${BUILD_DATE}"
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    SCHEDMATE_DIRECT_PRIVATE=1 \
    PORT=33033 \
    SCHEDMATE_APP_DIR=/app \
    SCHEDMATE_DATA_DIR=/data \
    SCHEDMATE_COMMIT=${COMMIT}

WORKDIR /app
COPY --from=build /src/app/dist ./dist
COPY --from=build /src/app/src ./src
COPY --from=build /src/app/vendor ./vendor
COPY --from=build /src/app/package.json /src/app/modelsetup.mjs /src/app/mcpserver.mjs /src/app/claudeCli.mjs /src/app/localRequest.mjs /src/app/providerAccounts.mjs /src/app/managedAccounts.mjs /src/app/netguard.mjs /src/app/library.mjs /src/app/buildinfo.mjs /src/app/storagetargets.mjs /src/app/webviewer.mjs /src/app/webviewerPage.mjs /src/app/webviewerLanding.mjs ./
COPY server/egress.mjs /server/egress.mjs
COPY --from=build /src/app/scripts/fixtures.mjs ./scripts/fixtures.mjs
# agent.js and models.js import this at process start. It has no node dependencies.
COPY --from=build /src/app/autoresearch/train.mjs ./autoresearch/train.mjs
COPY deploy/serve.mjs ./serve.mjs

# /data is the only writable place: the model keys file. A named volume keeps it across restarts and image updates.
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 33033

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||33033)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "serve.mjs"]
