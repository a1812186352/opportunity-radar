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

每轮保留原有中文报告，并实际调用可用的网页搜索与 GitHub 工具。可用工具和返回结果以本轮工具调用为准。仓库为 a1812186352/opportunity-radar，分支为 main，只允许新增本轮 data/batches/YYYY-MM-DD--chatgpt--daily.json。日期用北京时间。读 docs/DATA_PROTOCOL.md 与 docs/AGENTS.md，按以下步骤执行。

1. 用 GitHub 读取当日批次路径。仅明确的 NOT_FOUND 或 HTTP 404 视为尚未写入，认证、工具不可用与超时单独记录。已存在则复用，无论本轮查出多少机会都不覆盖。遇到创建冲突再读一次同路径，核对后报告已存在或冲突。每轮仍独立搜索，可继续返回中文报告。
2. 用 GitHub 读取 https://api.github.com/repos/a1812186352/opportunity-radar/branches/main 取得完整提交 SHA。尝试读取 https://a1812186352.github.io/opportunity-radar/history.json ，只接受 schema_version=1、revision 与 GitHub SHA 完全一致且含 batches 和 opportunities 数组的 JSON。HTTP 失败、网页工具不读 JSON、缺字段或版本落后时，改用 GitHub 读取 https://api.github.com/repos/a1812186352/opportunity-radar/git/trees/<SHA>?recursive=1 。在同一 ref=<SHA> 下读取 data/batches/ 的全部 JSON，忽略 .gitkeep；树截断时改用 GitHub Contents 目录枚举。逐条对照所有历史 URL、same_as、标题和可用的 source_item_id。文件漏读、列表截断未恢复或没取得 SHA，只能报告历史读取不完整；需要历史比对而无法完成时，只提交空的 partial 批次，报告可待补录的公开线索。
3. 搜索失败用 failed、部分成功用 partial、完成且无合格机会用 complete 加空 items。说明是工具未提供、访问失败、历史不全、确实无符合条件的结果或其他原因。查重时合并同一有偿需求的多个链接或同一订单内的多个角色。仅当原始公开列表含稳定项目编号且确实代表不同机会，使用可选 source_item_id，后续重查保留该编号；已有无编号档案继续沿用原标识。跨站同一需求只有核实一致才填 same_as。写入前检查只含公开事实，排除个人资料、联系方式、私人投递及收款记录；UTC 核验时刻与北京时间批次日期应匹配。GitHub 写入失败时在简报附公开 JSON 供补录，保留真实错误信息，不声称已入库。
4. 日搜可顺带复核最多 3 条临近截止或待确认档案，复核优先读原公告。只有实际核实到有实质意义的公开变化，才追加同一机会的完整快照；原页访问失败不是关闭证据。招商/招募主体、在招状态、付款或资格存疑可标 `uncertain`，但至少应有可核对的独立原公告或可靠的原公告快照。日搜补录另建批次，并保留已发布的原日搜。投稿和个人进度只留本机浏览器，不进入任何公共文件。
5. 简报分开写搜索状态、历史读取来源及完整性、GitHub 提交 SHA、Pages 发布状态。线上 JSON 有对应批次，或 GitHub Actions 已成功完成 Verify public snapshot 且其核验的 Git 修订树中确有该批次时，报告已发布。用 GitHub 查提交的 push workflow runs、作业和日志。队列中、只观察到提交成功、工具读不到 Pages 且云端核验尚不可查，均报告“已提交，发布待验证”；有明确失败结论时附 Actions 链接。被合并的部署可用更新的成功核验和包含该批次的快照确认，不重复提交。
