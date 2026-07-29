# AIdenBlog 运行与运维规范

## 1. 环境

固定环境为：

| 环境       | 用途                  | 数据隔离                                          |
| ---------- | --------------------- | ------------------------------------------------- |
| Local      | 开发和单元测试        | 本地 Miniflare、fixture Notion 客户端             |
| Test       | Notion 与同步集成测试 | 独立 Notion Data Source、D1、Queue、R2            |
| Preview    | PR 与发布前验证       | Cloudflare Preview、容器化 Nginx 或国内预发布目录 |
| Production | 两个公开域名          | 独立生产资源和受保护 Secret                       |

Local、Test、Preview 不得读取或写入 Production D1、R2、Queue、Notion Data Source 和发布目录。

## 2. Production 环境清单

### 2.1 域名与 Cloudflare

| 项目                                    | 固定值                         | 状态                                  |
| --------------------------------------- | ------------------------------ | ------------------------------------- |
| canonical / Cloudflare Pages Production | `https://codespud.net`         | 已决定                                |
| 腾讯云 Production                       | `https://potatodev.me`         | 已决定                                |
| 腾讯云 Staging                          | `https://staging.potatodev.me` | 需要配置 DNS、TLS、Basic Auth         |
| R2 Media Origin                         | `https://media.codespud.net`   | 需要绑定 `MEDIA_PUBLIC` Custom Domain |
| Cloudflare Pages Project                | `aidenblog`                    | 需要在 Cloudflare 创建或确认          |

### 2.2 腾讯云服务器

| 项目     | 当前值                         | 状态                           |
| -------- | ------------------------------ | ------------------------------ |
| 提供商   | 腾讯云                         | 已确认                         |
| 操作系统 | Ubuntu Server 24.04 LTS 64-bit | 已确认                         |
| 规格     | 4 vCPU、4 GiB RAM              | 已确认                         |
| CPU 架构 | `x86_64`                       | 已确认                         |
| Nginx    | `nginx/1.24.0 (Ubuntu)`        | 已确认；实现部署前审计现有配置 |
| ICP 备案 | `蒙ICP备2026007420号`          | 已确认；页脚链接工信部备案系统 |

服务器公网 IP、SSH 账号、Host Key、证书账户和备案主体信息属于受限运维清单，不提交到公开仓库。

## 3. 国内服务器基线

正式支持基线：

- Ubuntu Server 24.04 LTS；
- x86_64 或 arm64；
- Nginx stable；
- OpenSSH；
- systemd；
- 独立数据盘或具备快照能力的系统盘；
- 时钟同步；
- 仅开放 22、80、443 中实际需要的端口；
- 自动安全更新或等价受控补丁流程。

现有服务器若不是该基线，开始生产部署实现前必须记录实际 OS、版本、架构、服务商和差异，并明确验证 Nginx、TLS、原子软链接、文件权限和备份能力。不得把未确认的服务器假设写入部署脚本。

服务器公开清单记录在受限的运维配置中，不把 IP、SSH 用户私钥或 Basic Auth 密码提交到仓库。

## 4. 目录与权限

```text
/var/www/aidenblog/
├── incoming/                  # 上传中归档，验证后移走
├── releases/<releaseId>/     # 只读解压目录
├── current -> releases/...   # 生产原子软链接
└── shared/
    └── deploy-ledger/         # 本机发布结果和校验输出
```

- `aidenblog-deploy` 拥有 `incoming/` 和候选 Release 上传目录；已激活 Release、Nginx map 与激活记录由 root-owned 激活助手保护。
- Release 验证后移除写权限。
- Nginx 用户只读 `current`。
- `incoming` 中断文件按独立清理任务处理，不作为可激活 Release。
- 任何脚本在操作软链接前必须解析并确认目标位于 `/var/www/aidenblog/releases/`。
- Production 切换只允许调用 `/usr/local/sbin/aidenblog-activate <releaseId>`；部署用户没有其他 sudo 命令。

