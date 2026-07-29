# Aiden.dev 已确认待办

本文件只记录已经确认但尚未进入当前阶段的工作，不作为临时实现或默认兜底。

## 项目作品资料

状态：等待作者提供真实材料。

每个项目需要：

- 项目名称与一句话定位；
- 作者职责与具体贡献；
- 技术栈；
- 可量化结果或可验证产出；
- 公开链接或仓库链接；
- 允许公开使用的截图、封面或演示视频；
- 项目时间范围和展示优先级。

资料不完整时，首页 `02 / WORKS` 保留信息架构位置，但生产页面不渲染虚构项目卡片。

## Notion Legacy Schema migration

状态：同步控制面阶段实施。

- 设计对现有 `Tags` Relation 的可恢复迁移，不直接覆盖原字段；
- 新增内容模型规定的 Slug、Aliases、Description、Published At、Content Updated At、Language、Sync Mode、Git Path 和 Sync Status；
- 为现有 106 篇页面生成迁移审计报告；
- 在测试 Data Source 演练后再对 Production Data Source 执行；
- 完成后由作者显式决定首批三篇文章的 Sync Mode。

## 首批迁移媒体

状态：媒体同步层实施。

- 持久化 “Turboreop 快速指南1” 的 Cover Image；
- 计算 SHA-256 并写入站点静态目录与 `MEDIA_PUBLIC`；
- 更新 Git frontmatter 与 Notion Cover；
- 验证两个部署域名加载同一制品内的静态副本。

## 暂不启用

- 评论；
- 浏览器统计；
- 英文与国际化路由；
- 未经验证的第三方在线状态服务。
