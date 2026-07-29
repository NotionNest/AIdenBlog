# Architecture Decision Records

ADR 记录已经接受、会影响多个组件或不容易撤销的架构决定。基础文档描述当前有效规则；ADR 解释为什么选择该规则以及放弃了什么。

| ADR                                           | 状态     | 决策                                        |
| --------------------------------------------- | -------- | ------------------------------------------- |
| [0001](0001-notion-enhanced-markdown.md)      | Accepted | Notion Enhanced Markdown 为正文同步主通道   |
| [0002](0002-sync-state-d1-r2.md)              | Accepted | D1 权威账本与 R2 不可变快照                 |
| [0003](0003-dual-region-immutable-release.md) | Accepted | 单次构建、不可变归档、双区域配对发布        |
| [0004](0004-web-engineering-stack.md)         | Accepted | Astro 7、Node 24、pnpm 11 与 Tailwind CSS 4 |

ADR 被替代时不得删除原文件；新增 ADR 并把旧状态改为 `Superseded by ADR-xxxx`。
