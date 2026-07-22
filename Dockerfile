FROM node:22-alpine AS base

# ---------------------------------------------------------------------------
# deps: production-only függőségek (a runner image-be megy)
# ---------------------------------------------------------------------------
FROM base AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund --prefer-offline

# ---------------------------------------------------------------------------
# builder: teljes deps + Next.js build
# A prisma schema-t a forráskód előtt másoljuk, így ha csak app/ vagy lib/
# változik, a `prisma generate` cache-elve marad.
# ---------------------------------------------------------------------------
FROM base AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci --no-audit --no-fund --prefer-offline

# Prisma client generálás külön réteg — schema-változásig cache-elt
COPY prisma ./prisma
RUN npx prisma generate

# Teljes forráskód másolás csak ez után (a generate réteget nem invalidálja)
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
# Build-időre placeholder env-ek (futáskor a Fly.io secrets felülírja)
ENV DATABASE_URL="postgresql://build:build@localhost/build"
ENV DIRECT_URL="postgresql://build:build@localhost/build"
ENV JWT_SECRET="build-time-placeholder-secret-min-32-characters"
ENV NEXT_PUBLIC_APP_URL="https://videocheck.example"
ENV RESEND_API_KEY="build-placeholder"
ENV R2_ACCOUNT_ID="build-placeholder"
ENV R2_ACCESS_KEY_ID="build-placeholder"
ENV R2_SECRET_ACCESS_KEY="build-placeholder"
ENV R2_BUCKET_NAME="build-placeholder"
ENV R2_PUBLIC_URL="https://build-placeholder.r2.dev"

# next build közvetlenül (prisma generate már megtörtént fent — nincs duplikáció).
# A NODE_OPTIONS növeli a heap-et, hogy a TS type-check ne SIGKILL-eződjön a builderben.
RUN NODE_OPTIONS="--max-old-space-size=4096" npx next build

# ---------------------------------------------------------------------------
# runner: minimális production image
# ---------------------------------------------------------------------------
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Full prod deps a runner image-be (prisma CLI + transitive deps mind kellenek runtime-on)
COPY --from=deps /app/node_modules ./node_modules
# Generált Prisma client overlay a deps node_modules-ra
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/prisma ./prisma

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["node", "server.js"]
