# ScraperAPI 插件实战指南

## 一、定位与适用场景

- 高性价比大规模代理轮换与抓取 API（`GET https://api.scraperapi.com`），原生支持 `output_format=markdown|text|html`，适合稳定且具成本优势的通用及反爬抓取。

## 二、支持参数与专属选项

- 通用参数：`--format`、`--mode fast|markdown|text|html|render|stealth`。
- 专属选项：
  - `--option scraperapi.output_format=markdown|text|html`
  - `--option scraperapi.render=true|false`
  - `--option scraperapi.premium=true|false`
  - `--option scraperapi.ultra_premium=true|false`
  - `--option scraperapi.country_code=us`

## 三、配额、计费与避坑要点

- 计费口径：仅对成功响应扣减积分；`render=true`、`premium=true` 与 `ultra_premium=true` 对应不同积分档位，按需开启即可。

## 四、常用调用示例

```bash
efetch fetch -p scraperapi https://example.com
efetch fetch -p scraperapi --mode stealth --option scraperapi.country_code=us https://protected.example.com
```
