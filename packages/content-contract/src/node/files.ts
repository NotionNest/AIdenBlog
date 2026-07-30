import {
  access,
  lstat,
  readFile,
  readdir,
  realpath,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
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
const PUBLIC_DIRECTORY = "apps/site/public";

const toGitPath = (root: string, path: string): string => relative(root, path).split(sep).join("/");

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
      if (entry.name.endsWith(".md") || entry.name.endsWith(".mdx")) {
        diagnostics.push({
          code: "CONTENT_SYMLINK_FORBIDDEN",
          message: "内容文件不得使用符号链接",
          source: toGitPath(root, path),
        });
      }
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

const validateReferences = async (
  root: string,
  documents: readonly ArticleDocument[],
  diagnostics: ContentDiagnostic[],
): Promise<void> => {
  const routes = new Set(
    documents.flatMap(({ article }) => [
      ...(article.slug === undefined ? [] : [article.slug]),
      ...article.aliases,
    ]),
  );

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

    for (const image of references.images) {
      const mediaPath = resolve(root, PUBLIC_DIRECTORY, image.slice(1));
      try {
        await access(mediaPath);
        const mediaStat = await lstat(mediaPath);
        if (!mediaStat.isFile() || mediaStat.isSymbolicLink()) {
          throw new Error("媒体目标不是普通文件");
        }
      } catch {
        diagnostics.push({
          code: "MISSING_MEDIA_FILE",
          message: `媒体文件不存在：${image}`,
          path: ["body"],
          source,
        });
      }
    }

    for (const link of references.links) {
      const matchedSlug = /^\/articles\/([^/?#]+)(?:[?#].*)?$/u.exec(link)?.[1];
      if (matchedSlug && !routes.has(matchedSlug)) {
        diagnostics.push({
          code: "BROKEN_ARTICLE_LINK",
          message: `站内文章链接不存在：${link}`,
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
  const files = await scanDirectory(root, contentDirectory, diagnostics);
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
  const contentDirectory = await realpath(resolve(root, CONTENT_DIRECTORY));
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
