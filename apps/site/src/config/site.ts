export interface SiteConfigOptions {
  readonly primarySiteUrl?: string;
}

export interface SiteConfig {
  readonly author: string;
  readonly avatarPath: string;
  readonly canonicalUrl: string;
  readonly description: string;
  readonly email: string;
  readonly githubUrl: string;
  readonly language: "zh-CN";
  readonly name: string;
}

const SITE_DESCRIPTION =
  "aiden young 的个人技术站点，记录全栈开发、类型安全、界面工程与持续学习中的实践和思考。";

function parseHttpsOrigin(value: string): string {
  const url = new URL(value);

  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("canonical URL must be an HTTPS origin");
  }

  return url.origin;
}

export function resolveSiteConfig(options: SiteConfigOptions = {}): SiteConfig {
  return {
    author: "aiden young",
    avatarPath: "/images/profile/aiden-young.jpg",
    canonicalUrl: parseHttpsOrigin(options.primarySiteUrl ?? "https://codespud.net"),
    description: SITE_DESCRIPTION,
    email: "aiden.msghub@gmail.com",
    githubUrl: "https://github.com/NotionNest",
    language: "zh-CN",
    name: "Aiden.dev",
  };
}
