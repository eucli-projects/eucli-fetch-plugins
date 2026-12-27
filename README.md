# eucli-fetch-plugins

`eucli-fetch`（`efetch`）独立网页抓取供应商插件仓库（单仓自托管模式）：统一存放全部 16 款主流官方网页抓取供应商插件源码、确定性打包工具、静态商店索引（`registry/index.json`）及各插件独立 GitHub Release 成品，彻底与 CLI 本体发版解耦。

## 场景速查

- **校验与测试全部插件与发布驱动**：运行 `go -C .dev-tools run ./cmd/run-actions --root .. verify-fast`（执行静态门禁、全部 16 款插件结构与 `PLUG-01..06` 规则校验、确定性打包测试及 Layer-1 发布驱动单测）。
- **本地全量打包并刷新商店索引**：运行 `go run ./cmd/plugin-pack build-index --root . --out dist/plugins --index registry/index.json`（仅本地研发与测试使用）。
- **云端发布单款或全量插件**：手动触发 `.github/workflows/release-plugin.yml`（采用单仓物理两层 / 逻辑三层架构，默认 `dry_run=true` 预演，支持 `plugin_id` / `force` / `core_ref`），由 `cmd/plugin-pack emit-specs` 生成声明式规格并经 `tools/release/cli.mjs` 统一委派给 Layer-1 核心引擎 [eucli-projects/release-workflows](https://github.com/eucli-projects/release-workflows) 原子上传本仓 GitHub Releases（标签 `<plugin-id>-v<version>`）、乐观锁更新 `registry/index.json` 并执行远端可达性复核。

## 完整总目录

### 一、插件区与开发文档（[文档总索引](docs/README.md)）

| 模块 / 文档 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [供应商插件目录 (`plugins/`)](plugins/README.md) | 16 款官方网页抓取插件清单（AI 主力 / 国内文档 / 云端渲染 / 企业破盾） | 新增、调整或排查任一抓取供应商插件时 |
| [插件开发与发布指南](docs/development.md) | 声明式与可执行插件编写、确定性打包、静态索引维护与独立发版流 | 开发新插件、本地打包或准备发布插件版本时 |
| [测试与验证说明](docs/testing.md) | 本仓分层验证体系与测试底座消费说明 | 排查或扩充仓库级测试验证原子时 |

#### 官方插件实战指南一跳直达（随包分发，同步挂载至 `efetch guide plugin:<id>`）

| 插件指南 | 适用定位 | 插件指南 | 适用定位 |
| --- | --- | --- | --- |
| [AnySearch 指南](plugins/anysearch/guide.md) | 网页正文提取（支持免 Key 试用） | [Parallel 指南](plugins/parallel/guide.md) | 原生批量提取与目标导向精准摘录 |
| [Bright Data 指南](plugins/brightdata/guide.md) | 企业级 Web Unlocker 破盾直出 Markdown | [ScraperAPI 指南](plugins/scraperapi/guide.md) | 高性价比代理轮换与 Markdown 提取 |
| [Cloudflare 指南](plugins/cloudflare/guide.md) | 边缘无头浏览器渲染直出 Markdown | [ScrapingBee 指南](plugins/scrapingbee/guide.md) | 无头渲染与住宅/隐身代理分级提取 |
| [DeepSeek 指南](plugins/deepseek/guide.md) | 官方高性价比抓取接口（失败不计费） | [Serper 指南](plugins/serper/guide.md) | 极速轻量抓取，与 Serper 搜索同密钥 |
| [Exa 指南](plugins/exa/guide.md) | 索引秒读 + livecrawl 批量正文提取 | [Spider 指南](plugins/spider/guide.md) | Rust 高并发智能 HTTP/Chrome 抓取 |
| [Firecrawl 指南](plugins/firecrawl/guide.md) | AI 抓取标杆：SPA 渲染、PDF 与隐身代理 | [Tavily 指南](plugins/tavily/guide.md) | 原生 20 URL 批量提取与相关性切片 |
| [Jina 指南](plugins/jina/guide.md) | 免 Key 即用转 Markdown 与 CSS 裁剪 | [You.com 指南](plugins/you/guide.md) | 复杂 PDF、表格与财报高精解析 |
| [Zhipu 指南](plugins/zhipu/guide.md) | 智谱官方网页阅读，中文生态友好 | [Zyte 指南](plugins/zyte/guide.md) | 企业级反封锁与 AI 自动正文提纯 |

### 二、开发与治理支撑底座（[开发工具总索引](.dev-tools/README.md)）

| 模块 / 工具 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [共享支撑底座 (`common/`)](.dev-tools/common/README.md) | 零依赖公共支撑：自隔离会话、进程树回收、哨兵目录与 CI 路由 | 维护仓库级验证原子时 |
| [跨平台动作执行器 (`run-actions`)](.dev-tools/cmd/run-actions/README.md) | 按 `eucli-run.json` 顺序编排薄封装验证动作 | 维护分层验证入口时 |
| [云端 CI 路由器 (`ci-route`)](.dev-tools/cmd/ci-route/README.md) | 将重检路由云端 CI 并保留 `*-local` 离线兜底 | 排查云端验证路由时 |
| [测试数据生成器 (`eucli-testdata`)](.dev-tools/cmd/eucli-testdata/README.md) | 确定性外部目录测试数据生成器 | 准备隔离测试数据时 |

### 三、独立验证原子

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [静态文档体检 (`verify-doc-check`)](.dev-tools/cmd/verify-doc-check/README.md) | `edm` 严格一跳文档门禁与负向反证 | 死链、野文档与一跳深度 |
| [静态密钥扫描 (`verify-secret-scan`)](.dev-tools/cmd/verify-secret-scan/README.md) | `gitleaks` 三模式脱敏扫描与负向反证 | 工作区、暂存区与提交历史 |
| [静态代码检查 (`verify-static-lint`)](.dev-tools/cmd/verify-static-lint/README.md) | `gofmt`、`go build`、`go vet` 与 `golangci-lint` | 根插件仓与 `.dev-tools` 双模块 |
| [单一事实源基线 (`verify-ssot`)](.dev-tools/cmd/verify-ssot/README.md) | 自动核对根清单与版本一致性基线 | 模板印记与清单格式校验 |
| [多栈 Lint 配置基线 (`verify-lint-baseline`)](.dev-tools/cmd/verify-lint-baseline/README.md) | 扫描并核对仓库多栈 Lint 配置基线 | 多栈配置防漂移 |
| [硬编码超时反模式基线 (`verify-timeout-baseline`)](.dev-tools/cmd/verify-timeout-baseline/README.md) | 全仓扫描非测试源码裸写硬编码超时（`AP-01`） | Go 超时字面量拦截 |
| [测试体系元自检 (`verify-test-system`)](.dev-tools/cmd/verify-test-system/README.md) | 校验测试治理体系全部技术栈无关硬规范 | 隔离、原子、CI、文件行数与文档洁净度 |
| [隔离与进程树自检 (`verify-isolation`)](.dev-tools/cmd/verify-isolation/README.md) | 真实探针黑盒验证五项隔离与进程树不变量 | 并发、锁/端口冲突与零污染 |
| [测试数据端到端验收 (`verify-testdata`)](.dev-tools/cmd/verify-testdata/README.md) | 校验造数确定性指纹与路径守卫 | 全生命周期零污染 |
| [可复现构建验收 (`verify-repro-build`)](.dev-tools/cmd/verify-repro-build/README.md) | 双目录独立缓存验证打包器构建逐字节一致 | 校验 `./cmd/plugin-pack` 确定性编译 |
| [性能基准验收 (`verify-benchmark`)](.dev-tools/cmd/verify-benchmark/README.md) | 中位数/P95 性能门禁原子 | 回归性能校验 |

### 四、按仓定制占位入口

| 占位入口 | 对应场景 | 处理方式 |
| --- | --- | --- |
| [功能正确性 (`verify-functional`)](.dev-tools/cmd/verify-functional/README.md) | 16 款插件清单校验、打包与契约测试 | 已由 `tests/` 与 `cmd/plugin-pack` 覆盖 |
| [数据迁移与恢复 (`verify-data-migration`)](.dev-tools/cmd/verify-data-migration/README.md) | 商店静态索引历史版本保旧与合并更新 | 已由 `cmd/plugin-pack` 覆盖 |
| [扩展安装与破包拦截 (`verify-extension-install`)](.dev-tools/cmd/verify-extension-install/README.md) | 确定性归档与 SHA-256 校验和生成 | 已由 `tests/plugins_test.go` 覆盖 |
| [子进程安全与进程树 (`verify-subprocess-safety`)](.dev-tools/cmd/verify-subprocess-safety/README.md) | 未来可执行插件优雅退出预留验证入口 | 按需扩展 |
| [安全策略判定 (`verify-security-policy`)](.dev-tools/cmd/verify-security-policy/README.md) | 归档路径安全、密钥不落盘与静态密钥扫描 | 已由打包器与 `gitleaks` 覆盖 |
| [云端构建缓存互通 (`verify-build-cache`)](.dev-tools/cmd/verify-build-cache/README.md) | CI 与插件发版工作流 Go 缓存互通 | 对应 `.github/workflows/ci.yml` 与 `release-plugin.yml` |
| [路径与文件名函数化归口 (`verify-path-centralization`)](.dev-tools/cmd/verify-path-centralization/README.md) | 插件目录与归档命名由打包器集中派生 | 集中收敛于 `cmd/plugin-pack` |
