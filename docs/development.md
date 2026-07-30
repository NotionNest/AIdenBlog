# AIdenBlog 开发与工程约定

## 1. 固定技术栈

| 领域                | 决策                                               |
| ------------------- | -------------------------------------------------- |
| JavaScript Runtime  | Node.js 24 LTS                                     |
| 包管理器            | pnpm 11；`packageManager` 字段锁定精确版本         |
| Workspace           | pnpm workspace                                     |
| 网站                | Astro 7，静态输出                                  |
| 语言                | TypeScript strict                                  |
| 内容                | Astro Content Collections、Markdown；首批禁止 MDX  |
| 样式                | Tailwind CSS 4、CSS 设计令牌、Tailwind Typography  |
| Markdown            | Astro/remark/rehype、GFM、KaTeX、Shiki             |
| 搜索                | Pagefind，在 Astro build 后对同一个 `dist/` 建索引 |
| Sitemap             | `@astrojs/sitemap`                                 |
| RSS                 | `@astrojs/rss`                                     |
| 同步 Worker         | Cloudflare Workers、TypeScript                     |
| 单元与集成测试      | Vitest                                             |
| 浏览器与 Smoke Test | Playwright                                         |
| 静态检查            | Astro Check、ESLint、Prettier                      |

Astro、pnpm 及所有依赖的精确版本由 `pnpm-lock.yaml` 锁定。依赖升级只能通过独立 PR，必须运行完整校验，不使用 CI 中的浮动 `latest`。

网站不安装 React、Vue 或其他客户端框架作为默认依赖。只有确认存在 Astro 原生脚本无法合理实现的交互需求后，才通过架构变更引入。

## 2. 仓库结构

```text
.
├── apps/
│   ├── site/                       # Astro 静态网站
│   │   ├── public/
│   │   │   └── images/posts/
│   │   └── src/
│   │       ├── components/
│   │       ├── content/blog/
│   │       ├── layouts/
│   │       ├── pages/
│   │       ├── styles/
│   │       └── content.config.ts
│   └── sync-worker/                # Webhook、Queue、OIDC 协调 API
├── packages/
│   ├── content-contract/           # Schema、规范化、Hash、Markdown AST
│   ├── notion-sync/                # Notion API、三方比较、冲突与媒体同步
│   └── release/                    # Manifest、打包、部署验证
├── infra/
│   ├── nginx/                      # 生产和预发布虚拟主机模板
│   └── cloudflare/                 # Wrangler 配置与 D1 migrations
├── tests/
│   ├── fixtures/
│   └── e2e/
├── scripts/                        # 可复用的工程命令入口
├── docs/
├── pnpm-workspace.yaml
├── package.json
├── pnpm-lock.yaml
└── tsconfig.base.json
```

边界约束：

- `content-contract` 不依赖 Astro、Notion SDK 或 Cloudflare Runtime，可以在 Node、Worker 和测试中复用。
- `notion-sync` 依赖 `content-contract`，不包含 GitHub Actions YAML 或 UI。
- `release` 只处理构建输出、发布身份、文件清单和远端验证，不读取 Notion。
- `site` 不在构建期或运行时访问 Notion、D1、R2 私有对象或 GitHub API。
- `sync-worker` 不构建网站。

## 3. Astro 配置

`apps/site/astro.config.mjs` 固定满足：

- `output: "static"`；
- `site` 来自经过校验的 `PRIMARY_SITE_URL`；
- `trailingSlash: "always"`，公开 HTML URL 统一以 `/` 结尾；
- `build.format: "directory"`，生成与 Nginx、Pages 一致的目录式路由；
- `outDir` 指向仓库根目录 `dist/`；
- 启用 Sitemap、MDX 和 Tailwind CSS 4 Vite plugin；
- Markdown 启用 GFM、数学公式、KaTeX 和 Shiki；
- 构建时不请求 Notion。

`apps/site/src/content.config.ts` 使用 Astro Content Loader：

```ts
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { articleSchema } from "@aidenblog/content-contract";

const blog = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/content/blog",
  }),
  schema: articleSchema,
});

export const collections = { blog };
```

实际实现必须以当前 Astro 7 类型签名为准，并通过 `astro check`。第一阶段博客
Collection 只扫描 `.md`；`.mdx`、任意 JSX、import、export、表达式和原始 HTML
必须使内容校验失败。以后开放具体 MDX 结构前，必须先完成可逆转换规则和双向
Fixture。

## 4. 命令契约

根 `package.json` 必须提供：

