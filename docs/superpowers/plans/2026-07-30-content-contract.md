# AIdenBlog 内容契约详细实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> `superpowers:subagent-driven-development` (recommended) or
> `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** 完整实现 `docs/content-model.md` 与 `docs/readiness.md#42-内容契约`
规定的可复用内容契约，并让真实文章、命令行校验和 Notion Enhanced Markdown
双向 Fixtures 使用同一套规则。

**Architecture:** `packages/content-contract` 保持与 Astro、Notion SDK 和 Cloudflare
Runtime 解耦，内部按元数据 Schema、枚举、Markdown AST、规范化/Hash 和文章集合校验拆分。
文件系统读写只放在 Node CLI 层；核心转换通过显式媒体映射接口处理 Git 根相对路径与
Notion 永久 HTTPS URL，不提供静默兜底。

**Tech Stack:** TypeScript strict、Zod 4、Unified/Remark、MDAST、YAML、Web Crypto
SHA-256、Vitest、Node.js 24。

---

## 验收清单

- [x] Frontmatter 的合法、非法和跨字段组合均有测试。
- [x] 首批内容只允许 `zh-CN`，时间统一规范化为 UTC `Z`。
- [x] Notion Status、Sync Status、Sync Mode 映射双向完整且未知值失败。
- [x] 标签执行 NFC、trim、重复检测和 Unicode code point 排序。
- [x] Slug、Aliases、Notion ID、Git Path、媒体路径和文章集合唯一性可校验。
- [x] 支持标题 1–4、段落、粗体、斜体、删除线、行内代码、链接、列表、待办、
      引用、Callout、带语言代码块、图片说明、表格、行内/块级公式和分割线。
- [x] MDX import/export/表达式/JSX、原始 HTML、未知 Notion 标签和不受支持结构明确失败。
- [x] Notion → Git → Notion 与 Git → Notion → Git Fixtures 达到规范化语义等价。
- [x] 内容 Hash 只包含文档规定字段，排除系统身份和运行字段，并具有确定性。
- [x] `pnpm content:validate` 校验真实文章的 Schema、语法、链接、媒体和唯一性。
- [x] `pnpm content:publish -- <path>` 只允许 review → published，确定性写入首次发布时间。
- [x] `pnpm check` 包含正式内容校验。

### Task 0：修复被忽略的 Release Workspace

**Files:**

- Modify: `.gitignore`
- Add: `packages/release/package.json`
- Add: `packages/release/tsconfig.json`
- Add: `packages/release/src/contracts.ts`
- Verify: `pnpm-lock.yaml`

- [x] 将递归 `release/` 忽略规则收窄为只忽略根目录 `/release/`。
- [x] 正式跟踪基础阶段已经声明的 `@aidenblog/release` Workspace。
- [x] 运行 frozen install，确认锁文件保留 `packages/release` importer 且六个 Workspace 均可见。
- [x] 运行 `pnpm check` 和 `pnpm test`。
- [x] 使用中文标题和中文正文提交本任务。

### Task 1：固定依赖与公共类型

**Files:**

- Modify: `packages/content-contract/package.json`
- Modify: `pnpm-lock.yaml`
- Create: `packages/content-contract/src/constants.ts`
- Create: `packages/content-contract/src/errors.ts`
- Modify: `packages/content-contract/src/index.ts`
- Test: `packages/content-contract/src/mappings.test.ts`

- [x] 编写枚举往返与未知值失败测试。
- [x] 运行 `pnpm vitest run packages/content-contract/src/mappings.test.ts`，确认因导出缺失而失败。
- [x] 添加精确版本的 Unified/Remark、YAML 和 MDAST 直接依赖。
- [x] 实现状态、同步状态、同步模式常量、类型和双向映射。
- [x] 再次运行测试并确认通过。
- [x] 使用中文标题和中文正文提交本任务。

### Task 2：完成 Frontmatter Schema 与规范化

**Files:**

- Modify: `packages/content-contract/src/article-schema.ts`
- Replace: `packages/content-contract/src/article-schema.test.ts`
- Create: `packages/content-contract/src/metadata.ts`
- Test: `packages/content-contract/src/metadata.test.ts`

- [x] 先写标题长度、条件必填、中文语言、日期、Slug、Aliases、标签和封面路径的失败测试。
- [x] 运行定向测试并确认失败原因来自规则缺失。
- [x] 实现 Zod Schema、UTC 时间转换和确定性元数据规范化。
- [x] 测试 `idea`、`drafting`、`review`、`published`、`archived` 的合法与非法组合。
- [x] 验证标签 NFC 和 Unicode code point 排序不依赖 locale。
- [x] 运行内容契约测试并确认通过。
- [x] 使用中文标题和中文正文提交本任务。

### Task 3：实现 Markdown AST 安全校验与规范化

**Files:**

- Create: `packages/content-contract/src/markdown/processor.ts`
- Create: `packages/content-contract/src/markdown/validate.ts`
- Create: `packages/content-contract/src/markdown/normalize.ts`
- Create: `packages/content-contract/src/markdown/types.ts`
- Test: `packages/content-contract/src/markdown/normalize.test.ts`

