#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
source ../.env

if [ -z "${DOMAIN:-}" ] || [ -z "${CERTBOT_EMAIL:-}" ]; then
  echo "请在根目录 .env 中配置 DOMAIN 和 CERTBOT_EMAIL"
  exit 1
fi

echo "==> 1. 申请 Let's Encrypt HTTPS 证书 (${DOMAIN})..."
mkdir -p certbot/conf certbot/www
docker run --rm -p 80:80 \
  -v "$(pwd)/certbot/conf:/etc/letsencrypt" \
  -v "$(pwd)/certbot/www:/var/www/certbot" \
  certbot/certbot certonly --standalone \
  --email "${CERTBOT_EMAIL}" --agree-tos --no-eff-email \
  -d "${DOMAIN}"

echo "==> 2. 构建并启动全套服务..."
docker compose --env-file ../.env up -d --build

echo "==> 3. 初始化示例种子数据（幂等）..."
docker compose --env-file ../.env exec api npx ts-node apps/api/prisma/seed.ts || true

echo "==> 部署完成！访问 https://${DOMAIN}"
