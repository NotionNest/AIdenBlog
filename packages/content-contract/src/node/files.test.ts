import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { publishArticleFile, validateContentRepository } from "./files";

const temporaryRoots: string[] = [];

const articleSource = (slug: string, body = "# 标题\n"): string => `---
title: ${slug}
slug: ${slug}
description: ""
createdAt: 2026-06-15T06:29:22.086Z
updatedAt: 2026-06-15T06:32:05.407Z
tags: []
status: drafting
language: zh-CN
syncMode: git
aliases: []
---

${body}`;

const createRepository = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "aidenblog-content-"));
  temporaryRoots.push(root);
  await mkdir(join(root, "apps/site/src/content/blog"), { recursive: true });
  await mkdir(join(root, "apps/site/public/images/posts"), { recursive: true });
  return root;
};

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { force: true, recursive: true })),
  );
});

describe("真实内容目录校验", () => {
  it("按 Git Path 排序扫描并接受链接与媒体都存在的仓库", async () => {
    const root = await createRepository();
    await mkdir(join(root, "apps/site/public/images/posts/first"), { recursive: true });
    await writeFile(join(root, "apps/site/public/images/posts/first/cover.webp"), "image");
    await writeFile(
      join(root, "apps/site/src/content/blog/first.md"),
      articleSource(
        "first",
        "![封面](/images/posts/first/cover.webp)\n\n[第二篇](/articles/second)\n",
      ),
    );
    await writeFile(join(root, "apps/site/src/content/blog/second.md"), articleSource("second"));

    await expect(validateContentRepository(root)).resolves.toEqual([]);
  });

  it("一次返回多个文件中的 Schema、媒体、链接、扩展名和路径错误", async () => {
    const root = await createRepository();
    await writeFile(
      join(root, "apps/site/src/content/blog/first.md"),
      articleSource(
        "first",
        "![缺失图片](/images/posts/first/missing.webp)\n\n[缺失文章](/articles/missing)\n",
      ),
    );
    await writeFile(
      join(root, "apps/site/src/content/blog/broken.md"),
      articleSource("another").replace("language: zh-CN", "language: en"),
    );
    await writeFile(
      join(root, "apps/site/src/content/blog/mismatched.md"),
      articleSource("different-slug"),
    );
    await writeFile(
      join(root, "apps/site/src/content/blog/component.mdx"),
      articleSource("component"),
    );

    const diagnostics = await validateContentRepository(root);
    const codes = new Set(diagnostics.map(({ code }) => code));

    expect(codes).toEqual(
      new Set([
        "BROKEN_ARTICLE_LINK",
        "FRONTMATTER_SCHEMA_INVALID",
        "GIT_PATH_MISMATCH",
        "MISSING_MEDIA_FILE",
        "UNSUPPORTED_CONTENT_EXTENSION",
      ]),
    );
    expect(diagnostics.every(({ source }) => source?.startsWith("apps/site/"))).toBe(true);
  });

  it("通过同目录原子替换发布文件", async () => {
    const root = await createRepository();
    const path = join(root, "apps/site/src/content/blog/ready.md");
    await writeFile(
      path,
      articleSource("ready")
        .replace('description: ""', "description: 已完成。")
        .replace("status: drafting", "status: review"),
    );

    await publishArticleFile(root, path, "2026-07-30T00:00:00Z");

    expect(await readFile(path, "utf8")).toContain("status: published");
  });

  it("拒绝发布内容目录之外的文件且不修改原文", async () => {
    const root = await createRepository();
    const outside = join(root, "outside.md");
    const source = articleSource("outside")
      .replace('description: ""', "description: 已完成。")
      .replace("status: drafting", "status: review");
    await writeFile(outside, source);

    await expect(publishArticleFile(root, outside, "2026-07-30T00:00:00Z")).rejects.toThrow();
    await expect(readFile(outside, "utf8")).resolves.toBe(source);
  });
});
