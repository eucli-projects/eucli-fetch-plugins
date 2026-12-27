# Parallel Extract 插件实战指南

## 一、定位与适用场景

- Parallel AI 专为 Agent 打造的网页与 PDF 提取接口（`POST https://api.parallel.ai/v1/extract`），原生支持批量 URL 与按 `--objective` 目标聚焦摘录。
- 适合研究调研中需要从超长网页/PDF 精准抽取特定答案、大幅节省上下文 Token 的场景。

## 二、支持参数与专属选项

- 通用参数：`--objective`、多 URL 原生批量（单次最多 10 URL）。
- 专属选项：
  - `--option parallel.full_content=true|false`
  - `--option parallel.excerpts=true|false`
  - `--option parallel.extract_mode=fast|standard`

## 三、配额、计费与避坑要点

- 计费口径：约 \$1 / 1,000 URL，提供每月 5,000 次免费公开页额度，性价比极高。
- 避坑提示：使用 `--objective` 仅取摘录时，请同时传 `--option parallel.excerpts=true --option parallel.full_content=false`。

## 四、常用调用示例

```bash
efetch fetch -p parallel --objective "列出全部定价档位" --option parallel.excerpts=true https://example.com/pricing
```
