# syntax=docker/dockerfile:1
# Build context: repository root (needs the pnpm workspace files and lockfile).

FROM node:24-alpine AS base
RUN npm install -g pnpm@12.29.0
WORKDIR /repo

FROM base AS build
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @slotwise/api
COPY apps/api apps/api
RUN pnpm --filter @slotwise/api prisma:generate \
 && pnpm --filter @slotwise/api build \
 && pnpm --filter @slotwise/api deploy --prod /out

# One-off job that applies migrations (and can run the seed) before the API starts.
FROM build AS migrate
WORKDIR /repo/apps/api
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/package.json ./package.json
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/health > /dev/null || exit 1
CMD ["node", "dist/main.js"]
