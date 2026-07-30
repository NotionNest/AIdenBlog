import { mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { publishArticleFile, validateContentRepository } from "./files";

const temporaryRoots: string[] = [];

const articleSource = (slug: string, body = "# 标题\n"): string => `---
title: ${slug}
slug: ${slug}
description: ""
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
        "![封面](/images/posts/first/cover.webp)\n\n[第二篇](/articles/second/)\n",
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
        "![缺失图片](/images/posts/first/missing.webp)\n\n[缺失文章](/articles/missing/)\n\n[非规范链接](/articles/first)\n",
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
        "NON_CANONICAL_ARTICLE_LINK",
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

  it("拒绝通过内容根符号链接发布且不修改链接目标", async () => {
    const root = await createRepository();
    const contentDirectory = join(root, "apps/site/src/content/blog");
    const outside = join(root, "linked-content");
    const target = join(outside, "ready.md");
    const source = articleSource("ready")
      .replace('description: ""', "description: 已完成。")
      .replace("status: drafting", "status: review");
    await mkdir(outside);
    await writeFile(target, source);
    await rm(contentDirectory, { recursive: true });
    await symlink(outside, contentDirectory);

    await expect(publishArticleFile(root, target, "2026-07-30T00:00:00Z")).rejects.toThrow();
    await expect(readFile(target, "utf8")).resolves.toBe(source);
  });

  it("拒绝通过内容祖先目录符号链接校验或发布", async () => {
    const root = await createRepository();
    const contentParent = join(root, "apps/site/src/content");
    const outside = join(root, "linked-content-parent");
    const target = join(outside, "blog/ready.md");
    const source = articleSource("ready")
      .replace('description: ""', "description: 已完成。")
      .replace("status: drafting", "status: review");
    await mkdir(join(outside, "blog"), { recursive: true });
    await writeFile(target, source);
    await rm(contentParent, { recursive: true });
    await symlink(outside, contentParent);

    await expect(validateContentRepository(root)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "CONTENT_SYMLINK_FORBIDDEN" })]),
    );
    await expect(publishArticleFile(root, target, "2026-07-30T00:00:00Z")).rejects.toThrow();
    await expect(readFile(target, "utf8")).resolves.toBe(source);
  });

  it("内容树中的目录符号链接必须显式失败", async () => {
    const root = await createRepository();
    const outside = join(root, "linked-content");
    await mkdir(outside);
    await writeFile(join(outside, "linked.md"), articleSource("linked"));
    await symlink(outside, join(root, "apps/site/src/content/blog/linked"));

    const diagnostics = await validateContentRepository(root);

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "CONTENT_SYMLINK_FORBIDDEN",
          source: "apps/site/src/content/blog/linked",
        }),
      ]),
    );
  });

  it("同时校验 cover 存在性并拒绝媒体路径链中的符号链接", async () => {
    const root = await createRepository();
    const outsideMedia = join(root, "outside-media");
    await mkdir(outsideMedia);
    await writeFile(join(outsideMedia, "cover.webp"), "image");
    await symlink(outsideMedia, join(root, "apps/site/public/images/posts/first"));
    await writeFile(
      join(root, "apps/site/src/content/blog/first.md"),
      articleSource("first", "![正文](/images/posts/first/cover.webp)\n"),
    );
    await writeFile(
      join(root, "apps/site/src/content/blog/second.md"),
      articleSource("second").replace(
        "language: zh-CN",
        "language: zh-CN\ncover: /images/posts/second/missing.webp",
      ),
    );

    const codes = new Set((await validateContentRepository(root)).map(({ code }) => code));

    expect(codes).toEqual(
      new Set(["MEDIA_SYMLINK_FORBIDDEN", "MISSING_MEDIA_FILE", "UNSAFE_MEDIA_FILE"]),
    );
  });

  it("未引用媒体也禁止符号链接和超过 25 MiB", async () => {
    const root = await createRepository();
    const outsideMedia = join(root, "unreferenced-media");
    const mediaRoot = join(root, "apps/site/public/images/posts");
    await mkdir(outsideMedia);
    await symlink(outsideMedia, join(mediaRoot, "linked"));
    const oversized = join(mediaRoot, "oversized.webp");
    await writeFile(oversized, "");
    await truncate(oversized, 25 * 1024 * 1024 + 1);

    const codes = new Set((await validateContentRepository(root)).map(({ code }) => code));

    expect(codes).toEqual(new Set(["MEDIA_FILE_TOO_LARGE", "MEDIA_SYMLINK_FORBIDDEN"]));
  });

  it("未引用媒体的祖先目录也不得是符号链接", async () => {
    const root = await createRepository();
    const imagesDirectory = join(root, "apps/site/public/images");
    const outside = join(root, "linked-images");
    await mkdir(join(outside, "posts"), { recursive: true });
    await rm(imagesDirectory, { recursive: true });
    await symlink(outside, imagesDirectory);

    const diagnostics = await validateContentRepository(root);

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "MEDIA_SYMLINK_FORBIDDEN",
          source: "apps/site/public/images/posts",
        }),
      ]),
    );
  });

  it("published 文章不得链接到未发布文章", async () => {
    const root = await createRepository();
    const published = articleSource("published", "[草稿](/articles/draft/)\n")
      .replace('description: ""', "description: 已发布。")
      .replace("tags: []", "publishedAt: 2026-07-30T00:00:00Z\ntags: []")
      .replace("status: drafting", "status: published");
    await writeFile(join(root, "apps/site/src/content/blog/published.md"), published);
    await writeFile(join(root, "apps/site/src/content/blog/draft.md"), articleSource("draft"));

    const diagnostics = await validateContentRepository(root);

    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "BROKEN_PUBLIC_ARTICLE_LINK",
          source: "apps/site/src/content/blog/published.md",
        }),
      ]),
    );
  });
});