| 命令                             | 职责                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `pnpm dev`                       | 启动 Astro 本地开发服务器                                                       |
| `pnpm check`                     | 顺序执行 Astro Check、TypeScript、ESLint、格式与内容校验                        |
| `pnpm test`                      | 执行全部单元和集成测试                                                          |
| `pnpm test:e2e`                  | 执行 Playwright 端到端测试                                                      |
| `pnpm content:validate`          | 校验 Schema、双向语法、链接、媒体和唯一性                                       |
| `pnpm content:publish -- <path>` | 设置首次 `publishedAt` 并把文章推进到可发布校验                                 |
| `pnpm sync:dry-run`              | 读取两端并输出计划，不产生任何写入                                              |
| `pnpm build`                     | 先执行内容校验，再执行唯一一次 Astro build，并在同一个 `dist/` 生成站点附属文件 |
| `pnpm release:prepare`           | 对已有 `dist/` 生成文件清单、发布身份和归档，不重新构建                         |
| `pnpm release:verify`            | 校验归档、文件清单和发布身份                                                    |

`pnpm content:validate` 按 Git Path 确定性扫描
`apps/site/src/content/blog/`，一次报告所有可发现的 frontmatter、Markdown、
Slug/Alias、Notion ID、Git Path、站内文章链接和本地媒体错误。内容文件符号链接、
`.mdx`、缺失媒体及非 `/articles/{slug}/` 规范文章链接都会失败。内容树、公开资源树
与完整媒体祖先链中的任何符号链接或非普通文件都会失败；未引用媒体同样检查
Cloudflare Pages 25 MiB 单文件上限。已发布文章不得链接到未发布目标，正文不得使用
两个生产域名的绝对站内链接。该命令不写入文件，重复执行不得改变工作树。

`pnpm content:publish -- <path>` 只接受内容目录内的普通 `.md` 文件：

- `review` 使用同一个 UTC operation 时间写入首次 `publishedAt` 并转为
  `published`；已有 `notionId` 的文章同时更新 `updatedAt`，尚未创建 Notion
  页面的 Git 新文章不得伪造 `createdAt` 或 `updatedAt`；
- 已具有 `publishedAt` 的 `published` 文件再次执行保持字节级幂等；
- `idea`、`drafting`、`archived`、无时区时间、目录外路径和符号链接均失败；
- 写入使用同目录临时文件和原子 rename，不允许产生部分文章。

本地可按 pnpm 官方文档启用 Corepack；CI 不依赖 Runner 预装 Corepack 的版本。CI 使用固定到完整 Commit SHA 的 `pnpm/action-setup`，从根 `package.json#packageManager` 安装精确 pnpm 版本，然后执行：

```bash
pnpm install --frozen-lockfile
```

构建与发布严格分离：`release:prepare` 检测不到完整 `dist/` 或发现构建输出在调用后变化时必须失败。

### 4.1 跨平台重定向与响应头

- `packages/release` 从 Slug aliases 和统一 Header Policy 生成 `dist/_redirects` 与 `dist/_headers`。
- Cloudflare Pages 原生消费这两个文件。
- 腾讯云激活助手只接受项目定义的 `_redirects` 子集，将其确定性转换为 Nginx `map`。
- 同一组 fixture 必须验证 Cloudflare 规则与生成的 Nginx 规则对请求路径产生相同状态码和 Location。
- 未识别语法、重复来源、重定向环或站外目标必须使构建失败。
- 平台适配文件属于同一个 `contentHash` 和发布归档，不允许部署时临时生成不同业务规则。

## 5. 环境配置契约

### 5.1 构建期非秘密配置

| 变量                       | 要求                                                   |
| -------------------------- | ------------------------------------------------------ |
| `PRIMARY_SITE_URL`         | 必填，HTTPS、无路径、唯一 canonical 主域名             |
| `DOMESTIC_SITE_URL`        | 必填，国内生产入口                                     |
| `CLOUDFLARE_SITE_URL`      | 必填，Cloudflare Pages 生产入口                        |
| `DOMESTIC_STAGING_URL`     | 部署工作流必填，受保护的国内预发布入口                 |
| `MEDIA_ORIGIN`             | 同步工作流必填，R2 Media Custom Domain 的 HTTPS Origin |
| `CLOUDFLARE_PAGES_PROJECT` | 部署工作流必填，固定 Pages 项目名                      |
| `ICP_RECORD_NUMBER`        | Production build 必填，公开页脚备案编号                |
| `ICP_RECORD_URL`           | Production build 必填，工信部备案查询地址              |

`PRIMARY_SITE_URL` 在 `pnpm build` 开始前锁定。不得为两个部署目标分别设置不同值。

Production 固定值：

```dotenv
PRIMARY_SITE_URL=https://codespud.net
DOMESTIC_SITE_URL=https://potatodev.me
CLOUDFLARE_SITE_URL=https://codespud.net
DOMESTIC_STAGING_URL=https://staging.potatodev.me
MEDIA_ORIGIN=https://media.codespud.net
CLOUDFLARE_PAGES_PROJECT=aidenblog
ICP_RECORD_NUMBER=蒙ICP备2026007420号
ICP_RECORD_URL=https://beian.miit.gov.cn/
```

