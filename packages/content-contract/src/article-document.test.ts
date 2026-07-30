import { describe, expect, it } from "vitest";

import { ContentContractError } from "./errors";
import { parseArticleDocument, serializeArticleDocument } from "./article-document";

const source = `---
updatedAt: 2026-06-15T06:32:05.407Z
title: 时间和空间复杂度
tags:
  - 数据结构与算法
slug: time-and-space-complexity
description: 一份算法速查表。
createdAt: 2026-06-15T06:29:22.086Z
status: review
language: zh-CN
notionId: 38065749-83de-8043-a9c7-c5592404b0f1
syncMode: notion
aliases: []
---

# 标题

正文。
`;

describe("文章文档", () => {
  it("解析并规范化 frontmatter 与正文", () => {
    const document = parseArticleDocument(source);

    expect(document.article.title).toBe("时间和空间复杂度");
    expect(document.body).toBe("# 标题\n\n正文。\n");
  });

  it("按固定字段顺序序列化且结果幂等", () => {
    const serialized = serializeArticleDocument(parseArticleDocument(source));
    const fields = [
      "title:",
      "slug:",
      "description:",
      "createdAt:",
      "updatedAt:",
      "tags:",
      "status:",
      "language:",
      "notionId:",
      "syncMode:",
      "aliases:",
    ];

    expect(fields.map((field) => serialized.indexOf(`\n${field}`))).toEqual(
      [...fields.map((field) => serialized.indexOf(`\n${field}`))].sort(
        (left, right) => left - right,
      ),
    );
    expect(serializeArticleDocument(parseArticleDocument(serialized))).toBe(serialized);
  });

  it.each([
    ["缺少 frontmatter", "# 只有正文"],
    ["未闭合 frontmatter", "---\ntitle: 测试"],
    ["非法 YAML", "---\ntitle: [\n---\n\n正文"],
    ["未知字段", source.replace("aliases: []", "aliases: []\nunknown: true")],
    ["不支持的正文", source.replace("正文。", "<section>HTML</section>")],
  ])("拒绝%s", (_name, invalidSource) => {
    expect(() => parseArticleDocument(invalidSource)).toThrow(ContentContractError);
  });

  it("正文诊断行号映射到完整 Markdown 文件", () => {
    const invalidSource = source.replace("正文。", "##### 不支持");
    const expectedLine = invalidSource.slice(0, invalidSource.indexOf("#####")).split("\n").length;

    try {
      parseArticleDocument(invalidSource, "apps/site/src/content/blog/example.md");
      throw new Error("预期正文校验失败");
    } catch (error) {
      expect(error).toBeInstanceOf(ContentContractError);
      expect((error as ContentContractError).diagnostics).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "UNSUPPORTED_HEADING_DEPTH",
            line: expectedLine,
            source: "apps/site/src/content/blog/example.md",
          }),
        ]),
      );
    }
  });
});
