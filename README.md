<h1 align="center">
  <img src="public/brand/small/mascot-head.webp" width="48" alt="" align="absmiddle">
  IsvrcCMS
</h1>

<p align="center"><strong>为兴趣社区和创作者搭建的论坛与内容管理系统</strong></p>
<p align="center">在板块里发起讨论，用图文展示作品，把经验整理成文章或视频。</p>
<p align="center">
  <a href="docs/releases/v2.5.5.md">2.5.5 更新与实测</a> ·
  <a href="#三端预览">三端预览</a> ·
  <a href="docs/testing/ui-comparisons.md">红框对比</a> ·
  <a href="#社区功能">社区功能</a> ·
  <a href="docs/operations/deployment.md">部署指南</a> ·
  <a href="docs/README.md">文档与功能路径</a> ·
  <a href="#开发入口">开发入口</a> ·
  <a href="#更新记录">更新记录</a>
</p>

## 三端预览

**实测版本 2.5.5** · [电脑原图](docs/images/desktop.png) · [平板原图](docs/images/tablet.png) · [手机原图](docs/images/phone.png)

### 电脑端 · 1366 × 900

首页左侧按板块浏览帖子。右侧「随便看看」可以换一批推荐，「热门帖子」按排名展示，两组内容自动去重。

[![电脑端首页，展示推荐作品、板块导航、帖子和创作者排行](docs/images/desktop.png)](docs/images/desktop.png)

### 平板端与手机端

平板保留横向推荐区，折叠顶部导航。手机可以左右滑动切换推荐作品和板块，从底栏发布内容。

<p align="center">
  <a href="docs/images/tablet.png"><img src="docs/images/tablet.png" width="59%" alt="平板端首页，820 × 1050，横向推荐区与单栏帖子列表"></a>
  <a href="docs/images/phone.png"><img src="docs/images/phone.png" width="39%" alt="手机端首页，390 × 844，滑动轮播、板块和底部导航"></a>
</p>

### 手机端 · 图文瀑布流与深色文章频道

<p align="center">
  <a href="docs/images/gallery.png"><img src="docs/images/gallery.png" width="47%" alt="图文频道的双列作品瀑布流"></a>
  <a href="docs/images/night.png"><img src="docs/images/night.png" width="47%" alt="深色模式下的文章频道和搜索栏"></a>
</p>

以上为示例社区加载完成后的 Chromium 页面截图。手机和平板采用触控视口模拟。

[2.5.5 首页加载 · 三端红框对比](docs/releases/v2.5.5.md) · [历次对比](docs/testing/ui-comparisons.md)

## 社区功能

- **讨论与订阅**　按板块发帖，关注作者或订阅板块。点击个人主页的粉丝或关注可查看公开列表，私信语音保留 24 小时。读者可评论、收藏、分享，也可通过 `/rss.xml` 订阅最新公开内容。
- **创作与发布**　从个人设置进入创作者认证申请页。在创作者中心管理帖子、图文、文章和视频，保存草稿、提交审核或安排定时发布。
- **社区运营**　管理员在同一后台管理板块、分类和推荐，按页面选择单图或三图轮播，处理投稿、举报与回收站内容。
- **权限与审核**　按角色分配审核、编辑和删除权限。后台支持二步验证和操作审计。

## 部署

主站、API 与管理后台共用一个 Node.js 项目。使用 Node.js 24 和 MySQL，Redis 可选。

