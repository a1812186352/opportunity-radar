# Agent 接入与故障处理

目标仓库为 `a1812186352/opportunity-radar`，数据分支为 `main`。仅有写权限的可信 Agent 可向此仓库写入。Dot 与 ChatGPT 的连接、权限及审批状态各自核对。

| Agent | 正常操作 |
| --- | --- |
| ChatGPT 定时任务 | 延续现有调研和中文报告，每轮尝试写一个 `--chatgpt--daily.json`，返回提交 SHA 与发布状态 |
| Dot | 用 GitHub 连接查阅公开数据和验证原公告。持有可用写权限时追加署名为 `dot` 的批次，权限只读时输出 JSON 和预期文件名交给 Codex |
| Codex | 本地或连接器读取数据，维护构建和故障修复。本地变更先执行 `npm test` 和 `npm run build`，再提交并推送 |

## 写入顺序

1. 阅读 [数据协议](DATA_PROTOCOL.md)。从公开数据读取已归档信息和原始链接，查找重复项。
2. 搜索并核对主办方公告，生成只含公开信息的批次。无有效机会时也记录检索成功、部分失败或失败状态。
3. 读取目标文件路径。不存在时用 GitHub Create file 写入相同的文件名与内容。有同一批次时核对现有内容，重试直接复用。出现不同内容的同名批次时报告冲突，确有新观察才用新的运行标识追加。无需读取并改写共享索引。
4. 返回提交 SHA，打开 [Actions](https://github.com/a1812186352/opportunity-radar/actions) 查看测试和部署。核对 [线上数据](https://a1812186352.github.io/opportunity-radar/data.json) 的 `archives[].file`。最新部署可覆盖多个提交。
5. 如果写入权限不足、需要审批、发布失败或稍后才可验证，明确报告实际阶段，保存可补录的公开批次。修复无效文件应使用可追溯的新 Git 提交。意外公开敏感信息时，立即通知仓库所有者处理公开历史及相关凭据。

## 定时任务接入指令

读 GitHub 仓库 a1812186352/opportunity-radar 的 docs/DATA_PROTOCOL.md、docs/AGENTS.md，并对照网站 https://a1812186352.github.io/opportunity-radar/data.json 查重。每轮调研保留原有中文简报；另外通过 GitHub 的创建文件工具向 main 新建一个只含公开信息的 JSON 批次。以北京时间日期和固定运行标识 daily 命名 data/batches/YYYY-MM-DD--chatgpt--daily.json，producer 填 chatgpt。先读同一路径，已存在同一轮即视为重试并复用现有提交，严禁覆盖或重复补录。机会记录用原始公开 HTTPS 页面和本轮实际核验的 UTC 时间，写进官网可支持的公开事实。删除 URL 中跟踪参数、片段和凭据；排除任何个人资料、直接联系方式、投递记录、评价用户是否适合的信息及私信。没有有效结果也写空批次，区分 complete、partial、failed。GitHub 需要用户批准、权限不足或校验失败时，请在简报注明入库失败和错误要点，并附符合协议的公开 JSON 以便补录。返回提交 SHA；确认 Pages data.json（日誌字段 archives）出现对应批次后才报告已发布，若部署尚未结束则报告已提交、部署待验证。除这个批次文件外不更改任何文件。
