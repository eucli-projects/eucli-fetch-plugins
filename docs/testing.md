# 测试与验证说明

> 归属：[文档总索引](README.md)

本仓库基于 `eucli-repo-base` 与 `eucli-test-base` 活模板底座构建：

- 快速本地验收：`go -C .dev-tools run ./cmd/run-actions --root .. verify-fast`
- 全量离线验收：`go -C .dev-tools run ./cmd/run-actions --root .. verify-all-local`
- 所有插件在每次测试中均经历结构校验、双轮确定性打包逐字节 SHA-256 一致性校验与静态索引完整性校验。
