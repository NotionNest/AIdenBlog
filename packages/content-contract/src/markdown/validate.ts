import type { Nodes, Root } from "mdast";

import type { ContentDiagnostic } from "../errors";
import { ContentContractError } from "../errors";
import { isSafeArticleImagePath } from "../metadata";
import { createMarkdownProcessor } from "./processor";
import type { MarkdownValidationOptions, ParsedProjectMarkdown } from "./types";

interface Point {
  readonly column?: number;
  readonly line?: number;
}

interface Position {
  readonly start: Point;
}

interface GenericNode {
  readonly attributes?: Record<string, unknown> | null;
  readonly children?: readonly GenericNode[];
  readonly depth?: number;
  readonly lang?: string | null;
  readonly name?: string;
  readonly position?: Position;
  readonly type: string;
  readonly url?: string;
}

const ALLOWED_NODE_TYPES = new Set<Nodes["type"] | "containerDirective">([
  "root",
  "paragraph",
  "text",
  "heading",
  "strong",
  "emphasis",
  "delete",
  "inlineCode",
  "link",
  "list",
  "listItem",
  "blockquote",
  "code",
  "image",
  "table",
  "tableRow",
  "tableCell",
  "math",
  "inlineMath",
  "thematicBreak",
  "break",
  "containerDirective",
]);

const positionFields = (
  position: Position | undefined,
): Pick<ContentDiagnostic, "column" | "line"> => ({
  ...(position?.start.column === undefined ? {} : { column: position.start.column }),
  ...(position?.start.line === undefined ? {} : { line: position.start.line }),
});

const diagnostic = (node: GenericNode, code: string, message: string): ContentDiagnostic => ({
  code,
  message,
  source: node.type,
  ...positionFields(node.position),
});

const isSafeLink = (url: string): boolean => {
  const compact = [...url]
    .filter((character) => {
      const codePoint = character.codePointAt(0);
      return codePoint !== undefined && codePoint > 32 && codePoint !== 127;
    })
    .join("");
  if (compact.length === 0 || compact.startsWith("//") || compact.includes("\\")) {
    return false;
  }

  if (
    compact.startsWith("/") ||
    compact.startsWith("./") ||
    compact.startsWith("../") ||
    compact.startsWith("#")
  ) {
    return true;
  }

  const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(compact)?.[1]?.toLowerCase();
  return scheme === undefined || scheme === "http" || scheme === "https" || scheme === "mailto";
};

const isSafeProjectImage = (url: string, slug?: string): boolean => {
  const matchedSlug = /^\/images\/posts\/([^/]+)\//u.exec(url)?.[1];
  if (!matchedSlug || (slug !== undefined && matchedSlug !== slug)) {
    return false;
  }

  return isSafeArticleImagePath(url, matchedSlug);
};

const validateNode = (
  node: GenericNode,
  options: MarkdownValidationOptions,
  diagnostics: ContentDiagnostic[],
): void => {
  if (!ALLOWED_NODE_TYPES.has(node.type as Nodes["type"] | "containerDirective")) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_MARKDOWN_NODE", `不支持 Markdown 节点 ${node.type}`),
    );
  } else if (node.type === "heading" && (node.depth === undefined || node.depth > 4)) {
    diagnostics.push(diagnostic(node, "UNSUPPORTED_HEADING_DEPTH", "只支持一至四级标题"));
  } else if (node.type === "code" && !node.lang?.trim()) {
    diagnostics.push(diagnostic(node, "CODE_LANGUAGE_REQUIRED", "代码块必须声明语言"));
  } else if (node.type === "link" && (!node.url || !isSafeLink(node.url))) {
    diagnostics.push(diagnostic(node, "UNSAFE_LINK", `链接地址不安全：${node.url ?? ""}`));
  } else if (node.type === "image" && (!node.url || !isSafeProjectImage(node.url, options.slug))) {
    diagnostics.push(diagnostic(node, "UNSAFE_IMAGE_PATH", "图片必须位于文章对应的本地媒体目录"));
  } else if (node.type === "containerDirective") {
    if (node.name !== "callout") {
      diagnostics.push(diagnostic(node, "UNSUPPORTED_DIRECTIVE", `不支持指令 ${node.name ?? ""}`));
    } else {
      const attributes = node.attributes ?? {};
      const keys = Object.keys(attributes);
      if (
        keys.some((key) => key !== "icon") ||
        (attributes.icon !== undefined &&
          (typeof attributes.icon !== "string" || attributes.icon.trim().length === 0))
      ) {
        diagnostics.push(
          diagnostic(node, "INVALID_CALLOUT_ATTRIBUTES", "Callout 只允许非空 icon 属性"),
        );
      }
    }
  }

  for (const child of node.children ?? []) {
    validateNode(child, options, diagnostics);
  }
};

export const parseProjectMarkdown = (
  markdown: string,
  options: MarkdownValidationOptions = {},
): ParsedProjectMarkdown => {
  let tree: Root;
  try {
    tree = createMarkdownProcessor().parse(markdown);
  } catch (error) {
    const cause = error as {
      column?: number;
      line?: number;
      message?: string;
      position?: { start?: { column?: number; line?: number } };
    };
    const column = cause.column ?? cause.position?.start?.column;
    const line = cause.line ?? cause.position?.start?.line;
    const parseDiagnostic: ContentDiagnostic = {
      code: "MARKDOWN_PARSE_FAILED",
      message: cause.message ?? "Markdown 无法解析",
      ...(column === undefined ? {} : { column }),
      ...(line === undefined ? {} : { line }),
    };
    throw new ContentContractError("MARKDOWN_PARSE_FAILED", "Markdown 无法解析", [parseDiagnostic]);
  }

  const diagnostics: ContentDiagnostic[] = [];
  validateNode(tree as unknown as GenericNode, options, diagnostics);
  return { diagnostics, tree };
};

export const validateProjectMarkdown = (
  markdown: string,
  options: MarkdownValidationOptions = {},
): readonly ContentDiagnostic[] => parseProjectMarkdown(markdown, options).diagnostics;
