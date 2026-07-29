# Notion 与 Git 双向同步

## 1. 目标

同步系统允许作者：

- 在 Notion Notes 数据源中创建或修改文章；
- 在本地创建或修改 Markdown 后通过 git push 发布；
- 保持 Notion、Git 和两个区域的线上网站内容一致；
- 在双端同时修改时检测冲突并保留所有内容；
- 对每一次自动变更进行审计和回滚。

## 2. 核心原则

1. Git 和 Notion 都是合法编辑入口。
2. 上次成功同步的规范化内容是共同基线。
3. 同步使用三方比较，不使用最后写入者获胜。
4. 所有操作必须幂等。
5. 不支持的内容不能被静默忽略。
6. 媒体必须使用可长期访问的存储。

## 3. 同步状态与持久化

### 3.1 权威存储

同步运行状态不得保存在 Git 工作区临时文件、GitHub Actions Cache 或 Worker 内存中：

- **D1 是唯一权威同步账本**：保存页面身份映射、共同基线指针、操作状态、事件去重、租约和媒体映射。
- **R2 保存不可变对象**：保存按内容 Hash 寻址的共同基线正文、冲突三方附件和媒体交换对象。
- **Git 保存文章和审计历史**：frontmatter 只保存稳定的 `notionId` 等内容身份，不复制 D1 运行状态。
- GitHub Actions 通过 Worker 的内部协调 API 读写状态；该 API 校验 GitHub OIDC 的 issuer、audience、repository、workflow 和受保护分支声明。

R2 对象使用内容寻址键，已经存在的键不得覆盖：

```text
sync-baselines/sha256/{contentHash}.md
sync-conflicts/{operationId}/base.md
sync-conflicts/{operationId}/notion.md
sync-conflicts/{operationId}/git.md
media/sha256/{contentHash}/{filename}
```

### 3.2 D1 数据模型

`sync_pages` 每篇文章一行，至少包含：

```json
{
  "notionId": "00000000-0000-0000-0000-000000000000",
  "gitPath": "apps/site/src/content/blog/time-and-space-complexity.md",
  "slug": "time-and-space-complexity",
  "baseContentHash": "sha256:...",
  "notionContentHash": "sha256:...",
  "gitContentHash": "sha256:...",
  "baseSnapshotKey": "sync-baselines/sha256/....md",
  "notionLastEditedTime": "2026-07-29T03:00:00.000Z",
  "lastSyncedCommit": "git-sha",
  "lastOperationId": "uuid",
  "version": 7,
  "leaseOwner": null,
  "leaseExpiresAt": null
}
```

约束：

- `notionId` 是主键；`gitPath` 和 `slug` 分别唯一。
- Git 新文章尚无 `notionId` 时，以规范化 `gitPath` 作为临时页面键，完成创建后在一个 D1 Batch 中迁移为 `notionId`。
- `version` 用于乐观并发控制。
- `baseContentHash` 必须与 `baseSnapshotKey` 指向对象的实际 SHA-256 一致。
- 同步账本不得包含 Token、Webhook Secret 或 Notion 临时媒体 URL。

`sync_operations` 保存 operation ID、event ID、触发源、页面键、状态、重试次数、输入和输出 Hash、Git Commit、错误码与时间戳。`eventId` 有唯一约束，用于抵御 Queue 的至少一次投递。

### 3.3 操作状态机

合法状态转换为：

```text
received → queued → leased → compared → applying → verifying → completed
                                                    ↘ awaiting_git_merge → queued
                                                    ↘ conflict
                                                    ↘ retryable_failed → queued
                                                    ↘ terminal_failed
```

- `completed` 只允许在 Notion 与 Git 的规范化内容相等、R2 基线对象写入成功、D1 基线更新成功后进入。
- `awaiting_git_merge` 表示 Bot PR 已创建且外部写入尚未形成共同版本；进入该状态时释放页面租约。
- Bot PR 合并到 `main` 后，以原 operation ID 重新排队、重新领取租约并读取两端，不从 PR 创建前的内存状态继续。
- `conflict`、`terminal_failed` 不自动重试正文写入。
- `retryable_failed` 只用于 429、网络超时、GitHub 或 Notion 临时服务错误；重试必须从重新读取两端当前状态开始。
- 状态、Hash、基线指针和租约释放使用一个 D1 `batch()` 原子提交。

