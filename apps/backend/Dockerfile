# Medusa backend: one image for both the API server and the background worker.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:22-alpine
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=production \
    MEDUSA_DISABLE_TELEMETRY=true
COPY --from=build /app/.medusa/server ./
COPY --from=build /app/pnpm-lock.yaml ./
COPY .npmrc ./
RUN pnpm install --prod --frozen-lockfile
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh
EXPOSE 9000
ENTRYPOINT ["docker-entrypoint.sh"]
