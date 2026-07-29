import { describe, expect, it } from "vitest";

import { articleSchema } from "./article-schema";

const validDraft = {
  aliases: [],
  createdAt: "2025-12-02T02:13:05.610Z",
  description: "",
  language: "zh-CN",
  notionId: "2bd65749-83de-804b-b96e-dc44716d696d",
  slug: "browser-extension-development",
  status: "drafting",
  syncMode: "notion",
  tags: [],
  title: "浏览器插件开发",
  updatedAt: "2025-12-02T02:15:02.205Z",
};

describe("articleSchema", () => {
  it("accepts a synchronized Chinese draft", () => {
    expect(articleSchema.parse(validDraft)).toEqual(validDraft);
  });

  it("normalizes YAML Date values to UTC RFC 3339 strings", () => {
    const parsed = articleSchema.parse({
      ...validDraft,
      createdAt: new Date(validDraft.createdAt),
      updatedAt: new Date(validDraft.updatedAt),
    });

    expect(parsed.createdAt).toBe(validDraft.createdAt);
    expect(parsed.updatedAt).toBe(validDraft.updatedAt);
  });

  it("requires publishedAt and description for a published article", () => {
    const result = articleSchema.safeParse({
      ...validDraft,
      description: "",
      status: "published",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(
        expect.arrayContaining(["description", "publishedAt"]),
      );
    }
  });

  it("rejects duplicate aliases and an alias equal to the current slug", () => {
    const result = articleSchema.safeParse({
      ...validDraft,
      aliases: ["old-slug", "old-slug", validDraft.slug],
    });

    expect(result.success).toBe(false);
  });
});
