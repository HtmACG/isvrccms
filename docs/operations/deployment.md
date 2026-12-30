# 用宝塔部署 IsvrcCMS

[项目首页](../../README.md) · [存量升级](#存量升级) · [交接与回退](#交接与回退)

主站、API 和管理后台共用一个 Node 项目。后台源代码位于 `geeker-admin/`，生产资源由主站的 `public/admin/` 提供。不要将源码根目录发布为静态站点。

## 全新安装

在宝塔创建独立的 MySQL 空库和专用账号。为项目选择 Node.js 24，确认运行用户可以读写项目目录。在项目根目录以运行用户安装依赖，后台依赖跳过模板安装钩子。

```bash
npm ci
npm --prefix geeker-admin ci --ignore-scripts
cp -n .env.example .env
chmod 600 .env
```

编辑 `.env`，填写数据库连接、至少 32 个字符的独立随机 `JWT_SECRET`、`PORT` 和 `SITE_URL`。默认端口为 `4300`。站点地址的协议、主机和端口必须与浏览器实际访问地址一致。Redis 可选，先保持示例中的关闭设置即可。不要把密钥写进 `VITE_*` 变量。

首次初始化使用临时环境变量设置 `admin` 的密码。密码至少 14 个字符，包含字母和数字，最多 72 字节。在 Bash 的子 Shell 中执行，结束后变量自动失效。

```bash
(
  read -rs -p '初始管理员密码 ' SEED_ADMIN_PASSWORD
  echo
  export SEED_ADMIN_PASSWORD
  npm run db:setup
)
```

初始化脚本用 [schema.sql](../../db/schema.sql) 建表。表名齐全且已有超级管理员时会跳过，其他非空库会中止。脚本不检查旧表的列和索引。空库初始化成功后跳过增量 SQL，直接构建。

## 构建与启动

```bash
npm run check
npm run build:admin
npm run build
```

`npm run check` 执行单元测试及前后台类型检查。`build:admin` 会替换已纳入 Git 的 `public/admin/`。更新后台源码时同步提交构建产物，发布时保持前后台版本一致。

1. 在宝塔「网站 → Node 项目」选择项目根目录、Node.js 24、npm 脚本 `start`、用户 `www` 和与 `PORT` 一致的端口。通过面板启停项目、查看日志。
2. 应用监听 `127.0.0.1`。如需从其他设备访问，在宝塔配置 Nginx 反向代理到本机应用端口。局域网预览仅放行目标网段。公网部署使用 HTTPS，核对转发头覆盖、可信代理范围和 Cookie 配置。变更访问地址后同步更新 `SITE_URL`，重新构建并在面板重启。
3. 确认首页、`/api/common/init`、登录和 `/admin/` 均可用。接手后更换初始密码、绑定身份验证器。确认恢复方式后再启用全局强制二步验证。

## 存量升级

先记录当前提交，备份数据库、`public/uploads/`、`storage/uploads/`、`storage/chat/` 和私密配置。在宝塔停止项目，再按当前数据库版本补齐迁移。

| 起点 | 操作 |
| --- | --- |
| 第一阶段库 | 按[第二阶段说明](../archive/phase2.md)执行一次 [phase2.sql](../../db/phase2.sql)，再执行下一行 |
| 第二阶段库 | 按[第三阶段说明](../archive/phase3.md)核对并补齐 [phase3.sql](../../db/phase3.sql) 中的索引，包括私信索引 `idx_messages_visible` |
| 2.5.0 及以前的存量库 | 检查 messages 的 media_url 索引，缺少时执行一次 [chat-voice.sql](../../db/chat-voice.sql) |
| 已是最新结构 | 跳过建库与迁移 |

2.5.1 起，私信语音自发送满 24 小时起禁止读取。保持宝塔启动脚本的定时任务开启，服务启动后及每分钟回收已到期的私信录音，每轮最多 100 个。旧录音也适用。删除后的录音无法通过回滚代码恢复，备份副本需另按保留周期处理。

如果迁移中断，先核对实际列和索引，再决定需要补哪些操作。更新依赖后按上节构建、启动和验收。保留现有 `.env`，不要对旧库执行初始化。

## 每次发布都更新 README 实测图

1. 确认本机宝塔 Node 项目已运行本次构建，首页、图文和文章频道使用可公开的示例数据。
2. 将 `CHROMIUM_PATH` 指向 Chromium 可执行文件，在项目根目录执行 `npm run preview:readme`。脚本访问已部署的演示站，等待页面加载稳定后更新电脑、平板、手机三张首页原图，以及图文和深色文章两张补充图，并同步 README 的实测版本号。
3. 逐张查看完整视口，检查图片、文字、导航和底部安全区。若有截断、遮挡或异常空白，修复并重新采集。将 README、图片和本次版本说明一起提交，合并后核对 GitHub 默认分支的图片。历史红框对比图另行按版本保存。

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

## 本地媒体与缓存

自 2.5.3 起，新上传和头像保存在 `storage/uploads/`，仍通过 `/uploads/` 地址访问。旧的 `public/uploads/` 继续可读，无需搬迁或改表。私信文件仅经鉴权接口读取 `storage/chat/`。仅允许项目用户写入这些目录，反代需将 `/uploads/` 交给 Node 处理，不要给 `storage/` 添加静态别名或脚本执行规则。容器备用方案需让挂载的两个目录对容器运行用户可写。

回滚前如已有新版新增媒体，保留两个上传目录。旧版只能读取 `public/uploads/`，需要先核对同名冲突并将新增的公开文件按相对路径复制到旧目录，严禁复制私信文件。缓存操作见[缓存与回源](cache.md)。