## 5. Nginx 虚拟主机

### 5.1 Production

- Root 指向 `/var/www/aidenblog/current`；
- HTTPS 和 HTTP/2 或 HTTP/3；
- HTTP 重定向 HTTPS；
- HTML 使用短缓存或协商缓存；
- 带内容 Hash 的静态资源使用长期 immutable 缓存；
- 安全响应头与压缩；
- 自定义 404；
- Slug aliases 生成永久重定向；
- 目录式 HTML 路由强制尾斜杠，与 Cloudflare Pages 行为保持一致；
- 不代理 Node.js 网站进程。

### 5.2 Staging

- 独立 HTTPS Host；
- Root 由发布 Job 指向候选 Release，不修改 Production `current`；
- Basic Auth；
- `X-Robots-Tag: noindex, nofollow`；
- 不进入公开 Sitemap 或 DNS 推广；
- 使用与 Production 相同的 Nginx 静态规则。

`dist/_redirects` 是两个平台的重定向单一来源。激活助手把受支持规则转换成 Nginx map，执行 `nginx -t` 后与 Release 一起激活；转换、配置验证或 reload 失败必须恢复上一 Release 和上一 map。

## 6. 域名与证书就绪门槛

生产部署实现前必须在环境清单中完成：

```text
PRIMARY_SITE_URL=https://codespud.net
DOMESTIC_SITE_URL=https://potatodev.me
CLOUDFLARE_SITE_URL=https://codespud.net
DOMESTIC_STAGING_URL=https://staging.potatodev.me
MEDIA_ORIGIN=https://media.codespud.net
CLOUDFLARE_PAGES_PROJECT=aidenblog
ICP_RECORD_NUMBER=蒙ICP备2026007420号
ICP_RECORD_URL=https://beian.miit.gov.cn/
```

验收要求：

- `PRIMARY_SITE_URL` 是两个生产 URL 之一；
- 四个站点/媒体 URL 均使用 HTTPS；
- 国内域名解析到国内服务器且证书自动续期；
- Cloudflare 域名在 Pages 项目中完成 Custom Domain 绑定；
- `MEDIA_ORIGIN` 是 `MEDIA_PUBLIC` R2 Bucket 的 Custom Domain；
- 国内公开站点满足适用备案要求；
- 证书到期监控至少提前 30 天告警。

缺少任一值时只允许 Local、Test 和不公开 Preview，不执行 Production。

## 7. 发布 Runbook

正式发布遵循[双区域部署](deployment.md)的状态机：

1. 确认同步完成且没有 `conflict`、`failed` 或活动租约。
2. 安装 frozen lockfile，执行 check、test 和唯一一次 build。
3. 生成文件清单、`contentHash`、release 文件和 `archiveHash`。
4. 把不可变归档写入 `RELEASE_PRIVATE`。
5. 部署并验证国内 Staging。
6. 部署并验证 Cloudflare Preview。
7. 记录当前 Active Release `P`。
8. 激活国内候选 `R`。
9. Direct Upload `R` 到 Cloudflare Production。
10. 验证两个生产域名后原子更新 D1 发布账本。

任何步骤不得手工跳过。生产部分失败执行配对补偿，不继续推进新版本。

## 8. 回滚 Runbook

1. 从 D1 选择两端都保留的配对成功 Release。
2. 校验目标 R2 归档 `archiveHash`。
3. 校验国内 Release 目录文件清单。
4. 锁定 Production 发布并发组。
5. 国内 `current` 切换到目标 Release。
6. Cloudflare 回滚到账本记录的成功 Production Deployment。
7. 对两个域名执行完整生产 Smoke Test。
8. 更新 D1 和本机部署账本。

Preview Deployment 不能作为 Cloudflare 回滚目标。回滚不修改 Git；根因修复仍通过新 PR 和新 Release。

