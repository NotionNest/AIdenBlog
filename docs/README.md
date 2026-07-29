# AIdenBlog 文档

本目录记录 AIdenBlog 的长期架构、内容契约、Notion 双向同步、工程、安全与双区域运维规范。代码实现应服从这些文档；如果需求导致架构发生变化，应在同一个变更中更新文档。

## 阅读顺序

1. [系统架构](architecture.md)
2. [内容模型](content-model.md)
3. [Notion 与 Git 双向同步](notion-sync.md)
4. [开发与工程约定](development.md)
5. [安全模型](security.md)
6. [一次构建、同一制品、双区域部署、两个域名访问](deployment.md)
7. [运行与运维规范](operations.md)
8. [架构决策记录](decisions/README.md)
9. [产品与设计基线](product-design.md)
10. [首批 Notion 内容迁移](content-migration.md)
11. [已确认待办](backlog.md)
12. [开发就绪基线](readiness.md)

## 文档职责

| 文档                   | 内容                                                             |
| ---------------------- | ---------------------------------------------------------------- |
| `architecture.md`      | 产品目标、技术栈、系统边界、部署和质量属性                       |
| `content-model.md`     | Notion 数据源属性、Markdown frontmatter、发布状态与字段映射      |
| `notion-sync.md`       | 双向同步流程、冲突检测、媒体处理、幂等性和 CI/CD                 |
| `development.md`       | 固定技术栈、仓库结构、命令、环境变量、媒体和测试契约             |
| `security.md`          | 身份、权限、Secret、Webhook、OIDC、服务器和供应链安全            |
| `deployment.md`        | 单次构建、不可变制品、国内服务器、Cloudflare、双域名、SEO 与回滚 |
| `operations.md`        | 环境、服务器基线、Runbook、监控、备份和上线门槛                  |
| `decisions/`           | 已接受架构决策的背景、选择与后果                                 |
| `product-design.md`    | 项目身份、信息架构、视觉语言、交互与首批范围                     |
| `content-migration.md` | 首批三篇 Notion 文章、Legacy 字段决策与媒体待办                  |
| `backlog.md`           | 已确认但尚未进入当前阶段的真实工作，不记录伪实现                 |
| `readiness.md`         | 六项问题的定稿证据、详细开发顺序和 Production 输入边界           |

## 核心决策摘要

- 网站采用 Node.js 24 LTS、pnpm 11、Astro 7、TypeScript strict 和 Tailwind CSS 4。
- 文章以规范化 Markdown/MDX 进入 Astro Content Collections。
- Notion Notes 数据源和 Git 中的文章都可以作为编辑入口。
- Git 保存可版本控制、可迁移的文章副本；D1 是同步运行账本，R2 保存不可变基线。
- 同步采用三方比较，不采用“最后写入者获胜”。
- Notion 正文使用官方 Enhanced Markdown API；Block API 只供显式特殊适配器使用。
- Notion Webhook 触发增量同步，Git push 触发反向同步和发布流水线。
- 不支持的内容结构会阻断同步并产生明确错误，不静默丢失内容。
- 每个发布版本只执行一次 Astro 生产构建。
- 同一个带 `releaseId`、`contentHash` 和 `archiveHash` 的不可变制品分别部署到国内服务器和 Cloudflare Pages。
- 两个域名都可以完整访问，但必须指定唯一 canonical 主域名。
- canonical 主站固定为 `codespud.net`；腾讯云国内镜像固定为 `potatodev.me`。
- 评论与浏览器统计当前不启用，不加载区域可用性不一致的第三方脚本。

## 文档状态

基础架构已经形成可实现契约。尚未提供的真实域名、国内服务器清单和生产资源 ID 属于上线环境门槛，必须在生产部署实现前补齐。新增或改变高影响决策应增加 ADR 并同步更新基础文档。
