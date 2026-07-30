import type {
  List,
  ListItem,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
  Table,
  TableCell,
} from "mdast";

import { ContentContractError } from "./errors";
import { normalizeProjectMarkdown } from "./markdown/normalize";
import { createMarkdownProcessor } from "./markdown/processor";
import { parseProjectMarkdown } from "./markdown/validate";

export interface MediaMapping {
  readonly fromNotionUrl: (url: string) => string | undefined;
  readonly toNotionUrl: (path: string) => string | undefined;
}

export interface NotionMarkdownOptions {
  readonly media: MediaMapping;
  readonly slug?: string;
}

interface DirectiveNode {
  readonly attributes?: Record<string, string | null> | null;
  readonly children: readonly RootContent[];
  readonly name?: string;
  readonly type: "containerDirective";
}

interface MutableNode {
  children?: MutableNode[];
  type: string;
  value?: string;
}

const fail = (code: string, message: string): never => {
  throw new ContentContractError(code, message, [{ code, message }]);
};

const isEscapedAt = (source: string, index: number): boolean => {
  let precedingBackslashes = 0;
  for (let cursor = index - 1; cursor >= 0 && source[cursor] === "\\"; cursor -= 1) {
    precedingBackslashes += 1;
  }
  return precedingBackslashes % 2 === 1;
};

const replaceUnescapedLiteral = (source: string, literal: string, replacement: string): string => {
  let cursor = 0;
  let result = "";
  while (cursor < source.length) {
    const index = source.indexOf(literal, cursor);
    if (index === -1) {
      return result + source.slice(cursor);
    }
    result += source.slice(cursor, index);
    if (isEscapedAt(source, index)) {
      result += literal;
    } else {
      result += replacement;
    }
    cursor = index + literal.length;
  }
  return result;
};

const NOTION_LIST_LINE = /^(?:[-+*]|\d+\.)(?:[ \t]+)/u;

