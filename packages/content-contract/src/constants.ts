import { ContentContractError } from "./errors";

export const ARTICLE_STATUSES = ["idea", "drafting", "review", "published", "archived"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const SYNC_STATUSES = ["pending", "syncing", "synced", "conflict", "failed"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const SYNC_MODES = ["notion", "git", "bidirectional"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];

export const SUPPORTED_LANGUAGES = ["zh-CN"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const NOTION_PROPERTY_NAMES = Object.freeze({
  aliases: "Aliases",
  contentUpdatedAt: "Content Updated At",
  cover: "Cover",
  createdTime: "Created time",
  description: "Description",
  gitPath: "Git Path",
  language: "Language",
  name: "Name",
  publishedAt: "Published At",
  slug: "Slug",
  status: "Status",
  syncMode: "Sync Mode",
  syncStatus: "Sync Status",
  tags: "Tags",
} as const);

const articleStatusToNotion = {
  archived: "归档",
  drafting: "写作中",
  idea: "未开始",
  published: "已发布",
  review: "待发布",
} as const satisfies Record<ArticleStatus, string>;

const syncStatusToNotion = {
  conflict: "冲突",
  failed: "失败",
  pending: "待同步",
  synced: "已同步",
  syncing: "同步中",
} as const satisfies Record<SyncStatus, string>;

const syncModeToNotion = {
  bidirectional: "双向",
  git: "Git 单向",
  notion: "Notion 单向",
} as const satisfies Record<SyncMode, string>;

const reverseMap = <InternalValue extends string>(
  mapping: Readonly<Record<InternalValue, string>>,
): ReadonlyMap<string, InternalValue> =>
  new Map(
    Object.entries(mapping).map(([internal, notion]): [string, InternalValue] => [
      notion as string,
      internal as InternalValue,
    ]),
  );

const notionToArticleStatus = reverseMap(articleStatusToNotion);
const notionToSyncStatus = reverseMap(syncStatusToNotion);
const notionToSyncMode = reverseMap(syncModeToNotion);

const requireMappedValue = <Value>(
  mapping: ReadonlyMap<string, Value>,
  notionValue: string,
  errorCode: string,
): Value => {
  const mapped = mapping.get(notionValue);
  if (mapped === undefined) {
    throw new ContentContractError(errorCode, `不支持的 Notion 枚举值：${notionValue}`);
  }
  return mapped;
};

export const toNotionStatus = (value: ArticleStatus): string => articleStatusToNotion[value];
export const fromNotionStatus = (value: string): ArticleStatus =>
  requireMappedValue(notionToArticleStatus, value, "UNKNOWN_NOTION_STATUS");

export const toNotionSyncStatus = (value: SyncStatus): string => syncStatusToNotion[value];
export const fromNotionSyncStatus = (value: string): SyncStatus =>
  requireMappedValue(notionToSyncStatus, value, "UNKNOWN_NOTION_SYNC_STATUS");

export const toNotionSyncMode = (value: SyncMode): string => syncModeToNotion[value];
export const fromNotionSyncMode = (value: string): SyncMode =>
  requireMappedValue(notionToSyncMode, value, "UNKNOWN_NOTION_SYNC_MODE");
