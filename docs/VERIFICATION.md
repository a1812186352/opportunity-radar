# 技术验收与运维

## 最小公开测试仓库

- [测试仓库](https://github.com/a1812186352/opportunity-radar-smoke) 只含合成数据。基线 `3424f5a` 配置了 Actions 部署和公开 Pages。
- GitHub 连接器实际读取并更新了 JSON，分别创建 `5b8e34e`、`6f54fd5` 两个提交。密集操作时第二版的部署队列被取消，正式流程构建时会读取主分支最新快照。
- 第三版的 [push 工作流](https://github.com/a1812186352/opportunity-radar-smoke/actions/runs/48645272774) 成功，[公开 JSON](https://a1812186352.github.io/opportunity-radar-smoke/data.json) 实测 HTTP 200 且含 `revision: 3`。
- 当前连接账号为 `a1812186352`。仓库列表显示读写权限，测试验证了实际读写。独立仓库和 Pages 设置从已核对账号的 CLI 管理。

## 正式站验收

- 本地四组自动测试覆盖 URL 去重、防直接联系方式、失败日志、跨 URL 历史合并、坏批次拒绝、中文搜索与组合筛选、截止日归档和统计。
- 首发批次从主办方公开公告核验两项写作征集。站点以公开 JSON 为唯一浏览器数据源。
- 通过现有任务的手动触发执行首轮公开入库。GitHub 连接器创建批次提交 `f3c518b`，[push 工作流](https://github.com/a1812186352/opportunity-radar/actions/runs/48647005584) 成功，线上 JSON 返回对应修订号、5 条机会、2 个搜索批次和 13 个渠道。
- 使用已发布的 HTML、JavaScript 和 JSON 执行 DOM 交互测试。中文搜索、组合筛选、重置、核验记录展开、月度日志和来源表均通过。独立浏览器的视觉检查未完成。
- 每日任务的入库指令已保存，仍按北京时间上午 9 点运行。手动触发在当前对话执行，首次无人值守运行与 Dot 独立连接的写权限有待验证。
- 日常检查 `data.json` 的最后一个批次日期和 Actions 状态。流水线成功只表示数据通过协议检查并发布。搜索来源真实性由生产者核验。

## 选型

GitHub Pages 对公开仓库支持免费静态部署，GitHub Actions 负责测试和发布，Git 保存原始批次与历史。对照了 [Pagefind](https://pagefind.app/docs/indexing/) 和 [Fuse.js](https://www.fusejs.io/api/options.html)。Pagefind 适合静态 HTML 内容的索引，Fuse.js 提供模糊搜索。当前界面只加载一个 JSON，中文子串和枚举筛选直接完成，减少外部依赖和构建环节。数据量上升后优先观察 JSON 网络体积和渲染时间，再决定按月分片或引入索引。

[Pages 配置说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [GitHub Actions 事件规则](https://docs.github.com/en/actions/concepts/security/github_token)

## 2026-12-13 可靠性排查

- 上午 9 点档的定时任务在后台完成搜索并写入 `ff7a693`。当时报告称 Pages 读取失败、全量查重未完成，并提交了空的 `partial` 批次。[GitHub Actions](https://github.com/a1812186352/opportunity-radar/actions/runs/49048888143) 完成部署后，直接 HTTP 请求返回 200 和该提交对应的批次。
- Work 的网页读取工具复现了 Pages JSON 无法读取。GitHub 连接器的 URL 读取也明确拒绝 Pages 域名，通过 GitHub 主分支提交、Git 树及固定版本批次则成功读取全部 4 份历史。以上可区分工具限制与站点停机，历史报告无法确定当时每次失败的具体内部原因。
- Pages 增加了精简的 `history.json`。仓库批次是权威记录。当索引读不到或与主分支版本不一致时，从 GitHub 按固定提交读取全部批次。只有覆盖全部清单时才报告历史查重完成。
- 工作流中的 **Verify public snapshot** 重新构建实际发布修订，并通过公网逐文件核对 HTTP 状态、内容类型和哈希。输出包含正在核对的修订号。重试可吸收 Pages 缓存与传播延迟，持续不一致时使 Actions 失败。
- 工作流每天北京时间 11:30 检查当日任务批次及 Pages。任务批次缺失、搜索明确失败或线上文件与构建不同会留失败记录。搜索部分成功保留警告和批次说明。可在 Actions 选择 `audit_only` 只读复核。
