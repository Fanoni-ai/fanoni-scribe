#!/bin/sh
# scribe (nginx) entrypoint helper — substitutes ${API_BACKEND} and ${API_HOST}
# into the nginx config template at boot. Runs as one of nginx:alpine's
# /docker-entrypoint.d/ pre-start scripts, so we DO NOT exec nginx here —
# the upstream image entrypoint does that after all the .d scripts finish.
#
# Used by both docker compose (defaults to api:3001) and Cloud Run (env
# vars point at the api service's *.run.app URL).
set -e

: "${API_BACKEND:=http://api:3001}"
: "${API_HOST:=api}"
: "${NGINX_RESOLVER:=$(awk '/^nameserver[[:space:]]+/ { print $2; exit }' /etc/resolv.conf)}"
: "${NGINX_RESOLVER:=127.0.0.11}"

export API_BACKEND API_HOST NGINX_RESOLVER

# envsubst is provided by the gettext package in the nginx:alpine image.
envsubst '${API_BACKEND} ${API_HOST} ${NGINX_RESOLVER}' \
  < /etc/nginx/conf.d/default.conf.template \
  > /etc/nginx/conf.d/default.conf

echo "[scribe] proxying /api/* → $API_BACKEND (Host: $API_HOST, resolver: $NGINX_RESOLVER)"
