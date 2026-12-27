# Zyte API 插件实战指南

## 一、定位与适用场景

- 资深企业级抓取与 AI 自动提纯平台（`POST https://api.zyte.com/v1/extract`），自动适配代理轮换、浏览器渲染与反封锁，直接输出干净的 Markdown 标题、列表与表格。

## 二、支持参数与专属选项

- 通用参数：`--mode markdown|html|render|stealth`。
- 专属选项：
  - `--option zyte.browser_html=true|false`
  - `--option zyte.geolocation=US`

## 三、配额、计费与避坑要点

- 鉴权方式：Zyte 采用 HTTP Basic 认证（API Key 作用户名、密码留空），宿主已自动处理，直接按常规方式配置 `ZYTE_API_KEY` 即可。
- 计费口径：按目标站点防护难度阶梯计费，无感反封锁稳定性极高。

## 四、常用调用示例

```bash
efetch fetch -p zyte https://example.com/article
efetch fetch -p zyte --mode html --option zyte.geolocation=US https://example.com
```
