import { ContentContractError } from "../errors";
import { createMarkdownProcessor } from "./processor";
import type { MarkdownValidationOptions } from "./types";
import { parseProjectMarkdown, validateProjectMarkdown } from "./validate";

export { validateProjectMarkdown };

export const normalizeProjectMarkdown = (
  markdown: string,
  options: MarkdownValidationOptions = {},
): string => {
  const { diagnostics, tree } = parseProjectMarkdown(markdown, options);
  if (diagnostics.length > 0) {
    throw new ContentContractError(
      "MARKDOWN_VALIDATION_FAILED",
      `Markdown 包含 ${diagnostics.length} 个不受支持或不安全的节点`,
      diagnostics,
    );
  }

  return createMarkdownProcessor().stringify(tree);
};
