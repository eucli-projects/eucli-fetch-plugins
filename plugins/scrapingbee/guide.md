# ScrapingBee 插件实战指南

## 一、定位与适用场景

- 广受欢迎的开发者网页渲染接口（`GET https://app.scrapingbee.com/api/v1`），原生通过 `return_page_markdown=true` 直接输出干净 Markdown，灵活切换无 JS、渲染 JS、住宅代理与隐身代理档位。

## 二、支持参数与专属选项

- 通用参数：`--mode fast|markdown|html|render|stealth`。
- 专属选项：
  - `--option scrapingbee.render_js=true|false`
  - `--option scrapingbee.premium_proxy=true|false`
  - `--option scrapingbee.stealth_proxy=true|false`
  - `--option scrapingbee.country_code=us`

## 三、配额、计费与避坑要点

- 计费口径：纯静态 `render_js=false` 仅 1 credit；开启 JS 渲染为 5 credits；开启 `premium_proxy` / `stealth_proxy` 积分倍率更高，建议按 `--mode fast` 优先省额度。

## 四、常用调用示例

```bash
efetch fetch -p scrapingbee --mode fast https://example.com
efetch fetch -p scrapingbee --mode stealth --option scrapingbee.country_code=us https://protected.example.com
```
