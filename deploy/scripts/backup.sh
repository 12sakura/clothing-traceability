#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
source ../.env

mkdir -p ../backups
FILE="../backups/trace-$(date +%Y%m%d-%H%M%S).sql.gz"
docker compose --env-file ../.env exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-trace}" "${POSTGRES_DB:-clothing_trace}" | gzip > "${FILE}"

# 仅保留近 7 天备份
find ../backups -name "trace-*.sql.gz" -mtime +7 -delete
echo "数据库已备份至 ${FILE}"
