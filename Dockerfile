# Lacakin: satu image berisi backend Express + hasil build frontend. Database PostgreSQL terpisah (docker-compose.yml).
# --ignore-scripts: tidak ada skrip instal paket yang dijalankan (ffmpeg dari apt, bukan unduhan ffmpeg-static).

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY frontend/package.json frontend/
COPY backend/package.json backend/
RUN npm ci --ignore-scripts
COPY core core
COPY frontend frontend
RUN npm run build

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 FFMPEG_PATH=/usr/bin/ffmpeg
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY frontend/package.json frontend/
COPY backend/package.json backend/
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY core core
COPY backend backend
COPY docs docs
COPY README.md ./
COPY --from=build /app/frontend/dist frontend/dist
RUN mkdir -p knowledge && chown node:node knowledge
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "backend/src/index.js", "--serve-frontend"]
