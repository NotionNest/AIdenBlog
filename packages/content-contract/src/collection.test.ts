import { describe, expect, it } from "vitest";

import { articleSchema, type Article } from "./article-schema";
import { validateArticleCollection } from "./collection";

const createArticle = (overrides: Partial<Article> = {}): Article =>
  articleSchema.parse({
    aliases: [],
    createdAt: "2026-06-15T06:29:22.086Z",
    description: "",
    language: "zh-CN",
    notionId: "38065749-83de-8043-a9c7-c5592404b0f1",
    slug: "first",
    status: "drafting",
    syncMode: "notion",
    tags: [],
    title: "第一篇",
    updatedAt: "2026-06-15T06:32:05.407Z",
    ...overrides,
  });

describe("文章集合校验", () => {
  it("接受唯一且路径规范的文章集合", () => {
    expect(
      validateArticleCollection([
        {
          article: createArticle(),
          gitPath: "apps/site/src/content/blog/first.md",
        },
        {
          article: createArticle({
            notionId: "2bd65749-83de-804b-b96e-dc44716d696d",
            slug: "second",
            title: "第二篇",
          }),
          gitPath: "apps/site/src/content/blog/second.md",
        },
      ]),
    ).toEqual([]);
  });

  it("一次返回全部 Slug、Alias、Notion ID、Git Path 和路径冲突", () => {
    const diagnostics = validateArticleCollection([
      {
        article: createArticle({ aliases: ["legacy"] }),
        gitPath: "apps/site/src/content/blog/first.md",
      },
      {
        article: createArticle({
          aliases: ["first"],
          slug: "legacy",
          title: "第二篇",
        }),
        gitPath: "apps/site/src/content/blog/first.md",
      },
      {
        article: createArticle({
          notionId: "38065749-83DE-8043-A9C7-C5592404B0F1",
          slug: "third",
          title: "第三篇",
        }),
        gitPath: "../third.md",
      },
    ]);
    const codes = new Set(diagnostics.map(({ code }) => code));

    expect(codes).toEqual(
      new Set([
        "DUPLICATE_GIT_PATH",
        "DUPLICATE_NOTION_ID",
        "DUPLICATE_ROUTE_KEY",
        "GIT_PATH_MISMATCH",
        "UNSAFE_GIT_PATH",
      ]),
    );
    expect(diagnostics.every(({ path, source }) => path && source)).toBe(true);
  });
});
