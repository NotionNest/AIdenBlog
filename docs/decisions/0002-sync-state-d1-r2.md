# ADR-0002：D1 权威账本与 R2 不可变快照

- Status: Accepted
- Date: 2026-07-29

## Context

三方同步需要共同基线、事件去重、页面串行、冲突附件和部分成功恢复。Git 文件、Actions Cache、KV 或 Worker 内存都不能同时满足原子条件更新、结构化查询和可靠审计。

## Decision

- D1 是同步与发布运行状态的唯一权威账本。
- R2 私有 Bucket 保存内容寻址的共同基线、冲突快照和发布归档。
- R2 公共媒体 Bucket 提供 Notion Enhanced Markdown 所需的永久 HTTPS 媒体交换 URL。
- 所有内容寻址对象使用 `If-None-Match: *` 等价条件写入；已存在键只校验，不覆盖。
- Git 保存文章、Bot PR 和可迁移历史，不复制 D1 运行状态。
- D1 条件更新和 `batch()` 实现 version、租约、幂等事件及终态提交。
- Queue 按至少一次投递处理，event ID 和 operation ID 去重。
- GitHub Actions 通过经 OIDC 验证的 Worker 协调 API 访问状态和对象能力。

## Consequences

系统增加 D1 和 R2 资源，但同步状态、冲突证据和恢复路径有唯一归属。外部系统之间仍不存在分布式事务，因此必须执行 operation 状态机和补偿，不声称 exactly-once。

## References

- [Cloudflare D1 Batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
- [Cloudflare Queues Delivery Guarantees](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
