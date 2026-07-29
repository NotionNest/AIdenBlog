# AIdenBlog 内容模型

## 1. 内容标识

每篇文章具有三个稳定标识：

- `notionId`：Notion Page ID，创建后不变。
- `slug`：网站永久路径的一部分，文章发布后原则上不变。
- `gitPath`：文章在仓库中的路径。

标题不是稳定标识。修改标题不得产生一篇新文章。

## 2. Notion Notes 数据源

现有 Notes 数据源必须补齐并使用以下固定属性名。同步器启动时校验属性名、类型和选项，不匹配时停止，不自动创建或修改 Data Source Schema：

| 属性                 | Notion 类型  | 必填       | 说明                                         |
| -------------------- | ------------ | ---------- | -------------------------------------------- |
| `Name`               | Title        | 是         | 文章标题                                     |
| `Slug`               | Rich text    | 发布时必填 | 永久 URL                                     |
| `Aliases`            | Multi-select | 否         | 历史 Slug，用于永久重定向                    |
| `Tags`               | Multi-select | 否         | 文章标签                                     |
| `Status`             | Status       | 是         | 文章生命周期                                 |
| `Description`        | Rich text    | 发布时必填 | 摘要和 SEO 描述                              |
| `Published At`       | Date         | 发布时必填 | 首次发布时间                                 |
| `Created time`       | Created time | 自动       | Notion 页面创建时间                          |
| `Content Updated At` | Date         | 自动       | 最近一次正文或公开元数据变化时间             |
| `Cover`              | Files        | 否         | 封面                                         |
| `Language`           | Select       | 是         | 例如 `zh-CN`、`en`                           |
| `Sync Mode`          | Select       | 是         | `Notion 单向`、`Git 单向`、`双向`            |
| `Git Path`           | Rich text    | 同步后必填 | 对应 Markdown 路径                           |
| `Sync Status`        | Status       | 自动       | `待同步`、`同步中`、`已同步`、`冲突`、`失败` |

Notion API 版本使用 `2026-03-11`。数据库中的具体表通过 Data Source API 访问，不使用旧教程中的 Database Query 接口。

## 3. 发布状态

Notion 与 frontmatter 使用固定枚举映射：

| Notion `Status` | frontmatter `status` | 含义                       | 是否上线 |
| --------------- | -------------------- | -------------------------- | -------- |
| `未开始`        | `idea`               | 仅有题目或想法             | 否       |
| `写作中`        | `drafting`           | 正在编辑                   | 否       |
| `待发布`        | `review`             | 内容完成，等待完整发布校验 | 否       |
| `已发布`        | `published`          | 可进入线上构建             | 是       |
| `归档`          | `archived`           | 保留内容但从公开站点移除   | 否       |

只有 `已发布` 的文章进入公开网站。草稿仍可同步到 Git，但必须存放在不可发布的内容状态中，不得被 Astro 路由输出。

`未开始` 可以只存在于 Notion，允许暂时缺少 Slug 和 Git Path。进入 `写作中` 前必须补齐 Slug、Language 和 Sync Mode，此后纳入同步账本。

`Sync Status` 只描述同步运行状态，不属于文章内容 Hash：

| Notion `Sync Status` | 内部值     | 语义                                     |
| -------------------- | ---------- | ---------------------------------------- |
| `待同步`             | `pending`  | 已发现变化，等待处理                     |
| `同步中`             | `syncing`  | operation 已持有页面租约                 |
| `已同步`             | `synced`   | 两端内容和共同基线一致                   |
| `冲突`               | `conflict` | 两端或受限编辑入口产生分歧，需要人工选择 |
| `失败`               | `failed`   | 校验、权限或不支持内容导致终止           |

## 4. Markdown frontmatter

```yaml
---
title: 时间和空间复杂度
slug: time-and-space-complexity
description: 介绍算法时间复杂度和空间复杂度的分析方法。
publishedAt: 2026-06-15T06:29:00Z
createdAt: 2026-06-10T06:29:00Z
updatedAt: 2026-07-29T04:00:00Z
tags:
  - 数据结构与算法
status: published
language: zh-CN
cover: /images/posts/time-and-space-complexity/cover.webp
notionId: 00000000-0000-0000-0000-000000000000
syncMode: bidirectional
aliases: []
---
```

### 4.1 Schema 契约

