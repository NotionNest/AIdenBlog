# ADR-0004：Web 与工程技术栈

- Status: Accepted
- Date: 2026-07-29

## Context

项目同时包含静态内容站点、Notion 同步 Worker、共享内容契约和发布工具，需要稳定版本、清晰包边界和可复现构建。

## Decision

- Node.js 24 LTS、pnpm 11 workspace。
- Astro 7 静态输出与 TypeScript strict。
- Tailwind CSS 4、CSS 设计令牌和 Tailwind Typography。
- Astro Content Collections 使用 Content Loader 和共享 Zod Schema。
- Markdown 为主要格式；MDX 只允许登记过可逆规则的组件。
- Vitest、Playwright、Astro Check、ESLint 和 Prettier 构成质量工具链。
- Pagefind 在唯一 Astro build 后对同一 `dist/` 建索引。
- 评论和浏览器统计不属于当前静态核心，不加载区域可用性不一致的脚本。

## Consequences

仓库采用多包结构以隔离网站、Worker、同步域和发布域。依赖由 lockfile 固定；主版本升级通过独立 PR 和 ADR/文档审查。

## References

- [Astro Installation](https://docs.astro.build/en/install-and-setup/)
- [Tailwind CSS with Astro](https://tailwindcss.com/docs/installation/framework-guides/astro)
