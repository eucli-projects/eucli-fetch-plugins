# Tavily Extract 插件实战指南

## 一、定位与适用场景

- Tavily 官方网页正文提取接口（`POST https://api.tavily.com/extract`），单次原生支持最多 20 条 URL 批量提取。
- 与 Tavily Search 共用同一套 API Key，支持 `basic` 与 `advanced`（复杂表格、动态 JS、嵌入组件）双深度，还可配合 `--objective` 按任务相关性重排切片。

## 二、支持参数与专属选项

- 通用参数：`--format`（`markdown` / `text`）、`--objective`、`--timeout`、多 URL 原生批量。
- 专属选项：
  - `--option tavily.extract_depth=basic|advanced|snapshot`
  - `--option tavily.chunks_per_source=1..5`（配合 `--objective` 生效）
  - `--option tavily.include_images=true|false`
  - `--option tavily.include_favicon=true|false`

## 三、配额、计费与避坑要点

- 计费口径：`basic` 模式每 5 条成功提取消耗 1 credit；`advanced` 模式每 5 条消耗 2 credits；单条失败 URL 进入 `failed_results` 且不计费，宿主会自动降级到下一供应商补齐。
- 避坑提示：`--mode render` 会自动切换 `extract_depth=advanced`；多 Key 轮换与冷却均由宿主自动调度。

## 四、常用调用示例

```bash
efetch fetch -p tavily https://a.example.com https://b.example.com
efetch fetch -p tavily --option tavily.extract_depth=advanced --objective "提取接口定价表" https://example.com/pricing
```
