/**
 * Layer-2 folded release adapter for eucli-fetch-plugins (single-repo physical two-layer topology).
 * Delegates ALL physical release transactions, SemVer enforcement, optimistic concurrency retries,
 * rollback, and post-publish remote verification strictly to Layer-1 `eucli-projects/release-workflows`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Dynamically import the Layer-1 pure universal release core from `--core <dir>`.
 */
export async function loadReleaseCore(coreDir) {
  if (!coreDir || typeof coreDir !== 'string' || !coreDir.trim()) {
    throw new Error('必须通过 --core 指定 Layer-1 release-workflows 核心目录');
  }
  const entryPath = path.resolve(coreDir, 'lib', 'index.mjs');
  if (!fs.existsSync(entryPath)) {
    throw new Error(`未在 Layer-1 核心目录中找到入口文件：${entryPath}`);
  }
  const core = await import(pathToFileURL(entryPath).href);
  const requiredExports = [
    'GitHubApiClient',
    'IndexError',
    'ValidationError',
    'compareSemverStrict',
    'parseSemverStrict',
    'publishRelease',
  ];
  for (const name of requiredExports) {
    if (typeof core[name] !== 'function') {
      throw new Error(`Layer-1 核心缺少必需导出：${name}`);
    }
  }
  return core;
}

/**
 * Load and validate one declarative Layer-1 publish spec JSON file,
 * resolving relative `assets[]` paths relative to the spec file's directory.
 */
