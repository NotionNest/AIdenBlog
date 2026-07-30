import { describe, expect, it } from "vitest";

import { ContentContractError } from "./errors";
import { parseArticleDocument } from "./article-document";
import { publishArticleDocument } from "./publish";

const reviewSource = `---
title: 待发布文章
slug: ready-to-publish
description: 已经完成完整校验的文章。
createdAt: 2026-06-15T06:29:22.086Z
updatedAt: 2026-06-15T06:32:05.407Z
tags: []
status: review
language: zh-CN
notionId: 38065749-83de-8043-a9c7-c5592404b0f1
syncMode: git
aliases: []
---

# 标题
`;

describe("文章发布状态转换", () => {
  it("只把 review 转为 published 并使用同一个 UTC operation 时间", () => {
    const published = publishArticleDocument(reviewSource, "2026-07-30T08:00:00+08:00");
    const { article } = parseArticleDocument(published);

    expect(article.status).toBe("published");
    expect(article.publishedAt).toBe("2026-07-30T00:00:00.000Z");
    expect(article.updatedAt).toBe("2026-07-30T00:00:00.000Z");
  });

  it("已发布文章再次执行保持字节级幂等", () => {
    const published = publishArticleDocument(reviewSource, "2026-07-30T08:00:00+08:00");

    expect(publishArticleDocument(published, "2026-08-01T00:00:00Z")).toBe(published);
  });

  it("review 已有首次发布时间时不得重写", () => {
    const source = reviewSource.replace(
      "createdAt: 2026-06-15T06:29:22.086Z",
      "publishedAt: 2026-06-01T00:00:00.000Z\ncreatedAt: 2026-06-15T06:29:22.086Z",
    );
    const { article } = parseArticleDocument(
      publishArticleDocument(source, "2026-07-30T00:00:00Z"),
    );

    expect(article.publishedAt).toBe("2026-06-01T00:00:00.000Z");
    expect(article.updatedAt).toBe("2026-07-30T00:00:00.000Z");
  });

  it("未创建 Notion 页面的 Git 新文章发布时不伪造同步时间", () => {
    const source = reviewSource
      .replace("createdAt: 2026-06-15T06:29:22.086Z\n", "")
      .replace("updatedAt: 2026-06-15T06:32:05.407Z\n", "")
      .replace("notionId: 38065749-83de-8043-a9c7-c5592404b0f1\n", "");
    const { article } = parseArticleDocument(
      publishArticleDocument(source, "2026-07-30T00:00:00Z"),
    );

    expect(article.publishedAt).toBe("2026-07-30T00:00:00.000Z");
    expect(article.createdAt).toBeUndefined();
    expect(article.updatedAt).toBeUndefined();
  });

  it.each(["idea", "drafting", "archived"])("拒绝从 %s 状态直接发布", (status) => {
    let source = reviewSource.replace("status: review", `status: ${status}`);
    source =
      status === "idea"
        ? source.replace("slug: ready-to-publish\n", "")
        : source.replace("description: 已经完成完整校验的文章。", 'description: ""');

    expect(() => publishArticleDocument(source, "2026-07-30T00:00:00Z")).toThrow(
      ContentContractError,
    );
  });

  it.each(["现在", "2026-07-30", "2026-07-30T00:00:00", "2026-02-30T00:00:00Z"])(
    "拒绝无效或没有时区的 operation 时间：%s",
    (operationTime) => {
      expect(() => publishArticleDocument(reviewSource, operationTime)).toThrow(
        ContentContractError,
      );
    },
  );
});
