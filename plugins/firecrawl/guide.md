# Firecrawl Scrape 插件实战指南

## 一、定位与适用场景

- AI 网页抓取领域事实标准（`POST https://api.firecrawl.dev/v2/scrape`），兼顾高质量 Markdown 清洗、复杂 SPA 渲染、PDF 自动解析与隐身反爬。
- 适合文档站、重前端应用、难啃反爬站以及自托管 Firecrawl 实例（可通过 `--base-url` 覆盖端点）。

## 二、支持参数与专属选项

- 通用参数：`--format`（`markdown` / `html`）、`--timeout`、`--mode render|stealth`。
- 专属选项：
  - `--option firecrawl.only_main_content=true|false`
  - `--option firecrawl.wait_for=2000`
  - `--option firecrawl.mobile=true|false`
  - `--option firecrawl.proxy=basic|stealth|auto`

## 三、配额、计费与避坑要点

- 计费口径：基础抓取 1 credit/页（401/403/429 等拦截通常不扣费）；开启 `proxy=stealth` 会额外消耗增强 credits，建议按需在 `--mode stealth` 时使用。

## 四、常用调用示例

```bash
efetch fetch -p firecrawl https://docs.example.com/guide
efetch fetch -p firecrawl --mode stealth --option firecrawl.wait_for=2000 https://protected.example.com
```
