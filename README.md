<h1 align="center">
  <img src="public/brand/small/mascot-head.webp" width="48" alt="" align="absmiddle">
  IsvrcCMS
</h1>

<p align="center"><strong>为兴趣社区和创作者搭建的论坛与内容管理系统</strong></p>
<p align="center">在板块里发起讨论，用图文展示作品，把经验整理成文章或视频。</p>
<p align="center">
  <a href="#三端预览">三端预览</a> ·
  <a href="#社区功能">社区功能</a> ·
  <a href="docs/deployment.md">部署指南</a> ·
  <a href="#开发入口">开发入口</a>
</p>

## 三端预览

### 电脑端 · 1440 × 1000

首页左侧按板块浏览帖子，右侧查看活跃创作者、热门讨论和实时动态。

[![电脑端首页，展示推荐作品、板块导航、帖子和创作者排行](docs/images/desktop.png)](docs/images/desktop.png)

### 平板端与手机端

平板保留横向推荐区，折叠顶部导航。手机可以左右滑动切换推荐作品和板块，从底栏发布内容。

<p align="center">
  <a href="docs/images/tablet.png"><img src="docs/images/tablet.png" width="59%" alt="平板端首页，820 × 1180，横向推荐区与单栏帖子列表"></a>
  <a href="docs/images/phone.png"><img src="docs/images/phone.png" width="39%" alt="手机端首页，390 × 844，滑动轮播、板块和底部导航"></a>
</p>

<p align="center">左图为平板 820 × 1180，右图为手机 390 × 844。点击图片可查看原图。</p>

<details>
<summary>查看更多手机页面 · 图文瀑布流与深色文章频道</summary>

<p align="center">
  <a href="docs/images/gallery.png"><img src="docs/images/gallery.png" width="47%" alt="图文频道的双列作品瀑布流"></a>
  <a href="docs/images/night.png"><img src="docs/images/night.png" width="47%" alt="深色模式下的文章频道和搜索栏"></a>
</p>

</details>

以上为示例社区加载完成后的 Chromium 页面截图。手机和平板采用触控视口模拟。

## 社区功能

- **讨论与订阅**　按板块发帖，关注作者或订阅板块。读者可评论、收藏、分享，也可通过 `/rss.xml` 订阅最新公开内容。
- **创作与发布**　在创作者中心管理帖子、图文、文章和视频，保存草稿、提交审核或安排定时发布。
- **社区运营**　管理员在同一后台管理板块、分类和首页推荐，处理投稿、举报与回收站内容。
- **权限与审核**　按角色分配审核、编辑和删除权限。后台支持二步验证和操作审计。

## 部署

主站、API 与管理后台共用一个 Node.js 项目。使用 Node.js 24 和 MySQL，Redis 可选。

1. 新站按[全新安装](docs/deployment.md#全新安装)配置环境并初始化空库。已有数据的站点请先看[存量升级](docs/deployment.md#存量升级)。
2. 执行 `npm run check`，再依次执行 `npm run build:admin` 和 `npm run build`。
3. 在宝塔「网站 → Node 项目」中选择 `start` 脚本。默认监听 `127.0.0.1:4300`，管理后台位于 `/admin/`。跨设备访问请按[构建与启动](docs/deployment.md#构建与启动)配置反向代理。

## 开发入口

| 模块 | 技术 | 代码位置 |
| --- | --- | --- |
| 社区前台 | Next.js 16、React 19、TypeScript | [页面](src/app/%28site%29/) · [组件](src/components/) |
| 服务端 | Next.js Route Handlers、MySQL | [API](src/app/api/) · [业务逻辑](src/lib/) · [数据库结构](db/schema.sql) |
| 管理后台 | Vue 3、Vite | [后台源码](geeker-admin/src/) · [构建产物](public/admin/) |

[移动端验收](docs/mobile-ui.md) · [部署与交接](docs/deployment.md#交接与回退) · [项目规划](docs/plan.md)

<details>
<summary>工程与验收记录</summary>

- [第一阶段 · 工程恢复与安全](docs/phase1.md)
- [第二阶段 · 投稿、审核与权限](docs/phase2.md)
- [第三阶段 · 查询性能与升级回退](docs/phase3.md)

历史后台位于 `src/app/_admin_legacy/`。当前后台请修改 `geeker-admin/src/`，并同步构建产物。备用容器配置见 [deploy](deploy/)。

</details>
