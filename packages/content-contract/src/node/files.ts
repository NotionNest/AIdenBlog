import { lstat, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, extname, join, relative, resolve, sep } from "node:path";

import type { RootContent } from "mdast";

import type { ArticleDocument } from "../article-document";
import { parseArticleDocument } from "../article-document";
import { validateArticleCollection } from "../collection";
import type { ContentDiagnostic } from "../errors";
import { ContentContractError } from "../errors";
import { parseProjectMarkdown } from "../markdown/validate";
import { compareUnicodeCodePoints } from "../metadata";
import { publishArticleDocument } from "../publish";

const CONTENT_DIRECTORY = "apps/site/src/content/blog";
const MAX_CLOUDFLARE_FILE_BYTES = 25 * 1024 * 1024;
const PUBLIC_DIRECTORY = "apps/site/public";

const toGitPath = (root: string, path: string): string => relative(root, path).split(sep).join("/");

const resolveOrdinaryDirectory = async (
  root: string,
  relativeDirectory: string,
): Promise<string> => {
  const rootStat = await lstat(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    throw new ContentContractError(
      "UNSAFE_DIRECTORY_PATH",
      "仓库根路径必须是普通目录且不得使用符号链接",
    );
  }
  const rootReal = await realpath(root);
  let current = root;
  for (const segment of relativeDirectory.split("/")) {
    current = join(current, segment);
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new ContentContractError(
        "UNSAFE_DIRECTORY_PATH",
        `规范目录链包含符号链接或非目录组件：${relativeDirectory}`,
      );
    }
  }
  const currentReal = await realpath(current);
  if (!isWithin(rootReal, currentReal)) {
    throw new ContentContractError(
      "UNSAFE_DIRECTORY_PATH",
      `规范目录越出仓库真实根：${relativeDirectory}`,
    );
  }
  return currentReal;
};

const sortDiagnostics = (diagnostics: ContentDiagnostic[]): readonly ContentDiagnostic[] =>
  diagnostics.sort(
    (left, right) =>
      compareUnicodeCodePoints(left.source ?? "", right.source ?? "") ||
      (left.line ?? 0) - (right.line ?? 0) ||
      (left.column ?? 0) - (right.column ?? 0) ||
      compareUnicodeCodePoints(left.code, right.code),
  );

const scanDirectory = async (
  root: string,
  directory: string,
  diagnostics: ContentDiagnostic[],
): Promise<string[]> => {
  const files: string[] = [];
  try {
    const directoryStat = await lstat(directory);
    if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) {
      diagnostics.push({
        code: "CONTENT_SYMLINK_FORBIDDEN",
        message: "内容根路径必须是普通目录且不得使用符号链接",
        source: toGitPath(root, directory),
      });
      return files;
    }
  } catch {
    // `readdir` below reports the actionable path and platform error once.
  }
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    diagnostics.push({
      code: "CONTENT_DIRECTORY_UNREADABLE",
      message: error instanceof Error ? error.message : "内容目录无法读取",
      source: toGitPath(root, directory),
    });
    return files;
  }

  for (const entry of entries.sort((left, right) =>
    compareUnicodeCodePoints(left.name, right.name),
  )) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      diagnostics.push({
        code: "CONTENT_SYMLINK_FORBIDDEN",
        message: "内容树内不得使用文件或目录符号链接",
        source: toGitPath(root, path),
      });
    } else if (entry.isDirectory()) {
      files.push(...(await scanDirectory(root, path, diagnostics)));
    } else if (entry.isFile() && (entry.name.endsWith(".md") || entry.name.endsWith(".mdx"))) {
      files.push(path);
    }
  }
  return files;
};

interface ContentReferences {
  readonly images: Set<string>;
  readonly links: Set<string>;
}

const collectReferences = (node: RootContent, references: ContentReferences): void => {
  if (node.type === "image") {
    references.images.add(node.url);
  } else if (node.type === "link") {
    references.links.add(node.url);
  }

  if ("children" in node) {
    for (const child of node.children) {
      collectReferences(child as RootContent, references);
    }
  }
};

const diagnosticsFromError = (error: unknown, source: string): readonly ContentDiagnostic[] => {
  if (error instanceof ContentContractError) {
    if (error.diagnostics.length === 0) {
      return [{ code: error.code, message: error.message, source }];
    }
    return error.diagnostics.map((item) => ({
      ...item,
      message: item.source ? `${item.message}（${item.source}）` : item.message,
      source,
    }));
  }
  return [
    {
      code: "CONTENT_READ_FAILED",
      message: error instanceof Error ? error.message : "文章读取失败",
      source,
    },
  ];
};

