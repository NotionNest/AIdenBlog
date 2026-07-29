import { describe, expect, it } from "vitest";

import { resolveSiteConfig } from "./site";

describe("resolveSiteConfig", () => {
  it("returns the fixed public identity and canonical URL", () => {
    expect(resolveSiteConfig()).toMatchObject({
      author: "aiden young",
      canonicalUrl: "https://codespud.net",
      email: "aiden.msghub@gmail.com",
      githubUrl: "https://github.com/NotionNest",
      language: "zh-CN",
      name: "Aiden.dev",
    });
  });

  it("rejects a canonical URL with a path", () => {
    expect(() => resolveSiteConfig({ primarySiteUrl: "https://codespud.net/blog" })).toThrow(
      "canonical URL must be an HTTPS origin",
    );
  });
});
