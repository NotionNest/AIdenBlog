---
title: Turboreop 快速指南1
slug: turborepo-quick-guide-1
description: 从 workspace 结构、任务配置、缓存到包依赖关系，快速理解 Turborepo 与 pnpm monorepo。
publishedAt: 2025-10-17T06:29:32.044Z
createdAt: 2025-10-17T06:29:32.044Z
updatedAt: 2025-11-07T09:48:23.939Z
tags:
  - 前端架构
status: published
language: zh-CN
notionId: 28f65749-83de-80a6-a53b-d5be6b4a2590
syncMode: notion
aliases: []
---

# 你好

## 你好

### 你好

## 环境准备

1. **Node.js** ≥ 18；
2. **pnpm** ≥ 8；
3. Turborepo。

Turborepo 无需单独安装，会随着 pnpm workspace 一起工作。也可以安装全局命令方便调试：

```bash
pnpm add turbo -g
```

## 初始化项目和结构

创建目录：

```bash
mkdir monorepo && cd monorepo
pnpm init -y
```

创建基础目录结构：

```text
monorepo/
├─ apps/
│  ├─ web/         # 前端主项目
│  └─ admin/       # 管理后台
├─ packages/
│  ├─ ui/          # 通用组件库
│  └─ utils/       # 公共工具库
└─ turbo.json      # Turborepo 配置文件
```

## 创建 pnpm-workspace.yaml

让 pnpm 识别 monorepo 结构：

```yaml
packages:
  - "packages/*"
  - "apps/*"
```

## 创建 turbo.json

```json
{
  "$schema": "https://turbo.build/schema.json",
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    },
    "dev": {
      "cache": false
    },
    "lint": {},
    "test": {}
  }
}
```

## 创建子项目

1. 进入 `apps/web`，执行 `pnpm create vite`；
2. 进入 `apps/admin`，执行 `pnpm create vite`；
3. 进入 `packages/ui` 和 `packages/utils`，执行 `pnpm init -y`。

## 配置依赖关系

假设 `web` 和 `admin` 都要使用 `ui` 与 `utils`，编辑 `apps/web/package.json`：

```json
{
  "name": "web",
  "version": "0.0.1",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "ui": "workspace:*",
    "utils": "workspace:*"
  }
}
```

同样修改 `admin`。也可以使用：

```bash
pnpm add "@workspace/config-typescript@workspace:*" --filter blog -D
```

## 顶层脚本控制

```json
{
  "name": "monorepo",
  "private": true,
  "scripts": {
    "dev": "turbo run dev --parallel",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "test": "turbo run test"
  },
  "devDependencies": {
    "turbo": "^2.2.3"
  }
}
```

---

## 详解 turbo.json

### 1. turbo.json 是什么

`turbo.json` 是 Turborepo 的核心配置文件，用来声明任务流水线：各子项目的任务之间的依赖关系、哪些任务可以缓存、缓存输出是什么，以及哪些任务不应该缓存。Turborepo 根据这些信息完成增量构建、并行调度与缓存复用。

### 2. 顶层结构

```json
{
  "$schema": "https://turbo.build/schema.json",
  "pipeline": {
    "<taskName>": {
      "dependsOn": [],
      "outputs": [],
      "cache": true,
      "inputs": []
    }
  }
}
```

- `$schema`：为编辑器提供补全与校验；
- `pipeline`：定义任务名和任务策略；
- `dependsOn`：声明任务执行前依赖哪些任务；
- `outputs`：声明任务生成的文件或目录，供 Turbo 缓存；
- `cache`：是否允许缓存；
- `inputs`：自定义参与任务哈希的输入。

### 3. dependsOn 的细节

```json
{
  "build": { "dependsOn": ["^build"] },
  "test": { "dependsOn": ["build"] }
}
```

- `^build` 表示当前包依赖的包的 build 任务。例如 `apps/web` 依赖 `packages/ui`，执行 web build 前会先执行 ui build。
- 不带前缀的 `build` 指同一个包内的任务。
- 可以组合多个依赖，例如 `["^build", "lint"]`。

> 对 build 类任务使用 `^build`，保证上游包先完成构建。dev 通常关闭缓存，也不列 dependsOn。

### 4. outputs 最佳实践

`outputs` 必须准确指向构建产物：

- Vite 或普通库：`dist/**`；
- Next.js：`.next/**`；
- TypeScript：`lib/**`、`types/**`。

不要把 `node_modules/**`、源码目录或不稳定文件列为 outputs。若产物位置不确定，先运行一次构建并检查真实产物。

### 5. inputs 与哈希范围

复杂仓库可以显式把源码、配置和环境文件加入任务哈希：

```json
{
  "build": {
    "inputs": ["src/**", "package.json", "tsconfig.json", ".env.production"]
  }
}
```

也可以使用排除规则，例如 `!**/*.spec.ts`。

### 6. cache 与 dev

- `cache: false`：适合 dev、watch、serve 等长期运行或与本地环境强耦合的任务；
- `cache: true`：默认值，允许本地与远程复用构建结果。

### 7. 远程缓存

