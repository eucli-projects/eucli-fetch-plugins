# Zhipu Web Reader 插件实战指南

## 一、定位与适用场景

- 智谱 BigModel 官方网页阅读接口（`POST https://open.bigmodel.cn/api/paas/v4/reader`），国内直连稳定，对中文新闻、公众号镜像与中文技术文档兼容性好。
- 国际版用户（`api.z.ai`）可通过 `efetch config provider-set zhipu --base-url https://api.z.ai` 无缝切换端点。

## 二、支持参数与专属选项

- 通用参数：`--format`、`--timeout`。
- 专属选项：
  - `--option zhipu.return_format=markdown|text`
  - `--option zhipu.retain_images=true|false`
  - `--option zhipu.no_cache=true|false`
  - `--option zhipu.with_links_summary=true|false`

## 三、配额、计费与避坑要点

- 鉴权方式：使用智谱开放平台 API Key（`ZHIPU_API_KEY` 或 `BIGMODEL_API_KEY`）。
- 避坑提示：默认允许服务端缓存以降低延迟，需要实时新闻或动态变更页时传 `--option zhipu.no_cache=true`。

## 四、常用调用示例

```bash
efetch fetch -p zhipu https://example.com
efetch fetch -p zhipu --option zhipu.no_cache=true --option zhipu.retain_images=false https://example.com/article
```
