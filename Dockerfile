# MAKAM Kitchen Studio — production image for a self-hosted server (Ubuntu VPS).
# Vercel does not use this file. See docs/DEPLOYMENT_VPS.md.

ARG NODE_IMAGE=node:22-alpine

# ---- dependencies -----------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
# Workspace packages must be present for npm ci to link them.
COPY packages/domain/package.json packages/domain/package.json
COPY packages/cabinet-library/package.json packages/cabinet-library/package.json
# postinstall runs `prisma generate`, which needs the schema and config.
COPY apps/web/prisma apps/web/prisma
COPY apps/web/prisma.config.ts apps/web/prisma.config.ts
RUN npm ci

# ---- build ------------------------------------------------------------------
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG GIT_COMMIT_SHA=""
ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA}
RUN npm run build

# ---- migrate: one-shot job that applies Prisma migrations -------------------
# Uses DIRECT_URL (or DATABASE_URL). Only `migrate deploy`: never resets data.
FROM deps AS migrate
WORKDIR /app/apps/web
CMD ["npx", "prisma", "migrate", "deploy"]

# ---- runtime ----------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
ARG GIT_COMMIT_SHA=""
ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA}
RUN addgroup -S makam && adduser -S makam -G makam
COPY --from=build --chown=makam:makam /app/apps/web/.next/standalone ./
COPY --from=build --chown=makam:makam /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=makam:makam /app/apps/web/public ./apps/web/public
USER makam
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "apps/web/server.js"]
