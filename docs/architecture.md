# AIdenBlog 系统架构

## 1. 目标

AIdenBlog 是一个长期维护的个人网站和技术博客。系统需要同时满足：

- 内容访问速度快，SEO、可访问性和移动端体验良好。
- 文章可以在 Notion 中编辑，也可以直接在 Git 中编辑 Markdown。
- 内容拥有完整的 Git 历史，不被单一 CMS 或托管平台锁定。
- 发布流程自动化、可审计、可回滚。
- 国内入口 `potatodev.me` 由腾讯云服务器提供，主站 `codespud.net` 由 Cloudflare Pages 提供。
- 同一版本在两个区域使用完全相同的静态构建制品。
- 静态内容不依赖数据库或常驻应用服务器。
- 将来可以在不重写内容层的前提下扩展搜索、评论、订阅和动态能力。

## 2. 技术栈

| 领域               | 方案                                                                |
| ------------------ | ------------------------------------------------------------------- |
| Runtime            | Node.js 24 LTS、pnpm 11 workspace                                   |
| Web 框架           | Astro 7，静态输出                                                   |
| 语言               | TypeScript strict                                                   |
| 内容               | Astro Content Collections、Markdown、仅允许登记组件的受控 MDX       |
| 样式               | Tailwind CSS 4、CSS 设计令牌、Tailwind Typography                   |
| 源码与文章版本控制 | Git、GitHub                                                         |
| 自动化             | GitHub Actions                                                      |
| 部署目标           | 国内服务器 Nginx、Cloudflare Pages                                  |
| 发布制品           | 单次 Astro 构建生成的不可变 `dist` 制品                             |
| Webhook 接收       | Cloudflare Worker                                                   |
| 异步任务           | Cloudflare Queue，按至少一次投递设计消费者                          |
| 同步状态           | Cloudflare D1，作为运行状态和同步账本的唯一权威存储                 |
| 不可变快照         | Cloudflare R2，保存共同基线、冲突附件和媒体交换对象                 |
| 媒体               | 站点使用随制品发布的本地副本；R2 保存 Notion 同步所需的永久交换对象 |
| 评论               | 当前不启用；启用前需要独立 ADR 和双区域验证                         |
| 搜索               | Pagefind                                                            |
| 订阅               | RSS                                                                 |
| 分析               | 当前不加载浏览器统计脚本；启用前需要独立 ADR                        |

双区域部署的域名、DNS、canonical、发布与回滚规范见
[双区域部署](deployment.md)。部署目标不得改变内容契约和同步语义。

工程结构和工具链见[开发与工程约定](development.md)，权限与 Secret 见[安全模型](security.md)，环境和 Runbook 见[运行与运维规范](operations.md)。

## 3. 系统上下文

```mermaid
flowchart LR
    Author["作者"] --> Notion["Notion Notes 数据源"]
    Author --> Local["本地 Markdown"]

    Notion -->|"Webhook"| Worker["Cloudflare Worker"]
    Worker --> Queue["同步队列"]
    Worker --> D1["D1 同步账本"]
    Worker --> R2["R2 基线与冲突快照"]
    Queue --> Actions["GitHub Actions"]

    Local -->|"git push"| Repo["GitHub 仓库"]
    Actions <--> Repo
    Actions <--> Notion
    Actions <-->|"GitHub OIDC"| Worker

    Repo --> Build["Astro 校验与单次构建"]
    Build --> Artifact["不可变 dist 制品"]
    Artifact --> CN["国内服务器 / Nginx"]
    Artifact --> CF["Cloudflare Pages"]
    CN --> ReaderCN["potatodev.me 访问者"]
    CF --> ReaderGlobal["codespud.net 访问者"]
```

## 4. 组件职责

### 4.1 Astro 网站

- 从 Content Collections 读取规范化文章。
- 生成首页、文章页、标签页、归档页、RSS、Sitemap 和 SEO 元数据。
- 默认输出静态 HTML。
- 只在确有交互需求的组件中加载客户端 JavaScript。
- 所有页面输出唯一主域名的 canonical URL。
- 站内页面、脚本、样式、字体与媒体优先使用相对路径，以便同一制品在两个域名本地提供。

### 4.2 内容仓库

- 文章目录约定为 `apps/site/src/content/blog/`。
- 媒体目录约定为 `apps/site/public/images/posts/`；网站使用随制品发布的本地副本。
- frontmatter 保存稳定的 Notion Page ID；运行状态和共同基线映射只保存在 D1/R2。
- 所有线上内容都必须能够由仓库内容重新构建。

### 4.3 同步引擎

- 读取 Notion Data Source 属性，并通过官方 Enhanced Markdown API 读写页面正文。
- 在 Notion-flavored Markdown 与项目规范化 Markdown AST 之间双向转换。
- Block API 只服务于文档明确登记的特殊 Block 适配器，不作为正文同步主通道。
- 对内容进行规范化并计算稳定 Hash。
- 使用上次共同版本进行三方比较和冲突检测。
- 防止 Webhook、Bot commit 和 GitHub Actions 形成同步循环。

### 4.4 Webhook 接收层

