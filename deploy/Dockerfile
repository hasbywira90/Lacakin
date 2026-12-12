# Lacakin: satu image berisi API (apps/api) + hasil build web (apps/web). PostgreSQL terpisah (docker-compose.yml).
# Konteks build = akar repo:  docker compose -f deploy/docker-compose.yml build   (atau: cd deploy && docker compose build)
# --ignore-scripts: tidak ada skrip instal paket yang dijalankan (ffmpeg dari apt, bukan unduhan ffmpeg-static).

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --ignore-scripts
COPY packages/core packages/core
COPY apps/web apps/web
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 FFMPEG_PATH=/usr/bin/ffmpeg
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY packages/core packages/core
COPY apps/api apps/api
COPY docs docs
COPY README.md ./
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir -p knowledge && chown node:node knowledge
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/src/server.js", "--serve-frontend"]
