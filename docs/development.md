# 插件开发与发布指南

> 归属：[文档总索引](README.md)

## 1. 新增声明式插件

在 `plugins/<id>/` 下创建 `manifest.json`、`spec.json` 与四节标准 `guide.md`：

- `manifest.json` 必须声明 `protocolVersion: 1`、严格 `x.y.z` SemVer `version`、`capabilities`（`fetch` / `batch`）、`modes`、`limits.maxBatchUrls`、`options[]` 与 `guide: "guide.md"`。
- `spec.json` 中的全部模板变量与 `$option:<k>` / `{config.<k>}` 必须与 `manifest.options` 双向一致（由 `PLUG-01..06` 自动校验）。

## 2. 本地校验、打包与静态索引生成

```bash
go run ./cmd/plugin-pack validate --root .
go run ./cmd/plugin-pack build-index --root . --out dist/plugins --index registry/index.json
```

`build-index` 仅用于本地开发预览与离线测试，严禁手工绕过云端发布引擎直接强推已发布版本资产。

## 3. 单仓物理两层（逻辑三层）云端发布架构

本仓库作为 `efetch` 官方插件单仓独苗生态，将逻辑 Layer-2 领域适配层直接收敛在仓内工具目录，全部远端发布事务严格交由 Layer-1 通用核心引擎 [eucli-projects/release-workflows](https://github.com/eucli-projects/release-workflows) 执行（零手搓 `gh release`、零裸 `git push`）：

1. **产物打包与声明式规格生成（`cmd/plugin-pack emit-specs`）**：将所选插件确定性打包至外部 `--out` 目录，并向外部 `--specs-dir` 输出逐插件 Layer-1 `aggregate-history` JSON 规格文件（保持 `registry/index.json` `schemaVersion: 1` 完整历史与整型 `size` 100% 兼容，仓库树零污染）。
2. **薄发布驱动（`tools/release/cli.mjs`）**：动态加载 `--core` 指定的 `release-workflows` 核心库，支持单插件与全量批量两种发布策略：
   - **指定 `plugin_id`**：直接委派给 Layer-1 `publishRelease`，未递增版本默认快速失败（除非显式开启 `force=true`，仍严禁版本回退）。
   - **留空 `plugin_id`（全量批量）**：`dry_run=true` 或 `force=true` 时对全部插件执行 Layer-1 事务；`dry_run=false` 且 `force=false` 时先经 Layer-1 预读远端 `registry/index.json`，任一插件版本回退立即在触网上传前快速失败，已发布同版本插件显式记录 `[SKIP]` 跳过，仅对新增或递增版本的插件逐个原子发布并执行远端复核。
3. **手动触发工作流（`.github/workflows/release-plugin.yml`）**：纯手动 `workflow_dispatch`，入参包括 `plugin_id`、`dry_run`（默认 `true`）、`force`（默认 `false`）与 `core_ref`（默认 `main`）。执行前先运行全量 Go/Node 单元测试与 `plugin-pack validate`，再在 `$RUNNER_TEMP` 内打包并调用 Layer-1 引擎完成原子发布、409 冲突重试、失败回滚与远端下载复核。

### 本地同源预演示例

```bash
go run ./cmd/plugin-pack emit-specs \
  --root . \
  --out /tmp/efetch-dist \
  --specs-dir /tmp/efetch-specs

node tools/release/cli.mjs \
  --core /path/to/release-workflows \
  --specs-dir /tmp/efetch-specs \
  --dry-run
```
