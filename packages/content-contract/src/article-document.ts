import { parseDocument, stringify } from "yaml";

import { articleSchema, type Article } from "./article-schema";
import type { ContentDiagnostic } from "./errors";
import { ContentContractError } from "./errors";
import { normalizeProjectMarkdown } from "./markdown/normalize";

export interface ArticleDocument {
  readonly article: Article;
  readonly body: string;
  readonly gitPath?: string;
}

const FRONTMATTER_PATTERN = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/u;

const FRONTMATTER_FIELDS = [
  "title",
  "slug",
  "description",
  "publishedAt",
  "createdAt",
  "updatedAt",
  "tags",
  "status",
  "language",
  "cover",
  "notionId",
  "syncMode",
  "aliases",
] as const satisfies readonly (keyof Article)[];

const parseFrontmatter = (source: string): unknown => {
  const document = parseDocument(source, {
    prettyErrors: false,
    strict: true,
    uniqueKeys: true,
  });
  if (document.errors.length > 0 || document.warnings.length > 0) {
    const diagnostics: ContentDiagnostic[] = [...document.errors, ...document.warnings].map(
      (error) => ({
        code: "FRONTMATTER_YAML_INVALID",
        message: error.message,
        source: "frontmatter",
      }),
    );
    throw new ContentContractError(
      "FRONTMATTER_YAML_INVALID",
      "Frontmatter YAML 无法解析",
      diagnostics,
    );
  }

  try {
    return document.toJS({ maxAliasCount: 0 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Frontmatter YAML 无法转换";
    throw new ContentContractError("FRONTMATTER_YAML_INVALID", message, [
      {
        code: "FRONTMATTER_YAML_INVALID",
        message,
        source: "frontmatter",
      },
    ]);
  }
};

export const parseArticleDocument = (source: string, gitPath?: string): ArticleDocument => {
  const matched = FRONTMATTER_PATTERN.exec(source);
  if (!matched) {
    throw new ContentContractError(
      "FRONTMATTER_REQUIRED",
      "文章必须以完整的 YAML frontmatter 开始",
      [
        {
          code: "FRONTMATTER_REQUIRED",
          line: 1,
          message: "缺少或未闭合 YAML frontmatter",
          source: gitPath ?? "article",
        },
      ],
    );
  }

  const frontmatterSource = matched[1] ?? "";
  const bodySource = matched[2] ?? "";
  const result = articleSchema.safeParse(parseFrontmatter(frontmatterSource));
  if (!result.success) {
    const diagnostics: ContentDiagnostic[] = result.error.issues.map((issue) => ({
      code: "FRONTMATTER_SCHEMA_INVALID",
      message: issue.message,
      path: issue.path.map((part) => (typeof part === "symbol" ? part.toString() : part)),
      source: gitPath ?? "frontmatter",
    }));
    throw new ContentContractError(
      "FRONTMATTER_SCHEMA_INVALID",
      `Frontmatter 包含 ${diagnostics.length} 个契约错误`,
      diagnostics,
    );
  }

  let body: string;
  try {
    body = normalizeProjectMarkdown(
      bodySource,
      result.data.slug === undefined ? {} : { slug: result.data.slug },
    );
  } catch (error) {
    if (!(error instanceof ContentContractError)) {
      throw error;
    }
    const bodyStart = source.length - bodySource.length;
    const lineOffset = source.slice(0, bodyStart).split(/\r?\n/u).length - 1;
    throw new ContentContractError(
      error.code,
      error.message.replace(/^[A-Z0-9_]+: /u, ""),
      error.diagnostics.map((item) => ({
        ...item,
        ...(item.line === undefined ? {} : { line: item.line + lineOffset }),
        ...(gitPath === undefined && item.source === undefined
          ? {}
          : { source: gitPath ?? item.source }),
      })),
    );
  }
  return {
    article: result.data,
    body,
    ...(gitPath === undefined ? {} : { gitPath }),
  };
};

export const serializeArticleDocument = (document: ArticleDocument): string => {
  const article = articleSchema.parse(document.article);
  const orderedFrontmatter: Record<string, unknown> = {};
  for (const field of FRONTMATTER_FIELDS) {
    const value = article[field];
    if (value !== undefined) {
      orderedFrontmatter[field] = value;
    }
  }

  const body = normalizeProjectMarkdown(
    document.body,
    article.slug === undefined ? {} : { slug: article.slug },
  );
  return `---\n${stringify(orderedFrontmatter, { lineWidth: 0 })}---\n\n${body}`;
};
