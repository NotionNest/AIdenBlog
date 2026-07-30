import { describe, expect, it } from "vitest";

import { articleSchema } from "./article-schema";
import { hashArticleDocument } from "./content-hash";

const article = articleSchema.parse({
  aliases: ["old-title"],
  createdAt: "2026-06-15T06:29:22.086Z",
  description: "一份算法速查表。",
  language: "zh-CN",
  notionId: "38065749-83de-8043-a9c7-c5592404b0f1",
  publishedAt: "2026-06-15T06:29:32.044Z",
  slug: "example",
  status: "published",
  syncMode: "notion",
  tags: ["算法", "JavaScript"],
  title: "示例",
  updatedAt: "2026-06-15T06:32:05.407Z",
});

describe("稳定内容 Hash", () => {
  it("返回带算法前缀的 SHA-256", async () => {
    await expect(hashArticleDocument({ article, body: "# 标题\n" })).resolves.toMatch(
      /^sha256:[a-f0-9]{64}$/u,
    );
  });

  it("排除系统身份和运行字段", async () => {
    const base = await hashArticleDocument({ article, body: "# 标题\n" });
    const changed = await hashArticleDocument({
      article: {
        ...article,
        createdAt: "2026-01-01T00:00:00.000Z",
        notionId: "2bd65749-83de-804b-b96e-dc44716d696d",
        syncMode: "bidirectional",
        updatedAt: "2026-07-01T00:00:00.000Z",
      },
      body: "# 标题\n",
      gitPath: "apps/site/src/content/blog/another.md",
    });

    expect(changed).toBe(base);
  });

  it("正文格式、换行和标签输入顺序规范化后等价", async () => {
    const left = await hashArticleDocument({
      article,
      body: "# 标题\r\n\r\n正文\r\n",
    });
    const right = await hashArticleDocument({
      article: articleSchema.parse({
        ...article,
        tags: [...article.tags].reverse(),
      }),
      body: "# 标题\n\n正文\n\n",
    });

    expect(right).toBe(left);
  });

  it.each(["title", "slug", "description", "publishedAt", "status", "cover", "aliases"])(
    "字段 %s 改变时 Hash 改变",
    async (field) => {
      const values = {
        aliases: ["another-old-title"],
        cover: "/images/posts/example/cover.webp",
        description: "另一份摘要。",
        publishedAt: "2026-06-16T06:29:32.044Z",
        slug: "another-example",
        status: "archived",
        title: "另一个示例",
      } as const;
      const changedArticle = articleSchema.parse({
        ...article,
        [field]: values[field as keyof typeof values],
        ...(field === "slug" ? { aliases: [], cover: undefined } : {}),
      });

      await expect(
        hashArticleDocument({ article: changedArticle, body: "# 标题\n" }),
      ).resolves.not.toBe(await hashArticleDocument({ article, body: "# 标题\n" }));
    },
  );
});
