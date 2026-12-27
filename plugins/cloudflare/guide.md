# Cloudflare Browser Rendering 插件实战指南

## 一、定位与适用场景

- Cloudflare 官方无服务器边缘无头 Chrome 渲染接口（`/browser-rendering/markdown` 与 `/browser-rendering/content`），适合需要真实浏览器执行 JS 并直出 Markdown 的场景。

## 二、支持参数与专属选项

- 通用参数：`--mode markdown|html|render`。
- 专属选项：
  - 持久化配置 `accountId`（必填）：`efetch config provider-set cloudflare --api-keys <TOKEN> --option accountId=<ACCOUNT_ID>`
  - 单次覆盖：`--option cloudflare.account_id=<ACCOUNT_ID>`
  - 自定义 UA：`--option cloudflare.user_agent="Mozilla/5.0 ..."`

## 三、配额、计费与避坑要点

- 计费口径：含免费额度，超出后约 \$0.09 / 浏览器小时。
- 避坑提示：API Token 须授予 `Account -> Browser Rendering -> Edit` 权限，且务必配置 `accountId` 否则请求前会直接报缺参提示。

## 四、常用调用示例

```bash
efetch config provider-set cloudflare --api-keys "YOUR_TOKEN" --option accountId=YOUR_ACCOUNT_ID
efetch fetch -p cloudflare https://spa.example.com
```
