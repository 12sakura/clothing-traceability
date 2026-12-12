#!/bin/sh
# 开发容器入口：安装依赖、准备数据库，然后按角色启动热加载。
set -eu

cd /app

log() {
  echo "[dev] $*"
}

need_install() {
  if [ ! -d node_modules/@nestjs/core ] || [ ! -x node_modules/.bin/vite ]; then
    return 0
  fi
  if [ ! -f node_modules/.install-stamp ]; then
    return 0
  fi
  if [ package.json -nt node_modules/.install-stamp ]; then
    return 0
  fi
  if [ apps/api/package.json -nt node_modules/.install-stamp ]; then
    return 0
  fi
  if [ apps/web/package.json -nt node_modules/.install-stamp ]; then
    return 0
  fi
  if [ packages/shared/package.json -nt node_modules/.install-stamp ]; then
    return 0
  fi
  return 1
}

install_deps() {
  log "正在安装依赖。第一次会下载较久，装完会记住，下次就快了。"
  npm install --no-audit --no-fund --no-package-lock
  touch node_modules/.install-stamp
  log "依赖安装完成。"
}

case "${DEV_ROLE:-}" in
  install)
    if need_install; then
      install_deps
    else
      log "依赖已经装好，跳过安装。"
    fi
    ;;
  api)
    if need_install; then
      install_deps
    fi
    log "正在生成数据库客户端..."
    npx prisma generate --schema=apps/api/prisma/schema.prisma
    log "正在同步数据表..."
    i=0
    until npx prisma db push --schema=apps/api/prisma/schema.prisma --skip-generate; do
      i=$((i + 1))
      if [ "$i" -ge 20 ]; then
        log "数据库一直连不上，启动停止。请查看上面的报错。"
        exit 1
      fi
      log "数据库还没准备好，3 秒后重试（$i/20）"
      sleep 3
    done
    log "正在写入演示账号和示例数据..."
    npx ts-node --transpile-only --compiler-options '{"module":"commonjs","esModuleInterop":true,"skipLibCheck":true}' apps/api/prisma/seed.ts
    log "接口热加载已开启：保存后端代码后，接口会自动重启。"
    log "接口地址：http://localhost:3000/api"
    log "接口文档：http://localhost:3000/api/docs"
    exec node /usr/local/bin/dev-api-watch.js
    ;;
  web)
    if need_install; then
      install_deps
    fi
    log "页面热加载已开启：保存页面后，浏览器会自动刷新。"
    log "打开这个地址：http://localhost:5173"
    exec npm run dev --workspace=@trace/web -- --host 0.0.0.0 --port 5173
    ;;
  *)
    echo "[dev] DEV_ROLE 必须是 install、api 或 web。当前是：${DEV_ROLE:-空}"
    exit 1
    ;;
esac
