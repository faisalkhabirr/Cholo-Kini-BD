# syntax=docker/dockerfile:1

# Cholo Kini deployment image. Build targets:
#   web      - Next.js standalone server
#   worker   - pg-boss worker (tsx runtime)
#   migrator - one-shot Drizzle migration runner
#
# The local development database lives in docker-compose.yml. This image does
# not include PostgreSQL.

ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.14.0
WORKDIR /app

# Full dependency install. NODE_ENV is explicitly development so a build-time
# NODE_ENV=production from the platform cannot strip TypeScript/Tailwind.
FROM base AS deps
ENV NODE_ENV=development
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS builder
ENV NODE_ENV=production
ENV NEXT_OUTPUT=standalone

# Public values are compiled into the browser bundle at build time.
ARG APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY=
ARG NEXT_PUBLIC_GA_MEASUREMENT_ID=
ARG NEXT_PUBLIC_META_PIXEL_ID=

ENV APP_URL=$APP_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_TURNSTILE_SITE_KEY=$NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_PUBLIC_GA_MEASUREMENT_ID=$NEXT_PUBLIC_GA_MEASUREMENT_ID
ENV NEXT_PUBLIC_META_PIXEL_ID=$NEXT_PUBLIC_META_PIXEL_ID

COPY . .
# Build-only placeholders. Real secrets are injected at runtime by Coolify.
# The sitemap and robots routes are dynamic, so the build never connects.
RUN DATABASE_URL="postgresql://build:build@127.0.0.1:5432/build" \
  AUTH_ENCRYPTION_KEY="BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc=" \
  pnpm build

FROM base AS prod-deps
ENV NODE_ENV=production
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM base AS runtime-base
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs --create-home nextjs
WORKDIR /app

FROM runtime-base AS web
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
RUN mkdir -p /app/.next/cache \
  && chown -R nextjs:nodejs /app/.next
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]

FROM runtime-base AS worker
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --chown=nextjs:nodejs package.json tsconfig.json ./
COPY --chown=nextjs:nodejs src ./src
COPY --chown=nextjs:nodejs scripts ./scripts
USER nextjs
CMD ["./node_modules/.bin/tsx", "src/server/worker.ts"]

# One-shot migration image. It uses Drizzle's programmatic migrator from the
# production dependencies, so the deploy image does not need drizzle-kit or
# any dev dependency. CI and local development still use `pnpm db:migrate`.
FROM prod-deps AS migrator
COPY --chown=node:node package.json tsconfig.json ./
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node scripts/migrate.ts ./scripts/migrate.ts
USER node
CMD ["./node_modules/.bin/tsx", "scripts/migrate.ts"]
