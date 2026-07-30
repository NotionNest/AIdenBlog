import { describe, expect, it } from "vitest";

import {
  fromNotionStatus,
  fromNotionSyncMode,
  fromNotionSyncStatus,
  NOTION_PROPERTY_NAMES,
  toNotionStatus,
  toNotionSyncMode,
  toNotionSyncStatus,
} from "./constants";

describe("Notion 枚举映射", () => {
  it.each([
    ["idea", "未开始"],
    ["drafting", "写作中"],
    ["review", "待发布"],
    ["published", "已发布"],
    ["archived", "归档"],
  ] as const)("文章状态 %s 与 %s 双向等价", (gitValue, notionValue) => {
    expect(toNotionStatus(gitValue)).toBe(notionValue);
    expect(fromNotionStatus(notionValue)).toBe(gitValue);
  });

  it.each([
    ["pending", "待同步"],
    ["syncing", "同步中"],
    ["synced", "已同步"],
    ["conflict", "冲突"],
    ["failed", "失败"],
  ] as const)("同步状态 %s 与 %s 双向等价", (internalValue, notionValue) => {
    expect(toNotionSyncStatus(internalValue)).toBe(notionValue);
    expect(fromNotionSyncStatus(notionValue)).toBe(internalValue);
  });

  it.each([
    ["notion", "Notion 单向"],
    ["git", "Git 单向"],
    ["bidirectional", "双向"],
  ] as const)("同步模式 %s 与 %s 双向等价", (internalValue, notionValue) => {
    expect(toNotionSyncMode(internalValue)).toBe(notionValue);
    expect(fromNotionSyncMode(notionValue)).toBe(internalValue);
  });

  it("未知 Notion 枚举明确失败", () => {
    expect(() => fromNotionStatus("完成")).toThrowError(/UNKNOWN_NOTION_STATUS/);
    expect(() => fromNotionSyncStatus("跳过")).toThrowError(/UNKNOWN_NOTION_SYNC_STATUS/);
    expect(() => fromNotionSyncMode("自动")).toThrowError(/UNKNOWN_NOTION_SYNC_MODE/);
  });

  it("固定属性名与内容模型一致", () => {
    expect(NOTION_PROPERTY_NAMES).toEqual({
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
    });
  });
});
