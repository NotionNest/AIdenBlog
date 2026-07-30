import type { Article } from "./article-schema";
import type { ContentDiagnostic } from "./errors";

export interface ArticleCollectionEntry {
  readonly article: Article;
  readonly gitPath: string;
}

interface LocatedValue {
  readonly path: readonly string[];
  readonly source: string;
}

const addCollision = (
  index: Map<string, LocatedValue>,
  key: string,
  location: LocatedValue,
  code: string,
  label: string,
  diagnostics: ContentDiagnostic[],
): void => {
  const existing = index.get(key);
  if (existing) {
    diagnostics.push({
      code,
      message: `${label} “${key}” 与 ${existing.source} 冲突`,
      path: location.path,
      source: location.source,
    });
    return;
  }
  index.set(key, location);
};

const isSafeGitPath = (gitPath: string): boolean =>
  !gitPath.startsWith("/") &&
  !gitPath.includes("\\") &&
  !gitPath.split("/").some((segment) => segment === "" || segment === "." || segment === "..") &&
  /^apps\/site\/src\/content\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\.md$/u.test(gitPath);

export const validateArticleCollection = (
  entries: readonly ArticleCollectionEntry[],
): readonly ContentDiagnostic[] => {
  const diagnostics: ContentDiagnostic[] = [];
  const routes = new Map<string, LocatedValue>();
  const notionIds = new Map<string, LocatedValue>();
  const gitPaths = new Map<string, LocatedValue>();

  for (const { article, gitPath } of entries) {
    const source = gitPath;
    if (!isSafeGitPath(gitPath)) {
      diagnostics.push({
        code: "UNSAFE_GIT_PATH",
        message: "Git Path 必须位于规范博客目录且不得包含路径穿越",
        path: ["gitPath"],
        source,
      });
    }

    if (!article.slug || gitPath !== `apps/site/src/content/blog/${article.slug}.md`) {
      diagnostics.push({
        code: "GIT_PATH_MISMATCH",
        message: "Git Path 必须与文章 slug 一致",
        path: ["gitPath"],
        source,
      });
    }

    addCollision(
      gitPaths,
      gitPath,
      { path: ["gitPath"], source },
      "DUPLICATE_GIT_PATH",
      "Git Path",
      diagnostics,
    );

    if (article.notionId) {
      addCollision(
        notionIds,
        article.notionId,
        { path: ["notionId"], source },
        "DUPLICATE_NOTION_ID",
        "Notion ID",
        diagnostics,
      );
    }

    if (article.slug) {
      addCollision(
        routes,
        article.slug,
        { path: ["slug"], source },
        "DUPLICATE_ROUTE_KEY",
        "Slug 或 Alias",
        diagnostics,
      );
    }
    for (const alias of article.aliases) {
      addCollision(
        routes,
        alias,
        { path: ["aliases"], source },
        "DUPLICATE_ROUTE_KEY",
        "Slug 或 Alias",
        diagnostics,
      );
    }
  }

  return diagnostics;
};
