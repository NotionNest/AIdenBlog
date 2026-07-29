# 一次构建、同一制品、双区域部署、两个域名访问

## 1. 决策

AIdenBlog 的正式部署采用：

> 一次构建、同一制品、双区域部署、两个域名访问。

每个 Git Commit 只执行一次 Astro 生产构建。构建产生的不可变 `dist` 制品同时部署到：

- 国内服务器上的 Nginx 静态站点；
- Cloudflare Pages。

两个域名提供相同页面和功能，但 SEO 必须指定唯一主域名。区域域名是可完整访问的镜像入口，不是独立内容站点。

固定域名：

| 职责                                        | 地址                           |
| ------------------------------------------- | ------------------------------ |
| canonical 主站、Cloudflare Pages Production | `https://codespud.net`         |
| 腾讯云国内镜像 Production                   | `https://potatodev.me`         |
| 腾讯云 Staging                              | `https://staging.potatodev.me` |
| R2 媒体交换 Origin                          | `https://media.codespud.net`   |

Cloudflare Pages 项目名固定为 `aidenblog`。

## 2. 目标

- 国内访问不依赖跨境静态资源。
- 海外访问由 Cloudflare 全球网络提供。
- 两个区域运行同一 Commit、同一制品。
- 任一平台故障时，另一平台仍有完整静态站点。
- 发布可审计、可验证、可回滚。
- 不因部署平台不同产生内容、样式或功能分叉。

## 3. 部署拓扑

```mermaid
flowchart TD
    Git["GitHub + Notion 同步后的内容"] --> CI["GitHub Actions"]
    CI --> Validate["内容校验、测试"]
    Validate --> Build["Astro build，仅执行一次"]
    Build --> Artifact["不可变 dist 制品<br/>releaseId = Git Commit SHA<br/>contentHash = 文件清单 SHA-256"]

    Artifact --> CNStage["国内服务器预发布目录"]
    Artifact --> CFPreview["Cloudflare Preview"]

    CNStage --> Verify["双端 Smoke Test 与发布身份校验"]
    CFPreview --> Verify

    Verify --> CNProd["Nginx current 原子切换"]
    Verify --> CFProd["Cloudflare Production"]

    CNProd --> DomainCN["potatodev.me"]
    CFProd --> DomainGlobal["codespud.net"]
```

## 4. 不可变发布制品

### 4.1 构建

构建环境固定：

- Node.js 版本；
- 包管理器版本；
- lockfile；
- Astro 与集成依赖版本；
- 构建命令；
- 时区和 locale；
- 主域名配置。

生产构建只执行一次：

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
```

### 4.2 文件清单与发布身份

构建完成后，CI 对 `dist/` 中的部署文件生成按路径排序的规范 JSON 文件清单。清单记录每个文件的路径、字节数和 SHA-256，并排除两个发布元数据文件自身：

```text
dist/.well-known/aidenblog-release.json
dist/.well-known/aidenblog-files.json
```

`contentHash` 是规范化 `aidenblog-files.json` 字节内容的 SHA-256。`aidenblog-release.json` 至少包含：

```json
{
  "schemaVersion": 1,
  "releaseId": "full-git-commit-sha",
  "contentHash": "sha256:...",
  "buildRunId": "github-actions-run-id",
  "builtAt": "RFC-3339-UTC"
}
```

### 4.3 归档

写入发布元数据后，将完整 `dist/` 打包为 `aidenblog-{releaseId}.tar.gz`，并对归档本身计算 `archiveHash`。`archiveHash` 记录在 GitHub Actions Artifact 元数据和发布账本中，不写入归档内部，以避免自引用 Hash。

国内服务器和 Cloudflare 的部署任务只能下载这个归档，先核对 `archiveHash`，再解压并完整校验文件清单。不得重新检出源码、重新生成发布元数据或再次构建。

Cloudflare Wrangler 接收的是解压后的目录而不是 `.tar.gz`。Preview 和 Production Job 必须分别从同一个已校验归档解压，不得使用不同来源的工作区目录。

## 5. 国内服务器部署

### 5.1 目录结构

```text
/var/www/aidenblog/
├── releases/
│   ├── <commit-sha-1>/
│   └── <commit-sha-2>/
└── current -> releases/<active-commit-sha>
```

Nginx 的站点根目录指向 `/var/www/aidenblog/current`。

### 5.2 发布过程

1. 将制品上传到临时目录。
2. 在服务器端重新计算并核对 `archiveHash`。
3. 解压到 `releases/{commit-sha}`。
4. 完整校验 `aidenblog-files.json` 中的文件 SHA-256。
5. 通过独立 HTTPS 预发布虚拟主机执行 Smoke Test；该地址启用 Basic Auth 和 `X-Robots-Tag: noindex, nofollow`。
6. 所有检查通过后保留为待激活 Release。
7. 生产阶段通过原子切换 `current` 软链接激活。
8. 至少保留当前和最近 4 个已配对成功的历史 Release，清理由独立维护任务执行。

上传失败、Hash 不一致、解压失败或 Smoke Test 失败时，不得修改 `current`。

Production 激活由受限 root-owned 助手完成。它从同一制品的 `_redirects` 生成 Nginx map、切换 `current`、执行 `nginx -t` 和 reload。任何一步失败都恢复上一 Release 与上一 map。

### 5.3 Nginx

Nginx 只承担：

- 静态文件服务；
- HTTPS；
- 压缩；
- 缓存头；
- 安全响应头；
- 404 与永久重定向；
- 必要的访问日志。

网站运行时不依赖 Node.js 进程。

## 6. Cloudflare Pages 部署

Cloudflare 使用 Direct Upload，由统一 GitHub Actions 上传预构建制品：

```bash
npx wrangler pages deploy dist \
  --project-name=aidenblog \
  --branch=release-<short-commit-sha>