- [x] 为全部允许节点编写表驱动测试。
- [x] 为 h5/h6、无语言代码块、危险链接、原始 HTML、MDX ESM/JSX/表达式编写失败测试。
- [x] 运行测试并确认缺少处理器导致 RED。
- [x] 使用 Remark GFM、Math、Directive 和 MDX 构建单一处理器。
- [x] 只允许已登记 `callout` directive；错误包含节点类型和位置。
- [x] 以固定序列化选项规范化换行、列表、表格、公式和文件末尾换行。
- [x] 运行测试并确认通过。
- [x] 使用中文标题和中文正文提交本任务。

### Task 4：实现 Notion Enhanced Markdown 双向转换与 Fixtures

**Files:**

- Create: `packages/content-contract/src/notion-markdown.ts`
- Create: `packages/content-contract/src/notion-markdown.test.ts`
- Create: `tests/fixtures/content-contract/headings-inline.{notion,project}.md`
- Create: `tests/fixtures/content-contract/lists-tasks.{notion,project}.md`
- Create: `tests/fixtures/content-contract/quote-callout.{notion,project}.md`
- Create: `tests/fixtures/content-contract/code-math.{notion,project}.md`
- Create: `tests/fixtures/content-contract/image-table-divider.{notion,project}.md`

- [x] 先创建覆盖全部受支持结构的成对 Fixture。
- [x] 编写两个方向的往返语义等价测试和未知标签、颜色、临时媒体 URL失败测试。
- [x] 运行测试并确认转换 API 缺失导致 RED。
- [x] 实现 `<callout>` ↔ `:::callout`、`<table>` ↔ GFM table、`<br>` ↔ hard break。
- [x] 通过必填媒体映射器转换 Git 本地媒体与 Notion 永久 URL。
- [x] 未知标签、`<unknown>`、`<empty-block/>` 以外的未登记结构必须失败；
      `<empty-block/>` 按迁移规范确定性移除。
- [x] 运行双向 Fixture 测试并确认规范化语义等价。
- [x] 使用中文标题和中文正文提交本任务。

### Task 5：实现文章文档、稳定 Hash 与集合校验

**Files:**

- Create: `packages/content-contract/src/article-document.ts`
- Create: `packages/content-contract/src/article-document.test.ts`
- Create: `packages/content-contract/src/content-hash.ts`
- Create: `packages/content-contract/src/content-hash.test.ts`
- Create: `packages/content-contract/src/collection.ts`
- Create: `packages/content-contract/src/collection.test.ts`

- [x] 编写 frontmatter 解析/固定字段顺序/规范输出测试。
- [x] 编写 Hash 包含字段、排除字段、标签顺序和换行等价测试。
- [x] 编写跨文章 Slug、Alias、Notion ID、Git Path 冲突测试。
- [x] 运行定向测试并确认 API 缺失导致 RED。
- [x] 实现规范文章文档、Web Crypto SHA-256 和集合诊断。
- [x] 确保校验返回全部可定位错误，不在首个文件错误后静默跳过其余文件。
- [x] 运行测试并确认通过。
- [x] 使用中文标题和中文正文提交本任务。

### Task 6：实现正式内容命令并校验真实文章

**Files:**

- Create: `packages/content-contract/src/node/files.ts`
- Create: `packages/content-contract/src/node/files.test.ts`
- Create: `packages/content-contract/src/cli/validate.ts`
- Create: `packages/content-contract/src/cli/publish.ts`
- Create: `packages/content-contract/src/publish.ts`
- Create: `packages/content-contract/src/publish.test.ts`
- Modify: `package.json`

- [x] 为目录扫描、媒体存在性、博客内部链接和 publish 状态转换编写失败测试。
- [x] 运行测试并确认命令能力缺失导致 RED。
- [x] 实现 `content:validate`，失败时输出文件、字段/节点和原因并返回非零退出码。
- [x] 实现幂等的 `review → published` 发布转换；其他状态拒绝，首次时间不重写。
- [x] 把 `content:validate` 接入 `pnpm check`。
- [x] 对三篇真实文章执行内容校验并修正任何被新契约揭示的真实问题。
- [x] 使用中文标题和中文正文提交本任务。

### Task 7：更新文档并完成阶段验收

**Files:**

- Modify: `docs/content-model.md`
- Modify: `docs/development.md`
- Modify: `docs/readiness.md`
- Modify: `tests/fixtures/README.md`
- Modify: `docs/superpowers/plans/2026-07-30-content-contract.md`

- [x] 将首批语言约束、Callout 项目语法、Fixture 位置、Hash 编码和命令行为写入权威文档。
- [x] 在 `docs/readiness.md` 标记内容契约完成，并列出稳定的文件与验收证据。
- [x] 勾选本计划所有已完成项目。
- [x] 运行 `pnpm install --frozen-lockfile`。
- [x] 运行 `pnpm check`、`pnpm test`、`pnpm build` 和 `pnpm test:e2e`。
- [x] 连续运行两次 `pnpm content:validate`，证明相同输入幂等且工作树不变化。
- [x] 运行 `git diff --check` 并审计相对 `main` 的完整 Diff。
- [x] 使用中文标题和中文正文提交文档与验收证据。
- [x] 推送分支、创建受保护 PR，等待 CI 与 Gitleaks，通过后合并。
- [x] 同步本地 `main`，对合并 Commit 再次执行完成审计。

最终证据：受保护的 [PR #4](https://github.com/NotionNest/AIdenBlog/pull/4)
在 CI 与 Gitleaks 通过后合并为 `5a327eaded235791adcc749b0e315b500da798b4`；
本地 `main` 随后完成 frozen install、177 项测试、检查、构建和连续两次内容校验，
工作树与 Diff Hash 保持不变。
