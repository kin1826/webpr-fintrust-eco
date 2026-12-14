FROM rust:1.100.1-bookworm AS soroban
WORKDIR /build
COPY blockchain ./blockchain
RUN cargo build --locked --manifest-path blockchain/Cargo.toml -p fintrust_lending \
    --features local-runner --bin fintrust-lending-local

FROM node:24-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/
COPY packages/contracts/package.json ./packages/contracts/
COPY services/api/package.json ./services/api/
RUN npm ci
COPY apps/web ./apps/web
COPY packages/contracts ./packages/contracts
RUN VITE_FINTRUST_AUTH_MODE=api npm run build -w @fintrust/web && npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends fonts-liberation2 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=web /app/node_modules ./node_modules
COPY --from=web /app/apps/web/dist ./apps/web/dist
COPY packages/contracts ./packages/contracts
COPY services/api/src ./services/api/src
COPY services/api/templates ./services/api/templates
COPY scripts/persistent-demo-v02.mjs ./scripts/
COPY --from=soroban /build/blockchain/target/debug/fintrust-lending-local /app/soroban/fintrust-lending-local
COPY deploy/render/wasm /app/soroban
RUN cd /app/soroban && sha256sum -c SHA256SUMS
ENV FINTRUST_ENV=demo \
    FINTRUST_HTTP_HOST=0.0.0.0 \
    FINTRUST_WEB_DIST=/app/apps/web/dist \
    FINTRUST_OLLAMA_ENABLED=0 \
    FINTRUST_LENDING_MODE=soroban-local \
    FINTRUST_LENDING_RUNNER=/app/soroban/fintrust-lending-local \
    FINTRUST_LENDING_WASM=/app/soroban/lending.wasm \
    FINTRUST_LENDING_LOOKUP_WASM=/app/soroban/lending-lookup.wasm \
    FINTRUST_LENDING_DTI_WASM=/app/soroban/lending-dti.wasm \
    FINTRUST_PDF_FONT_PATH=/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf
USER node
CMD ["node", "scripts/persistent-demo-v02.mjs", "serve"]
