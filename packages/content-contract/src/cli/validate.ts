import { validateContentRepository } from "../node/files";

const diagnostics = await validateContentRepository(process.cwd());
if (diagnostics.length === 0) {
  console.log("内容契约校验通过。");
} else {
  for (const diagnostic of diagnostics) {
    const location =
      diagnostic.line === undefined
        ? diagnostic.source
        : `${diagnostic.source}:${diagnostic.line}${diagnostic.column ? `:${diagnostic.column}` : ""}`;
    const path = diagnostic.path?.length ? ` [${diagnostic.path.join(".")}]` : "";
    console.error(`${location ?? "content"} ${diagnostic.code}${path}: ${diagnostic.message}`);
  }
  process.exitCode = 1;
}
