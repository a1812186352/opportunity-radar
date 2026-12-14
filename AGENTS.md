# Opportunity Radar

维护公开机会数据、网站和自动化管线。按当前工作选读资料。

- 数据写入、历史读取和 Agent 分工见 [入库流程](docs/AGENTS.md)。
- 字段、去重、隐私和状态见 [数据协议](docs/DATA_PROTOCOL.md)。
- 部署与线上核验见 [验收记录](docs/VERIFICATION.md)。

保留历史批次。公开数据排除私人投递、联系方式、收款记录和其他个人信息。
修改网站、构建或数据行为后运行相关测试。本地代码变更提交前执行 `npm test` 和 `npm run build`。
按实际授权提交和发布，分别记录本地验证、GitHub 提交和线上发布状态。
