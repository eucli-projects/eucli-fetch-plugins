# Bright Data Web Unlocker 插件实战指南

## 一、定位与适用场景

- 企业级反爬破盾王牌（`POST https://api.brightdata.com/request`），依托海量住宅代理网络自动通过 Cloudflare、Akamai、DataDome 等严苛风控并直出 LLM 友好 Markdown。
- 适合常规抓取接口频繁 403/验证码时的终极兜底。

## 二、支持参数与专属选项

- 通用参数：`--format`（`markdown` / `html`）、`--mode stealth|render|html`。
- 专属选项：
  - `zone`（必填，支持持久化或单次覆盖）：`efetch config provider-set brightdata --api-keys <KEY> --option zone=web_unlocker1`
  - `--option brightdata.data_format=markdown|html`
  - `--option brightdata.country=us`

## 三、配额、计费与避坑要点

- 计费口径：按成功解锁请求计费，单价高于普通提取接口，建议放在降级链末位或仅在 `--mode stealth` 时显式调用。

## 四、常用调用示例

```bash
efetch config provider-set brightdata --api-keys "YOUR_KEY" --option zone=web_unlocker1
efetch fetch -p brightdata --mode stealth --option brightdata.country=us https://protected.example.com
```