## 9. 同步故障 Runbook

| 状态               | 操作                                                      |
| ------------------ | --------------------------------------------------------- |
| `retryable_failed` | 检查外部服务和租约；由 Queue 按策略重新排队               |
| `conflict`         | 处理冲突 PR，选择 adopt-notion、adopt-git 或 manual-merge |
| `terminal_failed`  | 修复权限、Schema 或不支持内容后，以新 operation 重试      |
| 租约过期           | 新 operation 接管并重新读取两端，禁止从旧检查点盲写       |
| DLQ 有消息         | 告警、检查 operation、人工确认后重新投递或关闭            |

不得通过直接修改 D1 Hash、时间戳或 Sync Status 伪造同步成功。

## 10. 监控与告警

至少监控：

- 两个生产域名首页和代表性文章可用性；
- `.well-known/aidenblog-release.json` 的发布身份一致性；
- canonical、Sitemap、RSS 和 robots.txt；
- Nginx 5xx、磁盘、inode、证书和系统时间；
- Cloudflare Worker 异常率和 CPU 时间；
- Queue backlog、重试和 DLQ；
- D1 错误和租约长期占用；
- Notion 429、权限错误和 Webhook 验签失败；
- 发布或补偿停留在非终态；
- R2 归档与基线对象写入失败。

严重级别：

- P1：两个生产域名发布身份不同、补偿失败、数据可能被覆盖；
- P2：一个生产域名不可用、同步持续失败、DLQ 堆积；
- P3：单篇内容失败、证书或容量提前预警。

## 11. 备份与保留

- GitHub 仓库是源码和文章历史的主备份，定期镜像到独立私有 Git Remote。
- D1 使用 Time Travel，并定期导出加密快照到受限存储。
- `SYNC_PRIVATE`、`RELEASE_PRIVATE` 对象不可覆盖；删除由独立维护流程执行。
- 冲突快照至少保留到冲突解决后 180 天。
- Active 和最近 4 个配对成功 Release 的归档不得删除。
- 国内服务器保留相同的 5 个配对 Release。
- 媒体对象以内容 Hash 寻址；只有仓库、Notion、基线和保留 Release 都无引用时才能进入垃圾回收。

每季度执行一次从 Git、D1 导出和 R2 归档恢复到隔离环境的演练。

## 12. 容量与维护

- 发布前检查 Cloudflare Pages 文件数和 25 MiB 单文件限制。
- 国内服务器磁盘低于 20% 可用空间时停止接收新 Release 并告警。
- Queue、D1 和 R2 用量每月审查。
- Nginx 访问日志设置轮换和保留期，不永久保存完整 IP。
- 依赖与系统安全更新按月评审，紧急漏洞立即处理。

## 13. 评论与访问统计

评论和浏览器端访问统计不属于当前静态核心系统，当前不加载 Giscus、Cloudflare Web Analytics、Umami 或其他第三方脚本。这是明确的产品边界，不实现自动降级。

如需启用：

- 必须先确定两个域名都使用的同一服务；
- 必须在中国大陆和海外实测；
- 必须完成隐私、数据保留、备份和故障边界设计；
- 必须新增 ADR、威胁模型和两个区域的端到端测试；
- 不得因为某一区域不可用而静默切换到不同评论或统计实现。

## 14. 上线前检查

- `codespud.net` canonical 与 `potatodev.me` 国内镜像配置已验证；
- 腾讯云 `x86_64` 架构、Nginx `1.24.0` 和受限服务器清单已完成；
- ICP 备案编号已展示并链接至工信部备案查询；
- ICP 等适用流程已完成；
- Production Secret 和权限已复核；
- Notion Production Data Source Schema 通过校验；
- 同步三路径和冲突解决通过；
- 配对发布与补偿演练通过；
- 备份恢复演练通过；
- 两个生产域名完整 Smoke Test 通过。
