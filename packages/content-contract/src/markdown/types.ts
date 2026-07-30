import type { Root } from "mdast";

import type { ContentDiagnostic } from "../errors";

export interface MarkdownValidationOptions {
  readonly slug?: string;
}

export interface ParsedProjectMarkdown {
  readonly diagnostics: readonly ContentDiagnostic[];
  readonly tree: Root;
}
