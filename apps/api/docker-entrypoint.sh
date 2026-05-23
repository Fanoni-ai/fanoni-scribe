#!/bin/sh
set -e

# Volume mounts replace the image's filesystem at the mount path, so /data/audio
# arrives empty and owned by root. Fix permissions once at boot, then drop to
# the non-root app user via su-exec.

if [ -d /data/audio ]; then
  chown -R app:app /data/audio || true
fi

# When invoked without args, run the API.
if [ "$#" -eq 0 ]; then
  set -- node /app/dist/index.js
fi

exec su-exec app:app "$@"