const validateMediaTree = async (
  root: string,
  directory: string,
  diagnostics: ContentDiagnostic[],
): Promise<void> => {
  let stat;
  try {
    stat = await lstat(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return;
    }
    diagnostics.push({
      code: "MEDIA_DIRECTORY_UNREADABLE",
      message: error instanceof Error ? error.message : "媒体目录无法读取",
      source: toGitPath(root, directory),
    });
    return;
  }
  if (stat.isSymbolicLink()) {
    diagnostics.push({
      code: "MEDIA_SYMLINK_FORBIDDEN",
      message: "媒体树内不得使用文件或目录符号链接",
      source: toGitPath(root, directory),
    });
    return;
  }
  if (stat.isFile()) {
    if (stat.size > MAX_CLOUDFLARE_FILE_BYTES) {
      diagnostics.push({
        code: "MEDIA_FILE_TOO_LARGE",
        message: "媒体文件超过 Cloudflare Pages 25 MiB 单文件上限",
        source: toGitPath(root, directory),
      });
    }
    return;
  }
  if (!stat.isDirectory()) {
    diagnostics.push({
      code: "UNSAFE_MEDIA_FILE",
      message: "媒体树只能包含普通目录和普通文件",
      source: toGitPath(root, directory),
    });
    return;
  }

  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries.sort((left, right) =>
    compareUnicodeCodePoints(left.name, right.name),
  )) {
    await validateMediaTree(root, join(directory, entry.name), diagnostics);
  }
};

