# syntax=docker/dockerfile:1.7
# Tchoply API — Image OCI multi-stage (ADR-0008, utilisateur non-root, zéro secret embarqué)

FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json* ./
COPY packages/config/package.json ./packages/config/
COPY packages/api-contracts/package.json ./packages/api-contracts/
COPY packages/ui/package.json ./packages/ui/
COPY apps/api/package.json ./apps/api/
COPY apps/worker/package.json ./apps/worker/
COPY apps/web/package.json ./apps/web/
COPY apps/mobile/package.json ./apps/mobile/
RUN npm ci

FROM deps AS builder
COPY tsconfig.base.json ./
COPY packages/config ./packages/config
COPY apps/api ./apps/api
RUN npm run build --workspace=@tchoply/config \
  && npm run prisma:generate --workspace=@tchoply/api \
  && npm run build --workspace=@tchoply/api

FROM base AS runner
ENV NODE_ENV=production
RUN groupadd --system --gid 1001 tchoply && useradd --system --uid 1001 --gid tchoply tchoply
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/config/package.json ./packages/config/
COPY --from=builder /app/packages/config/dist ./packages/config/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/apps/api/dist ./apps/api/dist

USER tchoply
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4000/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/api/dist/main.js"]
