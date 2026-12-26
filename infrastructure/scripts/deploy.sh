#!/usr/bin/env bash
set -euo pipefail

# Idempotent, health-gated, rollback-safe deployment script for PDF Editor.
# Usage: infrastructure/scripts/deploy.sh <prod|staging> [commit_sha]

ENVIRONMENT_RAW="${1:-prod}"
TARGET_SHA="${2:-}"

case "${ENVIRONMENT_RAW}" in
  prod|production|main)
    ENV_NAME="prod"
    BRANCH="main"
    COMPOSE_PROJECT_NAME="pdf-editor-prod"
    HOST_FRONTEND_PORT="8401"
    HOST_API_PORT="8402"
    VITE_BASE_PATH="/pdfeditor/"
    VITE_API_BASE_URL="/pdfeditor/api/v1"
    ;;
  *)
    echo "Unknown environment '${ENVIRONMENT_RAW}'. Expected prod." >&2
    exit 2
    ;;
esac

DEPLOY_BASE_DIR="${DEPLOY_BASE_DIR:-${HOME}/deployments/pdf-editor}"
APP_DIR="${DEPLOY_BASE_DIR}/${ENV_NAME}"
COMPOSE_FILE="infrastructure/docker/docker-compose.prod.yml"

cd "${APP_DIR}"

if [[ ! -f ".env" ]]; then
  echo "Error: Missing '${APP_DIR}/.env'. Create it (chmod 600) before deploying." >&2
  exit 1
fi
chmod 600 .env

set -a
# shellcheck disable=SC1091
source .env
set +a

export COMPOSE_PROJECT_NAME HOST_FRONTEND_PORT HOST_API_PORT VITE_BASE_PATH VITE_API_BASE_URL
export DOCKER_BUILDKIT=1
export COMPOSE_DOCKER_CLI_BUILD=1

compose() {
  docker compose -p "${COMPOSE_PROJECT_NAME}" -f "${COMPOSE_FILE}" "$@"
}

PREV_SHA="$(git rev-parse HEAD)"
PREV_STATE_FILE="${APP_DIR}/.last_good_sha"
ROLLBACK_SHA="${PREV_SHA}"
if [[ -f "${PREV_STATE_FILE}" ]]; then
  ROLLBACK_SHA="$(cat "${PREV_STATE_FILE}")"
fi

git fetch origin "${BRANCH}" --prune
if [[ -n "${TARGET_SHA}" ]]; then
  git checkout --force "${BRANCH}"
  git reset --hard "${TARGET_SHA}"
else
  git checkout --force "${BRANCH}"
  git reset --hard "origin/${BRANCH}"
fi

NEW_SHA="$(git rev-parse --short HEAD)"
export IMAGE_TAG="${NEW_SHA}"
echo "==> [${ENV_NAME}] Deploying SHA ${NEW_SHA}"

rollback() {
  echo "!! [${ENV_NAME}] Deployment failed; rolling back to ${ROLLBACK_SHA}..." >&2
  compose logs --tail=80 backend frontend || true
  git reset --hard "${ROLLBACK_SHA}"
  export IMAGE_TAG="$(git rev-parse --short HEAD)"
  compose build
  compose up -d --remove-orphans
  exit 1
}

compose build
compose up -d postgres

for i in $(seq 1 30); do
  PG_OK="$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q postgres)" 2>/dev/null || echo "starting")"
  if [[ "${PG_OK}" == "healthy" ]]; then
    break
  fi
  if [[ "${i}" -eq 30 ]]; then
    rollback
  fi
  sleep 2
done

mkdir -p "${APP_DIR}/backups"
BACKUP_FILE="${APP_DIR}/backups/pre_deploy_${ENV_NAME}_${NEW_SHA}_$(date -u +%Y%m%dT%H%M%SZ).sql.gz"
if compose exec -T postgres pg_dump -U "${POSTGRES_USER:-pdfeditor}" "${POSTGRES_DB:-pdfeditor}" 2>/dev/null | gzip > "${BACKUP_FILE}"; then
  chmod 600 "${BACKUP_FILE}"
  ls -1t "${APP_DIR}/backups"/pre_deploy_*.sql.gz 2>/dev/null | tail -n +11 | xargs -r rm -f
else
  rm -f "${BACKUP_FILE}"
fi

if ! compose up -d --remove-orphans; then
  rollback
fi

API_HEALTH_URL="http://127.0.0.1:${HOST_API_PORT}/api/v1/health/ready"
FRONTEND_URL_LOCAL="http://127.0.0.1:${HOST_FRONTEND_PORT}${VITE_BASE_PATH}"

HEALTH_OK=0
for i in $(seq 1 45); do
  if curl -fsS --max-time 5 "${API_HEALTH_URL}" >/dev/null 2>&1 \
    && curl -fsS --max-time 5 "${FRONTEND_URL_LOCAL}" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 2
done

if [[ "${HEALTH_OK}" -ne 1 ]]; then
  rollback
fi

git rev-parse HEAD > "${PREV_STATE_FILE}"
docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true
echo "==> [${ENV_NAME}] Deployment succeeded at SHA ${NEW_SHA}"
compose ps
