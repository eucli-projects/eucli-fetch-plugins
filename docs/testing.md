# 测试与验证说明

> 归属：[文档总索引](README.md)

本仓库基于 `eucli-repo-base` 与 `eucli-test-base` 活模板底座构建：

- 快速本地验收：`go -C .dev-tools run ./cmd/run-actions --root .. verify-fast`
- 全量离线验收：`go -C .dev-tools run ./cmd/run-actions --root .. verify-all-local`
- 所有插件在每次测试中均经历结构校验、双轮确定性打包逐字节 SHA-256 一致性校验、`cmd/plugin-pack emit-specs` 声明式规格校验，以及 `tools/release/driver.test.mjs` 的单插件/批量发布策略单测与 Layer-1 `release-workflows` 集成验证（设置 `RELEASE_WORKFLOWS_CORE_DIR` 可指定本地或 CI 检出的核心目录）。
