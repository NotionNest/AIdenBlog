# Fixtures

## 内容契约

`content-contract/` 已包含五组成对的 Notion Enhanced Markdown 与项目 Markdown
Fixture：

- `headings-inline`：一至四级标题、行内格式、链接和行内公式；
- `lists-tasks`：有序/无序列表、待办和使用 Tab 的嵌套 List；
- `quote-callout`：Callout、Tab 缩进、hard break 与 `<empty-block/>`；
- `code-math`：带语言代码块、块级公式和分割线；
- `image-table-divider`：方括号 Caption、永久媒体 URL、本地媒体路径、严格 Tab
  层级的 Notion XML Table 与无对齐语义的 GFM Table。

每组 Fixture 同时验证 Notion → Git → Notion 与 Git → Notion → Git。断言比较
规范化后的项目 Markdown 语义，不以平台生成的无意义空白作为差异。
Fixture 之外的失败测试固定了 List/Quote child 矩阵、Table 单行富文本子集、
链接/图片 title、代码 meta、转义字符、未知标签和临时媒体 URL 等拒绝边界。

未来的重定向和发布制品 Fixture 在对应阶段按权威文档补齐，不得复用内容 Fixture
掩盖各自的协议边界。
