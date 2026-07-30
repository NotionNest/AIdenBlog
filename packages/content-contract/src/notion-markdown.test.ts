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

  it("确定性移除 Notion empty-block", () => {
    expect(fromNotionMarkdown("第一段\n\n<empty-block/>\n\n第二段", { media })).toBe(
      "第一段\n\n第二段\n",
    );
  });

  it.each([
    ["未知标签", "<table_of_contents/>"],
    ["未知块", '<unknown url="https://www.notion.so/block"/>'],
    ["Callout 颜色", '<callout icon="💡" color="blue">\n\t内容\n</callout>'],
    ["未映射临时媒体", "![图片](https://prod-files-secure.s3.amazonaws.com/temp.png)"],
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
});
