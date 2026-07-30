# 首批 Notion 内容迁移记录

## 1. 数据源

| 项目           | 值                                     |
| -------------- | -------------------------------------- |
| Workspace      | `DanYang的 Notion`                     |
| Database       | `📚 Notes`                             |
| Data Source ID | `1f165749-83de-8182-b861-000b1e82c97a` |
| 排序           | `Created time` 降序                    |
| 查询日期       | `2026-07-29`                           |

Data Source ID 是公开架构标识，不是 Integration Token。Token 不进入仓库。

## 2. 迁移清单

| 顺序 | Notion Page ID                         | 标题                | 原始状态                 | Git 状态    | Git Path                                                      |
| ---- | -------------------------------------- | ------------------- | ------------------------ | ----------- | ------------------------------------------------------------- |
| 1    | `38065749-83de-8043-a9c7-c5592404b0f1` | 时间和空间复杂度    | 已完成、未勾选 Published | `review`    | `apps/site/src/content/blog/time-and-space-complexity.md`     |
| 2    | `2bd65749-83de-804b-b96e-dc44716d696d` | 浏览器插件开发      | 无状态、未勾选 Published | `drafting`  | `apps/site/src/content/blog/browser-extension-development.md` |
| 3    | `28f65749-83de-80a6-a53b-d5be6b4a2590` | Turboreop 快速指南1 | 无状态、已勾选 Published | `published` | `apps/site/src/content/blog/turborepo-quick-guide-1.md`       |

Legacy 数据源的属性尚未达到[内容模型](content-model.md)要求：`Tags` 当前为 Relation，且缺少 Slug、Aliases、Description、Published At、Content Updated At、Language、Sync Mode、Git Path 和 Sync Status。此次迁移不静默修改现有 Data Source Schema；同步控制面实现前必须通过一次显式 Schema migration 完成转换。

## 3. 内容展开

- “浏览器插件开发”的正文位于子页面“chrome.runtime.onMessage.addListener 方法”，迁移时展开到同一 Markdown 文件。
- “Turboreop 快速指南1”包含“详解turbo.json”“配置依赖关系”和“机制和用法”三层内容，迁移时按父子顺序展开。
- Notion `<empty-block/>` 不产生语义内容，规范化时移除。
- Notion 表格转换为不带列对齐语义的 GFM 表格；不得输出原始 HTML 表格。
- Notion 页面引用在目标内容已递归展开时转换为同文档章节；不属于三篇范围的引用保留为明确的 Notion 来源链接。

## 4. Legacy 字段决策

- `Created time` 直接映射为 `createdAt`。
- 没有 `Content Updated At` 时，以此次读取返回的页面版本时间记录初始 `updatedAt`，并在同步控制面建立基线后由同步器维护。
- “已完成但未发布”映射为 `review`。
- 无 Status 且未发布映射为 `drafting`。
- 已勾选 Published 的 Legacy 文章映射为 `published`；缺失首次发布日期时暂以 Legacy `Created time` 作为可审计迁移值，不声称这是历史真实上线时间。
- 现有页面缺少 Sync Mode，首批安全地登记为 `notion`；在 Schema migration 后由作者显式决定是否切换为 `bidirectional`。
- Relation Tag 读取真实标签页标题后写入 Git：`数据结构与算法`、`前端架构`。

## 5. 媒体待办

“Turboreop 快速指南1”存在 Notion `Cover Image` 文件。Notion 返回的是临时附件引用，不能写入最终文章。

在媒体同步层完成前：

- 不给文章设置 `cover`；
- 不使用临时 URL 或外部兜底图片；
- 保留 Page ID 与附件存在性证据；
- 媒体同步实现后下载原始字节、计算 SHA-256、持久化到 `apps/site/public/images/posts/turborepo-quick-guide-1/` 与 `MEDIA_PUBLIC`，再由独立变更补齐 `cover`。