远程缓存允许团队成员与 CI 复用构建产物。认证与主机设置通过 CLI 或 `TURBO_TOKEN`、`TURBO_TEAM`、`TURBO_URL` 等环境变量提供，不写入 `turbo.json`。

### 8. 完整任务配置示例

```json
{
  "$schema": "https://turbo.build/schema.json",
  "pipeline": {
    "dev": {
      "cache": false
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", "build/**", "packages/*/dist/**"],
      "inputs": ["src/**", "package.json", "tsconfig.json"]
    },
    "typecheck": {
      "dependsOn": ["^typecheck"],
      "outputs": []
    },
    "lint": {
      "outputs": []
    },
    "test": {
      "dependsOn": ["^build"],
      "outputs": ["coverage/**"]
    },
    "clean": {
      "cache": false,
      "outputs": []
    }
  }
}
```

### 9. 常见问题

1. outputs 不准确会导致缓存失效或错误复用；
2. 不要把 node_modules 当成 outputs；
3. 过宽的 inputs 会降低缓存命中率；
4. dev 不应进入缓存；
5. 在 package.json 中用 `workspace:*` 建立真实依赖，Turbo 才能解析依赖图。

---

## pnpm workspace 依赖关系

### 一、使用 workspace 引用

在 `package.json` 中写 `"workspace:*"` 或 `"workspace:^1.0.0"`，pnpm 会链接本地包，不需要发布或手动执行 npm link。

#### 手动声明

```json
{
  "dependencies": {
    "utils": "workspace:*"
  }
}
```

执行 `pnpm install` 后，pnpm 会解析本地 `packages/utils` 并创建软链接。

#### 通过命令添加

```bash
pnpm add utils --filter web
pnpm add "@workspace/config-typescript@workspace:*" --filter blog -D
```

这会修改目标包的 `package.json` 并建立 workspace 软链接，是团队开发中的标准方式。

### 二、workspace 协议的版本约束

```bash
pnpm add ui@workspace:^1.2.0 --filter web
```

它保留本地链接，同时记录版本约束，方便未来发布。

### 三、Turborepo 任务依赖

```json
{
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**"]
    }
  }
}
```

`^build` 管理构建顺序，不等于包依赖，也不会在 node_modules 建立链接。真实包依赖仍要在 `package.json` 中声明。

### 四、临时 link

```bash
cd packages/utils
pnpm link --global
cd ../../apps/web
pnpm link utils
```

这种方式容易产生全局污染，而且依赖关系不会写入 `package.json`，不推荐团队使用。

---

## pnpm add 与 filter 的机制和用法

### 一、基本语法

```bash
pnpm add <依赖包名> [版本号] --filter <目标包>
```

例如让 `apps/web` 依赖 `packages/utils`：

```bash
pnpm add utils --filter web
```

pnpm 会：

1. 修改 `apps/web/package.json`；
2. 在 `apps/web/node_modules` 创建指向本地包的软链接；
3. 维护 workspace 依赖关系。

### 二、它如何工作

pnpm 会解析 `pnpm-workspace.yaml` 中的 workspace 图谱，寻找同名本地包，更新目标包的依赖并创建软链接。之后代码会直接引用本地包，而不是从 npm 下载同名包。

### 三、filter 的作用

| 语法                  | 含义                   |
| --------------------- | ---------------------- |
| `--filter web`        | 只在 web 执行          |
| `--filter ./apps/web` | 使用路径定位 web       |
| `--filter 'web...'`   | web 及其所有依赖       |
| `--filter '...web'`   | 所有依赖 web 的包      |
| `--filter '[ui]'`     | 匹配名称中包含 ui 的包 |
| `--filter '!admin'`   | 排除 admin             |

例如：

```bash
pnpm build --filter "web..."
```

代表构建 web 及其依赖的所有包。

### 四、指定版本与依赖类型

```bash
pnpm add lodash --filter web
pnpm add vite --filter web --save-dev
pnpm add vue-router@4 --filter admin
pnpm add ui@workspace:^1.0.0 --filter web
```

本地包可以使用 workspace 协议并保留版本约束。

### 五、批量添加

```bash
pnpm add utils --filter "apps/*"
```

这会给 `apps/` 下所有匹配项目添加 `utils`。

### 六、查看依赖关系

```bash
pnpm list --depth -1 --filter web
```

命令会在 workspace 上下文中展示本地包与外部依赖。

### 七、配合 Turborepo

当 pnpm 建立真实包依赖后，Turborepo 可以解析依赖图，并通过 `dependsOn: ["^build"]` 保证先构建上游依赖。

### 八、小结

| 作用                  | 说明                          |
| --------------------- | ----------------------------- |
| 精确控制依赖范围      | 指定哪个子项目增加依赖        |
| 自动识别 workspace 包 | 创建软链接，不需要手动改 link |
| 可与版本约束共存      | 支持 `workspace:^x.y.z`       |
| 可批量操作            | 作用于多个匹配包              |
| 驱动 Turborepo 依赖图 | 构建顺序自动解析              |

一句话总结：

> `pnpm add <pkg> --filter <target>` 让 monorepo 的依赖声明精准、可追踪。