这些值是公开配置，不属于 Secret。备案编号及链接进入同一个 `dist/`，两个生产域名显示相同页脚。Preview/Test 使用独立域名和资源，但 `PRIMARY_SITE_URL` 仍固定为 `https://codespud.net`，以确保被验证的制品与 Production canonical 完全一致。

### 5.2 Cloudflare Bindings

| Binding           | 类型  | 职责                |
| ----------------- | ----- | ------------------- |
| `SYNC_DB`         | D1    | 同步与发布权威账本  |
| `SYNC_QUEUE`      | Queue | 同步任务            |
| `SYNC_DLQ`        | Queue | 超过重试上限的任务  |
| `SYNC_PRIVATE`    | R2    | 基线和冲突快照      |
| `MEDIA_PUBLIC`    | R2    | Notion 媒体交换对象 |
| `RELEASE_PRIVATE` | R2    | 不可变发布归档      |

Preview 与 Production 使用完全独立的 D1、Queue 和 R2 资源，不能让本地或测试任务写入生产账本。

### 5.3 Secret

Secret 的位置、权限和轮换规则见[安全模型](security.md)。仓库只提交 `.env.example` 和 `.dev.vars.example` 的变量名，不提交值。

## 6. 媒体契约

- Git 与网站正文使用 `/images/posts/{slug}/...` 根相对路径。
- 实际文件存放于 `apps/site/public/images/posts/{slug}/`，进入同一个 `dist/`。
- 同步器以文件内容 SHA-256 为身份，将相同字节写入 `MEDIA_PUBLIC`。
- R2 新对象使用 `put(..., { onlyIf: { etagDoesNotMatch: "*" } })` 或等价 `If-None-Match: *` 条件写入；键已存在时读取并验证内容 Hash，不覆盖。
- Git → Notion 时，仅在传输表示中把根相对路径转换为 `${MEDIA_ORIGIN}/sha256/{hash}/{filename}`。
- Notion → Git 时，下载短期 URL、校验内容、写入仓库副本和 R2 交换对象，再把正文规范化为根相对路径。
- `MEDIA_ORIGIN` 必须使用 R2 Custom Domain；生产环境不使用 `r2.dev`。
- 单文件不得超过 Cloudflare Pages 25 MiB，且不得超过当前 Notion Bot 的 Workspace 上传限制。超过任一限制时同步和构建失败。

网站访问本地静态副本，不依赖 `MEDIA_ORIGIN`，因此国内页面不会因 R2 媒体 Origin 不可用而缺图。

## 7. 测试分层

### 7.1 单元测试

- frontmatter Schema 的条件必填；
- Notion 与 Git 枚举映射；
- Markdown 规范化与稳定 Hash；
- Markdown 重复规范化幂等、Notion 层级与 Table 单元格可逆边界；
- 三方变化矩阵；
- Slug、标签和路径规范；
- 发布文件清单和 `contentHash`。

### 7.2 集成测试

- Notion Enhanced Markdown fixture 双向语义等价，未知/不可逆结构失败关闭；
- D1 operation 状态转换和租约竞争；
- Queue 重复投递；
- R2 内容寻址对象幂等；
- GitHub OIDC claim 校验；
- `replace_content` 前置条件与回读校验；
- 发布归档解压和完整文件清单验证。

### 7.3 端到端测试

- 独立 Notion 测试 Data Source；
- 独立 Cloudflare Preview 环境；
- 本地容器化 Nginx 预发布目标；
- Notion → PR → build → 双预发布验证；
- Git → Notion → build → 双预发布验证；
- 冲突 PR 三种解决动作；
- 生产激活失败的配对补偿演练。

## 8. 版本与升级

- Node.js 只使用偶数 LTS 主版本。
- Astro、Tailwind、Wrangler、Notion SDK 等主版本升级必须使用独立 PR。
- 升级 PR 必须链接官方迁移说明，更新 ADR 或相关基础文档。
- CI 不自动合并依赖升级。
- 每月至少检查一次 Notion API、Cloudflare Pages、D1、R2 和 Astro 的 Breaking Changes。

## 9. 官方参考

- [Astro 安装与 Node.js 要求](https://docs.astro.build/en/install-and-setup/)
- [Astro Content Collections](https://docs.astro.build/en/guides/content-collections/)
- [Tailwind CSS 与 Astro](https://tailwindcss.com/docs/installation/framework-guides/astro)
- [pnpm 安装](https://pnpm.io/installation)
- [Pagefind](https://pagefind.app/docs/)
- [Cloudflare R2 Workers API 与条件写入](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
