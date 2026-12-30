# 缓存与回源

先确认[部署环境](deployment.md)的 `SITE_URL` 与 Redis 前缀。Redis 是可选依赖。关闭时仍有最长 1.5 秒的进程内缓存，未命中则查询数据库。启用时每个环境使用独立的 `REDIS_PREFIX`，例如 `cmsqa:`。共享实例不要执行 FLUSHDB、FLUSHALL 或按前缀批量删除。

## 数据边界

键由项目专属前缀、域版本和业务键组成。例如 `cmsqa:settings1.taxonomy2.content3:common:init`。版本保存在 `<前缀>__versions` 哈希中。表内时间为 Redis 秒数上限，实际写入随机缩短 0 到 10%，按秒向上取整。

| 业务键 | 上限 | 失效域与使用边界 |
| --- | ---: | --- |
| `common:init` | 30 | settings、taxonomy、content。公共站点设置、导航、页脚、栏目、精选标签和汇总。可用 `CACHE_INIT_TTL` 调整。登录用户在接口返回前单独拼入 |
| `boards:list`、`categories:list`、`tags:list` | 120 | taxonomy。仅公开条目及计数，关注状态另查 |
| `banners:home`、`banners:explore`、`banners:articles` | 120 | taxonomy。仅已开放的三处轮播，布局跟随 settings |
| `home:tags`、`home:total` | 60、30 | 分别跟随 taxonomy 和 content |
| `creators:active` | 45 | content、home。公开创作者榜。热门稿件、最近评论及公开状态每次重新判断 |
| `list:count:[类型,分类,标签,精选]` | 30 | content、taxonomy。仅访客常用筛选。分类须已启用，标签限初始化列表。不以任意搜索词、页码、用户或板块参数建键 |

- 正文与卡片在数据库按发布、回收及可见范围查询。详情 HTML 和元数据共用一次请求内的读取。评论、反应状态、关注关系、账号权限、私信、未读、云盘、审核、搜索与原始私密设置均不在 Redis 保存响应。登录页和个人页不共享整页缓存。
- 投稿、编辑、删除、审核和定时发布推进内容及关联域。后台分类、标签、板块和轮播变动推进 taxonomy。资料更新、评论、点赞和收藏推进 home，反应与评论数随实时读返回。站点设置变动推进 settings。后台修改后重新打开页面验证，已打开的页面仍可能复用浏览器内的查询。
- 每进程最多 500 项，单项超过 128 KiB 跳过本地，超过 512 KiB 跳过两级。Redis 写入 TTL 限 1 至 3600 秒，旧版本自然过期。同进程合并并发读取，跨进程约每秒检查域版本。断连时继续读库，当前进程尝试在恢复时补推失效版本。若断连期间重启过进程，恢复后再执行一次版本清理。
- 只限业务缓存。账号安全计数、限流与当日阅读去重使用独立键，Redis 异常时按进程降级。

## 运维与验证

在正确的项目根目录以运行用户执行，命令自动读取该目录的环境文件。预热访问已运行的宝塔站点。

```sh
npm run redis:status
npm run redis:probe
npm run redis:flush
sleep 2
npm run redis:warm
npm run redis:warm
```

`flush` 要求 Redis 可用且显式指定以冒号结尾的独立前缀，仅推进五个业务域。关闭 Redis 的环境跳过清理，必要时通过宝塔重启本项目清空本地缓存。预热访问初始化、板块、分类、标签、轮播、首页组件和文章列表，七项应均返回 200。

使用有缓存查看权限的后台账号访问 `GET /api/admin/cache`。比较两次请求间的 `hits`、`redisHits`、`misses`、`loads`、`coalesced`、`errors` 和 `hitRate`，最后一项是命中次数除以命中与未命中次数之和。计数属于当前 Node 进程，重启清零。检查宝塔日志中的 `[cache]`、`[db] slow`、`[api] rejected` 和 `[audit]`。数据库公共查询与执行耗时达到 300 ms 时只记录操作类型和耗时。

故障演练仅在独立测试项目进行。保持 `REDIS_AUTOSTART=0`，暂时把验收项目的端口改为不可用的 Redis 端口，重启验收项目后运行 `tests/site-253.mjs`。确认状态为 down 且公开、私有和注册断言通过。恢复验收配置后重启，重新探测和预热。不要停掉共享 Redis。
