# AIdenBlog 安全模型

## 1. 信任边界

系统包含以下独立信任域：

- 作者本地环境；
- GitHub 仓库与 Actions；
- Cloudflare Worker、Queue、D1、R2 和 Pages；
- Notion Workspace；
- 国内服务器；
- 公网读者和外部媒体地址。

任何跨边界请求都必须认证、校验输入并记录 operation ID。内部 URL 或“只有我知道的地址”不构成认证。

## 2. 身份与权限

### 2.1 GitHub App

同步 Bot 使用仓库专用 GitHub App，不使用个人 PAT。Repository permissions 固定为：

| 权限          | 级别           | 用途                           |
| ------------- | -------------- | ------------------------------ |
| Metadata      | Read           | GitHub App 基础权限            |
| Contents      | Read and write | Bot branch、同步提交、身份回填 |
| Pull requests | Read and write | 创建和更新同步或冲突 PR        |
| Actions       | Read and write | 触发允许的同步 workflow        |
| Checks        | Read           | 判断 PR 是否达到合并条件       |

App 只安装到 AIdenBlog 仓库。私钥保存在 Cloudflare Worker Secret；每次操作生成短期 Installation Token，不把私钥或 Token传给 GitHub Actions。

### 2.2 GitHub Actions

- Workflow 默认 `permissions: contents: read`。
- 需要访问 Worker 协调 API 的 Job 单独授予 `id-token: write`。
- OIDC audience 固定为 `aidenblog-control-plane`。
- Worker 必须校验 `iss`、`aud`、`exp`、`nbf`、`repository`、`repository_owner`、`workflow_ref`、`ref` 和 `sha`。
- 只有 allowlist 中 workflow 和受保护 `main` 分支能够执行生产状态变更。
- Production 使用 GitHub Environment protection；环境 Secret 只在满足受保护分支和环境规则的对应 Job 中可用。
- 第三方 Action 固定到完整 Commit SHA，不使用浮动 tag。

### 2.3 Notion Integration

- 使用内部 Integration，仅共享目标 Notes Data Source 和独立测试 Data Source。
- 只授予读取内容、插入内容、更新内容和所需属性权限。
- 不共享 Workspace 根页面或无关数据库。
- Production 与测试使用不同 Token 和 Data Source ID。

### 2.4 国内服务器

- 使用专用 `aidenblog-deploy` 用户，禁止密码登录和 root SSH。
- 用户只拥有 `/var/www/aidenblog/` 和部署辅助命令所需权限。
- CI 使用独立 Ed25519 Deploy Key。
- `known_hosts` 固定保存已审核 Host Key；禁止 `StrictHostKeyChecking=no`。
- SSH 私钥只存在 GitHub Production Environment Secret，定期轮换。
- Nginx、系统包和证书更新由受控运维流程执行。部署用户没有通用 sudo；唯一例外是通过 sudoers 精确授权 root-owned `/usr/local/sbin/aidenblog-activate`，参数只允许已验证的 `releaseId`。

激活助手必须：

- 拒绝包含路径分隔符、相对路径或不存在 Release 的参数；
- 重新校验归档身份和 `_redirects`；
- 把受支持规则转换为 root-owned Nginx map；
- 切换 `current` 后执行 `nginx -t` 和 reload；
- 任一步骤失败时恢复上一 Release、上一 map 并再次验证；
- 不接受任意命令、任意文件路径或环境变量注入。

## 3. Secret 清单

### 3.1 Cloudflare Secret

- `NOTION_WEBHOOK_VERIFICATION_TOKEN`
- `GITHUB_APP_ID`
- `GITHUB_APP_INSTALLATION_ID`
- `GITHUB_APP_PRIVATE_KEY`
- Worker 内部签名和轮换所需 Key

### 3.2 GitHub Environment Secret

- `NOTION_API_TOKEN`
- `CLOUDFLARE_API_TOKEN`
- `DOMESTIC_SSH_PRIVATE_KEY`
- `DOMESTIC_SSH_HOST_KEY`
- `DOMESTIC_STAGING_BASIC_AUTH`

Cloudflare API Token 只授予目标 Account 中 Pages 项目部署所需权限，不使用 Global API Key。

Secret 不得：

