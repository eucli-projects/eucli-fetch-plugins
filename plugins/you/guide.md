# You.com Extract 插件实战指南

## 一、定位与适用场景

- You.com 升级版 Extract API（`POST https://ydc-index.io/v1/extract`），擅长解析复杂网页与包含密集表格、图表的 PDF（如财报、论文、法务文件）。

## 二、支持参数与专属选项

- 通用参数：`--format`（`markdown` / `html`）、`--mode fast|render|html`。
- 专属选项：
  - `--option you.parse_effort=standard|lite`
  - `--option you.max_age=0`（秒，设为 0 强制拉最新）

## 三、配额、计费与避坑要点

- 鉴权方式：通过 `X-API-Key` 头传递（环境变量 `YDC_API_KEY` 或 `YOU_API_KEY`）。
- 避坑提示：抓取大型 PDF 时建议适当调大 `--timeout` 预算（如 `--timeout 45000`）。

## 四、常用调用示例

```bash
efetch fetch -p you https://example.com/report.pdf
efetch fetch -p you --option you.parse_effort=lite https://example.com/article
```
