# ADR-0003：单次构建、不可变归档、双区域配对发布

- Status: Accepted
- Date: 2026-07-29

## Context

国内服务器和 Cloudflare Pages 需要展示完全相同的网站。两个平台不能原子切换，也不能以同一种方式报告整个部署目录的 SHA-256。Cloudflare Preview 也不能原地提升为 Production。

## Decision

- 每个 Git Commit 只执行一次 Astro Production Build。
- 对部署文件生成规范文件清单和 `contentHash`，再打包并生成 `archiveHash`。
- 归档以 `releaseId` 保存到私有 R2，不允许覆盖。
- 国内 Staging 与 Cloudflare Preview 消费同一个归档。
- Preview 验证后，先激活国内 Release，再从同一归档解压并 Direct Upload 到 Cloudflare Production。
- 两个域名通过 `releaseId`、`contentHash` 和代表性远端资源 Hash 验证。
- 生产部分失败时把两个平台补偿回滚到上一个配对成功 Release。

## Consequences

发布证据符合两个平台的真实能力，不再要求 Cloudflare 报告不存在的归档 SHA。Production 存在短暂切换时间差，但账本和补偿保证最终配对或明确进入终止故障。

## References

- [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Cloudflare Pages Rollbacks](https://developers.cloudflare.com/pages/configuration/rollbacks/)