export function loadSpecFile(specPath) {
  const resolved = path.resolve(specPath);
  let raw;
  try {
    raw = fs.readFileSync(resolved, 'utf8');
  } catch (err) {
    throw new Error(`读取发布规格文件失败（${resolved}）：${err.message}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`解析发布规格 JSON 失败（${resolved}）：${err.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`发布规格文件必须是 JSON 对象：${resolved}`);
  }
  if (typeof parsed.id !== 'string' || !parsed.id.trim()) {
    throw new Error(`发布规格缺少有效 id：${resolved}`);
  }
  if (typeof parsed.version !== 'string' || !parsed.version.trim()) {
    throw new Error(`发布规格缺少有效 version：${resolved}`);
  }
  if (typeof parsed.releaseRepo !== 'string' || !parsed.releaseRepo.trim()) {
    throw new Error(`发布规格缺少有效 releaseRepo：${resolved}`);
  }

  const baseDir = path.dirname(resolved);
  if (Array.isArray(parsed.assets)) {
    parsed.assets = parsed.assets.map((item) =>
      typeof item === 'string' && !path.isAbsolute(item) ? path.resolve(baseDir, item) : item,
    );
  }
  return parsed;
}

/**
 * Load all `*.json` Layer-1 publish specs from `specsDir` in deterministic sorted order.
 */
export function loadSpecFiles(specsDir) {
  if (!specsDir || typeof specsDir !== 'string' || !specsDir.trim()) {
    throw new Error('必须通过 --specs-dir 指定发布规格目录');
  }
  const resolvedDir = path.resolve(specsDir);
  let entries;
  try {
    entries = fs.readdirSync(resolvedDir, { withFileTypes: true });
  } catch (err) {
    throw new Error(`读取发布规格目录失败（${resolvedDir}）：${err.message}`);
  }

  const jsonFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  if (jsonFiles.length === 0) {
    throw new Error(`发布规格目录中未找到任何 *.json 规格文件：${resolvedDir}`);
  }

  const specs = [];
  const seenIds = new Set();
  for (const name of jsonFiles) {
    const spec = loadSpecFile(path.join(resolvedDir, name));
    const id = spec.id.trim();
    if (seenIds.has(id)) {
      throw new Error(`检测到重复的插件规格 ID：${id}`);
    }
    seenIds.add(id);
    specs.push(spec);
  }
  specs.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return specs;
}

function matchesScope(item, scopeFields = {}) {
  for (const [k, expected] of Object.entries(scopeFields)) {
    if (String(item?.[k] ?? '').trim() !== String(expected).trim()) {
      return false;
    }
  }
  return true;
}

/**
 * Inspect an already-fetched `aggregate-history` remote index document and return
 * the highest published SemVer for `id`, or `null` when the plugin has never been published.
 */
export function findRemoteHighestVersion(remoteDoc, indexTarget, id, core) {
  if (remoteDoc == null) {
    return null;
  }
  if (typeof remoteDoc !== 'object' || Array.isArray(remoteDoc)) {
    throw new core.IndexError('远端索引文件根节点必须是 JSON 对象');
  }

  const arrayField = indexTarget?.arrayField || 'artifacts';
  const idField = indexTarget?.idField || 'id';
  const versionsField = indexTarget?.versionsField || 'versions';
  const versionField = indexTarget?.versionField || 'version';
  const scopeFields = indexTarget?.scopeFields || {};

  const items = remoteDoc[arrayField];
  if (items === undefined) {
    return null;
  }
  if (!Array.isArray(items)) {
    throw new core.IndexError(`远端索引字段 \`${arrayField}\` 必须是数组`);
  }

  const matched = items.find(
    (item) =>
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      String(item[idField] ?? '').trim() === id.trim() &&
      matchesScope(item, scopeFields),
  );
  if (!matched) {
    return null;
  }

  const history = matched[versionsField];
  if (!Array.isArray(history)) {
    throw new core.IndexError(`远端索引条目 \`${id}\` 的 \`${versionsField}\` 必须是数组`);
  }

  let highest = null;
  for (const record of history) {
    const rawVer = String(record?.[versionField] ?? '').trim();
    if (!rawVer) {
      throw new core.IndexError(`远端索引条目 \`${id}\` 的历史记录缺少 \`${versionField}\` 字段`);
    }
    if (!core.parseSemverStrict(rawVer)) {
      throw new core.IndexError(`远端索引条目 \`${id}\` 包含非法版本号：${rawVer}`);
    }
    if (highest === null || core.compareSemverStrict(rawVer, highest) > 0) {
      highest = rawVer;
    }
  }
  return highest;
}

async function fetchRemoteIndexMap(apiClient, specs, core) {
  const cache = new Map();
  for (const spec of specs) {
    const target = spec.index;
    if (!target || target.mode === 'none') {
      continue;
    }
    const repo = String(target.repo || spec.releaseRepo).trim();
    const branch = String(target.branch || 'main').trim();
    const file = String(target.file || '').trim();
    const key = `${repo}@${branch}:${file}`;
    if (cache.has(key)) {
      continue;
    }
    const remote = await apiClient.getRepoFile(repo, file, branch, { allowAnonymous: false });
    if (!remote) {
      if (target.requireExistingIndex) {
        throw new core.IndexError(`远端索引文件不存在且 requireExistingIndex 为 true：${key}`);
      }
      cache.set(key, null);
      continue;
    }
    try {
      cache.set(key, JSON.parse(remote.content));
    } catch (err) {
      throw new core.IndexError(`远端索引文件 \`${file}\` 不是合法的 JSON：${err.message}`);
    }
  }
  return cache;
}

function formatPublishLog(result) {
  if (result.dryRun) {
    const status = result.versionPolicy?.status || 'ok';
    return `[DRY-RUN] ${result.id} v${result.version} (${result.tag}) -> ${result.releaseRepo} | policy=${status}`;
  }
  return (
    `[PUBLISHED] ${result.id} v${result.version} (${result.tag}) -> ${result.releaseUrl || result.releaseRepo}` +
    (result.indexCommitUrl ? ` | index=${result.indexCommitUrl}` : '')
  );
}

/**
 * Execute a single-plugin or batch plugin release plan strictly through Layer-1 `publishRelease`.
 *
 * Semantics:
 * - Single plugin (`pluginId` non-empty): strictly delegates directly to Layer-1 `publishRelease`.
 * - Batch all plugins (`pluginId` empty):
 *   - `dryRun=true` or `force=true`: runs Layer-1 `publishRelease` for every plugin.
 *   - `dryRun=false` and `force=false`: inspects remote index via Layer-1 first, fails fast on ANY
 *     version downgrade before mutating remote state, skips unchanged versions cleanly with explicit log,
 *     and publishes bumped/new plugins atomically via Layer-1 `publishRelease`.
 */
export async function runReleasePlan({
  core,
  apiClient,
  specs,
  pluginId = '',
  dryRun = false,
  force = false,
  skipRemoteVerify = false,
  log = (line) => console.log(line),
}) {
  if (!Array.isArray(specs) || specs.length === 0) {
    throw new core.ValidationError('发布规格列表不能为空');
  }

  const trimmedId = String(pluginId || '').trim();
  if (trimmedId) {
    const targetSpec = specs.find((s) => s.id.trim() === trimmedId);
    if (!targetSpec) {
      throw new core.ValidationError(`未在规格目录中找到插件：${trimmedId}`);
    }
    const result = await core.publishRelease(apiClient, {
      ...targetSpec,
      dryRun: Boolean(dryRun),
      force: Boolean(force),
      skipRemoteVerify: Boolean(skipRemoteVerify),
    });
    log(formatPublishLog(result));
    return {
      mode: 'single',
      dryRun: Boolean(dryRun),
      force: Boolean(force),
      publishedCount: 1,
      skippedCount: 0,
      results: [{ ...result, action: dryRun ? 'dry-run' : 'published' }],
    };
  }

  // Batch mode with dryRun or force: run Layer-1 publishRelease for every plugin.
  if (dryRun || force) {
    const results = [];
    for (const spec of specs) {
      const result = await core.publishRelease(apiClient, {
        ...spec,
        dryRun: Boolean(dryRun),
        force: Boolean(force),
        skipRemoteVerify: Boolean(skipRemoteVerify),
      });
      log(formatPublishLog(result));
      results.push({ ...result, action: dryRun ? 'dry-run' : 'published' });
    }
    return {
      mode: 'batch',
      dryRun: Boolean(dryRun),
      force: Boolean(force),
      publishedCount: results.length,
      skippedCount: 0,
      results,
    };
  }

  // Batch live mode without force: preflight ALL plugins against remote index before publishing any.
  const remoteMap = await fetchRemoteIndexMap(apiClient, specs, core);
  const plan = [];
  for (const spec of specs) {
    if (!core.parseSemverStrict(spec.version)) {
      throw new core.ValidationError(`插件 ${spec.id} 版本号必须是严格的 x.y.z 格式：${spec.version}`);
    }
    const target = spec.index;
    const repo = String(target?.repo || spec.releaseRepo).trim();
    const branch = String(target?.branch || 'main').trim();
    const file = String(target?.file || '').trim();
    const remoteDoc = target && target.mode !== 'none' ? remoteMap.get(`${repo}@${branch}:${file}`) : null;
    const publishedVersion =
      target && target.mode !== 'none'
        ? findRemoteHighestVersion(remoteDoc, target, spec.id, core)
        : null;

    if (publishedVersion === null) {
      plan.push({ spec, action: 'publish', publishedVersion: null, reason: 'new-plugin' });
      continue;
    }

    const cmp = core.compareSemverStrict(spec.version, publishedVersion);
    if (cmp < 0) {
      throw new core.IndexError(
        `插件 ${spec.id} 版本号 ${spec.version} 不允许回退至低于远端已发布版本 ${publishedVersion}`,
      );
    }
    if (cmp === 0) {
      plan.push({ spec, action: 'skip', publishedVersion, reason: 'already-published' });
    } else {
      plan.push({ spec, action: 'publish', publishedVersion, reason: 'version-bump' });
    }
  }

  const results = [];
  let publishedCount = 0;
  let skippedCount = 0;
  for (const step of plan) {
    if (step.action === 'skip') {
      skippedCount++;
      log(`[SKIP] ${step.spec.id} v${step.spec.version} (already published at v${step.publishedVersion})`);
      results.push({
        id: step.spec.id,
        version: step.spec.version,
        action: 'skipped',
        reason: step.reason,
        publishedVersion: step.publishedVersion,
      });
      continue;
    }
    const result = await core.publishRelease(apiClient, {
      ...step.spec,
      dryRun: false,
      force: false,
      skipRemoteVerify: Boolean(skipRemoteVerify),
    });
    publishedCount++;
    log(formatPublishLog(result));
    results.push({ ...result, action: 'published', reason: step.reason });
  }

  return {
    mode: 'batch',
    dryRun: false,
    force: false,
    publishedCount,
    skippedCount,
    results,
  };
}
