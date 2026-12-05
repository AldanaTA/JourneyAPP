#!/usr/bin/env bash
set -euo pipefail

# Must be run from backend folder
ROOT_DIR="$(cd .. && pwd)"
# shellcheck disable=SC1090
source "${ROOT_DIR}/dev/common.sh"

ENV_FILE="./.env"

ensure_docker_ready
require_file "./docker-compose.yml"
require_file "${ENV_FILE}"

echo "[backend] Starting Postgres..."
compose_up_here "${ENV_FILE}" "false"

# Load env vars for applying schema
set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

DB_CONTAINER="${DB_CONTAINER_NAME:-postgres}"

echo "[backend] Waiting for Postgres readiness in container '${DB_CONTAINER}'..."
for i in {1..60}; do
  if docker exec "${DB_CONTAINER}" pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1; then
    echo "[backend] Postgres is ready."
    break
  fi
  sleep 1
done

docker exec "${DB_CONTAINER}" pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1 || {
  echo "[backend] ERROR: Postgres did not become ready in time."
  exit 1
}

echo "[backend] Done. The API creates and updates the tables (Flyway) when it starts."
