export interface ContentDiagnostic {
  readonly code: string;
  readonly column?: number;
  readonly line?: number;
  readonly message: string;
  readonly path?: readonly (number | string)[];
  readonly source?: string;
}

export class ContentContractError extends Error {
  readonly code: string;
  readonly diagnostics: readonly ContentDiagnostic[];

  constructor(code: string, message: string, diagnostics: readonly ContentDiagnostic[] = []) {
    super(`${code}: ${message}`);
    this.name = "ContentContractError";
    this.code = code;
    this.diagnostics = diagnostics;
  }
}