### 3.4 页面级租约

- 已有文章以 `notionId` 为租约键，新 Git 文章以规范化 `gitPath` 为临时租约键。
- 领取租约使用带 `version` 和过期条件的 D1 原子条件更新，同一时刻只能有一个 owner。
- 租约有效期 15 分钟；运行中的工作流每 60 秒续租。
- 失去租约的工作流必须在下一次外部写入前停止；不得继续更新 Notion、Git 或共同基线。
- 过期租约可被新 operation 接管，但接管者必须重新读取两端并执行完整变化判定。

### 3.5 部分成功与恢复

Git、Notion、D1 和 R2 之间不存在跨系统事务。同步采用可恢复状态机：

1. 写入任一外部系统前，将共同基线、当前 Notion 和当前 Git 规范化正文保存为不可变快照。
2. 每个外部副作用完成后记录 operation 检查点。
3. D1 共同基线永远最后更新。
4. 重试时重新读取两端；若 `N = G`，验证内容后直接补写 R2 基线和 D1 账本，不重复更新正文。
5. 若只有上次未完成的一端落后，则继续完成该端；若两端都偏离原基线且内容不同，则转入冲突。
6. 新建 Notion 页面响应丢失时，先按唯一 `Git Path` 查询，不得再次盲目创建页面。

## 4. 变化判定

令：

- `B` 为上次成功同步的共同内容 Hash；
- `N` 为当前 Notion 规范化内容 Hash；
- `G` 为当前 Git 规范化内容 Hash。

| 条件                             | 结论           | 动作                      |
| -------------------------------- | -------------- | ------------------------- |
| `N = B` 且 `G = B`               | 无变化         | 跳过                      |
| `N != B` 且 `G = B`              | 仅 Notion 变化 | Notion → Git              |
| `N = B` 且 `G != B`              | 仅 Git 变化    | Git → Notion              |
| `N = G` 且 `N != B`              | 两端结果相同   | 更新基线，不重复写入      |
| `N != B` 且 `G != B` 且 `N != G` | 双端冲突       | 停止自动写入并创建冲突 PR |

时间戳只用于增量查询和诊断，不作为最终冲突裁决依据。

执行动作前还必须应用文章的 `Sync Mode`：

- `notion` 只允许 Notion → Git；Git 侧非 Bot 变化进入冲突。
- `git` 只允许 Git → Notion；Notion 侧内容变化进入冲突。
- `bidirectional` 使用上表决定动作。

受限来源产生变化时不自动用另一端覆盖，必须执行第 7 节的显式冲突解决。

## 5. Notion → Git

### 5.1 触发

订阅：

- `page.created`
- `page.content_updated`
- `page.properties_updated`
- `page.deleted`
- `page.undeleted`

Webhook 接收后：

1. 验证 HMAC 签名。
2. 使用事件 ID 去重。
3. 检查页面是否属于目标 Notes Data Source。
4. 以 page ID 为键防抖并进入队列。
5. Worker 返回 HTTP 200。

Notion 聚合类 Webhook 可能延迟发送，而且事件中没有完整页面内容。消费者必须在任务执行时重新读取页面。

### 5.2 拉取

- 查询页面属性。
- 使用 `GET /v1/pages/{page_id}/markdown` 读取 Enhanced Markdown 正文。
- `truncated = true` 时停止同步并报告页面过大或权限不完整，不拼接不确定顺序的内容。
- 对 `unknown_block_ids` 中的 Block 仅调用已登记的特殊 Block 适配器。
- 未登记类型、无法读取的 Block 或残留 `<unknown>` 标签立即报错。
- 下载 Notion 内部文件并替换为永久媒体路径。
- 将 Notion-flavored Markdown 转换为项目统一 Markdown AST。
- 进行 schema、链接、媒体和双向安全校验。
- 计算内容 Hash 并执行变化判定。

