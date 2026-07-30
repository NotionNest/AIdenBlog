import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { ContentContractError } from "./errors";
import { normalizeProjectMarkdown } from "./markdown/normalize";
import { fromNotionMarkdown, toNotionMarkdown, type MediaMapping } from "./notion-markdown";

const fixtureNames = [
  "headings-inline",
  "lists-tasks",
  "quote-callout",
  "code-math",
  "image-table-divider",
] as const;

const fixtureDirectory = fileURLToPath(
  new URL("../../../tests/fixtures/content-contract/", import.meta.url),
);

const fixture = (name: (typeof fixtureNames)[number], kind: "notion" | "project"): string =>
  readFileSync(`${fixtureDirectory}/${name}.${kind}.md`, "utf8");

const media: MediaMapping = {
  fromNotionUrl(url) {
    return url === "https://assets.codespud.net/posts/example/cover.webp"
      ? "/images/posts/example/cover.webp"
      : undefined;
  },
  toNotionUrl(path) {
    return path === "/images/posts/example/cover.webp"
      ? "https://assets.codespud.net/posts/example/cover.webp"
      : undefined;
  },
};

describe("Notion Enhanced Markdown 双向转换", () => {
  it.each(fixtureNames)("Notion → Git → Notion 保持 %s 的规范化语义", (name) => {
    const expectedProject = normalizeProjectMarkdown(fixture(name, "project"), {
      slug: "example",
    });
    const project = fromNotionMarkdown(fixture(name, "notion"), {
      media,
      slug: "example",
    });
    const notionAgain = toNotionMarkdown(project, { media, slug: "example" });

    expect(project).toBe(expectedProject);
    expect(
      fromNotionMarkdown(notionAgain, {
        media,
        slug: "example",
      }),
    ).toBe(expectedProject);
  });

  it.each(fixtureNames)("Git → Notion → Git 保持 %s 的规范化语义", (name) => {
    const project = normalizeProjectMarkdown(fixture(name, "project"), {
      slug: "example",
    });
    const notion = toNotionMarkdown(project, { media, slug: "example" });

    expect(fromNotionMarkdown(notion, { media, slug: "example" })).toBe(project);
  });

  it("Notion 子列表使用 Tab 表达 Block 层级", () => {
    const notion = toNotionMarkdown(fixture("lists-tasks", "project"), {
      media,
      slug: "example",
    });

    expect(notion).toContain("\t- 嵌套项");
    expect(notion).not.toContain("  - 嵌套项");
  });

  it("确定性移除 Notion empty-block", () => {
    expect(fromNotionMarkdown("第一段\n\n<empty-block/>\n\n第二段", { media })).toBe(
      "第一段\n\n第二段\n",
    );
  });

  it("保留安全的 Markdown 自动链接", () => {
    expect(fromNotionMarkdown("<https://example.com>", { media })).toBe(
      "[https://example.com](https://example.com)\n",
    );
  });

  it("任何预处理都不得改写 fenced code 或 inline code", () => {
    const codeExample = `\`\`\`html
<empty-block/>
<br>
![示例](https://temporary.example.com/image.png)
<table header-row="true">
\`\`\`

<empty-block/>

行内示例 \`<br> ![示例](https://temporary.example.com/image.png)\`。
`;
    const project = fromNotionMarkdown(codeExample, { media });

    expect(project).toContain("<empty-block/>");
    expect(project).toContain("<br>");
    expect(project).toContain("https://temporary.example.com/image.png");
    expect(project.match(/<empty-block\/>/gu)).toHaveLength(1);
    expect(toNotionMarkdown(project, { media })).toBe(project);
  });

  it("Git 代码块中的反斜杠换行不得转换为 Notion br", () => {
    const project = `\`\`\`text
第一行\\
第二行
\`\`\`
`;

    expect(toNotionMarkdown(project, { media })).toContain("第一行\\\n第二行");
    expect(toNotionMarkdown(project, { media })).not.toContain("第一行<br>");
  });

  it("Callout 缩进转换不得破坏其中的代码", () => {
    const notion = `<callout icon="💡">
\t\`\`\`html
\t<br>
\t<empty-block/>
\t\`\`\`
</callout>
`;
    const project = fromNotionMarkdown(notion, { media });

    expect(project).toContain("```html\n<br>\n<empty-block/>\n```");
    expect(fromNotionMarkdown(toNotionMarkdown(project, { media }), { media })).toBe(project);
  });

  it("表格单元格中的竖线和行内代码保持双向可逆", () => {
    const project = `| 类型 | 示例 |
| --- | --- |
| 文本 | x \\| y |
| 代码 | \`<T> \\| U\` |
`;
    const normalized = normalizeProjectMarkdown(project);

    expect(fromNotionMarkdown(toNotionMarkdown(project, { media }), { media })).toBe(normalized);
  });

  it("单个多行引用使用 br 保持同一个 Notion Quote Block", () => {
    const project = "> 第一行\\\n> 第二行\n";
    const notion = toNotionMarkdown(project, { media });

    expect(notion).toBe("> 第一行<br>第二行\n");
    expect(fromNotionMarkdown(notion, { media })).toBe(normalizeProjectMarkdown(project));
  });

  it("引用中的 soft break 规范化为空格而不是多个 Notion Quote Block", () => {
    const project = "> 第一行\n> 第二行\n";
    const normalized = normalizeProjectMarkdown(project);
    const notion = toNotionMarkdown(project, { media });

    expect(normalized).toBe("> 第一行 第二行\n");
    expect(notion).toBe("> 第一行 第二行\n");
    expect(fromNotionMarkdown(notion, { media })).toBe(normalized);
  });

  it("Notion 连续 quote 行必须保留为两个独立 Block", () => {
    expect(fromNotionMarkdown("> 第一条\n> 第二条\n", { media })).toBe("> 第一条\n\n> 第二条\n");
  });

  it("保留 Notion 反斜杠转义的尖括号文本", () => {
    expect(fromNotionMarkdown("类型 \\<T\\>\n", { media })).toBe("类型 \\<T>\n");
  });

  it.each([
    "\\<https://example.com\\>\n",
    "\\<https\\://example.com>\n",
    "\\<mailto:aiden@example.com\\>\n",
    "\\<mailto\\:aiden@example.com>\n",
  ])("明确拒绝无法跨 Astro 与 Notion 可逆渲染的转义自动链接：%s", (markdown) => {
    expect(() => fromNotionMarkdown(markdown, { media })).toThrow(ContentContractError);
  });

  it.each([
    "> Parent\n\tChild\n",
    "- Parent\n\tChild\n",
    "Parent\n\t- Child\n",
    "Parent\n\t> Child\n",
    "- Parent\n\t<callout>\n\t\tChild\n\t</callout>\n",
    '> Parent\n\t<table header-row="true">\n\t\t<tr>\n\t\t\t<td>A</td>\n\t\t</tr>\n\t</table>\n',
    '- Parent\n\t<table header-row="true">\n\t\t<tr>\n\t\t\t<td>A</td>\n\t\t</tr>\n\t</table>\n',
    "- Parent\n  - Child\n",
    "  > Child\n",
  ])("拒绝未登记的 Notion 文本子 Block：%s", (notionMarkdown) => {
    expect(() => fromNotionMarkdown(notionMarkdown, { media })).toThrow(ContentContractError);
  });

  it.each([
    '<table header-row="true">\n\t<tr>\n\t\t<td> leading</td>\n\t</tr>\n</table>',
    '<table header-row="true">\n\t<tr>\n\t\t<td>A<br>B</td>\n\t</tr>\n</table>',
    '<table header-row="true">\n  <tr>\n    <td>A</td>\n  </tr>\n</table>',
  ])("拒绝不可逆的 Notion 表格单元格或缩进：%s", (notionMarkdown) => {
    expect(() => fromNotionMarkdown(notionMarkdown, { media })).toThrow(ContentContractError);
  });

  it.each(["A\\|B", "\\*literal\\*", "\\[literal\\]", "\\<T\\>"])(
    "表格单元格转义保持语义：%s",
    (cell) => {
      const notion = `<table header-row="true">
\t<tr>
\t\t<td>值</td>
\t</tr>
\t<tr>
\t\t<td>${cell}</td>
\t</tr>
</table>
`;
      const project = fromNotionMarkdown(notion, { media });

      expect(fromNotionMarkdown(toNotionMarkdown(project, { media }), { media })).toBe(project);
    },
  );

  it("只允许 List Item 下使用 Tab 表达嵌套 List", () => {
    const notion = "- Parent\n\t- Child\n\t\t- Grandchild\n";
    const project = fromNotionMarkdown(notion, { media });

    expect(fromNotionMarkdown(toNotionMarkdown(project, { media }), { media })).toBe(project);
  });

  it.each([
    ["未知标签", "<table_of_contents/>"],
    ["未知块", '<unknown url="https://www.notion.so/block"/>'],
    ["Callout 颜色", '<callout icon="💡" color="blue">\n\t内容\n</callout>'],
    ["未映射临时媒体", "![图片](https://prod-files-secure.s3.amazonaws.com/temp.png)"],
    [
      "表格中的未登记行",
      '<table header-row="true">\n\t<tr>\n\t\t<td>名称</td>\n\t</tr>\n\t<caption>被丢弃</caption>\n</table>',
    ],
    [
      "表格中的未登记单元格",
      '<table header-row="true">\n\t<tr>\n\t\t<td>名称</td>\n\t\t<th>被丢弃</th>\n\t</tr>\n</table>',
    ],
  ])("拒绝%s", (_name, notionMarkdown) => {
    expect(() => fromNotionMarkdown(notionMarkdown, { media, slug: "example" })).toThrow(
      ContentContractError,
    );
  });

  it("Git 图片没有永久 Notion URL 映射时失败", () => {
    expect(() =>
      toNotionMarkdown("![图片](/images/posts/example/missing.webp)", {
        media,
        slug: "example",
      }),
    ).toThrow(ContentContractError);
  });

  it("两个方向都拒绝非 HTTPS 媒体 URL", () => {
    const insecureMedia: MediaMapping = {
      fromNotionUrl: () => "/images/posts/example/cover.webp",
      toNotionUrl: () => "http://assets.example.com/cover.webp",
    };

    expect(() =>
      fromNotionMarkdown("![图片](http://assets.example.com/cover.webp)", {
        media: insecureMedia,
        slug: "example",
      }),
    ).toThrow(ContentContractError);
    expect(() =>
      toNotionMarkdown("![图片](/images/posts/example/cover.webp)", {
        media: insecureMedia,
        slug: "example",
      }),
    ).toThrow(ContentContractError);
  });
});