- 验证 Notion Webhook 签名。
- 对聚合事件进行防抖和去重。
- 仅投递页面 ID、事件 ID 和必要元数据，不在请求线程内执行完整同步。
- 快速返回成功响应，将耗时任务交给队列。
- 通过 D1 原子写入登记事件和任务状态。
- 向 GitHub Actions 提供只接受 GitHub OIDC 的内部协调 API；Actions 不直接持有 D1 或 R2 管理凭据。
- Worker 使用权限受限的 GitHub App 触发同步工作流，GitHub App 私钥只存放在 Cloudflare Secret 中。

### 4.5 CI/CD

GitHub Actions 负责：

1. 校验文章 schema 和双向安全语法。
2. 执行需要的 Notion 增量同步。
3. 检测冲突并阻断有风险的自动覆盖。
4. 执行类型检查、测试和唯一一次 Astro 生产构建。
5. 生成包含 `releaseId`、`contentHash`、文件清单和归档 `archiveHash` 的不可变制品。
6. 将同一归档部署至国内预发布目录和 Cloudflare Preview。
7. 两端验证成功后，依次激活国内 Production 并把同一解压目录上传到 Cloudflare Production。
8. 生产阶段部分失败时按配对发布账本补偿回滚。

## 5. 发布流程

### 5.1 Notion 发起

```mermaid
sequenceDiagram
    participant N as Notion
    participant W as Worker
    participant A as GitHub Actions
    participant G as Git
    participant R as 发布流水线

    N->>W: page.content_updated
    W->>W: 验签、去重、防抖
    W->>A: 触发页面增量同步
    A->>N: 拉取页面属性、Enhanced Markdown 和媒体
    A->>A: 转换、校验、冲突检测
    A->>G: 创建规范化 Markdown Bot PR
    G->>G: 校验并 auto-merge 到 main
    G->>A: main push 重新验证共同版本
    A->>R: 单次构建并双区域发布
```

### 5.2 Git 发起

```mermaid
sequenceDiagram
    participant D as Developer
    participant G as GitHub
    participant A as GitHub Actions
    participant N as Notion
    participant R as 发布流水线

    D->>G: git push
    G->>A: 触发工作流
    A->>A: 找出变化文章并校验
    A->>N: 创建或更新页面
    alt 新文章需要 notionId 回填
        A->>G: 创建身份回填 Bot PR
        G->>G: 校验并 auto-merge
        G->>A: 重新验证共同版本
    end
    A->>A: 保存新同步基线
    A->>R: 单次构建并双区域发布
```

## 6. 质量属性

### 6.1 可移植性

- 文章正文和元数据必须能从 Git 独立恢复。
- Astro 构建产物是标准静态文件。
- 不把 Notion 的临时签名地址作为长期内容依赖。
- 国内和 Cloudflare 站点均可从同一归档制品独立恢复。

### 6.2 一致性

- 同步操作必须幂等。
- 同一篇文章的同步任务必须串行执行。
- 双端均发生变化时停止自动写入，进入冲突流程。
- 外部系统之间不假设分布式事务；通过不可变快照、操作状态机和幂等补偿恢复部分成功。
- 同一发布版本的两个部署目标必须能够读取并验证同一个发布身份。

### 6.3 可观测性

每次同步至少记录：

- operation ID；
- 触发来源；
- Notion page ID；
- Git path；
- 同步前后 Hash；
- 创建、更新、跳过或冲突结果；
- 错误类型与可定位上下文。

日志不得包含 Notion Token、Webhook Secret 或文章中的敏感草稿内容。

每次发布还必须记录 Git Commit SHA、`contentHash`、`archiveHash`、两个部署目标的版本和 Smoke Test 结果。

### 6.4 安全

- Notion Integration 只授予 Notes 数据源所需的读写权限。
- Token 和 Secret 由 GitHub Secrets、Cloudflare Secrets 或等价秘密管理系统提供。
- Webhook 必须验签。
- 外部媒体下载必须限制协议、大小、内容类型和重定向。

## 7. 非目标

- 不将 Notion 作为网站运行时数据库。
- 不在每次读者访问时实时请求 Notion API。
- 不通过静默格式降级换取“同步成功”。
- 不使用未经共同基线校验的全页覆盖；Git 单端变化时允许在写入前置条件成立后调用 Notion `replace_content`。
- 不在国内服务器和 Cloudflare 分别执行生产构建。
- 不把两个域名当作两个独立 SEO 站点运营。

## 8. 官方参考

- [Astro：Why Astro](https://docs.astro.build/en/concepts/why-astro/)
- [Astro Content Collections](https://docs.astro.build/en/guides/content-collections/)
- [Cloudflare Pages 部署 Astro](https://developers.cloudflare.com/pages/framework-guides/deploy-an-astro-site/)
- [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Google URL Canonicalization](https://developers.google.com/search/docs/crawling-indexing/canonicalization)
- [Notion API 版本变更](https://developers.notion.com/reference/changes-by-version)
- [Notion Webhooks](https://developers.notion.com/reference/webhooks)
- [Notion Enhanced Markdown 内容](https://developers.notion.com/guides/data-apis/working-with-markdown-content)
- [Cloudflare D1 Batch API](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch)
- [Cloudflare Queues 投递保证](https://developers.cloudflare.com/queues/reference/delivery-guarantees/)
- [GitHub Actions OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect)