| 字段          | 类型和格式                                             | 条件                                               |
| ------------- | ------------------------------------------------------ | -------------------------------------------------- |
| `title`       | 去除首尾空白后的非空字符串，最多 120 个 Unicode 字符   | 所有同步文章必填                                   |
| `slug`        | 小写 ASCII kebab-case，匹配 `[a-z0-9]+(?:-[a-z0-9]+)*` | `drafting`、`review`、`published`、`archived` 必填 |
| `description` | 去除首尾空白后的字符串，最多 200 个 Unicode 字符       | `review`、`published` 必填                         |
| `publishedAt` | RFC 3339 时间                                          | `published` 必填；首次发布后不变                   |
| `createdAt`   | RFC 3339 时间                                          | 首次成功同步后必填且不变                           |
| `updatedAt`   | RFC 3339 时间                                          | 首次成功同步后必填，由同步器维护                   |
| `tags`        | 去重字符串数组，默认 `[]`，最多 20 项                  | 所有同步文章必填                                   |
| `status`      | `idea`、`drafting`、`review`、`published`、`archived`  | 必填                                               |
| `language`    | BCP 47 language tag，首批允许 `zh-CN`、`en`            | 除 Notion-only `idea` 外必填                       |
| `cover`       | `/images/posts/{slug}/...` 根相对路径                  | 可选                                               |
| `notionId`    | Notion UUID                                            | Git 新文章创建 Notion 页面前可缺少，此后必填且只读 |
| `syncMode`    | `notion`、`git`、`bidirectional`                       | 必填；已有 Notion 页面时是只读镜像                 |
| `aliases`     | 与 Slug 同格式的去重数组，默认 `[]`                    | 必填                                               |

Astro Content Collection 使用 Zod `superRefine` 表达上述条件必填关系。生产构建遇到 Schema 错误必须失败。

所有时间在 frontmatter 中规范化为 UTC `Z` 格式，页面展示时使用 `Asia/Shanghai`。不得用本机隐式时区解析无偏移时间。

## 5. 字段映射

| Markdown      | Notion               | 规则                                                               |
| ------------- | -------------------- | ------------------------------------------------------------------ |
| `title`       | `Name`               | 双向                                                               |
| `slug`        | `Slug`               | 双向，发布后变更需要显式迁移                                       |
| `description` | `Description`        | 双向                                                               |
| `publishedAt` | `Published At`       | 首次发布后保持稳定                                                 |
| `createdAt`   | `Created time`       | Notion 来源使用系统值；Git 新文章使用首次纳入同步的 operation 时间 |
| `updatedAt`   | `Content Updated At` | 内容 Hash 改变且同步完成时更新，不参与内容冲突                     |
| `tags`        | `Tags`               | 双向，排序不影响 Hash                                              |
| `status`      | `Status`             | 双向，使用第 3 节固定枚举映射                                      |
| `language`    | `Language`           | 双向                                                               |
| `cover`       | `Cover`              | 通过媒体同步层映射                                                 |
| `notionId`    | Page ID              | Git 保存，只读标识                                                 |
| `syncMode`    | `Sync Mode`          | 使用固定枚举映射；已有页面以 Notion 属性为权威配置                 |
| `aliases`     | `Aliases`            | 双向；Slug 迁移时由同步器维护                                      |
| 文件路径      | `Git Path`           | 由同步器维护                                                       |

Notion Page Object 的 `last_edited_time` 只用于 Webhook 防抖、增量查询和诊断，不映射为公开 `updatedAt`。修改 `Sync Status` 等运行属性不得改变网站更新时间。

时间维护规则：

- Notion 从非发布状态首次进入 `已发布` 且 `Published At` 为空时，同步器使用当前 operation 的 UTC 时间填充；已有值不得重写。
- Git 文章进入 `published` 前使用 `pnpm content:publish -- <path>` 写入首次 `publishedAt`，手工缺失时 CI 失败。
- 正文或参与内容 Hash 的公开字段变化时，同步器生成新的 `updatedAt` / `Content Updated At`。
- Git 发起的变化需要更新时间时，同步器创建只包含系统字段的 Bot PR；该 PR 合并前不进入发布。
- `createdAt`、`publishedAt` 和 `updatedAt` 的系统回填提交不单独构成正文冲突。

## 6. 同步模式

| Notion `Sync Mode` | frontmatter     | 允许的正文来源                   |
| ------------------ | --------------- | -------------------------------- |
| `Notion 单向`      | `notion`        | 仅 Notion → Git                  |
| `Git 单向`         | `git`           | 仅 Git → Notion                  |
| `双向`             | `bidirectional` | 两端均可编辑，按共同基线三方比较 |

具体规则：

