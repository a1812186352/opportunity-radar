# 雷达数据协议 v1

## 自动收件

ChatGPT 仅提交 [收件文件](AGENTS.md)，使用正式协议的 outcome、channels、note、items。下列历史读取要求由程序执行。first 与 daily 分别记载首条和日报增量，统计当日新增需汇总两批。

## 公共写入单位

每个生产者每轮新建一份 UTF-8 JSON。路径为 `data/batches/YYYY-MM-DD--producer--run_id.json`，日期使用 Asia/Shanghai。生产者为 `chatgpt`、`dot`、`codex`。运行标识使用 1–40 位小写字母、数字或连字符且首字符为字母数字。同一轮重试沿用原路径。当同一天人工补核验时，另取新运行标识。发现或状态变化需要追加一条完整机会快照。

示意数据，仅用于理解格式。

```json
{
  "schema_version": 1,
  "date": "2026-12-11",
  "producer": "chatgpt",
  "run_id": "daily",
  "outcome": "complete",
  "channels": ["example.org"],
  "note": "",
  "items": [
    {
      "url": "https://example.org/jobs/123",
      "same_as": null,
      "title": "产品原型可用性测试",
      "summary": "记录测试过程并反馈界面体验。",
      "pool": "cash",
      "category": "testing",
      "region": "中国大陆 · 线上",
      "pay": { "type": "fixed", "terms": "人民币 150 元" },
      "deadline": "2026-12-20",
      "status": "open",
      "checked_at": "2026-12-11T01:00:00Z",
      "evidence": "公开招募页列明报酬、截止日期和交付要求。"
    }
  ]
}
```

| 字段 | 规则 |
| --- | --- |
| `schema_version` | 数字 1。对象只接受所列字段 |
| `outcome` | `complete` 成功检索，可零结果。 `partial` 部分检索或部分渠道失败。 `failed` 检索失败，`items` 必须为空 |
| `channels` | 实际查阅或尝试查阅的公开域名，无协议与路径，最多 60 个且互不重复 |
| `note` | 240 字符内，说明本轮范围或故障，部分完成和失败时必填 |
| `items` | 每批最多 50 条，每条使用完整快照。单文件上限 120,000 字节 |
| `url`、`same_as` | 原始公告的公开 HTTPS 链接。默认 `same_as: null`，仅在人工或 Agent 核实确为同一个机会时填此前已入库的原始链接 |
| `source_item_id` | 可选。公开共用列表页里的稳定项目编号，使用 1–80 位小写字母、数字、连字符或下划线，以字母数字开头。每次核验沿用相同编号。有独立公告链接时优先用独立链接。已按 URL 建档的机会沿用原标识 |
| `pool` | `cash` 有偿委托与约稿，`prize` 奖金，`asset` 资助、授权与可验证的长期变现机会 |
| `category` | `writing`、`testing`、`research`、`software`、`games`、`data`、`creative`、`local`、`other` |
| `pay` | `fixed` 约定报酬、`editorial` 录用稿费、`prize` 竞争奖金、`grant` 资助、`sales` 潜在销售收入。条款 100 字符内，明示币种及付款条件。未知时填 `null` |
| `deadline` | 截止时点换算为北京时间日历日 `YYYY-MM-DD`，未知填 `null`。具体时刻可写在摘要 |
| `status` | `open` 发布者公告支持当前可参与且报酬有依据，`uncertain` 关键条款存疑，`closed` 有公开依据表明机会关闭 |
| `checked_at` | 实际核验 UTC 时刻，格式 `YYYY-MM-DDTHH:mm:ssZ`，对应北京时间日期须等于批次日期 |
| `title`、`summary`、`region`、`evidence` | 分别最多 100、400、60、300 字符，填写公开事实。证据描述写明原公告支持哪些结论 |

## 聚合、去重和历史

- 将同一原始链接的跟踪参数与片段去掉，查询参数排序后计算身份。精确匹配后的多个观察叠加成核验历史。链接更换或跨站转载在明确同一条活动时通过 `same_as` 连接。模糊相似的标题保留待人工核对。
- 共用列表页按规范化 URL 和 `source_item_id` 共同识别。带编号的 `same_as` 指向保留了同一公开编号的早期观察。同一批次只允许同一机会出现一次。
- 按 `checked_at` 排序，批次文件名作为并列时的确定顺序。最近快照驱动卡片状态，首次快照生成机会 ID。历史回填改变首条记录时，若提前引入不同来源链接，需核对已有 ID 和别名。
- 已关闭、超过截止日期或编辑归档的机会可在“已归档”内搜索，不出现在默认机会列表或待复核。历史保留每次核验当时的结论。
- 编辑归档由网站维护者更新 `data/editorial-archive.json`，独立于每日公开核验批次；删除单条编辑归档配置可恢复其原展示条件。每项以已入库原公告 `url`、`source_item_id`（无公开编号用 `null`）和允许的 `reason`（`eligibility`、`advance_purchase`、`synchronous_coordination`）关联。构建保留原始 `status`，只在该机会的公开卡片数据附加 `editorial_archive`。禁止把个人投稿和其他个人进度写入配置。日搜不要修改该文件。
- 搜索日志按北京时间和月份查看，来源表按域名累计搜索批次、最近搜索日期和当前机会关联数。
- `dist/data.json` 是公开读接口。根字段包含 `schema_version`、`revision`、`opportunities`、`archives`、`sources`。正式部署的 `revision` 对应 Git commit SHA。
- `dist/history.json` 是查重索引，包含修订号、批次文件名和每条机会的全部历史标题、规范化链接与公开项目编号。它与原始批次属于同一构建快照。Pages 无法读取或版本落后时，从同一个 GitHub 提交读取全部原始批次。

## 发布前校验

每轮先复查来源真实性、参与范围、最后有效时间和报酬条件。仅将主办方公开可证实的事实写入批次。排除直接联系方式、个人身份资料、账号或支付信息、投递和沟通记录、私密链接与签名参数。URL 引用原网页，由读者自行通过公告找到官方报名方式。CI 会挡住多余字段、常见联系方式、可疑 URL 参数以及协议错误。主动检查自由文本和 URL，正则只能覆盖一部分隐私信息。

## 日搜状态判定顺序

1. 整体检索失败时记录 `failed`，items 为空，即使历史也不可读仍优先记录搜索失败。
2. 部分渠道失败、检索不完整或无法完成必要查重时记录 `partial`。历史不完整时 items 为空，线索仅留简报。
3. 完整检索和查重后记录 `complete`，无合格结果允许空 items。已存在的当日批次保持原样，本轮状态独立报告。
4. 无法定位真实需求、只有平台入口或缺乏原公告证据时不入库。具体公开需求可证实，但发布方、名额、资格或付款条件存疑时标 `uncertain`，在 evidence 中写明缺口。核实同一需求后才合并多角色或跨站链接。赛事按主办方细则记录现金，不将权益、会员或额度计入现金。
5. 到期由网站归档。仅有明确取消或结束公告时标 `closed`，超时、403、暂不可读和单次检索未命中均不作为关闭证据。
