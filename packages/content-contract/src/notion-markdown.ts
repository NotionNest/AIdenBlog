import type { PhrasingContent, Root, RootContent, Table, TableCell } from "mdast";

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

const fail = (code: string, message: string): never => {
  throw new ContentContractError(code, message, [{ code, message }]);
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

const transformNotionCallouts = (markdown: string): string =>
  markdown.replace(
    /^[ \t]*<callout([^>]*)>\r?\n([\s\S]*?)^[ \t]*<\/callout>[ \t]*$/gmu,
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
        .join("\n")
        .replaceAll("<br>", "\\\n");
      const directiveAttributes = iconMatch ? `{icon="${iconMatch[1]}"}` : "";
      return `:::callout${directiveAttributes}\n${body}\n:::`;
    },
  );

const tableCellMarkdown = (rawCell: string): string => {
  const value = decodeXml(rawCell.trim());
  if (value.includes("\n") || value.includes("|")) {
    return fail("UNSUPPORTED_NOTION_TABLE_CELL", "表格单元格不得包含换行或未转义竖线");
  }
  return value.replaceAll("\\", "\\\\");
};

const transformNotionTables = (markdown: string): string =>
  markdown.replace(
    /^[ \t]*<table([^>]*)>\r?\n([\s\S]*?)^[ \t]*<\/table>[ \t]*$/gmu,
    (_match, rawAttributes: string, rawRows: string) => {
      const attributes = rawAttributes.trim();
      if (attributes !== 'header-row="true"') {
        return fail(
          "UNSUPPORTED_NOTION_TABLE_ATTRIBUTES",
          'Notion 表格必须且只能声明 header-row="true"',
        );
      }

      const rows: string[][] = [];
      const rowPattern = /^[ \t]*<tr>\r?\n([\s\S]*?)^[ \t]*<\/tr>[ \t]*$/gmu;
      for (const rowMatch of rawRows.matchAll(rowPattern)) {
        const rawCells = rowMatch[1];
        if (rawCells === undefined) {
          return fail("INVALID_NOTION_TABLE", "Notion 表格行内容无法解析");
        }
        const cells: string[] = [];
        const cellPattern = /^[ \t]*<td>([\s\S]*?)<\/td>[ \t]*$/gmu;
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
    (_match, alt: string, url: string, title: string | undefined) => {
      const projectPath = media.fromNotionUrl(url);
      if (!projectPath) {
        return fail("NOTION_MEDIA_MAPPING_REQUIRED", `Notion 图片没有持久化媒体映射：${url}`);
      }
      return `![${alt}](${projectPath}${title === undefined ? "" : ` "${title}"`})`;
    },
  );

const rejectRemainingNotionTags = (markdown: string): void => {
  const tag = /<\/?[A-Za-z][^>\n]*>/u.exec(markdown)?.[0];
  if (tag) {
    fail("UNSUPPORTED_NOTION_TAG", `不支持 Notion Enhanced Markdown 标签：${tag}`);
  }
};

export const fromNotionMarkdown = (
  notionMarkdown: string,
  options: NotionMarkdownOptions,
): string => {
  const withoutEmptyBlocks = notionMarkdown.replace(
    /^[ \t]*<empty-block\/>[ \t]*(?:\r?\n)?/gmu,
    "",
  );
  const withCallouts = transformNotionCallouts(withoutEmptyBlocks);
  const withTables = transformNotionTables(withCallouts);
  const withBreaks = withTables.replaceAll("<br>", "\\\n");
  const withLocalImages = mapNotionImages(withBreaks, options.media);
  rejectRemainingNotionTags(withLocalImages);
  return normalizeProjectMarkdown(
    withLocalImages,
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

const renderNotionBlock = (node: RootContent): string => {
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
  return stringifyRoot([node]).replaceAll("\\\n", "<br>");
};

const renderNotionBlocks = (children: readonly RootContent[]): string =>
  children.map(renderNotionBlock).join("\n\n");

const mapProjectImages = (node: Root | RootContent, media: MediaMapping): void => {
  if (node.type === "image") {
    const notionUrl = media.toNotionUrl(node.url);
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
