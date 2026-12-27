# DeepSeek Fetch 插件实战指南

## 一、定位与适用场景

- 官方独立网页抓取接口（`POST https://api.deepseek.com/v1/tools/fetch`），将目标公开 HTTP/HTTPS 页面直接清洗为 LLM 友好的 Markdown。
- 适合日常文章、技术文档、博客与新闻页面的高性价比抓取，中文与英文页面表现均衡。

## 二、支持参数与专属选项

- 通用参数：支持单 URL 抓取与 `--max-chars`、`--timeout`、`--save-dir` 等全局控制。
- 专属选项：DeepSeek 官方抓取接口设计极简，仅接收目标 `url`，无额外专属选项。

## 三、配额、计费与避坑要点

- 计费口径：按成功次数计费，参考价约 \$0.75 / 1,000 次（约 5 元/千次）；失败、超时或无法提取正文（404）不计费。
- 凭据要求：需配置 DeepSeek API Key（环境变量 `DEEPSEEK_API_KEY` 或 `efetch config provider-set deepseek --api-keys <KEY>`）。
- 避坑提示：目标 URL 严禁包含嵌入账号密码（`user:pass@host`）；遇极强反爬站点建议在降级链中配搭 `firecrawl`、`brightdata` 或 `zyte`。

## 四、常用调用示例

```bash
efetch fetch -p deepseek https://example.com
efetch --json fetch -p deepseek --save-dir ./articles https://example.com/blog/post
```
