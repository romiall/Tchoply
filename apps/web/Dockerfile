# syntax=docker/dockerfile:1.7
# Tchoply Web & PWA — Image OCI multi-stage Next.js standalone (ADR-0003 / ADR-0008)

FROM node:22-bookworm-slim AS base
WORKDIR /app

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
ARG NEXT_PUBLIC_API_BASE_URL=
ARG NEXT_PUBLIC_APP_NAME=Tchoply
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_PUBLIC_APP_NAME=${NEXT_PUBLIC_APP_NAME}
ENV NEXT_TELEMETRY_DISABLED=1

COPY tsconfig.base.json ./
COPY packages/config ./packages/config
COPY packages/api-contracts ./packages/api-contracts
COPY packages/ui ./packages/ui
COPY apps/web ./apps/web
RUN npm run build --workspace=@tchoply/config \
  && npm run build --workspace=@tchoply/api-contracts \
  && npm run build --workspace=@tchoply/ui \
  && npm run build --workspace=@tchoply/web

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 tchoply && useradd --system --uid 1001 --gid tchoply tchoply
COPY --from=builder --chown=tchoply:tchoply /app/apps/web/.next/standalone ./
COPY --from=builder --chown=tchoply:tchoply /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=tchoply:tchoply /app/apps/web/public ./apps/web/public

USER tchoply
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/web/server.js"]