```

带 `--branch` 的命令创建 Preview。Preview 验证通过后，Production Job 再次从同一个已校验归档解压目录，并执行不带 Preview branch 的 Direct Upload：

```bash
npx wrangler pages deploy dist --project-name=aidenblog
```

Cloudflare Pages 不存在把该 Preview 原地提升成 Production 的步骤；Production 是同一目录的第二次上传。发布账本必须分别记录 Preview Deployment ID 和 Production Deployment ID。

Cloudflare 项目固定使用 Direct Upload，不启用 Git Integration。Cloudflare 官方目前不支持同一个 Direct Upload 项目以后直接切换为 Git Integration；若未来改变模式，必须建立新项目并通过架构变更迁移。

上传前必须验证 Cloudflare Pages 当前平台限制：

- 单个静态文件不超过 25 MiB；
- Free 计划最多 20,000 个文件；
- 付费计划开启相关设置后最多 100,000 个文件。

超过限制必须在构建校验阶段明确失败，不在部署阶段自动删除、压缩或外置文件。

## 7. 双域名与 SEO

### 7.1 主域名

长期主域名固定为 `codespud.net`，不由访问者所在地区动态改变。`potatodev.me` 是完整可访问的国内镜像，不生成第二套站点身份。

公开 HTML URL 统一使用尾斜杠，例如 `/posts/example/`。缺少尾斜杠的请求必须永久重定向到带尾斜杠 URL；文件资源 URL 不追加斜杠。

所有页面统一输出：

```html
<link rel="canonical" href="https://codespud.net/posts/example/" />
```

以下内容只使用主域名：

- canonical；
- Sitemap；
- RSS；
- Open Graph URL；
- JSON-LD；
- 站内分享链接；
- 搜索引擎提交入口。

区域镜像域名可以返回 HTTP 200 并提供完整网站，但不得生成指向自身的第二套 canonical 和 Sitemap。

### 7.2 资源路径

为了让同一制品在两个域名下分别从本地节点加载：

```text
/assets/app.css
/images/posts/example/cover.webp
/posts/example/
```

不得将随构建发布的资源硬编码为：

```text
https://某一个部署域名.example/images/...
```

字体、CSS、JavaScript 和常用图片随制品发布。引入外部 CDN、字体或媒体服务前，必须验证中国大陆和海外的可用性。

## 8. DNS 与 TLS

### 8.1 国内域名

- `potatodev.me` 使用 A/AAAA 记录指向腾讯云服务器。
- `staging.potatodev.me` 指向同一服务器的受保护 Staging 虚拟主机。
- 如果启用 `www.potatodev.me`，只能永久重定向到 `https://potatodev.me/`，不得作为第三个镜像入口。
- 即使 DNS 托管在 Cloudflare，也应根据架构要求评估使用 DNS only，避免流量无意经过 Cloudflare Proxy。
- 国内服务器配置独立 TLS 证书和自动续期。

