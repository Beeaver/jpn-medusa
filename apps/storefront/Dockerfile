# Next.js storefront, built as a standalone server.
FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml .npmrc ./
# The @xsite packages come from a private registry. The read token is mounted as
# a build secret, so it is not stored in any image layer.
RUN --mount=type=secret,id=xsite_npm_token \
    XSITE_NPM_TOKEN="$(cat /run/secrets/xsite_npm_token)" \
    pnpm install --frozen-lockfile
COPY . .

# NEXT_PUBLIC_* values are baked into the client bundle at build time.
ARG NEXT_PUBLIC_MEDUSA_BACKEND_URL
ARG NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_BASE_URL
ARG NEXT_PUBLIC_DEFAULT_REGION=np
ARG NEXT_PUBLIC_NOINDEX=false
ARG NEXT_PUBLIC_CHANNELS=
ARG NEXT_PUBLIC_GA_ID=
# Server-side backend address used during the build (static pages). If the
# backend is not reachable, pages are rendered on first request instead.
ARG MEDUSA_BACKEND_URL
ENV NEXT_PUBLIC_MEDUSA_BACKEND_URL=$NEXT_PUBLIC_MEDUSA_BACKEND_URL \
    NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=$NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY \
    NEXT_PUBLIC_BASE_URL=$NEXT_PUBLIC_BASE_URL \
    NEXT_PUBLIC_DEFAULT_REGION=$NEXT_PUBLIC_DEFAULT_REGION \
    NEXT_PUBLIC_NOINDEX=$NEXT_PUBLIC_NOINDEX \
    NEXT_PUBLIC_CHANNELS=$NEXT_PUBLIC_CHANNELS \
    NEXT_PUBLIC_GA_ID=$NEXT_PUBLIC_GA_ID \
    MEDUSA_BACKEND_URL=$MEDUSA_BACKEND_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8000 \
    HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
EXPOSE 8000
CMD ["node", "server.js"]
