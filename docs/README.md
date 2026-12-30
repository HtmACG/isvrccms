# IsvrcCMS 文档导航

初次接手请先看[功能与代码路径](features/README.md)，部署前阅读[宝塔部署与升级](operations/deployment.md)。查某次版本的实际改动，请看[版本记录](../README.md#更新记录)和[完整视口对比](testing/ui-comparisons.md)。

| 目录 | 放什么 | 入口 |
| --- | --- | --- |
| `features/` | 当前功能、页面、接口与权限边界 | [功能路径](features/README.md) |
| `operations/` | 现行部署、维护、排错与回滚步骤 | [部署](operations/deployment.md) · [缓存与回源](operations/cache.md) |
| `testing/` | 跨版本的测试方法和验收索引 | [移动端复测](testing/mobile-ui.md) · [界面对比](testing/ui-comparisons.md) |
| `releases/` | 每一版的改动、测试结果、限制与截图 | [2.1.1 示例](releases/v2.1.1.md) · [全部版本](releases/) |
| `plans/` | 目标和设计方案 | [后端规划](plans/plan.md) · [投稿与保存](plans/goal-2.2.0.md) · [内容生命周期](plans/goal-content-lifecycle.md) |
| `archive/` | 早期交接记录，仅用于追溯 | [一期](archive/phase1.md) · [二期](archive/phase2.md) · [三期](archive/phase3.md) |
| `images/` | README 的最新预览及各版本对比图 | [三端预览](../README.md#三端预览) |

## 每次发布一起交付

将同一批已确认的改动分阶段提交，统一回归、通过宝塔部署，再把源码、配套文档和验收图合入同一个 PR。涉及多个版本时，每个实际发布的版本保留自己的记录。页面或接口变化同步更新[功能路径](features/README.md)，部署与维护变化同步更新[运维手册](operations/deployment.md)。

部署后按[三端实测流程](operations/deployment.md#每次发布都更新-readme-实测图)等待页面完全加载，检查预览和红框说明。合并后核对 GitHub 默认分支的图片能直接显示，再清理服务器临时截图和压缩包，保留 Git 历史和项目原素材。

## 新增文档时

- 根目录只保留本索引。功能说明按模块命名，先更新已有文档。可重复执行的维护步骤写入运维手册，历史版本只链接手册并记录当时的结果。
- 版本说明使用 `releases/v主.次.补丁.md`，验收图使用 `images/v主.次.补丁/设备-场景.png`。每组在版本页直接展示一张完整视口的左右对比图，左旧右新，红框编号对应说明。更新 README 的三端预览、版本入口和测试索引。
- 链接相对当前文件编写。提交前暂存后运行 `node scripts/check-docs.mjs`，从 Git 索引检查路径，服务器无需恢复截图。凭据、数据库导出、测试临时包和运行日志均不放入文档目录。
