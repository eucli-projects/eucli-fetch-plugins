# Serper Scrape 插件实战指南

## 一、定位与适用场景

- Serper.dev 官方轻量网页抓取端点（`POST https://scrape.serper.dev/`），与 Serper Google 搜索共享同一套 API Key 与额度池。
- 响应极快，适合搜索命中 URL 后的低延迟正文拉取。

## 二、支持参数与专属选项

- 通用参数：`--mode fast|markdown|text`。
- 专属选项：
  - `--option serper.include_markdown=true|false`

## 三、配额、计费与避坑要点

- 计费口径：消耗 Serper 账户通用 credits；适合常规新闻、博客与文档站点，强反爬站点可交由降级链后端处理。

## 四、常用调用示例

```bash
efetch fetch -p serper https://example.com
efetch fetch -p serper --mode text https://example.com/news
```