1. 新站按[全新安装](docs/operations/deployment.md#全新安装)配置环境并初始化空库。已有数据的站点请先看[存量升级](docs/operations/deployment.md#存量升级)。
2. 执行 `npm run check`，再依次执行 `npm run build:admin` 和 `npm run build`。
3. 在宝塔「网站 → Node 项目」中选择 `start` 脚本。默认监听 `127.0.0.1:4300`，管理后台位于 `/admin/`。跨设备访问请按[构建与启动](docs/operations/deployment.md#构建与启动)配置反向代理。

## 开发入口

| 模块 | 技术 | 代码位置 |
| --- | --- | --- |
| 社区前台 | Next.js 16、React 19、TypeScript | [页面](src/app/%28site%29) · [组件](src/components) |
| 服务端 | Next.js Route Handlers、MySQL | [API](src/app/api) · [业务逻辑](src/lib) · [数据库结构](db/schema.sql) |
| 管理后台 | Vue 3、Vite | [后台源码](geeker-admin/src) · [构建产物](public/admin) |

历史后台位于 `src/app/_admin_legacy/`。当前后台请修改 `geeker-admin/src/`，并同步构建产物。另有[备用容器配置](deploy)和[交接与回退说明](docs/operations/deployment.md#交接与回退)。

## 更新记录

| 阶段 | 主要变化 | 代码对比 |
| --- | --- | --- |
| [工程恢复与安全](docs/archive/phase1.md) | 恢复前后台构建、空库初始化和文件读取，补齐请求验证、角色权限与审计 | [第一阶段](https://github.com/HtmACG/isvrccms/compare/95ef992...75de9d9) |
| [投稿与审核](docs/archive/phase2.md) | 统一稿件状态、定时发布和可见范围，提示多人编辑冲突 | [第二阶段](https://github.com/HtmACG/isvrccms/compare/75de9d9...d70559b) |
| [查询与性能](docs/archive/phase3.md) | 首页并行加载，减少列表重复数据，优化私信索引和历史翻页 | [第三阶段](https://github.com/HtmACG/isvrccms/compare/d70559b...eb7b2f1) |
| [手机与平板](docs/testing/mobile-ui.md) | 调整首屏、板块停靠、触控手势和安全区，加入示例数据 | [历史回顾 #2](https://github.com/HtmACG/isvrccms/pull/2) |
| [社区界面与个人设置](docs/testing/ui-comparisons.md) | 收紧手机按钮和筛选栏，调整电脑首页、设置弹窗及表单控件 | [设置弹窗](docs/images/compare/refresh-settings.png) · [下拉菜单](docs/images/select-open.png) |
| [2.5.5 首页与按需加载](docs/releases/v2.5.5.md) | 轮播按切换加载，个人设置和私信分开下载，复用会话与未读查询 | [三端实测对比](docs/releases/v2.5.5.md) |
| [2.5.4 缓存与限流](docs/releases/v2.5.4.md) | 示例站启用独立 Redis 前缀，业务清理保留限流与去重计数 | [启用与验证](docs/operations/cache.md) |
| [2.5.3 首屏与安全](docs/releases/v2.5.3.md) | 访客首屏直出，复用站点配置，完善收录、媒体隔离与认证页立绘 | [8 组实测对比](docs/releases/v2.5.3.md) |
| [2.5.2 私信收发与未读](docs/releases/v2.5.2.md) | 自动接收新消息，切换会话保留各自的输入，发送失败可原地重试 | [22 组实测对比](docs/releases/v2.5.2.md) |
| [2.5.1 个人主页、轮播与私信](docs/releases/v2.5.1.md) | 支持关注与粉丝列表、独立认证页和轮播布局，私信语音限时 24 小时 | [29 组实测对比](docs/releases/v2.5.1.md) |
| [2.5.0 投稿、审核与恢复](docs/releases/v2.5.0.md) | 修复视频预览、过期操作和旧通知，改进小屏审核及重提 | [31 组实测对比](docs/releases/v2.5.0.md) |
| [2.2.0 投稿与保存](docs/releases/v2.2.0.md) | 修复视频地址输入、标签截断和重复保存，合并上传提示 | [20 组实测对比](docs/releases/v2.2.0.md) |
| [2.1.11 草稿与创作中心](docs/releases/v2.1.11.md) | 点击草稿继续编辑，修复加载误报与末页删除，调整手机稿件排版 | [18 组实测对比](docs/releases/v2.1.11.md) |
| [2.1.10 评论与回复](docs/releases/v2.1.10.md) | 分批阅读评论，从个人主页直达回复，同步弹窗与列表计数 | [11 组实测对比](docs/releases/v2.1.10.md) |
| [2.1.9 个人主页与收藏](docs/releases/v2.1.9.md) | 按可见内容统计和分页，同步喜欢、收藏状态，支持加载失败重试 | [17 组实测对比](docs/releases/v2.1.9.md) |
| [2.1.8 消息与通知](docs/releases/v2.1.8.md) | 滚动查看历史通知，校准分类未读数，修复旧登录提醒链接 | [10 组实测对比](docs/releases/v2.1.8.md) |
| [2.1.7 搜索与详情](docs/releases/v2.1.7.md) | 先筛选和排序再分页，空结果保留筛选，详情加载失败可重试 | [23 组实测对比](docs/releases/v2.1.7.md) |
| [2.1.6 浏览与搜索](docs/releases/v2.1.6.md) | 返回时保留列表位置和筛选，优化中文搜索、图片缩放与软键盘避让 | [16 组实测对比](docs/releases/v2.1.6.md) |
| [2.1.5 阅读与分页](docs/releases/v2.1.5.md) | 统一榜单标题和评论布局，补齐图文翻页，区分请求失败与空列表 | [35 组实测对比](docs/releases/v2.1.5.md) |
| [2.1.4 侧栏标题](docs/releases/v2.1.4.md) | 统一热门帖子和随便看看的标题换行，保留排名和缩略图 | [3 组实测对比](docs/releases/v2.1.4.md) |
| [2.1.3 无图标题](docs/releases/v2.1.3.md) | 「随便看看」无图标题优先排满首行，短标题下恢复摘要 | [3 组实测对比](docs/releases/v2.1.3.md) |
| [2.1.2 首页侧栏](docs/releases/v2.1.2.md) | 推荐与榜单去重，修复换批、标题截断及侧栏遮挡 | [6 组实测对比](docs/releases/v2.1.2.md) |
| [2.1.1 界面与示例](docs/releases/v2.1.1.md) | 统一偏好开关与日期，优化小屏排版，补齐多频道示例与互动 | [61 组实测对比](docs/releases/v2.1.1.md#页面对比) |
| [2.1.0 编辑与互动](docs/releases/v2.1.md) | 个人设置按需保存、发帖暂存与恢复、窄屏回复和互动防重 | [16 组实测对比](docs/releases/v2.1.md#实际页面对比) |

### 帖子配图、评论和登录按钮

以下截图取自[前端修订版 #3](https://github.com/HtmACG/isvrccms/pull/3)，每张图左侧是修改前，右侧是修改后。

**小屏登录按钮**　恢复描边，保留上下触控范围。

[![小屏登录按钮修改前后对比](docs/images/compare/history-login-small.png)](docs/images/compare/history-login-small.png)

**帖子详情配图**　按原比例逐张显示，保留完整构图。

[![帖子详情配图修改前后对比](docs/images/compare/history-post-desktop.png)](docs/images/compare/history-post-desktop.png)

**评论排序与访客入口**　收紧间距，排序控件从 52 像素降到 30 像素。

[![评论排序与访客入口修改前后对比](docs/images/compare/history-comments-comment.png)](docs/images/compare/history-comments-comment.png)

[项目规划与设计取舍](docs/plans/plan.md)
