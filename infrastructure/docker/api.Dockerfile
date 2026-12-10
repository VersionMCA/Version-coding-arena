# UNVERIFIED in the foundation build: no Docker daemon was available. Verify with
#   docker compose --profile app build api
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile --filter @arena/api...
RUN pnpm --filter @arena/api prisma:generate && pnpm --filter @arena/shared build && pnpm --filter @arena/api build

FROM node:22-alpine
ENV NODE_ENV=production
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate
WORKDIR /repo
COPY --from=build /repo ./
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
