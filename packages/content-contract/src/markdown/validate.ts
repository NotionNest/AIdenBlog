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
  readonly align?: readonly ("center" | "left" | "right" | null)[] | null;
  readonly attributes?: Record<string, unknown> | null;
  readonly children?: readonly GenericNode[];
  readonly depth?: number;
  readonly lang?: string | null;
  readonly meta?: string | null;
  readonly name?: string;
  readonly ordered?: boolean | null;
  readonly position?: Position;
  readonly title?: string | null;
  readonly type: string;
  readonly url?: string;
  value?: string;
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

const ALLOWED_TABLE_CELL_DESCENDANTS = new Set([
  "paragraph",
  "text",
  "strong",
  "emphasis",
  "delete",
  "inlineCode",
  "link",
  "inlineMath",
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
  if (/&(?:#\d+|#x[a-f0-9]+|[a-z][a-z0-9]+);/iu.test(compact)) {
    return false;
  }

  if (compact.startsWith("/") || compact.startsWith("#")) {
    return true;
  }

  const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(compact)?.[1]?.toLowerCase();
  if (scheme === "http" || scheme === "https") {
    try {
      const parsed = new URL(compact);
      return parsed.hostname !== "codespud.net" && parsed.hostname !== "potatodev.me";
    } catch {
      return false;
    }
  }
  return scheme === "mailto";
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
  ancestors: readonly GenericNode[] = [],
): void => {
  if (!ALLOWED_NODE_TYPES.has(node.type as Nodes["type"] | "containerDirective")) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_MARKDOWN_NODE", `不支持 Markdown 节点 ${node.type}`),
    );
  } else if (
    ancestors.some((ancestor) => ancestor.type === "tableCell") &&
    !ALLOWED_TABLE_CELL_DESCENDANTS.has(node.type)
  ) {
    diagnostics.push(
      diagnostic(
        node,
        "UNSUPPORTED_TABLE_CELL_CONTENT",
        "表格单元格只允许单行富文本，不允许媒体或 Block 节点",
      ),
    );
  } else if (node.type === "heading" && (node.depth === undefined || node.depth > 4)) {
    diagnostics.push(diagnostic(node, "UNSUPPORTED_HEADING_DEPTH", "只支持一至四级标题"));
  } else if (node.type === "code" && !node.lang?.trim()) {
    diagnostics.push(diagnostic(node, "CODE_LANGUAGE_REQUIRED", "代码块必须声明语言"));
  } else if (node.type === "code" && node.meta?.trim()) {
    diagnostics.push(diagnostic(node, "UNSUPPORTED_CODE_META", "Notion 无法可逆保存代码块 meta"));
  } else if (node.type === "link" && (!node.url || !isSafeLink(node.url))) {
    diagnostics.push(diagnostic(node, "UNSAFE_LINK", `链接地址不安全：${node.url ?? ""}`));
  } else if ((node.type === "link" || node.type === "image") && node.title != null) {
    diagnostics.push(
      diagnostic(
        node,
        "UNSUPPORTED_RESOURCE_TITLE",
        "Notion Enhanced Markdown 无法可逆保存链接或图片 title",
      ),
    );
  } else if (node.type === "image" && (!node.url || !isSafeProjectImage(node.url, options.slug))) {
    diagnostics.push(diagnostic(node, "UNSAFE_IMAGE_PATH", "图片必须位于文章对应的本地媒体目录"));
  } else if (
    (node.type === "table" || node.type === "containerDirective") &&
    ancestors.some(
      (ancestor) =>
        ancestor.type === "listItem" ||
        ancestor.type === "blockquote" ||
        (node.type === "containerDirective" && ancestor.type === "containerDirective"),
    )
  ) {
    diagnostics.push(
      diagnostic(
        node,
        "UNSUPPORTED_NOTION_NESTING",
        "当前可逆契约不允许在 List、Quote 或另一个 Callout 内嵌套该结构",
      ),
    );
  } else if (node.type === "table" && node.align?.some((alignment) => alignment !== null)) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_TABLE_ALIGNMENT", "Notion 无法可逆保存 GFM 表格对齐语义"),
    );
  } else if (
    node.type === "blockquote" &&
    (node.children?.length !== 1 || node.children[0]?.type !== "paragraph")
  ) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_BLOCKQUOTE_STRUCTURE", "引用只允许包含一个富文本段落"),
    );
  } else if (
    node.type === "list" &&
    node.ordered === true &&
    node.children?.some(
      (child) =>
        "checked" in child && (child as GenericNode & { checked?: boolean | null }).checked != null,
    )
  ) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_ORDERED_TASK_LIST", "Notion 待办项不保留有序列表语义"),
    );
  } else if (
    node.type === "listItem" &&
    (node.children?.[0]?.type !== "paragraph" ||
      node.children.slice(1).some((child) => child.type !== "list"))
  ) {
    diagnostics.push(
      diagnostic(node, "UNSUPPORTED_LIST_ITEM", "列表项只允许一个富文本段落及其后的嵌套列表"),
    );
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
    validateNode(child, options, diagnostics, [...ancestors, node]);
  }
};

export const parseProjectMarkdown = (
  markdown: string,
  options: MarkdownValidationOptions = {},
): ParsedProjectMarkdown => {
  const escapedAutolink = /\\<(?:https?\\?:\/\/|mailto\\?:)[^<>\s]+(?:\\)?>/iu.exec(markdown);
  if (escapedAutolink) {
    const prefix = markdown.slice(0, escapedAutolink.index);
    const lines = prefix.split(/\r?\n/u);
    throw new ContentContractError(
      "MARKDOWN_VALIDATION_FAILED",
      "Markdown 包含无法跨 Astro 与 Notion 可逆渲染的转义自动链接",
      [
        {
          code: "UNSUPPORTED_ESCAPED_AUTOLINK",
          column: (lines.at(-1)?.length ?? 0) + 1,
          line: lines.length,
          message: "转义自动链接在 Astro 中会改变为链接，必须改写为普通文字或显式链接",
          source: "text",
        },
      ],
    );
  }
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
