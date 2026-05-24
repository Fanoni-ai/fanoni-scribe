# Fanoni Scribe — production image (frontend + nginx reverse proxy).
#
# Stage 1: build the Vite + PWA bundle on Node 22.
# Stage 2: serve dist/ with nginx (alpine), tiny image, SPA fallback.
#
# The nginx config is templated — API_BACKEND + API_HOST are substituted at
# container startup so the same image deploys to:
#   • docker compose (api:3001)
#   • Cloud Run     (https://fanoni-api-XXXX-uc.a.run.app)

# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src

ARG VITE_GOOGLE_OAUTH_CLIENT_ID
ENV VITE_GOOGLE_OAUTH_CLIENT_ID=$VITE_GOOGLE_OAUTH_CLIENT_ID

RUN npm run build

# ---------- runtime ----------
FROM nginx:1.27-alpine AS runtime

# envsubst lives in the gettext package on alpine.
RUN apk add --no-cache gettext

# Template, snippet, entrypoint.
COPY docker/nginx.conf.template /etc/nginx/conf.d/default.conf.template
COPY docker/security.conf       /etc/nginx/snippets/security.conf
COPY docker/scribe-entrypoint.sh /docker-entrypoint.d/00-render-conf.sh
RUN chmod +x /docker-entrypoint.d/00-render-conf.sh

# Static assets.
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

# The nginx:alpine image already runs scripts in /docker-entrypoint.d/ before
# starting nginx. Our render script writes the resolved config and then the
# upstream entrypoint runs `nginx -g 'daemon off;'`.
