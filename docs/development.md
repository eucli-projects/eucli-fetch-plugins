# 插件开发与发布指南

> 归属：[文档总索引](README.md)

## 1. 新增声明式插件

在 `plugins/<id>/` 下创建 `manifest.json`、`spec.json` 与四节标准 `guide.md`：

- `manifest.json` 必须声明 `protocolVersion: 1`、`capabilities`（`fetch` / `batch`）、`modes`、`limits.maxBatchUrls`、`options[]` 与 `guide: "guide.md"`。
- `spec.json` 中的全部模板变量与 `$option:<k>` / `{config.<k>}` 必须与 `manifest.options` 双向一致（由 `PLUG-01..06` 自动校验）。

## 2. 本地校验、打包与刷新索引

```bash
go run ./cmd/plugin-pack validate --root .
go run ./cmd/plugin-pack build-index --root . --out dist/plugins --index registry/index.json
```

## 3. 云端发布

通过 `.github/workflows/release-plugin.yml` 触发全量或单款插件发布；每款插件发布到本仓库独立的 GitHub Release 标签 `<id>-v<version>`，并自动更新提交 `registry/index.json`。
