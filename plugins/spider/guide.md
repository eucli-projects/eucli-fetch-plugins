# Spider Cloud 插件实战指南

## 一、定位与适用场景

- 基于 Rust 高性能内核的 Spider Cloud（`POST https://api.spider.cloud/scrape`），在海量抓取场景下单页边际成本极低。
- 默认 `smart` 模式会自动先尝试轻量 HTTP 并在遇到 SPA/拦截时自动切 Chrome。

## 二、支持参数与专属选项

- 通用参数：`--format`（`markdown` / `text` / `html`）、`--mode fast|render|stealth`。
- 专属选项：
  - `--option spider.request=smart|http|chrome`
  - `--option spider.readability=true|false`
  - `--option spider.anti_bot=true|false`
  - `--option spider.country_code=US`

## 三、配额、计费与避坑要点

- 计费口径：按流量（约 \$1/GB 起）与微额算力计费，余额永不过期；注意按量计费模式下被目标拦截的请求仍可能产生少量资源消耗。

## 四、常用调用示例

```bash
efetch fetch -p spider https://example.com
efetch fetch -p spider --mode stealth --option spider.country_code=US https://protected.example.com
```