### 5.3 写入 Git

- 从最新 `main` 创建 `sync/notion/{notionId}/{operationId}` Bot branch。
- 已有文章按清单中的 `gitPath` 更新；新页面根据 Slug 创建 Markdown。
- Notion 生命周期改为 `归档` 时，将 Git frontmatter 更新为 `archived`。
- `page.deleted` 不删除 Git 文件；D1 保存此前生命周期状态并将 Git 侧更新为 `archived`。
- `page.undeleted` 只按内容模型定义的恢复规则恢复状态。
- Bot commit 包含 operation ID、同步来源和 Notion Page ID trailer。
- 创建只包含目标文章、关联媒体和必要身份文件的 PR。
- 无冲突且所有校验通过的同步 PR启用 auto-merge；冲突 PR 永不自动合并。
- PR 创建后 operation 进入 `awaiting_git_merge` 并释放租约。
- 合并到 `main` 后重新触发同步；只有重新读取确认 `N = G` 才更新共同基线并进入发布。
- 只有规范化结果真实变化时才产生 branch、commit 和 PR。

## 6. Git → Notion

### 6.1 触发

对 `main` 的 push 或合并触发工作流。工作流仅处理：

- `apps/site/src/content/blog/**/*.md`
- `apps/site/src/content/blog/**/*.mdx`
- 与文章关联的媒体文件

已关联 `notionId` 的文章发生物理删除时工作流立即失败，不把删除传播到 Notion。

Bot 的 Notion 拉取提交仍进入一致性检查，但相同 Hash 会使任务幂等退出。

### 6.2 已有文章

当 frontmatter 含有 `notionId`：

1. 获取 Notion 当前内容。
2. 执行三方比较。
3. 将 Markdown 解析为受支持 AST。
4. 在写入前重新读取 Notion 内容，确认规范化 Hash 仍等于共同基线。
5. 内容发生变化时确定唯一 operation 时间，并据此生成一致的 `updatedAt` / `Content Updated At`。
6. 更新页面属性。
7. 使用 `PATCH /v1/pages/{page_id}/markdown` 的 `replace_content` 写入完整 Enhanced Markdown。
8. 固定设置 `allow_deleting_content: false`，文章中不得包含会被替换操作删除的子页面或子数据库。
9. 固定设置 `allow_async: true`，按响应中的轮询间隔等待任务完成。
10. 读取更新后的完整 Markdown，校验返回内容、未知 Block 和最终 Hash。
11. Git 侧需要系统字段回填时创建 Bot PR；PR 合并并重新校验后，才更新共同基线和 `Sync Status`。

使用整页 `replace_content` 的前提是 `N = B` 且 `G != B`，并且写入前二次读取仍满足 `N = B`。因此它是受乐观并发条件保护的单端同步，不是最后写入者获胜。项目不依赖 Notion Block ID、Block 深层链接或 Block 级评论保持稳定；正文 Git 历史和同步基线承担审计与恢复职责。

### 6.3 新文章

当 Markdown 没有 `notionId`：

1. 校验 Slug 与 Git Path 唯一。
2. 在 Notes Data Source 下创建页面。
3. 使用 `POST /v1/pages` 的 `markdown` 参数一次写入属性和 Enhanced Markdown 正文。
4. 固定设置 `allow_async: true` 并轮询到任务完成。
5. 回读页面并校验最终 Hash。
6. 将返回的 Page ID 写入 frontmatter。
7. 创建只包含 `notionId`、`createdAt`、`updatedAt` 等系统身份字段回填的 Bot branch 和 PR，并启用受检查保护的 auto-merge。
8. operation 进入 `awaiting_git_merge`；身份回填合并到 `main` 前不构建或发布该文章。
9. 合并事件重新执行一致性检查，确认 Page ID、Git Path、Slug 和内容 Hash 后完成共同基线。

## 7. 冲突处理

发生冲突时不得修改任何一端正文。同步器应：

