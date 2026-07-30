import { describe, expect, it } from "vitest";

import { articleSchema } from "./article-schema";

const synchronizedDraft = {
  aliases: [],
  createdAt: "2025-12-02T10:13:05.610+08:00",
  description: "",
  language: "zh-CN",
  notionId: "2bd65749-83de-804b-b96e-dc44716d696d",
  slug: "browser-extension-development",
  status: "drafting",
  syncMode: "notion",
  tags: [],
  title: " 浏览器插件开发 ",
  updatedAt: "2025-12-02T10:15:02.205+08:00",
};

const parseIssues = (value: unknown): readonly string[] => {
  const result = articleSchema.safeParse(value);
  expect(result.success).toBe(false);
  return result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`);
};

const withoutSlugAndLanguage = (): Record<string, unknown> => {
  const article: Record<string, unknown> = { ...synchronizedDraft };
  delete article.slug;
  delete article.language;
  return article;
};

describe("articleSchema", () => {
  it("规范化同步中的中文草稿", () => {
    expect(articleSchema.parse(synchronizedDraft)).toEqual({
      ...synchronizedDraft,
      createdAt: "2025-12-02T02:13:05.610Z",
      title: "浏览器插件开发",
      updatedAt: "2025-12-02T02:15:02.205Z",
    });
  });

  it("规范化 YAML Date 为 UTC RFC3339", () => {
    const parsed = articleSchema.parse({
      ...synchronizedDraft,
      createdAt: new Date("2025-12-02T02:13:05.610Z"),
      updatedAt: new Date("2025-12-02T02:15:02.205Z"),
    });

    expect(parsed.createdAt).toBe("2025-12-02T02:13:05.610Z");
    expect(parsed.updatedAt).toBe("2025-12-02T02:15:02.205Z");
  });

  it("拒绝没有时区的时间", () => {
    const issues = parseIssues({
      ...synchronizedDraft,
      createdAt: "2025-12-02T02:13:05",
    });

    expect(issues.some((issue) => issue.startsWith("createdAt:"))).toBe(true);
  });

  it("按 Unicode code point 计算标题上限", () => {
    expect(
      articleSchema.safeParse({
        ...synchronizedDraft,
        title: "😀".repeat(120),
      }).success,
    ).toBe(true);

    const issues = parseIssues({
      ...synchronizedDraft,
      title: "😀".repeat(121),
    });
    expect(issues.some((issue) => issue.startsWith("title:"))).toBe(true);
  });

  it("首批内容拒绝非中文语言", () => {
    const issues = parseIssues({
      ...synchronizedDraft,
      language: "en",
    });

    expect(issues.some((issue) => issue.startsWith("language:"))).toBe(true);
  });

  it("允许 Notion-only idea 缺少 slug 和 language", () => {
    expect(
      articleSchema.safeParse({
        ...withoutSlugAndLanguage(),
        status: "idea",
      }).success,
    ).toBe(true);
  });

  it.each(["drafting", "review", "published", "archived"] as const)(
    "%s 状态要求 slug 和 language",
    (status) => {
      const issues = parseIssues({ ...withoutSlugAndLanguage(), status });

      expect(issues.some((issue) => issue.startsWith("slug:"))).toBe(true);
      expect(issues.some((issue) => issue.startsWith("language:"))).toBe(true);
    },
  );

  it.each(["review", "published"] as const)("%s 状态要求非空 description", (status) => {
    const issues = parseIssues({
      ...synchronizedDraft,
      description: "   ",
      status,
    });

    expect(issues.some((issue) => issue.startsWith("description:"))).toBe(true);
  });

  it("published 状态要求 publishedAt", () => {
    const issues = parseIssues({
      ...synchronizedDraft,
      description: "已经完成的文章。",
      status: "published",
    });

    expect(issues.some((issue) => issue.startsWith("publishedAt:"))).toBe(true);
  });

  it("拒绝非法 slug、重复 alias 和当前 slug alias", () => {
    const invalidSlugIssues = parseIssues({
      ...synchronizedDraft,
      slug: "Browser Extension",
    });
    expect(invalidSlugIssues.some((issue) => issue.startsWith("slug:"))).toBe(true);

    const aliasIssues = parseIssues({
      ...synchronizedDraft,
      aliases: ["old-slug", "old-slug", synchronizedDraft.slug],
    });
    expect(aliasIssues.some((issue) => issue.startsWith("aliases:"))).toBe(true);
  });

  it("在 trim 和 NFC 后检测重复标签", () => {
    const issues = parseIssues({
      ...synchronizedDraft,
      tags: [" Café ", "Cafe\u0301"],
    });

    expect(issues.some((issue) => issue.startsWith("tags:"))).toBe(true);
  });

  it("拒绝超过 20 个标签", () => {
    const issues = parseIssues({
      ...synchronizedDraft,
      tags: Array.from({ length: 21 }, (_, index) => `标签-${index}`),
    });

    expect(issues.some((issue) => issue.startsWith("tags:"))).toBe(true);
  });

  it("拒绝与 slug 不一致、路径穿越或非图片扩展名的 cover", () => {
    for (const cover of [
      "/images/posts/another/cover.webp",
      "/images/posts/browser-extension-development/../cover.webp",
      "/images/posts/browser-extension-development/cover.exe",
    ]) {
      const issues = parseIssues({
        ...synchronizedDraft,
        cover,
      });
      expect(issues.some((issue) => issue.startsWith("cover:"))).toBe(true);
    }
  });

  it("接受 slug 目录中的安全图片 cover", () => {
    expect(
      articleSchema.safeParse({
        ...synchronizedDraft,
        cover: "/images/posts/browser-extension-development/cover.webp",
      }).success,
    ).toBe(true);
  });

  it("拒绝未知字段和非法 Notion ID", () => {
    const unknownIssues = parseIssues({
      ...synchronizedDraft,
      extra: true,
    });
    expect(unknownIssues.some((issue) => issue.startsWith(":"))).toBe(true);

    const notionIssues = parseIssues({
      ...synchronizedDraft,
      notionId: "not-a-uuid",
    });
    expect(notionIssues.some((issue) => issue.startsWith("notionId:"))).toBe(true);
  });
});