### 8.2 Cloudflare 域名

- 在 `aidenblog` Pages 项目中把 `codespud.net` 绑定为 Custom Domain。
- `codespud.net` 作为 Cloudflare Zone 管理。
- `media.codespud.net` 绑定到 `MEDIA_PUBLIC` R2 Bucket，不指向 Pages。
- 如果启用 `www.codespud.net`，只能永久重定向到 `https://codespud.net/`。
- TLS 由 Cloudflare 管理。

不得只创建一个指向 `pages.dev` 的 CNAME 而跳过 Pages 项目中的 Custom Domain 绑定。

## 9. 发布一致性

两个独立平台无法保证在同一毫秒切换版本，因此一致性的定义是：

- 两边正式版本最终返回相同 `releaseId` 和 `contentHash`；
- 两边部署任务下载并验证同一个 R2 不可变归档及其 `archiveHash`；
- 国内服务器在激活前完整验证文件清单；
- Cloudflare Preview 和 Production 从该归档分别解压后 Direct Upload，Cloudflare 不被描述为独立报告目录 SHA-256；
- 进入生产阶段前两个预发布目标均通过检查；
- 发布记录清晰标记切换时间差。

发布过程中不允许从不同源码状态分别构建。

### 9.1 发布归档与账本

构建成功后，归档保存到私有 R2：

```text
release-artifacts/{releaseId}/aidenblog-{releaseId}.tar.gz
release-artifacts/{releaseId}/metadata.json
```

对象键不可覆盖。GitHub Actions 通过校验 GitHub OIDC 的 Worker 协调 API 获得本次 operation 的短期上传或下载能力，不保存长期 R2 管理密钥。

D1 `deploy_releases` 是发布运行账本，至少记录：

- `releaseId`、`contentHash`、`archiveHash`、R2 object key；
- GitHub Actions Run ID；
- 国内 Release 路径；
- Cloudflare Preview 和 Production Deployment ID；
- 上一个 Active Release；
- 各阶段时间、Smoke Test 结果和最终状态。

合法状态为：

```text
built → staged → verified → activating_domestic
      → uploading_cloudflare_production → verifying_production → active
                                                ↘ compensating → rolled_back
                                                ↘ terminal_failed
```

## 10. Smoke Test

两个预发布目标至少验证：

- 首页、文章页、标签页、归档页和 404；
- CSS、JavaScript、字体和代表性图片；
- canonical 始终指向主域名；
- Sitemap、RSS、robots.txt；
- HTML 中不存在 Notion 临时签名媒体 URL；
- HTML 中不存在绑定到错误镜像域名的站内静态资源；
- 页面返回码和关键安全响应头；
- 无尾斜杠 HTML URL、`www` 别名和历史 Slug 的永久重定向；
- `.well-known/aidenblog-release.json` 的 `releaseId` 和 `contentHash`；
- 下载的 `aidenblog-files.json` 与预期文件完全一致；
- 代表性 HTML、CSS、JavaScript、字体和图片的远端字节 Hash 与文件清单一致；
- Pagefind 等构建期搜索资源可用。

Cloudflare Pages 不提供与本项目归档等价的目录 SHA-256 报告，因此一致性证据由“同一归档输入、上传成功记录、发布身份文件和代表性远端资源 Hash”共同组成，不虚构平台能力。

只有两个目标全部通过才能进入生产激活阶段。

## 11. 生产激活与补偿

生产激活严格串行，同一时间只允许一个 Release：

1. 从 D1 读取并锁定当前 Active Release `P`。
2. 将国内 `current` 原子切换到候选 Release `R` 并验证国内生产域名。
3. 从 `R` 的同一个 R2 归档重新解压，执行 Cloudflare Production Direct Upload。
4. 记录新的 Cloudflare Production Deployment ID，并验证 Cloudflare 生产域名。
5. 两端都返回 `R.releaseId` 和 `R.contentHash` 后，在 D1 原子标记 `R` 为 Active、`P` 为 Superseded。

任一步骤在两端确认前失败，流水线必须进入 `compensating`：

- 国内 `current` 切回 `P`；
- 若 Cloudflare 已产生 `R` 的 Production Deployment，则回滚到 `P` 对应的成功 Production Deployment；
- 对两个生产域名执行回滚 Smoke Test；
- 成功后将 `R` 标记为 `rolled_back`。

