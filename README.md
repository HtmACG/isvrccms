# IsvrcCMS 2.0.0

这是接手时的项目源码。当前可复现的是源码快照，完整构建和上线尚未验收。后续工作见 [后端、安全与 CMS 精简方案](docs/plan.md)。

## 从哪里开始

| 工作 | 入口 |
| --- | --- |
| 前台 | `src/app/(site)/`、`src/components/`，Next.js + React |
| 服务端 | `src/app/api/`、`src/lib/`，含后台通配路由和独立路由 |
| 当前后台 | `geeker-admin/src/`，Vue + Vite，生产路径 `/admin/`，调用 `/api`。随包的 `public/admin/` 为已编译产物 |
| 数据和部署 | `db/schema.sql`、`deploy/`、`.env.example`，MySQL、Redis、Next standalone |

`src/app/_admin_legacy/` 为历史实现。后台源码重新构建前保留随包产物，`build:cms` 会清空目标目录。

## 重建前要核对的事项

- 根项目和后台各有 npm 锁文件。原目录缺少 `scripts/`、`tests/`、`geeker-admin/build/`。根目录 32 条命令里有 29 条缺少入口文件。先从原交付方找回同版本文件，无法找回时优先补建库、基础测试和后台构建。
- 主建表文件里 `users.last_active_at` 重复定义，只有表结构，缺少初始化数据。先在空白隔离库验证，再独立设计存量迁移。
- Compose 当前从 `deploy/` 构建，Dockerfile 要求项目根文件和 `scripts/`。还需核实 MySQL 地址、环境文件、上传卷、真实来源地址和新上传文件的读取方式。
- 实际环境文件未入库。根目录模板仅提供键名和示例，部署必须独立配置数据库、会话密钥、站点地址等。后台本地环境需重新配置 Vite 变量，见下表。后台变量仅填可公开值。

| 后台环境 | 基线配置要点 |
| --- | --- |
| 公共 | `VITE_GLOB_APP_TITLE=IsvrcCMS 管理后台`，`VITE_PORT=4301`，OPEN、DEVTOOLS、REPORT、CODEINSPECTOR 对应 VITE_ 开关均为 false |
| 开发 | `VITE_USER_NODE_ENV=development`，`VITE_PUBLIC_PATH=/`，`VITE_ROUTER_MODE=hash`，`VITE_API_URL=/api`，`VITE_PROXY` 指向隔离的开发服务，根项目默认端口 4300。PWA 与 DROP_CONSOLE 关闭 |
| 生产 | `VITE_USER_NODE_ENV=production`，`VITE_PUBLIC_PATH=/admin/`，`VITE_ROUTER_MODE=hash`，`VITE_API_URL=/api`，`VITE_BUILD_COMPRESS=none`，`VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE=false`，`VITE_DROP_CONSOLE=true`，`VITE_PWA=false` |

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
