# AIdenBlog 开发就绪基线

## 1. 结论

AIdenBlog 基础架构已经具备进入详细开发的必要契约。开发可以从仓库骨架、共享内容契约和测试基础设施开始，并依次实现网站、同步控制面和双区域发布。

“开发就绪”不等于“可以立即上线 Production”。真实 Secret、Cloudflare 资源创建、服务器探测结果、DNS/TLS 和备案编号属于 Production 激活门槛，由[运行与运维规范](operations.md)管理。

## 2. 六项关键问题定稿证据

| 问题                | 已接受决策                                                                                  | 权威文档                                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Notion 正文同步     | Enhanced Markdown API 为主通道；共同基线保护的 `replace_content`；未知内容失败              | [同步规范](notion-sync.md)、[ADR-0001](decisions/0001-notion-enhanced-markdown.md)                       |
| 同步状态与恢复      | D1 唯一权威账本；R2 不可变基线；页面租约；可恢复状态机                                      | [同步规范](notion-sync.md)、[ADR-0002](decisions/0002-sync-state-d1-r2.md)                               |
| 内容模型            | 固定 Notion Schema、枚举映射、frontmatter Schema、Sync Mode、归档与恢复                     | [内容模型](content-model.md)                                                                             |
| Cloudflare 发布语义 | Preview 与 Production 分别 Direct Upload 同一归档的解压目录；Preview 不可提升或作为回滚目标 | [部署规范](deployment.md)                                                                                |
| 制品与双区域一致性  | `releaseId`、`contentHash`、`archiveHash`；R2 归档；D1 发布账本；配对补偿                   | [部署规范](deployment.md)、[ADR-0003](decisions/0003-dual-region-immutable-release.md)                   |
| 技术栈与工程约定    | Node 24、pnpm 11、Astro 7、Tailwind 4、workspace 边界、命令、测试、安全和运维契约           | [开发约定](development.md)、[安全模型](security.md)、[ADR-0004](decisions/0004-web-engineering-stack.md) |

## 3. 已固定的 Production 身份

| 职责                         | 固定值                         |
| ---------------------------- | ------------------------------ |
| canonical / Cloudflare Pages | `https://codespud.net`         |
| 腾讯云国内镜像               | `https://potatodev.me`         |
| 腾讯云 Staging               | `https://staging.potatodev.me` |
| R2 Media Origin              | `https://media.codespud.net`   |
| Cloudflare Pages Project     | `aidenblog`                    |

两个 Production 域名消费同一制品。所有 canonical、Sitemap、RSS、Open Graph URL 和 JSON-LD 使用 `codespud.net`。

## 4. 详细开发顺序

### 4.1 工程基础

状态：**已完成（2026-07-29）**

- 初始化 pnpm workspace、Node 版本约束和 frozen lockfile。
- 创建 `apps/site`、`apps/sync-worker`、三个共享 package、infra 和 tests 目录。
- 建立 Astro Check、TypeScript、ESLint、Prettier、Vitest 和 Playwright。
- 建立 GitHub 主分支保护、基础 CI 和 Secret 扫描。

完成门槛：空内容仓库能够通过 `pnpm check`、`pnpm test` 和一次 Astro Production Build。

完成证据：

- 公开仓库为 [NotionNest/AIdenBlog](https://github.com/NotionNest/AIdenBlog)，默认分支 `main`；
- `packageManager` 锁定 pnpm `11.17.0`，Node 约束为 24 LTS，`pnpm-lock.yaml` 已冻结；
- Astro 7 静态构建、TypeScript strict、ESLint、Prettier、Vitest 与 Playwright Chromium 均有可执行命令；
- GitHub CI 和 Gitleaks Secret Scan 使用完整 Commit SHA 固定第三方 Action；Secret Scan
  同时支持 PR、`main` push、手动全历史扫描和每周全历史扫描；
- `main` 强制通过 PR 合并，要求 `Check, test, and build` 与 `Gitleaks`
  两项检查通过并解决全部 Review 对话；管理员不可绕过，Force Push 与分支删除均未开放；
- 根目录 `pnpm install --frozen-lockfile`、`pnpm check`、`pnpm test`、`pnpm build` 与 `pnpm test:e2e` 已在本地验证；
- 首批三篇 Notion 内容已经写入 Git，迁移证据与 Legacy Schema 缺口单独记录。

### 4.2 内容契约

- 实现共享 Zod Schema、Notion 枚举映射、Markdown 规范化和稳定 Hash。
- 实现媒体路径、Slug、Aliases、标签和时间规则。
- 建立每种受支持 Enhanced Markdown 结构的双向 fixture。

完成门槛：内容模型中的合法与非法组合都有测试，双向 fixture 达到语义等价。

### 4.3 静态网站

- 实现布局、文章、标签、时间归档、404、RSS、Sitemap、SEO 和 JSON-LD。
- 接入 Tailwind 设计令牌、Pagefind、KaTeX 和 Shiki。
- 生成 alias 清单、Cloudflare `_redirects` 和发布前 Smoke Test 页面集。

完成门槛：两个域名配置下构建字节完全相同，所有绝对 SEO URL 指向 `codespud.net`。

### 4.4 同步控制面

- 建立 Worker、Queue、DLQ、D1 migrations 和三个 R2 Bucket binding。
- 实现 Webhook 验签、GitHub OIDC、GitHub App Token 和 operation 状态机。
- 实现 Notion Enhanced Markdown 读写、三方比较、Bot PR、冲突 PR 和媒体交换。

完成门槛：Notion → Git、Git → Notion、相同结果、双端冲突、重复事件和部分成功恢复均通过集成测试。

### 4.5 发布系统

- 实现文件清单、`contentHash`、release identity、`archiveHash` 和 R2 条件归档。
- 实现国内 Staging、Cloudflare Preview、双预览验证、生产激活和配对补偿。
- 实现 D1 release ledger、回滚和 Production Smoke Test。

完成门槛：在隔离环境演练成功发布、国内激活失败、Cloudflare Production 失败和补偿失败告警。

## 5. 不阻塞详细开发的 Production 输入

以下信息在开发阶段通过严格接口和校验器表达，不使用猜测值；在 Production 激活前必须提供真实值：

- 腾讯云现有 Nginx 配置审计结果；
- 服务器 IP、SSH Host Key、部署用户和证书账户；
- Notion Production Data Source ID 与 Integration Token；
- Cloudflare Account、D1、Queue、R2 和 Pages 的真实资源 ID；
- GitHub App ID、Installation ID 和 Secret。

这些输入不改变已接受架构。缺失时 Production Job 必须失败关闭，不启用默认值、自动降级或替代部署。

## 6. 变更控制

进入详细开发后：

- 改变六项关键决定必须新增或替代 ADR；
- 修改字段、同步语义、发布身份或域名时必须在同一个 PR 更新基础文档；
- 实现与文档冲突时以文档为基线，先完成设计评审再改代码；
- 不得为了让单个测试通过而绕过冲突、幂等、同一制品或双区域配对要求。