补偿本身失败时标记 `terminal_failed` 并发出最高级别告警，不得继续发布其他 Release，直到人工恢复两个目标到同一个发布身份。

## 12. 回滚

回滚单位是完整 Release，而不是单个文件。

### 12.1 国内服务器

将 `current` 原子切换到目标历史 Release，并执行回滚后 Smoke Test。

### 12.2 Cloudflare

将 Production 回滚到与国内目标相同 `releaseId` 和 `contentHash` 的成功部署。

Cloudflare 只允许把成功的历史 Production Deployment 作为回滚目标，Preview Deployment 不能用于回滚。D1 发布账本保存 Release 与 Production Deployment ID 的配对关系。

### 12.3 约束

- 两边必须回滚到同一 Release。
- 不允许只手工修改一台服务器上的单个文件。
- 回滚不修改 Git 内容；后续需要通过正常提交修复根因。
- 回滚完成后更新发布记录。
- 常规回滚只选择两端都保留的最近 5 个配对成功 Release。

## 13. 动态能力边界

当前静态网站容易保持双区域一致。引入以下能力时需要单独设计共享后端和区域可用性：

- 登录与用户数据；
- 点赞、浏览量；
- 评论；
- Newsletter；
- 在线搜索服务；
- 表单；
- 服务端渲染或 API Route。

Giscus、海外分析脚本、外部字体和 Cloudflare 专属服务可能在国内产生不同体验。启用前必须验证两个区域；未明确批准时不增加自动降级实现。

## 14. 分析

Cloudflare Web Analytics 不能天然覆盖直接访问国内服务器的全部请求。需要统一统计时，应选择两个域名都可访问的分析方案，并保证：

- 不阻塞页面；
- 国内和海外可用；
- 两个域名归属同一站点或可统一分析；
- 满足适用的隐私与合规要求。

## 15. 国内合规

使用中国大陆服务器公开提供网站服务前，需要与接入服务商确认并完成适用流程，包括：

- ICP 备案；
- 备案域名与服务器接入信息；
- 网站首页展示备案编号和查询链接；
- 公安联网备案等适用要求；
- 域名实名、主体和接入商信息一致性。

如果多个域名可能访问国内服务器，应向接入服务商确认全部域名的备案范围。具体办理要求以服务器接入商、备案省份和主管部门的当前规则为准。

当前国内域名 `potatodev.me` 已备案，备案编号为 `蒙ICP备2026007420号`。同一构建制品的公共页脚在两个生产域名均显示该编号，并链接到 `https://beian.miit.gov.cn/`。公安联网备案编号仅在适用流程完成并取得真实编号后加入，不使用占位内容。

## 16. CI/CD 阶段

正式流水线：

1. `sync-content`
2. `validate-content`
3. `typecheck`
4. `test`
5. `build-once`
6. `package-artifact`
7. `archive-release-to-r2`
8. `deploy-domestic-staging`
9. `deploy-cloudflare-preview`
10. `verify-both-previews`
11. `activate-domestic-production`
12. `upload-cloudflare-production`
13. `verify-production`
14. `record-active-release`

生产步骤 11–14 失败时执行第 11 节的配对补偿。补偿完成或人工解除 `terminal_failed` 前不得开始下一次生产发布。

## 17. 发布验收标准

- 一个 Commit 对应一个构建制品。
- 两个生产域名返回相同 `releaseId` 和 `contentHash`。
- 两个部署任务的记录指向同一个 R2 object key 和 `archiveHash`。
- 两个域名的页面内容与静态资源一致。
- 主域名、canonical、Sitemap 和 RSS 配置正确。
- 国内访问不依赖 Notion 临时地址或非必要跨境静态资源。
- 两端 HTTPS、缓存和安全响应头有效。
- 任意保留 Release 可以在两个目标上配对回滚。

## 18. 官方参考

- [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Cloudflare Pages CI Direct Upload](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/)
- [Cloudflare Pages Custom Domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)
- [Cloudflare Pages Rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/)
- [Cloudflare Pages Limits](https://developers.cloudflare.com/pages/platform/limits/)
- [Google URL Canonicalization](https://developers.google.com/search/docs/crawling-indexing/canonicalization)
- [非经营性互联网信息服务备案管理办法](https://www.miit.gov.cn/gyhxxhb/jgsj/cyzcyfgs/bmgz/xxtxl/art/2024/art_84a0cfa0ebd049bbbe751dca9a008e56.html)