- 已有 Notion 页面的 `Sync Mode` 只能在 Notion 中修改；frontmatter 是只读镜像，手工修改必须使 CI 失败。
- Git 新文章可在 frontmatter 指定初始模式，创建页面后写入 Notion 并转为只读镜像。
- `notion` 模式检测到非 Bot 的 Git 正文或双向字段修改时，不覆盖 Notion，状态设为冲突。
- `git` 模式检测到 Notion 正文或双向字段修改时，不覆盖 Git，状态设为冲突。
- `bidirectional` 模式按共同基线决定单向同步或冲突。
- 受限入口产生的冲突必须通过显式的“采用 Notion”或“采用 Git”解决操作处理，不自动选择权威端覆盖。

## 7. 双向安全的正文语法

以下结构必须支持双向转换：

- 一级至四级标题；
- 段落；
- 粗体、斜体、删除线、行内代码和链接；
- 有序列表、无序列表和待办项；
- 引用与 Callout；
- 带语言标识的代码块；
- 图片及说明；
- 表格；
- LaTeX 数学公式；
- 分割线。

MDX 中包含可执行 JSX 或任意组件时，默认只允许 Git 维护，不自动写回 Notion，除非为对应组件定义了明确的可逆转换规则。

遇到不支持或不可逆结构时：

1. 同步停止。
2. 报告文章、Block 或 Markdown 节点位置。
3. `Sync Status` 设为冲突或失败。
4. 保留两端原始内容，不执行覆盖。

## 8. 规范化与 Hash

计算内容 Hash 前需要规范化：

- frontmatter 字段使用固定顺序；
- 日期转成带时区的 ISO 8601；
- 标签排序后参与 Hash；
- 统一换行符与文件末尾换行；
- Markdown AST 使用固定序列化规则；
- Notion 媒体 HTTPS URL 在参与 Hash 前还原为对应的 Git 根相对媒体路径；
- 正文和 `title`、`slug`、`description`、`publishedAt`、`tags`、`status`、`language`、`cover`、`aliases` 参与 Hash；
- 排除 `createdAt`、`updatedAt`、`notionId`、`syncMode`、`Git Path`、`Sync Status`、同步时间和运行 ID。

同步 Hash 用于判断内容语义是否改变，不能只比较文件修改时间或 Notion `last_edited_time`。

标签在计算 Hash 前执行 Unicode NFC、首尾空白清理和重复项消除，再按 Unicode code point 排序。标签 URL 使用规范化标签名的百分号编码；标签重命名属于显式内容迁移。

## 9. Slug 迁移

已发布文章修改 Slug 时必须：

- 验证新 Slug 全站唯一；
- 保留旧 Slug；
- 生成永久重定向；
- 更新站内链接；
- 同步更新 Notion `Slug` 和 `Git Path`；
- 在同一提交中更新同步状态。

旧 Slug 必须追加到 `aliases`，不得复用给其他文章。

## 10. 删除、归档与恢复

- 发布生命周期使用 `archived`，不以物理删除表达下线。
- 已关联 `notionId` 的 Git 文件被物理删除时 CI 必须失败；先将状态改为 `archived` 并完成双端同步。
- Notion 页面进入 Trash 时，D1 保存其此前生命周期状态，Git 侧改为 `archived`，但不删除文件和历史。
- Notion 页面恢复时，仅在 D1 存在此前状态且两端未产生新冲突时恢复该状态；缺少恢复依据时进入 `failed`，等待人工选择。
- Git 的 `archived` 同步为 Notion `归档`，不会将 Notion 页面移入 Trash。
- 永久清除文章必须是独立的人工授权操作，并在执行前确认已归档、无站内引用、冲突快照已保留；普通同步工作流没有永久删除权限。
- 已归档文章不生成公开文章路由，不进入 Sitemap、RSS、搜索索引或列表页。

## 11. URL 与媒体路径

内容文件不得绑定到某一个部署域名：

- 站内文章链接使用以 `/` 开头的站内路径。
- 随站点发布的图片使用 `/images/posts/{slug}/...`。
- `cover` 使用站内相对路径，不写国内域名或 Cloudflare 域名。
- Markdown 正文不得硬编码任一镜像域名的静态资源 URL。
- 外部站点链接保留完整绝对 URL。

canonical、Sitemap、RSS、Open Graph URL 与 JSON-LD 的绝对地址由站点级主域名配置生成，不作为文章 frontmatter 的双向同步字段。

两个访问域名的职责和主域名规则见[双区域部署](deployment.md)。
