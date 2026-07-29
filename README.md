# Aiden.dev

Aiden.dev 是 aiden young 的个人网站与技术博客。项目使用 Astro 构建静态站点，以 Git Markdown 保存可版本化内容，并规划通过 Notion Notes 与 Git 双向同步。

## 当前阶段

工程基础阶段已经完成，下一阶段是内容契约。权威实施顺序与完成门槛见：

- [项目协作入口](AGENTS.md)
- [项目文档索引](docs/README.md)
- [开发就绪与阶段门槛](docs/readiness.md)
- [产品与设计基线](docs/product-design.md)

## 本地环境

- Node.js 24 LTS
- pnpm 11

安装和校验命令：

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
```

生产域名为 `codespud.net`，国内镜像为 `potatodev.me`。两个域名部署同一个不可变构建制品。

## 仓库

公开仓库：[NotionNest/AIdenBlog](https://github.com/NotionNest/AIdenBlog)
