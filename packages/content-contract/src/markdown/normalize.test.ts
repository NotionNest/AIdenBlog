import { describe, expect, it } from "vitest";

import { ContentContractError } from "../errors";
import { normalizeProjectMarkdown, validateProjectMarkdown } from "./normalize";

const supportedDocument = `# 一级标题

## 二级标题

### 三级标题

#### 四级标题

正文包含 **粗体**、*斜体*、~~删除线~~、\`行内代码\` 与 [安全链接](https://example.com)。

- 无序列表
- [x] 已完成
- [ ] 未完成

1. 有序列表
2. 第二项

> 引用

:::callout{icon="💡"}
提示内容。
:::

\`\`\`ts
const answer = 42;
\`\`\`

![图片说明](/images/posts/example/cover.webp)

| 名称 | 值 |
| --- | --- |
| A | 1 |

行内公式 $E = mc^2$。

$$
a^2 + b^2 = c^2
$$

---
`;

describe("项目 Markdown 契约", () => {
  it("接受并确定性规范化全部已登记节点", () => {
    expect(validateProjectMarkdown(supportedDocument, { slug: "example" })).toEqual([]);

    const once = normalizeProjectMarkdown(supportedDocument, { slug: "example" });
    const twice = normalizeProjectMarkdown(once, { slug: "example" });

    expect(twice).toBe(once);
    expect(once.endsWith("\n")).toBe(true);
    expect(once).toContain(':::callout{icon="💡"}');
    expect(once).toContain("| 名称 | 值 |");
  });

  it.each([
    ["五级标题", "##### 不支持"],
    ["六级标题", "###### 不支持"],
    ["无语言代码块", "```\nconst value = true;\n```"],
    ["带 meta 的代码块", '```ts title="示例"\nconst value = true;\n```'],
    ["危险 javascript 链接", "[点击](javascript:alert(1))"],
    ["危险 data 链接", "[点击](data:text/html;base64,WA==)"],
    ["HTML 实体伪装危险链接", "[点击](javascript&colon;alert(1))"],
    ["协议相对链接", "[点击](//evil.example/path)"],
    ["非根相对站内链接", "[相对资源](./related)"],
    ["父目录站内链接", "[相对资源](../related)"],
    ["转义自动链接", "\\<https://example.com\\>"],
    ["转义冒号的自动链接", "\\<https\\://example.com>"],
    ["转义冒号的邮件自动链接", "\\<mailto\\:aiden@example.com\\>"],
    ["canonical 绝对链接", "[站内](https://codespud.net/articles/example/)"],
    ["国内镜像绝对链接", "[站内](https://potatodev.me/articles/example/)"],
    ["带 title 的链接", '[链接](https://example.com "标题")'],
    ["带 title 的图片", '![说明](/images/posts/example/cover.webp "标题")'],
    ["缺少首段的列表项", "-\n  - 嵌套项"],
    ["列表内第二个文本段落", "- Parent\n\n  Child paragraph"],
    ["列表内代码块", "- Parent\n\n  ```ts\n  const value = true;\n  ```"],
    ["列表内公式块", "- Parent\n\n  $$\n  x = 1\n  $$"],
    ["列表内引用", "- Parent\n\n  > Child quote"],
    [
      "表格单元格内图片",
      "| 名称 | 值 |\n| --- | --- |\n| 图片 | ![说明](/images/posts/example/cover.webp) |",
    ],
    ["带对齐语义的表格", "| 名称 | 值 |\n| --- | ---: |\n| A | 1 |"],
    ["原始 HTML", "<section>不允许</section>"],
    ["MDX import", 'import Card from "./Card.astro"\n\n正文'],
    ["MDX export", "export const answer = 42\n\n正文"],
    ["MDX JSX", "<Card>正文</Card>"],
    ["MDX 表达式", "答案是 {40 + 2}"],
    ["未知 directive", ":::warning\n未知\n:::"],
    ["Callout 未登记属性", ':::callout{color="blue"}\n提示\n:::'],
    ["列表内未登记的 Callout 组合", "- 项目\n\n  :::callout\n  提示\n  :::"],
  ])("拒绝%s", (_name, markdown) => {
    expect(() => normalizeProjectMarkdown(markdown)).toThrow(ContentContractError);
  });

  it("错误包含稳定错误码、节点类型和源位置", () => {
    try {
      normalizeProjectMarkdown("# 标题\n\n##### 不支持");
      throw new Error("预期内容校验失败");
    } catch (error) {
      expect(error).toBeInstanceOf(ContentContractError);
      const contractError = error as ContentContractError;
      expect(contractError.code).toBe("MARKDOWN_VALIDATION_FAILED");
      expect(contractError.diagnostics).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "UNSUPPORTED_HEADING_DEPTH",
            column: 1,
            line: 3,
            source: "heading",
          }),
        ]),
      );
    }
  });

  it("图片必须位于当前文章的本地目录", () => {
    expect(() =>
      normalizeProjectMarkdown("![说明](/images/posts/other/cover.webp)", {
        slug: "example",
      }),
    ).toThrow(ContentContractError);
  });

  it.each([
    "[站内](/articles/example)",
    "[邮件](mailto:aiden.msghub@gmail.com)",
    "[锚点](#section)",
  ])("接受安全链接：%s", (markdown) => {
    expect(validateProjectMarkdown(markdown)).toEqual([]);
  });
});