- 出现在 `.env.example` 的值、日志、Artifact、R2 对象或 D1 行中；
- 通过命令行参数打印；
- 传入 Astro 客户端代码；
- 在 PR 或 Preview Workflow 中向不受信任代码开放。

## 4. Webhook 安全

- 使用未经解析的原始请求体和 Notion verification token 计算 HMAC-SHA256。
- 以恒定时间比较 `X-Notion-Signature`。
- 验签失败或 Content-Type 不符时返回 4xx，不投递 Queue。事件时间只用于诊断和防抖，不替代签名与 event ID 去重。
- `event.id` 在 D1 中具有唯一约束。
- 只接受目标 Data Source 中的 page ID；任务执行时再次验证父级关系。
- 请求体设置严格大小上限，不在 Webhook 请求中抓取页面或媒体。

## 5. Worker 协调 API

- 所有内部端点拒绝匿名请求。
- GitHub Actions 使用 OIDC；本地管理操作使用独立短期管理凭据。
- 每个写请求包含 operation ID、期望 D1 version 和幂等键。
- D1 条件更新未命中时返回冲突，不自动重试覆盖。
- R2 上传只允许预期 object key、Content-Length、Content-Type 和 SHA-256，并使用 `If-None-Match: *` 等价条件防止覆盖。
- 下载授权只允许当前 operation 需要的单个私有对象。

## 6. 媒体与 SSRF

下载 Notion 或外部媒体时必须：

- 只允许 HTTPS；
- 解析并拒绝 loopback、link-local、private、multicast 和保留地址；
- 每次重定向重新执行协议、主机和地址校验；
- 限制重定向次数、连接超时、总超时和最大字节数；
- 流式计算 SHA-256，不先把未知大小内容全部读入内存；
- 对比声明 MIME、文件扩展名和文件 magic bytes；
- 图片解码和优化在受限进程中执行；
- 文件名经过规范化，不允许路径穿越、控制字符或双扩展伪装。

失败时不保留半成品，也不修改正文。

## 7. 内容与供应链

- MDX import、export、任意表达式和未登记组件默认拒绝。
- Markdown 中的原始 HTML 使用 allowlist sanitizer。
- 外部链接添加适当的 `rel` 属性。
- RSS、Sitemap、JSON-LD 和 Open Graph 值统一转义。
- `pnpm-lock.yaml` 必须提交，CI 使用 `--frozen-lockfile`。
- 依赖安装不执行未经审核的额外下载脚本；新增带 install script 的依赖必须评审。
- 定期运行依赖审计、Secret 扫描和 CodeQL。

## 8. 分支与发布保护

- `main` 禁止 force push 和直接删除。
- 所有人工代码变更通过 PR，要求校验通过。
- 同步 Bot 只写 Bot branch；合并仍经过内容校验和冲突检查。
- 生产发布只接受 `main` 上已验证 Commit。
- 同一个 `releaseId`、R2 release object key 和 D1 release row 不允许覆盖。
- Production 并发组最多运行一个，后到任务排队，不取消正在激活的发布。

## 9. 日志与审计

日志允许记录 ID、Hash、路径、状态、耗时和错误码，但不得记录：

- 完整文章草稿；
- Notion 临时签名 URL；
- Authorization、Cookie、OIDC JWT；
- Secret、私钥或 Basic Auth；
- 未经脱敏的 Webhook 请求体。

安全事件、权限变更、Secret 轮换和生产人工操作必须写入审计记录。

## 10. 轮换与撤销

- GitHub App、Notion Token、Cloudflare Token 和 SSH Key 至少每 180 天复核。
- 怀疑泄露时立即撤销旧凭据，再创建替代凭据，不等待固定周期。
- 轮换必须在测试环境验证后进入 Production。
- 删除协作者或设备后同时撤销对应 GitHub、Cloudflare、Notion 和服务器访问。

## 11. 官方参考

- [GitHub Actions OIDC](https://docs.github.com/en/actions/concepts/security/openid-connect)
- [GitHub Actions Workflow 权限](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)
- [Notion Webhook 验证](https://developers.notion.com/reference/webhooks)
- [Cloudflare API Token](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
- [Cloudflare D1 数据安全](https://developers.cloudflare.com/d1/reference/data-security/)
