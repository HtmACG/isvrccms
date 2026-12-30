# 功能与代码路径

页面列出源码中的默认路由，实际频道地址可由后台调整。页面以 [src/app/(site)](../../src/app/%28site%29/) 为根，接口以 [src/app/api](../../src/app/api/) 为根。下表的接口路径省略 `/api/`，方括号表示动态参数。共享组件放在 [src/components](../../src/components/)，服务端逻辑放在 [src/lib](../../src/lib/)。

| 功能 | 页面入口 | 接口目录 |
| --- | --- | --- |
| 社区、轮播与板块 | `/`、`/forum`、`/detail/[id]` | `common/init`、`home`、`boards`、`banners`、`contents`、`creators/active`、`activities` |
| 文章、图文、视频 | `/articles`、`/article/[slug]`、`/explore`、`/work/[id]`、`/videos`、`/video/[id]` | `contents`、`thumb` |
| 分类、标签与检索 | `/category/[slug]`、`/tag/[id]`、`/search`、`/search/[keyword]` | `categories`、`tags`、`search` |
| 登录、注册与账号绑定 | `/login`、`/register`、`/forgot-password`、`/reset-password` | `auth`、`auth/oauth`、`me/oauth`、`me/email`、`me/password` |
| 主页、关注、个人设置 | `/furid/[furId]`、`/mine`、`/settings` | `users`、`me/profile`、`me/avatar`、`me/relations`、`interactions` |
| 创作者认证与云盘 | `/settings/creator`、`/settings/realname`、`/settings/cloud` | `me/creator-cert`、`me/realname`、`me/media`、`upload`、`uploads` |
| 投稿、编辑和稿件管理 | `/content`、`/publish/[type]`、`/article-publish`、`/work-publish`、`/mine/list/[type]` | `creator`、`contents`、`me/list` |
| 评论、投票、收藏与举报 | 内容详情页、`/settings/reports` | `contents/[id]/comments`、`comments`、`votes`、`interactions`、`reports` |
| 私信与通知 | `/chat`、`/notifications`、`/settings/login-notice/[id]` | `chat`、`notifications` |
| 留言墙、友链与封禁公示 | `/bottle`、`/links`、`/blackhouse` | `bottle`、`links`、`blackhouse` |
| 帮助与协议 | `/faq`、`/settings/agreement` | `common/init` |
| 外链安全提示与访问受限 | `/leave`、`/403` | 无独立接口 |
| 开放接口 | 无独立页面 | `open/v1` |
| 运营与审核 | `/admin/` | `admin/[...path]`、`admin/preview`、`admin/cache` |

管理端从 [geeker-admin/src](../../geeker-admin/src/) 构建，`public/admin/` 是产物。变更接口时检查 [请求防护](../../src/proxy.ts)、[身份与权限](../../src/lib/http.ts) 和[测试](../../tests/)。数据库结构与升级脚本在 [db](../../db/)，执行顺序见[部署手册](../operations/deployment.md)。
