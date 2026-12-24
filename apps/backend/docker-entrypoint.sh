#!/bin/sh
set -e

# Only the API server runs migrations (and the first-boot store seed);
# the worker waits for them by retrying its own start.
if [ "${MEDUSA_WORKER_MODE:-shared}" != "worker" ] && [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "Running database migrations..."
  npx medusa db:migrate
fi

exec npx medusa start