const validateReferences = async (
  root: string,
  documents: readonly ArticleDocument[],
  diagnostics: ContentDiagnostic[],
): Promise<void> => {
  const routes = new Map<string, ArticleDocument["article"]["status"]>();
  for (const { article } of documents) {
    if (article.slug) {
      routes.set(article.slug, article.status);
    }
    for (const alias of article.aliases) {
      routes.set(alias, article.status);
    }
  }
  const publicDirectory = resolve(root, PUBLIC_DIRECTORY);
  let publicDirectoryReal: string | undefined;
  try {
    publicDirectoryReal = await resolveOrdinaryDirectory(root, PUBLIC_DIRECTORY);
  } catch (error) {
    diagnostics.push({
      code: "PUBLIC_DIRECTORY_UNSAFE",
      message: error instanceof Error ? error.message : "公开资源根目录无法访问",
      source: PUBLIC_DIRECTORY,
    });
  }

  for (const document of documents) {
    const source = document.gitPath ?? "article";
    const references: ContentReferences = { images: new Set(), links: new Set() };
    const { tree } = parseProjectMarkdown(
      document.body,
      document.article.slug === undefined ? {} : { slug: document.article.slug },
    );
    for (const child of tree.children) {
      collectReferences(child, references);
    }
    if (document.article.cover) {
      references.images.add(document.article.cover);
    }

    for (const image of references.images) {
      const mediaPath = resolve(publicDirectory, image.slice(1));
      let mediaState: "missing" | "unsafe" | "valid" =
        publicDirectoryReal === undefined ? "unsafe" : "valid";
      try {
        if (!isWithin(publicDirectory, mediaPath)) {
          mediaState = "unsafe";
        } else {
          let current = publicDirectory;
          for (const segment of relative(publicDirectory, mediaPath).split(sep)) {
            current = join(current, segment);
            const componentStat = await lstat(current);
            if (componentStat.isSymbolicLink()) {
              mediaState = "unsafe";
              break;
            }
          }
          if (mediaState === "valid" && publicDirectoryReal !== undefined) {
            const mediaStat = await lstat(mediaPath);
            const mediaReal = await realpath(mediaPath);
            if (!mediaStat.isFile() || !isWithin(publicDirectoryReal, mediaReal)) {
              mediaState = "unsafe";
            }
          }
        }
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        mediaState = code === "ENOENT" ? "missing" : "unsafe";
      }
      if (mediaState !== "valid") {
        diagnostics.push({
          code: mediaState === "missing" ? "MISSING_MEDIA_FILE" : "UNSAFE_MEDIA_FILE",
          message:
            mediaState === "missing"
              ? `媒体文件不存在：${image}`
              : `媒体路径包含符号链接、越界或非普通文件：${image}`,
          path: [document.article.cover === image ? "cover" : "body"],
          source,
        });
      }
    }

    for (const link of references.links) {
      if (!link.startsWith("/articles/")) {
        continue;
      }
      const match = /^\/articles\/([^/?#]+)(\/)?(?:[?#].*)?$/u.exec(link);
      const matchedSlug = match?.[1];
      if (!matchedSlug) {
        diagnostics.push({
          code: "INVALID_ARTICLE_LINK",
          message: `站内文章链接格式无效：${link}`,
          path: ["body"],
          source,
        });
      } else if (!routes.has(matchedSlug)) {
        diagnostics.push({
          code: "BROKEN_ARTICLE_LINK",
          message: `站内文章链接不存在：${link}`,
          path: ["body"],
          source,
        });
      } else if (
        document.article.status === "published" &&
        routes.get(matchedSlug) !== "published"
      ) {
        diagnostics.push({
          code: "BROKEN_PUBLIC_ARTICLE_LINK",
          message: `已发布文章不得链接到未发布目标：${link}`,
          path: ["body"],
          source,
        });
      } else if (match?.[2] !== "/") {
        diagnostics.push({
          code: "NON_CANONICAL_ARTICLE_LINK",
          message: `站内文章链接必须以斜杠结尾：${link}`,
          path: ["body"],
          source,
        });
      }
    }
  }
};

export const validateContentRepository = async (
  repositoryRoot: string,
): Promise<readonly ContentDiagnostic[]> => {
  const root = resolve(repositoryRoot);
  const diagnostics: ContentDiagnostic[] = [];
  const contentDirectory = resolve(root, CONTENT_DIRECTORY);
  let files: string[] = [];
  try {
    await resolveOrdinaryDirectory(root, CONTENT_DIRECTORY);
    files = await scanDirectory(root, contentDirectory, diagnostics);
  } catch (error) {
    if (error instanceof ContentContractError) {
      diagnostics.push({
        code: "CONTENT_SYMLINK_FORBIDDEN",
        message: error.message,
        source: CONTENT_DIRECTORY,
      });
    } else {
      files = await scanDirectory(root, contentDirectory, diagnostics);
    }
  }
  const documents: ArticleDocument[] = [];

  for (const path of files) {
    const gitPath = toGitPath(root, path);
    if (extname(path) !== ".md") {
      diagnostics.push({
        code: "UNSUPPORTED_CONTENT_EXTENSION",
        message: "内容契约只允许 .md 文件；MDX 执行结构不参与双向同步",
        source: gitPath,
      });
      continue;
    }

    try {
      documents.push(parseArticleDocument(await readFile(path, "utf8"), gitPath));
    } catch (error) {
      diagnostics.push(...diagnosticsFromError(error, gitPath));
    }
  }

  diagnostics.push(
    ...validateArticleCollection(
      documents.map(({ article, gitPath }) => ({
        article,
        gitPath: gitPath ?? "",
      })),
    ),
  );
  try {
    const mediaDirectory = `${PUBLIC_DIRECTORY}/images/posts`;
    await resolveOrdinaryDirectory(root, mediaDirectory);
    await validateMediaTree(root, resolve(root, mediaDirectory), diagnostics);
  } catch (error) {
    if (error instanceof ContentContractError) {
      diagnostics.push({
        code: "MEDIA_SYMLINK_FORBIDDEN",
        message: error.message,
        source: `${PUBLIC_DIRECTORY}/images/posts`,
      });
    } else if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  await validateReferences(root, documents, diagnostics);
  return sortDiagnostics(diagnostics);
};

const isWithin = (parent: string, child: string): boolean =>
  child === parent || child.startsWith(`${parent}${sep}`);

export const publishArticleFile = async (
  repositoryRoot: string,
  articlePath: string,
  operationTime = new Date().toISOString(),
): Promise<void> => {
  const root = resolve(repositoryRoot);
  let contentDirectory: string;
  try {
    contentDirectory = await resolveOrdinaryDirectory(root, CONTENT_DIRECTORY);
  } catch {
    throw new ContentContractError(
      "UNSAFE_PUBLISH_PATH",
      "规范内容目录链必须位于仓库内且不得包含符号链接",
    );
  }
  const requestedPath = resolve(articlePath);
  const stat = await lstat(requestedPath);
  if (stat.isSymbolicLink() || !stat.isFile() || extname(requestedPath) !== ".md") {
    throw new ContentContractError(
      "UNSAFE_PUBLISH_PATH",
      "发布目标必须是内容目录中的普通 Markdown 文件",
    );
  }
  const target = await realpath(requestedPath);
  if (!isWithin(contentDirectory, target)) {
    throw new ContentContractError("UNSAFE_PUBLISH_PATH", "发布目标不在规范内容目录中");
  }

  const source = await readFile(target, "utf8");
  const published = publishArticleDocument(source, operationTime);
  if (published === source) {
    return;
  }

  const temporaryPath = join(dirname(target), `.${randomUUID()}.publish.tmp`);
  try {
    await writeFile(temporaryPath, published, {
      encoding: "utf8",
      flag: "wx",
      mode: stat.mode,
    });
    await rename(temporaryPath, target);
  } finally {
    await unlink(temporaryPath).catch(() => undefined);
  }
};