- 将 Notion 当前版本导出为冲突附件；
- 保留 Git 当前版本；
- 生成包含共同基线、Notion 版本和 Git 版本的 GitHub PR；
- 在 Notion 将 `Sync Status` 更新为 `冲突`；
- 在 PR 中列出冲突字段和正文节点；
- 等待人工合并后重新同步。

冲突解决提交必须包含目标内容，不能仅通过修改时间戳强制覆盖。

冲突 PR 固定包含：

```text
.aidenblog/conflicts/{operationId}/metadata.json
.aidenblog/conflicts/{operationId}/base.md
.aidenblog/conflicts/{operationId}/notion.md
.aidenblog/conflicts/{operationId}/git.md
```

正文快照的权威副本保存在 R2；PR 中的文件用于评审并在合并后进入 Git 审计历史。`metadata.json` 记录页面身份、三个 Hash、R2 对象键和冲突字段，不包含密钥或临时媒体 URL。

解决者必须在 PR 上选择并记录一种操作：

- `adopt-notion`：合并以 Notion 版本为目标的正文；
- `adopt-git`：合并以 Git 版本为目标的正文；
- `manual-merge`：提交人工合并后的第三个版本。

合并后同步器重新读取两端并校验 operation ID、目标 Hash 和页面租约，再完成另一端写入。关闭 PR 不等于解决冲突，D1 和 Notion 保持 `conflict` / `冲突`。

## 8. Enhanced Markdown 与特殊 Block

正文读写以 Notion Enhanced Markdown API 为唯一主通道。不得为普通段落、标题、列表、表格、代码、公式、图片等受支持结构维护长期 Block ID 映射。

特殊 Block 采用显式适配器注册表：

- 适配器以 Notion Block 类型为键，必须同时提供 Notion → 项目 Markdown 与项目 Markdown → Notion 的可逆规则。
- 适配器可以按当前请求读取对应 Block 的结构化数据，但不得把 Block API 扩展为第二套通用正文同步器。
- 初始注册表为空。某类特殊 Block 只有在实现双向 fixture 和语义等价测试后才能加入。
- `<unknown>`、`unknown_block_ids`、权限不足或 `truncated = true` 不触发静默降级；同步失败且两端正文保持不变。
- Bookmark、Embed、Link Preview、Breadcrumb 和 Template 在未登记前均视为不受支持。

Notion API 返回 429 时，客户端遵循 `Retry-After`，使用带抖动的指数退避。异步 Markdown 写入必须使用任务 ID 幂等轮询，不得重复创建页面或重复发起替换。

## 9. 媒体同步

### 9.1 Notion → Git/R2

1. 获取临时签名 URL。
2. 校验协议、文件大小和 MIME 类型。
3. 下载并计算 SHA-256。
4. 按内容 Hash 去重。
5. 持久化到 `apps/site/public/images/posts/{slug}/` 并写入 R2 媒体交换对象；站点副本随同一构建制品发布到两个区域。
6. 在 Markdown 中写入永久路径。

Notion 内部文件 URL 通常约一小时过期，不能直接进入文章。

### 9.2 Git/R2 → Notion

1. 根据媒体 Hash 检查是否已经上传。
2. 按内容 Hash 将仓库内媒体条件写入 `MEDIA_PUBLIC` R2 Bucket，并使用其 Custom Domain `MEDIA_ORIGIN` 作为永久 HTTPS 媒体交换地址。
3. 在写入 Notion 的 Enhanced Markdown 中使用该永久 HTTPS URL；不得写入仓库根相对路径或短期签名 URL。
4. 回读页面并确认媒体引用可解析。
5. 保存媒体 Hash、仓库路径与 Notion 外部 URL 的映射。

Enhanced Markdown 的媒体语法只接收 URL，不能直接引用 File Upload ID。若未来需要把媒体转成 Notion 托管文件，必须作为显式媒体适配器使用 Block API 实现并重新通过整页替换测试，不得在当前主流程中混用两套写入语义。

## 10. 防循环和幂等

至少采用：

