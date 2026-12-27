# AnySearch Extract 插件实战指南

## 一、定位与适用场景

- AnySearch 官方网页内容提取接口（`POST https://api.anysearch.com/v1/extract`），与 AnySearch 搜索共用同一套 API Key。
- 面向 AI Agent 快速获取清洗后的网页正文与标题，响应速度快、结构干净。

## 二、支持参数与专属选项

- 通用参数：支持单 URL 抓取、多 URL 并发降级与 `--max-chars`、`--save-dir` 等宿主能力。
- 专属选项：接口保持极简单字段入参，无额外专属选项。

## 三、配额、计费与避坑要点

- 鉴权策略：支持配置 `ANYSEARCH_API_KEY`（推荐多 Key 轮换），同时也允许无 Key 匿名按 IP 限额试用。
- 避坑提示：上游采用业务码 `code == 0` 判定成功，非零错误码会触发清晰的错误信息与自动降级。

## 四、常用调用示例

```bash
efetch fetch -p anysearch https://example.com
efetch --json fetch -p anysearch https://example.com/docs
```
