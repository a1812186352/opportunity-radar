# 变现机会雷达

[公开网站](https://a1812186352.github.io/opportunity-radar/) · [公开 JSON](https://a1812186352.github.io/opportunity-radar/data.json) · [历史查重索引](https://a1812186352.github.io/opportunity-radar/history.json) · [部署与巡检记录](https://github.com/a1812186352/opportunity-radar/actions)

搜索真实有偿需求，保留搜索过程、来源和逐次核验记录。网站支持中文关键词、机会池、类别、当前状态、截止日期排序、月份归档和基础统计。

## 本地运行

使用 Node.js 22 或以上版本。项目无需安装依赖。

```sh
npm test
npm run build
npm run preview
```

打开终端打印的地址。构建结果写到 `dist/`。部署只上传静态页面、样式、脚本和生成的公开 JSON。

## 更新流程

1. ChatGPT 定时任务、Dot 或 Codex 查阅已发布档案并搜索、核验新信息。
2. 每次运行写一个独立批次到 `data/batches/`。Git commit 保留作者、变更内容和时间。
3. `main` 收到提交后，GitHub Actions 运行测试并验证所有批次，再重建机会档案、搜索日志和来源表。连续提交时重新读取主分支最新快照。
4. Pages 发布前一次成功构建的版本，直至新构建部署完成。对照线上 `data.json` 的 `revision` 和 `archives[].file` 确认入库。
5. Actions 发布后从公网复核页面和数据文件，比较哈希。每天北京时间 11:30 有只读巡检，核对当日任务批次及线上快照。工作流也可用 `audit_only` 手动运行巡检。

[数据协议](docs/DATA_PROTOCOL.md) · [Agent 操作说明](docs/AGENTS.md) · [验收与运维](docs/VERIFICATION.md)

## 数据公开范围

公开仓库和网站使用公开公告链接、简要事实、报酬条款、核验结果和渠道域名。个人投递、收款资料、联系方式、账号凭据、草稿、候选人画像和私人评估放在独立的私人笔记库或私有仓库。公开仓库提交一旦成功，原始文件与 Git 历史可被读取。执行写入前检查内容，CI 校验作为第二道检查。
