# IsvrcCMS 2.0.0

当前按宝塔「网站 → Node项目」交付。参见 [第三阶段性能验收](docs/phase3.md)、[第二阶段交接与验收](docs/phase2.md)、[第一阶段验收与限制](docs/phase1.md) 和 [后端、安全与 CMS 精简方案](docs/plan.md)。

## 从哪里开始

| 工作 | 入口 |
| --- | --- |
| 前台 | `src/app/(site)/`、`src/components/`，Next.js + React |
| 服务端 | `src/app/api/`、`src/lib/`，含后台通配路由和独立路由 |
| 当前后台 | `geeker-admin/src/`，Vue + Vite，生产路径 `/admin/`，调用 `/api`。随包的 `public/admin/` 为已编译产物 |
| 数据和部署 | `db/schema.sql`、`deploy/`、`.env.example`，MySQL、可选 Redis，备用容器配置 |

`src/app/_admin_legacy/` 为历史实现。当前管理端以 Vue 源码为准。

## 宝塔管理与重建

1. 在宝塔中新建独立 MySQL 空库和专用本机账号。源码目录由运行用户管理，禁止设置为静态站点根目录。对已有环境先备份数据库、`public/uploads/`、`storage/chat/` 和私密配置，记录当前提交。
2. 复制 `.env.example` 为项目根目录的 `.env`，限制到运行用户可读写。填写数据库参数、独立随机 `JWT_SECRET`（至少 32 字符）、`SITE_URL` 和 `PORT`。站点地址必须与浏览器访问的协议、主机、端口一致。不要在 `VITE_*` 中填写任何私密值。
3. 存量升级先停机备份。第一阶段库先按 [第二阶段说明](docs/phase2.md) 执行一次 `db/phase2.sql`。第二阶段库按 [第三阶段说明](docs/phase3.md) 执行一次 `db/phase3.sql`，确认私信等索引已就绪再部署新代码。全新空库跳过增量脚本。使用宝塔已安装的 Node 24。更新已有站点时在宝塔停止项目，再由运行用户执行下列安装、校验和构建命令。后台依赖跳过模板安装钩子。首次建库在根项目安装后、构建前单独执行下一段的初始化步骤。

```bash
npm ci
npm --prefix geeker-admin ci --ignore-scripts
npm run check
npm run build:admin
npm run build
```

首次初始化时用临时环境变量 `SEED_ADMIN_PASSWORD` 注入独立密码，执行 `npm run db:setup`，随后清除该变量。脚本仅接受已创建的空库，创建默认用户 `admin`。表齐全且已有超级管理员时跳过，其他非空库中止。表名检查不能验证旧库结构，存量环境不得以此替代迁移。

4. 在宝塔「网站 → Node项目」选择项目根目录、Node 24、npm 脚本 `start`、用户 `www` 和端口 `4300`。通过面板启动、停止、重启和查看日志。应用绑定 `127.0.0.1`。本次未启用外网映射。没有单独的后台服务，`/admin/` 由主站提供。
5. 本机验证首页、`/api/common/init`、登录和后台。首次交接后更换初始密码并绑定身份验证器，确认恢复方式后再启用全局强制二步验证。对外发布另行在面板配置域名和 HTTPS，更新 `SITE_URL`，核对反代覆盖转发头、可信代理范围及 Cookie 设置，重新构建并通过面板启动。

后台的生产资源由 `npm run build:admin` 重新生成并随 Git 交付，命令会替换 `public/admin/`。发布请一起更新前后台，避免旧客户端缺失写请求验证头。保留原始后台模板目录名和主站路由。Redis 在本机验收环境关闭。容器文件仅保留作工程兼容检查。

## 交接与回退

本地 `main` 的首个提交 `95ef992` 是接手快照。原目录没有 .git，更早的提交历史未知。按任务分次提交，提交说明记录影响和验证结果。未跟踪的后台模板 mock 导出含示例登录数据，无业务源码直接引用。

交接时可在项目根运行以下命令，将文件保存在网站目录之外的受控位置。Git 包含源码和已提交历史。数据库、上传文件、实际环境配置和密钥需要单独备份与安全移交。Web 服务只暴露应用和允许公开的资源，禁止将仓库根目录当作静态站点发布。

```bash
git status --short --branch
git log --oneline --decorate -10
git bundle create "$HOME/IsvrcCMS.bundle" --all
git bundle verify "$HOME/IsvrcCMS.bundle"
```

接收方可用 `git clone IsvrcCMS.bundle IsvrcCMS` 还原并核对提交。回退应用变更优先用 `git revert` 保留历史。数据库和文件需使用对应的迁移或备份恢复，Git 回退不会恢复它们。
