# AIdenBlog 项目协作指南

本文件是 Codex 进入本仓库时的项目级入口。开始设计、实现或评审前，必须先阅读与任务相关的基础文档。

## 文档入口

- [项目文档索引](docs/README.md)
- [系统架构](docs/architecture.md)
- [内容模型](docs/content-model.md)
- [Notion 与 Git 双向同步](docs/notion-sync.md)
- [开发与工程约定](docs/development.md)
- [安全模型](docs/security.md)
- [双区域部署](docs/deployment.md)
- [运行与运维规范](docs/operations.md)
- [架构决策记录](docs/decisions/README.md)
- [产品与设计基线](docs/product-design.md)
- [首批 Notion 内容迁移](docs/content-migration.md)
- [已确认待办](docs/backlog.md)
- [开发就绪基线](docs/readiness.md)

## 项目目标

AIdenBlog 是一个长期维护的个人网站和技术博客：

- 使用 Astro 构建内容优先、静态优先的网站。
- 同时支持在 Notion Notes 数据源和 Git Markdown 中编辑文章。
- 通过可审计、可恢复的同步流程保持 Notion、Git 与线上网站一致。
- 通过 CI/CD 完成内容同步、校验、单次构建和双区域部署。
- 使用同一不可变构建制品，同时服务国内服务器域名与 Cloudflare Pages 域名。
- canonical 主站为 `https://codespud.net`，腾讯云国内镜像为 `https://potatodev.me`。

## 工作原则

1. 所有实现以最终目标为准，不提交 MVP、临时实现或简化后不可持续的方案。
2. 未明确要求兜底方案时，不自行增加或启用兜底行为。
3. 双向同步不得使用静默覆盖或简单的“最后写入者获胜”。
4. 不支持的 Notion Block 或 Markdown 语法必须明确报错，不得静默丢失或降级内容。
5. Notion 临时文件 URL 不得直接写入最终文章；媒体必须持久化到项目媒体存储。
6. 密钥、Token、Webhook Secret 只能通过环境变量或 CI Secret 提供，不得写入仓库。
7. 修改架构、内容字段、同步语义或发布流程时，必须同步更新 `docs/` 中对应文档。
8. 国内服务器和 Cloudflare 必须部署同一个构建制品，不得分别执行生产构建。
9. 两个访问域名必须指定唯一 canonical 主域名；静态资源使用站内相对路径。
10. 所有 Git Commit 的提交标题和提交正文必须使用中文。每次提交必须包含正文描述，
    至少说明本次变更内容和已经执行的验证，不得只提交标题或使用笼统描述。

## 实施前阅读要求

- 网站结构和框架相关任务：阅读 `docs/architecture.md`。
- 文章字段、frontmatter、Notion 属性相关任务：阅读 `docs/content-model.md`。
- Notion API、Webhook、GitHub Actions、冲突处理、媒体同步相关任务：阅读 `docs/notion-sync.md`。
- 项目初始化、依赖、目录、脚本、测试或环境变量相关任务：阅读 `docs/development.md`。
- 身份、权限、Secret、OIDC、Webhook 验签、SSH 或供应链相关任务：阅读 `docs/security.md`。
- 构建、部署、域名、DNS、SEO、国内服务器、Cloudflare 或回滚相关任务：阅读 `docs/deployment.md`。
- 生产环境、监控、备份、故障处理或上线检查相关任务：阅读 `docs/operations.md`。
- 产品信息架构、视觉、文案或首批页面相关任务：阅读 `docs/product-design.md`。
- 首批 Notion 文章与 Legacy 字段迁移相关任务：阅读 `docs/content-migration.md`。
- 开始新开发阶段或判断前置条件时：阅读 `docs/readiness.md`。
- 涉及多个领域的任务：按 `docs/README.md` 的顺序阅读全部基础文档。

## 验证要求

任何实现完成前，至少验证：

- 类型检查、静态检查和自动化测试通过。
- Astro 生产构建成功。
- 同步逻辑具备幂等性，同一输入重复执行不会产生额外变更。
- Notion → Git、Git → Notion 和双端冲突三个路径均有测试。
- 国内服务器和 Cloudflare 部署任务消费同一个 `archiveHash`，两个生产域名返回相同 `releaseId` 与 `contentHash`。
- 两个域名的核心页面通过 Smoke Test，canonical、Sitemap、RSS 和资源路径符合部署规范。
- 文档描述与当前实现一致。
