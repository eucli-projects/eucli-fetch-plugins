# Jina Reader 插件实战指南

## 一、定位与适用场景

- Jina 官方 URL 转 Markdown 服务（`POST https://r.jina.ai/`），无需配置 Key 即可直接试用，适合作为零门槛主力或兜底引擎。
- 支持文章、技术文档、PDF 及动态页面，并提供丰富的请求头控制抓取引擎与 CSS 裁剪范围。

## 二、支持参数与专属选项

- 通用参数：`--format`、`--selector`、`--mode fast|render`。
- 专属选项：
  - `--option jina.engine=direct|browser|cf-browser-rendering`
  - `--option jina.return_format=markdown|html|text`
  - `--option jina.target_selector="article"` / `--option jina.remove_selector=".sidebar"`
  - `--option jina.token_budget=8000` / `--option jina.no_cache=true`

## 三、配额、计费与避坑要点

- 免费档：免 Key 限速约 20 RPM；申请免费 API Key 即赠 10M Tokens 并提速至 500 RPM；失败请求不消耗 Token。
- 避坑提示：面对数据看板或强反爬电商站时，建议指定 `--option jina.target_selector` 或切换 `firecrawl` / `brightdata`。

## 四、常用调用示例

```bash
efetch fetch -p jina https://example.com
efetch fetch -p jina --selector "main" --option jina.engine=browser --option jina.no_cache=true https://example.com/docs
```
