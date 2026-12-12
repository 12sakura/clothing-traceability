# 衣迹 · 多品牌服装溯源平台

基于 **Vue 3 + TypeScript + NestJS + Prisma + PostgreSQL + Redis** 构建的**多品牌服装一物一码溯源与防窜货平台**，移动优先设计，延续参考前端（[index.html](index.html)）的时装档案视觉体系与 5 套行业消费端主题，全栈支持 **Docker 一键启动与生产域名部署**。

## 核心能力

- **多品牌 SaaS**：平台运营后台（`/platform`）支持品牌入驻审核、自动开通品牌空间与管理员账号、唯一码前缀分配、套餐配额管理与平台审计日志；各品牌数据严格按 `brandId` 隔离。
- **消费者端（手机优先）**：首页扫码/输码验真、直达链接 `/t/{码}`、品牌主页 `/b/{标识}`、6 种印章判定态、涂层防伪码二次校验、高频/异地窜货预警、工序时间轴（含照片）、质检报告（含 PDF/图片原件）、流通轨迹、授权门店与凭证申诉、中英双语切换、PWA。
- **品牌后台（`/admin`）**：手机端底部导航 + 桌面侧边栏；工作台（KPI、14 日趋势、省级扫码分布）、产品档案、生产批次与工序、溯源码（随机防枚举码、防伪码、箱件关联、印刷厂 CSV / ZIP-PNG 码包导出）、扫码与渠道流向、经销商、检测报告、申诉处理、5 套消费端主题实时预览、团队 RBAC 与开放 API Key。
- **仓储扫码作业（`/ops`）**：移动端全屏连续扫码（BarcodeDetector + jsQR 降级兼容 iOS），支持生产入库、出库发货（自动激活并按箱码展开）、经销商收货与退货。

---

## 一、Docker 一键本地启动（无需安装 Node / 数据库）

在项目根目录执行：

```bash
docker compose up -d --build
```

启动后自动完成：PostgreSQL 建表 → 幂等灌入 2 个示范品牌与演示数据 → 启动后端 API 与 Nginx 前端。

- **消费者端首页**：`http://localhost:8080`
- **管理后台登录**：`http://localhost:8080/login`
- **Swagger 接口文档**：`http://localhost:8080/api/docs`

### 默认示范账号

| 角色 | 账号 | 密码 | 入口 |
| :--- | :--- | :--- | :--- |
| 平台超级管理员 | `platform` | `Platform@2024` | `/platform` |
| 品牌管理员（澄织服饰） | `admin` | `cz-2024` | `/admin` |
| 仓储作业员（澄织服饰） | `cz_ops` | `cz-2024` | `/ops` |
| 品牌管理员（青松校园） | `qingsong_admin` | `qs-2024` | `/admin` |

---

## 二、服务器指定域名部署（Docker + Nginx + HTTPS 自动续期）

1. 将域名 A 记录解析到服务器 IP（中国大陆服务器需先完成 ICP 备案）。
2. 复制 `.env.example` 为 `.env`，修改 `DOMAIN`、`CERTBOT_EMAIL`、`POSTGRES_PASSWORD`、`JWT_SECRET`、`JWT_REFRESH_SECRET`。
3. 在服务器执行首次初始化脚本（自动申请 Let's Encrypt 证书、建库、灌入初始数据并启动）：
   ```bash
   chmod +x deploy/scripts/*.sh
   ./deploy/scripts/init.sh
   ```
4. 后续版本更新：`./deploy/scripts/deploy.sh`；定时数据库备份：`./deploy/scripts/backup.sh`。
