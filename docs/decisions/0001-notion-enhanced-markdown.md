# ADR-0001：Notion Enhanced Markdown 为正文同步主通道

- Status: Accepted
- Date: 2026-07-29

## Context

旧设计需要递归读取 Block 树、维护 Markdown AST 节点与 Block ID 的长期映射，并执行块级差异更新。Notion API `2026-03-11` 已提供创建、读取和更新页面正文的 Enhanced Markdown API。

## Decision

- 正文使用 `GET /v1/pages/{page_id}/markdown`、`PATCH /v1/pages/{page_id}/markdown` 和 `POST /v1/pages` 的 Markdown 能力。
- Git 单端变化且 Notion 仍等于共同基线时，使用 `replace_content`。
- 写入前二次读取并校验 Hash；`allow_deleting_content` 固定为 `false`。
- 写入使用异步任务并轮询，完成后回读验证。
- 不维护长期 AST node → Block ID 映射。
- Block API 只供显式登记且有双向测试的特殊 Block 适配器使用。
- `truncated`、权限不足、未知或未登记 Block 阻断同步。

## Consequences

同步器复杂度和 Block 身份漂移显著降低。Notion Block ID、Block 深层链接和 Block 级评论不保证在 Git → Notion 全文更新后保持稳定；Git 历史、R2 基线和 operation 账本承担审计和恢复。

## References

- [Notion Working with Markdown Content](https://developers.notion.com/guides/data-apis/working-with-markdown-content)
- [Update Page Markdown](https://developers.notion.com/reference/update-page-markdown)
