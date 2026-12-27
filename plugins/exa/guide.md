# Exa Contents 插件实战指南

## 一、定位与适用场景

- Exa 官方正文批量提取接口（`POST https://api.exa.ai/contents`），兼具海量网页索引秒读与实时 `livecrawl` 能力。
- 特别适合英文技术文档、论文、GitHub 与海外媒体批量拉取，能返回作者与发布时间等丰富元数据。

## 二、支持参数与专属选项

- 通用参数：`--max-chars`、多 URL 原生批量（单次最多 20 URL）。
- 专属选项：
  - `--option exa.livecrawl=never|fallback|always|preferred`
  - `--option exa.livecrawl_timeout=10000`
  - `--option exa.subpages=0`

## 三、配额、计费与避坑要点

- 计费口径：约 \$1 / 1,000 页，每月提供约 \$10 免费额度。
- 避坑提示：`--mode fast` 自动设置 `livecrawl=never` 追求极速，如需强实时性请传 `--option exa.livecrawl=always`。

## 四、常用调用示例

```bash
efetch fetch -p exa https://a.example.com https://b.example.com
efetch fetch -p exa --option exa.livecrawl=always https://news.example.com/latest
```