- 规范化内容 Hash；
- Notion Webhook event ID 去重；
- operation ID；
- Git commit trailer，例如 `Notion-Sync-Operation: <uuid>`；
- page ID 级互斥；
- 新建页面的幂等键和创建前二次查询；
- 同步前后重新校验目标版本；
- 相同内容不写入、不提交。

## 11. CI/CD 交接

内容同步工作流阶段：

1. `detect-changes`
2. `sync-check`
3. `sync-notion-to-git` 或 `sync-git-to-notion`
4. `validate-content`
5. `test`
6. `build`
7. `package-artifact`
8. `archive-release-to-r2`
9. `deploy-domestic-staging`
10. `deploy-cloudflare-preview`
11. `verify-both-previews`
12. `activate-and-upload-production`

`build` 只能执行一次。`package-artifact` 生成的同一份归档必须交给国内服务器和 Cloudflare 部署任务。同步失败、冲突、未知 Block、媒体失败、内容校验失败、归档身份不一致或两个预发布目标验证失败时，不得进入生产激活。

完整发布、域名和回滚规范见[双区域部署](deployment.md)。

## 12. 测试要求

### 12.1 转换测试

- 每种受支持 Block 的双向 fixture。
- 嵌套列表、表格、数学公式、代码块、图片。
- Notion → Markdown → Notion 的语义等价测试。
- Markdown → Notion → Markdown 的语义等价测试。

### 12.2 同步测试

- 仅 Notion 修改。
- 仅 Git 修改。
- 两端修改为相同结果。
- 两端修改为不同结果。
- Webhook 重复投递。
- 工作流重试。
- 新页面创建过程中断后重试。
- Enhanced Markdown 异步写入和任务轮询。
- `truncated = true`、`unknown_block_ids` 和权限不足。
- 未登记特殊 Block 阻断同步。
- 429、超时和部分媒体失败。

### 12.3 端到端测试

使用独立的 Notion 测试 Data Source：

- Notion 新建文章后生成 Git 文件；
- Git 新建文章后生成 Notion 页面并回填 ID；
- 两端冲突后不覆盖内容；
- 成功同步后 Astro 构建可读取文章。
- 同一构建制品可在国内预发布地址和 Cloudflare Preview 正常访问。

## 13. API 约束

- 使用 `Notion-Version: 2026-03-11`。
- Data Source 通过 `/v1/data_sources` 相关 API 管理。
- 页面正文通过 `/v1/pages/{page_id}/markdown` 读取和更新。
- 新建页面使用 `POST /v1/pages` 的 `markdown` 参数。
- Markdown 写入使用 `allow_async: true` 并轮询异步任务。
- Block API 只允许由显式登记的特殊 Block 适配器调用。
- API 平均速率限制约为每秒 3 个请求。
- 遵守 429 响应的 `Retry-After`。

## 14. 参考实现

- [NotionNext](https://github.com/notionnext-org/NotionNext)
- [Astro with Notion](https://notion-cms-astro-blog.netlify.app/)
- [notion-to-md](https://github.com/souvikinator/notion-to-md)
- [go-notion-md-sync](https://github.com/byvfx/go-notion-md-sync)

这些项目用于参考内容读取、渲染和双向同步思路。AIdenBlog 的实现仍以本文定义的内容契约、冲突策略和可观测性要求为准。

## 15. 官方参考

- [Notion Data Source](https://developers.notion.com/reference/data-source)
- [Notion Webhook 事件与投递](https://developers.notion.com/reference/webhooks-events-delivery)
- [使用 Enhanced Markdown 读写页面](https://developers.notion.com/guides/data-apis/working-with-markdown-content)
- [读取页面 Markdown](https://developers.notion.com/reference/retrieve-page-markdown)
- [更新页面 Markdown](https://developers.notion.com/reference/update-page-markdown)
- [创建页面](https://developers.notion.com/reference/post-page)
- [读取 Block](https://developers.notion.com/reference/retrieve-a-block)
- [文件与媒体](https://developers.notion.com/guides/data-apis/working-with-files-and-media)
- [API 版本变更](https://developers.notion.com/reference/changes-by-version)
