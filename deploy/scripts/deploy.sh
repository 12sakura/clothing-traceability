#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
echo "==> 重新构建并滚动重启服务..."
docker compose --env-file ../.env up -d --build --remove-orphans
echo "==> 更新完成"
