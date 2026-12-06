# Rama staging: Dokploy usa el Dockerfile predeterminado, contexto ".", puerto 3000.
FROM node:24-bookworm-slim AS base

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g pnpm@11.25.0

WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/

RUN pnpm install --frozen-lockfile --filter "@frigorifico/api..." --filter "@frigorifico/web..."

COPY apps/api apps/api
COPY apps/web apps/web
COPY packages/database packages/database
COPY packages/shared packages/shared
COPY deploy deploy

# Solo variables públicas del navegador. Los secretos se configuran en runtime.
ENV VITE_API_URL=/api
ENV VITE_APP_ENV=staging
RUN pnpm --filter @frigorifico/database generate \
    && pnpm --filter @frigorifico/shared build \
    && pnpm --filter @frigorifico/api build \
    && pnpm --filter @frigorifico/web exec vite build \
    && test -s /app/apps/api/dist/main.js \
    && test -s /app/apps/web/dist/index.html \
    && node --test deploy/staging.test.mjs

FROM base AS runtime
COPY --from=build --chown=node:node /app /app
RUN test -s /app/apps/api/dist/main.js && test -s /app/apps/web/dist/index.html

ENV NODE_ENV=production
ENV APP_ENV=staging
ENV API_PORT=3000
ENV WEB_DIST_PATH=/app/apps/web/dist

USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+process.env.API_PORT+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["sh", "/app/deploy/start-staging.sh"]
