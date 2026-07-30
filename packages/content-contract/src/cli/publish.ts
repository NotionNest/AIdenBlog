import { resolve } from "node:path";

import { ContentContractError } from "../errors";
import { publishArticleFile } from "../node/files";

const [path, ...extraArguments] = process.argv.slice(2);
if (!path || extraArguments.length > 0) {
  console.error("用法：pnpm content:publish -- <文章 Markdown 路径>");
  process.exitCode = 1;
} else {
  try {
    await publishArticleFile(process.cwd(), resolve(process.cwd(), path));
    console.log(`文章发布状态已规范化：${path}`);
  } catch (error) {
    if (error instanceof ContentContractError) {
      console.error(error.message);
      for (const diagnostic of error.diagnostics) {
        console.error(`${diagnostic.code}: ${diagnostic.message}`);
      }
    } else {
      console.error(error instanceof Error ? error.message : "文章发布失败");
    }
    process.exitCode = 1;
  }
}
