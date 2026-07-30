import { describe, expect, it } from "vitest";

import { compareUnicodeCodePoints, normalizeAliases, normalizeTags } from "./metadata";

describe("元数据规范化", () => {
  it("标签执行 trim、NFC 和 Unicode code point 排序", () => {
    expect(normalizeTags([" 数据结构 ", "Cafe\u0301", "Café", "React"])).toEqual([
      "Café",
      "React",
      "数据结构",
    ]);
  });

  it("标签排序不使用运行环境 locale", () => {
    const values = ["中", "a", "Z", "é"];
    expect([...values].sort(compareUnicodeCodePoints)).toEqual(["Z", "a", "é", "中"]);
  });

  it("Aliases 去重并按 code point 排序", () => {
    expect(normalizeAliases(["z-old", "a-old", "z-old"])).toEqual(["a-old", "z-old"]);
  });
});