const validateNotionBlockHierarchy = (markdown: string): void => {
  const lines = markdown.split(/\r?\n/u);
  let calloutDepth = 0;
  let tableDepth = 0;
  let fence: { readonly character: string; readonly length: number } | undefined;
  let activeListIndents = new Set<number>();

  for (const line of lines) {
    const leadingTabs = /^\t*/u.exec(line)?.[0].length ?? 0;
    const content = line.slice(leadingTabs);
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (/^ +(?:[-+*]|\d+\.|>|<(?:callout|table)\b)/u.test(content)) {
      fail(
        "INVALID_NOTION_BLOCK_INDENTATION",
        "Notion Block 层级必须使用 Tab，不接受空格表达结构缩进",
      );
    }

    if (fence) {
      const closing = new RegExp(`^${fence.character}{${fence.length},}[ \\t]*$`, "u");
      if (closing.test(trimmed)) {
        fence = undefined;
      }
      continue;
    }

    if (tableDepth > 0) {
      if (/^<\/table>[ \t]*$/u.test(trimmed)) {
        tableDepth -= 1;
      }
      continue;
    }

    const baseIndent = calloutDepth;
    if (leadingTabs < baseIndent) {
      if (calloutDepth > 0 && /^<\/callout>[ \t]*$/u.test(trimmed)) {
        calloutDepth -= 1;
        activeListIndents = new Set();
        continue;
      }
      fail("INVALID_NOTION_BLOCK_HIERARCHY", "Notion Block 的 Tab 层级不完整");
    }

    const relativeIndent = leadingTabs - baseIndent;
    const isList = NOTION_LIST_LINE.test(content);
    if (relativeIndent > 0 && (!isList || !activeListIndents.has(relativeIndent - 1))) {
      fail(
        "UNSUPPORTED_NOTION_CHILD_BLOCK",
        "当前可逆契约只支持 List Item 下使用 Tab 嵌套另一个 List",
      );
    }

    if (isList) {
      activeListIndents = new Set(
        [...activeListIndents].filter((indent) => indent <= relativeIndent),
      );
      activeListIndents.add(relativeIndent);
    } else if (relativeIndent === 0) {
      activeListIndents = new Set();
    }

    const openingFence = /^(`{3,}|~{3,})/u.exec(content)?.[1];
    if (openingFence) {
      fence = { character: openingFence[0] as string, length: openingFence.length };
      continue;
    }

    if (/^<table(?:[ \t][^>]*)?>[ \t]*$/u.test(trimmed)) {
      tableDepth += 1;
    } else if (/^<callout(?:[ \t][^>]*)?>[ \t]*$/u.test(trimmed)) {
      calloutDepth += 1;
      activeListIndents = new Set();
    } else if (/^<\/callout>[ \t]*$/u.test(trimmed)) {
      calloutDepth -= 1;
      if (calloutDepth < 0) {
        fail("INVALID_NOTION_BLOCK_HIERARCHY", "Notion Callout 结束标签缺少开始标签");
      }
      activeListIndents = new Set();
    }
  }
};

const decodeXml = (value: string): string =>
  value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

const encodeXml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const isHttpsUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.length > 0 &&
      url.username.length === 0 &&
      url.password.length === 0
    );
  } catch {
    return false;
  }
};

const transformNotionCallouts = (markdown: string): string =>
  markdown.replace(
    /^<callout([^>]*)>\r?\n([\s\S]*?)^<\/callout>[ \t]*$/gmu,
    (_match, rawAttributes: string, rawBody: string) => {
      const attributes = rawAttributes.trim();
      const iconMatch = /^icon="([^"]+)"$/u.exec(attributes);
      if (attributes.length > 0 && !iconMatch) {
        return fail(
          "UNSUPPORTED_NOTION_CALLOUT_ATTRIBUTES",
          `Notion Callout 只允许 icon 属性：${attributes}`,
        );
      }

      const body = rawBody
        .split(/\r?\n/u)
        .map((line) => {
          if (line.length === 0) {
            return "";
          }
          if (!line.startsWith("\t")) {
            return fail("INVALID_NOTION_CALLOUT", "Notion Callout 内容必须使用 Tab 缩进");
          }
          return line.slice(1);
        })
        .join("\n");
      const bodyWithBreaks = replaceUnescapedLiteral(body, "<br>", "\\\n");
      const icon = iconMatch?.[1];
      const directiveAttributes = icon === undefined ? "" : `{icon="${decodeXml(icon)}"}`;
      return `:::callout${directiveAttributes}\n${bodyWithBreaks}\n:::`;
    },
  );

const tableCellMarkdown = (rawCell: string): string => {
  if (rawCell !== rawCell.trim()) {
    return fail("UNSUPPORTED_NOTION_TABLE_CELL_WHITESPACE", "表格单元格首尾空白无法可逆保存");
  }
  if (rawCell.includes("\n") || rawCell.includes("<br>")) {
    return fail("UNSUPPORTED_NOTION_TABLE_CELL", "表格单元格不得包含换行");
  }
  const value = decodeXml(rawCell);
  const { diagnostics, tree } = parseProjectMarkdown(value);
  const paragraph = tree.children[0];
  if (
    diagnostics.length > 0 ||
    tree.children.length !== 1 ||
    !paragraph ||
    paragraph.type !== "paragraph"
  ) {
    return fail("UNSUPPORTED_NOTION_TABLE_CELL", "表格单元格只能包含可逆的单行富文本");
  }
  const allowed = new Set([
    "paragraph",
    "text",
    "strong",
    "emphasis",
    "delete",
    "inlineCode",
    "link",
    "inlineMath",
  ]);
  const assertAllowed = (node: RootContent | PhrasingContent): void => {
    if (!allowed.has(node.type)) {
      fail("UNSUPPORTED_NOTION_TABLE_CELL", `表格单元格不支持 ${node.type}`);
    }
    if ("children" in node) {
      for (const child of node.children) {
        assertAllowed(child);
      }
    }
  };
  assertAllowed(paragraph);
  const serialized = stringifyRoot([paragraph]);
  let escaped = "";
  for (let index = 0; index < serialized.length; index += 1) {
    const character = serialized[index] as string;
    escaped += character === "|" && !isEscapedAt(serialized, index) ? "\\|" : character;
  }
  return escaped;
};

const transformNotionTables = (markdown: string): string =>
  markdown.replace(
    /^<table([^>]*)>\r?\n([\s\S]*?)^<\/table>[ \t]*$/gmu,
    (_match, rawAttributes: string, rawRows: string) => {
      const attributes = rawAttributes.trim();
      if (attributes !== 'header-row="true"') {
        return fail(
          "UNSUPPORTED_NOTION_TABLE_ATTRIBUTES",
          'Notion 表格必须且只能声明 header-row="true"',
        );
      }

      const rows: string[][] = [];
      const rowPattern = /^\t<tr>\r?\n([\s\S]*?)^\t<\/tr>[ \t]*$/gmu;
      if (rawRows.replace(rowPattern, "").trim().length > 0) {
        return fail("INVALID_NOTION_TABLE", "Notion 表格包含未登记的行级结构");
      }
      for (const rowMatch of rawRows.matchAll(rowPattern)) {
        const rawCells = rowMatch[1];
        if (rawCells === undefined) {
          return fail("INVALID_NOTION_TABLE", "Notion 表格行内容无法解析");
        }
        const cells: string[] = [];
        const cellPattern = /^\t\t<td>([\s\S]*?)<\/td>[ \t]*$/gmu;
        if (rawCells.replace(cellPattern, "").trim().length > 0) {
          return fail("INVALID_NOTION_TABLE", "Notion 表格行包含未登记的单元格结构");
        }
        for (const cellMatch of rawCells.matchAll(cellPattern)) {
          const rawCell = cellMatch[1];
          if (rawCell === undefined) {
            return fail("INVALID_NOTION_TABLE", "Notion 表格单元格无法解析");
          }
          cells.push(tableCellMarkdown(rawCell));
        }
        if (cells.length === 0) {
          return fail("INVALID_NOTION_TABLE", "Notion 表格行至少需要一个单元格");
        }
        rows.push(cells);
      }

      if (rows.length === 0) {
        return fail("INVALID_NOTION_TABLE", "Notion 表格至少需要表头行");
      }
      const firstRow = rows[0];
      if (!firstRow) {
        return fail("INVALID_NOTION_TABLE", "Notion 表格至少需要表头行");
      }
      const width = firstRow.length;
      if (rows.some((row) => row.length !== width)) {
        return fail("INVALID_NOTION_TABLE", "Notion 表格每行的单元格数量必须一致");
      }

      const header = `| ${firstRow.join(" | ")} |`;
      const separator = `| ${firstRow.map(() => "---").join(" | ")} |`;
      return [header, separator, ...rows.slice(1).map((row) => `| ${row.join(" | ")} |`)].join(
        "\n",
      );
    },
  );

const mapNotionImages = (markdown: string, media: MediaMapping): string =>
  markdown.replace(
    /!\[([^\]]*)\]\((\S+?)(?:[ \t]+"([^"]*)")?\)/gu,
    (match, alt: string, url: string, title: string | undefined, offset: number) => {
      if (isEscapedAt(markdown, offset)) {
        return match;
      }
      if (title !== undefined) {
        return fail(
          "UNSUPPORTED_NOTION_RESOURCE_TITLE",
          "Notion Enhanced Markdown 图片不支持独立 title 字段",
        );
      }
      if (!isHttpsUrl(url)) {
        return fail("NOTION_MEDIA_HTTPS_REQUIRED", `Notion 图片必须使用 HTTPS URL：${url}`);
      }
      const projectPath = media.fromNotionUrl(url);
      if (!projectPath) {
        return fail("NOTION_MEDIA_MAPPING_REQUIRED", `Notion 图片没有持久化媒体映射：${url}`);
      }
      return `![${alt}](${projectPath})`;
    },
  );

const rejectRemainingNotionTags = (markdown: string): void => {
  for (const match of markdown.matchAll(/<\/?[A-Za-z][^>\n]*>/gu)) {
    if (isEscapedAt(markdown, match.index ?? 0)) {
      continue;
    }
    const tag = match[0];
    if (!/^<(?:https?:\/\/|mailto:)/iu.test(tag)) {
      fail("UNSUPPORTED_NOTION_TAG", `不支持 Notion Enhanced Markdown 标签：${tag}`);
    }
  }
};

const transformNotionAutolinks = (markdown: string): string =>
  markdown.replace(
    /<((?:https?:\/\/|mailto:)[^<>\s]+)>/giu,
    (match, url: string, offset: number) =>
      isEscapedAt(markdown, offset) ? match : `[${url}](${url})`,
  );

const transformNotionPrefixedBreaks = (markdown: string): string => {
  const hasTrailingNewline = /\r?\n$/u.test(markdown);
  const lines = markdown.split(/\r?\n/u);
  if (hasTrailingNewline) {
    lines.pop();
  }
  const quotePattern = /^([ \t]*>[ \t]?)(.*)$/u;
  const quoteAwareLines: string[] = [];
  for (const [index, line] of lines.entries()) {
    const quote = quotePattern.exec(line);
    const nextLine = lines[index + 1] ?? "";
    quoteAwareLines.push(
      quote
        ? `${quote[1]}${replaceUnescapedLiteral(quote[2] ?? "", "<br>", `\\\n${quote[1]}`)}`
        : line,
    );
    if (quote && quotePattern.test(nextLine)) {
      quoteAwareLines.push("");
    }
  }
  const withQuoteBreaks = `${quoteAwareLines.join("\n")}${hasTrailingNewline ? "\n" : ""}`;
  return withQuoteBreaks.replace(
    /^([ \t]*)([-+*]|\d+\.)([ \t]+(?:\[[ xX]\][ \t]+)?)(.*)$/gmu,
    (_match, indentation: string, marker: string, spacing: string, content: string) => {
      const continuation = `${indentation}${" ".repeat(marker.length + spacing.length)}`;
      return `${indentation}${marker}${spacing}${replaceUnescapedLiteral(
        content,
        "<br>",
        `\\\n${continuation}`,
      )}`;
    },
  );
};

interface ProtectedMarkdown {
  readonly restore: (markdown: string) => string;
  readonly value: string;
}

const protectCode = (markdown: string): ProtectedMarkdown => {
  let tokenPrefix = "AIDENBLOGPROTECTEDCODE";
  while (markdown.includes(tokenPrefix)) {
    tokenPrefix += "X";
  }
  const protectedValues: string[] = [];
  const protectAtom = (value: string): string => {
    const token = `${tokenPrefix}${protectedValues.length}TOKEN`;
    protectedValues.push(value);
    return token;
  };
  const protectPreservingLines = (value: string): string =>
    value.replace(/[^\r\n]+/gu, (lineContent) => {
      const indentation = /^[ \t]*/u.exec(lineContent)?.[0] ?? "";
      const content = lineContent.slice(indentation.length);
      return content.length === 0 ? lineContent : `${indentation}${protectAtom(content)}`;
    });

  const lines = markdown.split(/(?<=\n)/u);
  const fencedParts: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const openingFence = /^[ \t]*(`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)/u.exec(line)?.[1];
    if (!openingFence) {
      fencedParts.push(line);
      continue;
    }

    const fenceCharacter = openingFence[0];
    const closingPattern = new RegExp(
      `^[ \\t]*${fenceCharacter}{${openingFence.length},}[ \\t]*(?:\\r?\\n|$)`,
      "u",
    );
    const block = [line];
    while (index + 1 < lines.length) {
      index += 1;
      const nextLine = lines[index] ?? "";
      block.push(nextLine);
      if (closingPattern.test(nextLine)) {
        break;
      }
    }
    fencedParts.push(protectPreservingLines(block.join("")));
  }

  const value = fencedParts
    .join("")
    .replace(/(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/gu, (codeSpan) => protectPreservingLines(codeSpan));
  return {
    value,
    restore(protectedMarkdown) {
      return protectedValues.reduce(
        (result, protectedValue, index) =>
          result.replaceAll(
            `${tokenPrefix}${index}TOKEN`,
            (_match, offset: number, source: string) => {
              const lineStart = source.lastIndexOf("\n", offset) + 1;
              const lineEnd = source.indexOf("\n", offset);
              const line = source.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
              return line.trimStart().startsWith("|")
                ? decodeXml(protectedValue).replaceAll("|", "\\|")
                : protectedValue;
            },
          ),
        protectedMarkdown,
      );
    },
  };
};

export const fromNotionMarkdown = (
  notionMarkdown: string,
  options: NotionMarkdownOptions,
): string => {
  if (/\\<(?:https?\\?:\/\/|mailto\\?:)[^<>\s]+(?:\\)?>/iu.test(notionMarkdown)) {
    fail(
      "UNSUPPORTED_NOTION_ESCAPED_AUTOLINK",
      "转义自动链接无法跨 Astro 与 Notion 可逆渲染；请改写为普通文字或显式链接",
    );
  }
  validateNotionBlockHierarchy(notionMarkdown);
  const protectedMarkdown = protectCode(notionMarkdown);
  const withoutEmptyBlocks = protectedMarkdown.value.replace(
    /^[ \t]*<empty-block\/>[ \t]*(?:\r?\n)?/gmu,
    "",
  );
  const withCallouts = transformNotionCallouts(withoutEmptyBlocks);
  const withTables = transformNotionTables(withCallouts);
  const withPrefixedBreaks = transformNotionPrefixedBreaks(withTables);
  const withBreaks = replaceUnescapedLiteral(withPrefixedBreaks, "<br>", "\\\n");
  const withLocalImages = mapNotionImages(withBreaks, options.media);
  const withResourceLinks = transformNotionAutolinks(withLocalImages);
  rejectRemainingNotionTags(withResourceLinks);
  const restored = protectedMarkdown.restore(withResourceLinks);
  return normalizeProjectMarkdown(
    restored,
    options.slug === undefined ? {} : { slug: options.slug },
  );
};

const stringifyRoot = (children: readonly RootContent[]): string =>
  createMarkdownProcessor()
    .stringify({ children: [...children], type: "root" })
    .trimEnd();

const stringifyTableCell = (cell: TableCell): string => {
  const paragraph: RootContent = {
    children: cell.children as PhrasingContent[],
    type: "paragraph",
  };
  return encodeXml(stringifyRoot([paragraph]));
};

const tableToNotion = (table: Table): string => {
  const rows = table.children
    .map((row) => {
      const cells = row.children
        .map((cell) => `\t\t<td>${stringifyTableCell(cell)}</td>`)
        .join("\n");
      return `\t<tr>\n${cells}\n\t</tr>`;
    })
    .join("\n");
  return `<table header-row="true">\n${rows}\n</table>`;
};

const hasSpecialDescendant = (node: RootContent): boolean => {
  const generic = node as RootContent & { children?: readonly RootContent[] };
  return (
    generic.children?.some(
      (child) =>
        child.type === "table" ||
        child.type === "containerDirective" ||
        hasSpecialDescendant(child),
    ) ?? false
  );
};

const stringifyNotionNode = (node: RootContent): string => {
  const source = stringifyRoot([node]);
  let token = "AIDENBLOGNOTIONHARDBREAKTOKEN";
  while (source.includes(token)) {
    token += "X";
  }
  const clone = structuredClone(node) as unknown as MutableNode;
  const escapedAutolinks = new Map<string, string>();
  const replaceBreaks = (current: MutableNode): void => {
    if (current.type === "text" && current.value) {
      current.value = current.value.replace(
        /<((?:https?:\/\/|mailto:)[^<>\s]+)>/giu,
        (_match, url: string) => {
          let autolinkToken = `AIDENBLOGESCAPEDAUTOLINK${escapedAutolinks.size}TOKEN`;
          while (source.includes(autolinkToken)) {
            autolinkToken += "X";
          }
          escapedAutolinks.set(autolinkToken, `\\<${url}\\>`);
          return autolinkToken;
        },
      );
    }
    if (!current.children) {
      return;
    }
    current.children = current.children.map((child) => {
      if (child.type === "break") {
        return { type: "text", value: token };
      }
      replaceBreaks(child);
      return child;
    });
  };
  replaceBreaks(clone);
  let rendered = stringifyRoot([clone as unknown as RootContent]).replaceAll(token, "<br>");
  for (const [autolinkToken, escapedAutolink] of escapedAutolinks) {
    rendered = rendered.replaceAll(autolinkToken, escapedAutolink);
  }
  return rendered;
};

const paragraphToNotion = (paragraph: Paragraph): string =>
  stringifyNotionNode(paragraph).replaceAll("\n", " ");

const indentNotionBlock = (block: string): string =>
  block
    .split("\n")
    .map((line) => `\t${line}`)
    .join("\n");

const listItemToNotion = (item: ListItem, ordered: boolean, ordinal: number): string => {
  const [first, ...children] = item.children;
  if (!first || first.type !== "paragraph") {
    return fail("UNSUPPORTED_LIST_ITEM", "列表项必须以富文本段落开始");
  }
  if (children.some((child) => child.type === "table" || child.type === "containerDirective")) {
    return fail("UNSUPPORTED_NOTION_NESTING", "列表项内暂不允许嵌套 Table 或 Callout");
  }

  const checked = item.checked;
  const marker =
    checked == null ? (ordered ? `${ordinal}. ` : "- ") : `- [${checked ? "x" : " "}] `;
  const lines = [`${marker}${paragraphToNotion(first)}`];
  for (const child of children) {
    lines.push(indentNotionBlock(renderNotionBlock(child)));
  }
  return lines.join("\n");
};

const listToNotion = (list: List): string => {
  const ordered = list.ordered === true;
  const start = list.start ?? 1;
  return list.children
    .map((item, index) => listItemToNotion(item, ordered, start + index))
    .join("\n");
};

function renderNotionBlock(node: RootContent): string {
  if (node.type === "paragraph") {
    return paragraphToNotion(node);
  }
  if (node.type === "list") {
    return listToNotion(node);
  }
  if (node.type === "blockquote") {
    const paragraph = node.children[0];
    if (!paragraph || paragraph.type !== "paragraph" || node.children.length !== 1) {
      return fail("UNSUPPORTED_BLOCKQUOTE_STRUCTURE", "引用只允许包含一个富文本段落");
    }
    return `> ${paragraphToNotion(paragraph)}`;
  }
  if (node.type === "table") {
    return tableToNotion(node);
  }
  if (node.type === "containerDirective") {
    const directive = node as unknown as DirectiveNode;
    if (directive.name !== "callout") {
      return fail("UNSUPPORTED_DIRECTIVE", `不支持指令 ${directive.name ?? ""}`);
    }
    const attributes = directive.attributes ?? {};
    const icon = attributes.icon;
    const attribute = icon ? ` icon="${encodeXml(icon)}"` : "";
    const body = renderNotionBlocks(directive.children)
      .split("\n")
      .map((line) => `\t${line}`)
      .join("\n");
    return `<callout${attribute}>\n${body}\n</callout>`;
  }
  if (hasSpecialDescendant(node)) {
    return fail(
      "UNSUPPORTED_NOTION_NESTING",
      "Callout 和表格只能作为文章顶层 Block 与 Notion 互转",
    );
  }
  return stringifyNotionNode(node);
}

const renderNotionBlocks = (children: readonly RootContent[]): string =>
  children.map(renderNotionBlock).join("\n\n");

const mapProjectImages = (node: Root | RootContent, media: MediaMapping): void => {
  if (node.type === "image") {
    const notionUrl = media.toNotionUrl(node.url);
    if (notionUrl !== undefined && !isHttpsUrl(notionUrl)) {
      fail("NOTION_MEDIA_HTTPS_REQUIRED", `永久 Notion 图片映射必须使用 HTTPS：${notionUrl}`);
    }
    node.url =
      notionUrl ??
      fail("PROJECT_MEDIA_MAPPING_REQUIRED", `Git 图片没有永久 Notion URL 映射：${node.url}`);
  }

  if ("children" in node) {
    for (const child of node.children) {
      mapProjectImages(child as RootContent, media);
    }
  }
};

export const toNotionMarkdown = (
  projectMarkdown: string,
  options: NotionMarkdownOptions,
): string => {
  const validationOptions = options.slug === undefined ? {} : { slug: options.slug };
  const normalized = normalizeProjectMarkdown(projectMarkdown, validationOptions);
  const { tree } = parseProjectMarkdown(normalized, validationOptions);
  mapProjectImages(tree, options.media);
  return `${renderNotionBlocks(tree.children)}\n`;
};
