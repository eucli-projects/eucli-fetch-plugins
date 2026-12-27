import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  findRemoteHighestVersion,
  loadReleaseCore,
  loadSpecFiles,
  runReleasePlan,
} from './driver.mjs';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(THIS_DIR, '..', '..');
const CLI_PATH = path.join(THIS_DIR, 'cli.mjs');

function execNodeAsync(args, env = process.env) {
  return new Promise((resolve) => {
    execFile(process.execPath, args, { encoding: 'utf8', env }, (error, stdout, stderr) => {
      resolve({ status: error ? error.code ?? 1 : 0, stdout, stderr });
    });
  });
}

function resolveRealCoreDir() {
  const fromEnv = (process.env.RELEASE_WORKFLOWS_CORE_DIR || '').trim();
  if (fromEnv && fs.existsSync(path.join(fromEnv, 'lib', 'index.mjs'))) {
    return path.resolve(fromEnv);
  }
  const candidates = [
    path.resolve(REPO_ROOT, '..', '..', '..', 'eucli-dev-series', 'release-workflows'),
    path.resolve(REPO_ROOT, '..', 'core'),
    path.resolve(REPO_ROOT, '..', 'release-workflows'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'lib', 'index.mjs'))) {
      return dir;
    }
  }
  return '';
}

function makeFakeCore(publishImpl) {
  class FakeValidationError extends Error {
    constructor(msg) {
      super(msg);
      this.code = 'VALIDATION_ERROR';
    }
  }
  class FakeIndexError extends Error {
    constructor(msg) {
      super(msg);
      this.code = 'INDEX_ERROR';
    }
  }
  function parseSemverStrict(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    const parts = trimmed.split('.');
    if (parts.length !== 3) return null;
    return parts.every((p) => /^\d+$/.test(p) && (p === '0' || !p.startsWith('0'))) ? trimmed : null;
  }
  function compareSemverStrict(a, b) {
    const pa = parseSemverStrict(a);
    const pb = parseSemverStrict(b);
    if (!pa || !pb) throw new FakeValidationError(`invalid semver: ${a} / ${b}`);
    const al = pa.split('.').map(Number);
    const bl = pb.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      if (al[i] !== bl[i]) return al[i] < bl[i] ? -1 : 1;
    }
    return 0;
  }
  return {
    ValidationError: FakeValidationError,
    IndexError: FakeIndexError,
    parseSemverStrict,
    compareSemverStrict,
    publishRelease: publishImpl,
  };
}

function makeSampleSpec(id, version, assetPath) {
  return {
    releaseRepo: 'eucli-projects/eucli-fetch-plugins',
    id,
    version,
    tagTemplate: '{id}-v{version}',
    name: `${id}-v${version}`,
    body: `Official efetch provider plugin release ${id}-v${version}`,
    assets: [assetPath],
    index: {
      mode: 'aggregate-history',
      repo: 'eucli-projects/eucli-fetch-plugins',
      branch: 'main',
      file: 'registry/index.json',
      arrayField: 'plugins',
      idField: 'id',
      versionsField: 'versions',
      versionField: 'version',
      sortBy: 'id',
      timestampField: 'updatedAt',
      requireExistingIndex: true,
    },
    itemMetaTemplate: {
      id: '{{id}}',
      name: id,
      description: `desc ${id}`,
      kind: 'declarative',
      capabilities: ['fetch'],
      modes: ['markdown'],
      latestVersion: '{{version}}',
    },
    entryTemplate: {
      version: '{{version}}',
      protocolVersion: 1,
      publishedAt: '{{generatedAt}}',
      artifacts: [
        {
          os: 'any',
          arch: 'any',
          url: '{{assets[0].downloadUrl}}',
          sha256: '{{assets[0].sha256}}',
          size: '{{assets[0].sizeBytes}}',
          format: 'zip',
        },
      ],
    },
  };
}

test('loadSpecFiles resolves relative assets and rejects duplicates or empty dirs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-driver-specs-'));
  try {
    const emptyDir = path.join(tmpDir, 'empty');
    fs.mkdirSync(emptyDir);
    assert.throws(() => loadSpecFiles(emptyDir), /未找到任何/);

    const specsDir = path.join(tmpDir, 'specs');
    const distDir = path.join(tmpDir, 'dist');
    fs.mkdirSync(specsDir);
    fs.mkdirSync(distDir);
    const zipB = path.join(distDir, 'beta-1.0.0-any.zip');
    const zipA = path.join(distDir, 'alpha-1.0.0-any.zip');
    fs.writeFileSync(zipA, 'a');
    fs.writeFileSync(zipB, 'b');

    fs.writeFileSync(
      path.join(specsDir, 'beta.json'),
      JSON.stringify(makeSampleSpec('beta', '1.0.0', '../dist/beta-1.0.0-any.zip')),
    );
    fs.writeFileSync(
      path.join(specsDir, 'alpha.json'),
      JSON.stringify(makeSampleSpec('alpha', '1.0.0', '../dist/alpha-1.0.0-any.zip')),
    );

    const loaded = loadSpecFiles(specsDir);
    assert.deepEqual(
      loaded.map((s) => s.id),
      ['alpha', 'beta'],
    );
    assert.equal(loaded[0].assets[0], path.resolve(zipA));
    assert.equal(loaded[1].assets[0], path.resolve(zipB));

    // Duplicate plugin IDs must fail fast.
    fs.writeFileSync(
      path.join(specsDir, 'alpha-copy.json'),
      JSON.stringify(makeSampleSpec('alpha', '1.0.0', '../dist/alpha-1.0.0-any.zip')),
    );
    assert.throws(() => loadSpecFiles(specsDir), /重复的插件规格/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runReleasePlan single-plugin mode delegates directly to Layer-1 publishRelease', async () => {
  const calls = [];
  const core = makeFakeCore(async (_client, spec) => {
    calls.push({ id: spec.id, version: spec.version, dryRun: spec.dryRun, force: spec.force });
    return {
      dryRun: spec.dryRun,
      id: spec.id,
      version: spec.version,
      tag: `${spec.id}-v${spec.version}`,
      releaseRepo: spec.releaseRepo,
      releaseUrl: `https://github.com/${spec.releaseRepo}/releases/tag/${spec.id}-v${spec.version}`,
      indexCommitUrl: 'https://github.com/commit/1',
      versionPolicy: { status: spec.force ? 'force-overwrite' : 'ok', publishedVersion: '1.0.0' },
    };
  });

  const specs = [
    makeSampleSpec('alpha', '1.0.0', '/tmp/alpha.zip'),
    makeSampleSpec('beta', '1.1.0', '/tmp/beta.zip'),
  ];
  const fakeClient = {
    async getRepoFile() {
      throw new Error('single-plugin mode must delegate index preflight to Layer-1, not pre-fetch separately');
    },
  };

  const summary = await runReleasePlan({
    core,
    apiClient: fakeClient,
    specs,
    pluginId: 'beta',
    dryRun: false,
    force: false,
    log: () => {},
  });

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { id: 'beta', version: '1.1.0', dryRun: false, force: false });
  assert.equal(summary.mode, 'single');
  assert.equal(summary.publishedCount, 1);
  assert.equal(summary.skippedCount, 0);

  await assert.rejects(
    () =>
      runReleasePlan({
        core,
        apiClient: fakeClient,
        specs,
        pluginId: 'unknown-plugin',
        dryRun: true,
        force: false,
        log: () => {},
      }),
    /未在规格目录中找到插件/,
  );
});

test('runReleasePlan batch live mode skips unchanged, publishes bumped & new, and fails fast on any downgrade BEFORE publishing', async () => {
  const publishedCalls = [];
  const logs = [];
  const core = makeFakeCore(async (_client, spec) => {
    publishedCalls.push({ id: spec.id, version: spec.version });
    return {
      dryRun: false,
      id: spec.id,
      version: spec.version,
      tag: `${spec.id}-v${spec.version}`,
      releaseRepo: spec.releaseRepo,
      releaseUrl: `https://github.com/${spec.releaseRepo}/releases/tag/${spec.id}-v${spec.version}`,
      indexCommitUrl: `https://github.com/commit/${spec.id}`,
      versionPolicy: { status: 'ok', publishedVersion: null },
    };
  });

  const remoteDoc = {
    schemaVersion: 1,
    updatedAt: '2026-12-27T00:00:00Z',
    plugins: [
      { id: 'alpha', latestVersion: '1.0.0', versions: [{ version: '1.0.0' }] },
      { id: 'beta', latestVersion: '1.0.0', versions: [{ version: '1.0.0' }] },
    ],
  };

  let getRepoFileCalls = 0;
  const fakeClient = {
    async getRepoFile() {
      getRepoFileCalls++;
      return { sha: 'sha-1', content: JSON.stringify(remoteDoc) };
    },
  };

  // Case 1: alpha unchanged (skip), beta bumped (publish), gamma new (publish).
  const specs = [
    makeSampleSpec('alpha', '1.0.0', '/tmp/alpha.zip'),
    makeSampleSpec('beta', '1.1.0', '/tmp/beta.zip'),
    makeSampleSpec('gamma', '1.0.0', '/tmp/gamma.zip'),
  ];
  const res = await runReleasePlan({
    core,
    apiClient: fakeClient,
    specs,
    pluginId: '',
    dryRun: false,
    force: false,
    log: (line) => logs.push(line),
  });

  assert.equal(getRepoFileCalls, 1, 'remote index should be fetched once for batch preflight');
  assert.equal(res.mode, 'batch');
  assert.equal(res.skippedCount, 1);
  assert.equal(res.publishedCount, 2);
  assert.deepEqual(publishedCalls, [
    { id: 'beta', version: '1.1.0' },
    { id: 'gamma', version: '1.0.0' },
  ]);
  assert.ok(logs.some((line) => line.includes('[SKIP]') && line.includes('alpha')));

  // Case 2: alpha bumped (1.1.0), beta downgraded (0.9.0) -> MUST fail fast before publishing alpha!
  publishedCalls.length = 0;
  const downgradeSpecs = [
    makeSampleSpec('alpha', '1.1.0', '/tmp/alpha.zip'),
    makeSampleSpec('beta', '0.9.0', '/tmp/beta.zip'),
  ];
  await assert.rejects(
    () =>
      runReleasePlan({
        core,
        apiClient: fakeClient,
        specs: downgradeSpecs,
        pluginId: '',
        dryRun: false,
        force: false,
        log: () => {},
      }),
    /不允许回退/,
  );
  assert.equal(publishedCalls.length, 0, 'downgrade preflight must abort before publishing any earlier plugin');

  // Case 3: batch dryRun=true runs Layer-1 publishRelease for EVERY plugin (no skipping).
  publishedCalls.length = 0;
  const dryRes = await runReleasePlan({
    core,
    apiClient: fakeClient,
    specs: [
      makeSampleSpec('alpha', '1.0.0', '/tmp/alpha.zip'),
      makeSampleSpec('beta', '1.0.0', '/tmp/beta.zip'),
    ],
    pluginId: '',
    dryRun: true,
    force: false,
    log: () => {},
  });
  assert.equal(dryRes.publishedCount, 2);
  assert.equal(dryRes.skippedCount, 0);
  assert.equal(publishedCalls.length, 2);

  // Case 4: batch force=true runs Layer-1 publishRelease for EVERY plugin (no skipping).
  publishedCalls.length = 0;
  const forceRes = await runReleasePlan({
    core,
    apiClient: fakeClient,
    specs: [
      makeSampleSpec('alpha', '1.0.0', '/tmp/alpha.zip'),
      makeSampleSpec('beta', '1.0.0', '/tmp/beta.zip'),
    ],
    pluginId: '',
    dryRun: false,
    force: true,
    log: () => {},
  });
  assert.equal(forceRes.publishedCount, 2);
  assert.equal(forceRes.skippedCount, 0);
  assert.equal(publishedCalls.length, 2);
});

test('findRemoteHighestVersion picks highest semver across history records', () => {
  const core = makeFakeCore(async () => ({}));
  const doc = {
    schemaVersion: 1,
    plugins: [
      {
        id: 'tavily',
        versions: [{ version: '1.0.0' }, { version: '1.10.0' }, { version: '1.2.0' }],
      },
    ],
  };
  const highest = findRemoteHighestVersion(
    doc,
    { arrayField: 'plugins', idField: 'id', versionsField: 'versions', versionField: 'version' },
    'tavily',
    core,
  );
  assert.equal(highest, '1.10.0');
  assert.equal(
    findRemoteHighestVersion(
      doc,
      { arrayField: 'plugins', idField: 'id', versionsField: 'versions', versionField: 'version' },
      'missing',
      core,
    ),
    null,
  );
});

test('cli.mjs fails fast on missing required flags and prints help cleanly', () => {
  const missing = spawnSync(process.execPath, [CLI_PATH], { encoding: 'utf8' });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /--core|--specs-dir/);

  const help = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--specs-dir/);
});

test('runReleasePlan batch live mode handles all-unchanged no-op, missing index, corrupt JSON, and bad core dir', async () => {
  const publishCalls = [];
  const core = makeFakeCore(async (_client, spec) => {
    publishCalls.push(spec.id);
    return { id: spec.id, version: spec.version, dryRun: false };
  });
  const specs = [
    makeSampleSpec('alpha', '1.0.0', '/tmp/alpha.zip'),
    makeSampleSpec('beta', '1.0.0', '/tmp/beta.zip'),
  ];

  // All unchanged -> clean no-op with 0 publishes and 2 skips.
  const allSameClient = {
    async getRepoFile() {
      return {
        sha: 'sha-same',
        content: JSON.stringify({
          schemaVersion: 1,
          plugins: [
            { id: 'alpha', versions: [{ version: '1.0.0' }] },
            { id: 'beta', versions: [{ version: '1.0.0' }] },
          ],
        }),
      };
    },
  };
  const noop = await runReleasePlan({
    core,
    apiClient: allSameClient,
    specs,
    pluginId: '',
    dryRun: false,
    force: false,
    log: () => {},
  });
  assert.equal(noop.publishedCount, 0);
  assert.equal(noop.skippedCount, 2);
  assert.equal(publishCalls.length, 0);

  // Missing remote index when requireExistingIndex=true -> IndexError.
  await assert.rejects(
    () =>
      runReleasePlan({
        core,
        apiClient: { async getRepoFile() { return null; } },
        specs,
        pluginId: '',
        dryRun: false,
        force: false,
        log: () => {},
      }),
    /远端索引文件不存在/,
  );

  // Corrupt remote index JSON -> IndexError.
  await assert.rejects(
    () =>
      runReleasePlan({
        core,
        apiClient: { async getRepoFile() { return { sha: 'bad', content: '{not-json' }; } },
        specs,
        pluginId: '',
        dryRun: false,
        force: false,
        log: () => {},
      }),
    /不是合法的 JSON/,
  );

  // Invalid core dir -> explicit fail-fast error.
  await assert.rejects(() => loadReleaseCore(path.join(os.tmpdir(), 'nonexistent-release-core-dir')), /未在 Layer-1 核心目录/);
});

/**
 * Stateful in-process mock GitHub API server supporting Contents API, Releases API,
 * asset uploads, and release deletion for hermetic end-to-end Layer-1 integration tests.
 */
function startStatefulMockGitHub(initialIndexJson) {
  let indexContent = initialIndexJson;
  let indexSha = 'sha-initial-1';
  let nextReleaseId = 100;
  let nextAssetId = 1000;
  const releasesByTag = new Map();
  const uploadedByDownloadUrl = new Map();
  const mutations = [];

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const bodyBuf = Buffer.concat(chunks);
      const bodyText = bodyBuf.toString('utf8');

      if (req.method !== 'GET') {
        mutations.push({ method: req.method, path: url.pathname });
      }

      // Contents GET
      if (
        req.method === 'GET' &&
        url.pathname === '/repos/eucli-projects/eucli-fetch-plugins/contents/registry/index.json'
      ) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            sha: indexSha,
            content: Buffer.from(indexContent, 'utf8').toString('base64'),
          }),
        );
        return;
      }

      // Contents PUT
      if (
        req.method === 'PUT' &&
        url.pathname === '/repos/eucli-projects/eucli-fetch-plugins/contents/registry/index.json'
      ) {
        const parsed = JSON.parse(bodyText);
        if (parsed.sha !== indexSha) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'SHA mismatch' }));
          return;
        }
        indexContent = Buffer.from(parsed.content, 'base64').toString('utf8');
        indexSha = `sha-updated-${mutations.length}`;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            commit: { html_url: `https://github.com/eucli-projects/eucli-fetch-plugins/commit/${indexSha}` },
          }),
        );
        return;
      }

      // Release GET by tag
      const tagMatch = /^\/repos\/eucli-projects\/eucli-fetch-plugins\/releases\/tags\/(.+)$/.exec(url.pathname);
      if (req.method === 'GET' && tagMatch) {
        const tag = decodeURIComponent(tagMatch[1]);
        const rel = releasesByTag.get(tag);
        if (!rel) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: 'Not Found' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(rel));
        return;
      }

      // Release POST create
      if (req.method === 'POST' && url.pathname === '/repos/eucli-projects/eucli-fetch-plugins/releases') {
        const parsed = JSON.parse(bodyText);
        const id = nextReleaseId++;
        const addr = server.address();
        const rel = {
          id,
          tag_name: parsed.tag_name,
          name: parsed.name,
          html_url: `https://github.com/eucli-projects/eucli-fetch-plugins/releases/tag/${parsed.tag_name}`,
          upload_url: `http://127.0.0.1:${addr.port}/uploads/${id}{?name,label}`,
          assets: [],
        };
        releasesByTag.set(parsed.tag_name, rel);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(rel));
        return;
      }

      // Asset upload POST
      const uploadMatch = /^\/uploads\/(\d+)$/.exec(url.pathname);
      if (req.method === 'POST' && uploadMatch) {
        const relId = Number(uploadMatch[1]);
        const name = url.searchParams.get('name');
        const assetId = nextAssetId++;
        for (const rel of releasesByTag.values()) {
          if (rel.id === relId) {
            rel.assets.push({ id: assetId, name });
            const downloadUrl = `https://github.com/eucli-projects/eucli-fetch-plugins/releases/download/${rel.tag_name}/${name}`;
            uploadedByDownloadUrl.set(downloadUrl, bodyBuf.length);
            break;
          }
        }
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: assetId, name }));
        return;
      }

      // Asset DELETE
      const delAssetMatch = /^\/repos\/eucli-projects\/eucli-fetch-plugins\/releases\/assets\/(\d+)$/.exec(url.pathname);
      if (req.method === 'DELETE' && delAssetMatch) {
        const assetId = Number(delAssetMatch[1]);
        for (const rel of releasesByTag.values()) {
          rel.assets = rel.assets.filter((a) => a.id !== assetId);
        }
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: `Unhandled ${req.method} ${url.pathname}` }));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        getIndexContent: () => indexContent,
        getMutations: () => mutations,
        probeAssetUrl: async (targetUrl) => {
          const size = uploadedByDownloadUrl.get(targetUrl);
          if (size === undefined) {
            return { url: targetUrl, status: 404, ok: false, method: 'HEAD', contentLength: null };
          }
          return { url: targetUrl, status: 200, ok: true, method: 'HEAD', contentLength: size };
        },
        close: () =>
          new Promise((r) => {
            server.closeAllConnections?.();
            server.close(r);
          }),
      });
    });
  });
}

test('integration: real emit-specs + real Layer-1 release-workflows dry-run & live schema parity', async (t) => {
  const realCoreDir = resolveRealCoreDir();
  if (!realCoreDir) {
    t.skip('RELEASE_WORKFLOWS_CORE_DIR not available in this environment');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efetch-layer1-int-'));
  const distDir = path.join(tmpDir, 'dist');
  const specsDir = path.join(tmpDir, 'specs');

  // Step 1: Emit all 16 Layer-1 publish specs using real `cmd/plugin-pack emit-specs`.
  const emitRes = spawnSync(
    'go',
    [
      'run',
      './cmd/plugin-pack',
      'emit-specs',
      '--root',
      '.',
      '--out',
      distDir,
      '--specs-dir',
      specsDir,
    ],
    { cwd: REPO_ROOT, encoding: 'utf8' },
  );
  assert.equal(emitRes.status, 0, `emit-specs failed:\n${emitRes.stderr}`);

  const committedIndexRaw = fs.readFileSync(path.join(REPO_ROOT, 'registry', 'index.json'), 'utf8');
  const committedIndex = JSON.parse(committedIndexRaw);
  const mock = await startStatefulMockGitHub(committedIndexRaw);

  try {
    // Step 2: Run real CLI `--dry-run --json` across all 16 plugins against real Layer-1 core.
    const cliDryRun = await execNodeAsync(
      [CLI_PATH, '--core', realCoreDir, '--specs-dir', specsDir, '--dry-run', '--json'],
      {
        ...process.env,
        GITHUB_API_URL: mock.baseUrl,
        GITHUB_TOKEN: '',
        RELEASE_TOKEN: '',
        INDEX_REPO_TOKEN: '',
      },
    );
    assert.equal(cliDryRun.status, 0, `cli dry-run failed:\n${cliDryRun.stderr}`);
    assert.equal(mock.getMutations().length, 0, 'dry-run must perform zero remote mutations');

    const drySummary = JSON.parse(cliDryRun.stdout);
    assert.equal(drySummary.dryRun, true);
    assert.equal(drySummary.publishedCount, 16);
    assert.equal(drySummary.skippedCount, 0);

    // Verify exact parity of every single plugin's rendered artifact (integer size, sha256, url, format)
    // against both the packed zip on disk and committed registry/index.json schema.
    const committedById = new Map(committedIndex.plugins.map((p) => [p.id, p]));
    for (const item of drySummary.results) {
      assert.equal(item.versionPolicy.status, 'already-published-dry-run-only');
      const expectedPlugin = committedById.get(item.id);
      assert.ok(expectedPlugin, `missing ${item.id} in committed registry/index.json`);
      const expectedVersion = expectedPlugin.versions[0];
      const expectedArt = expectedVersion.artifacts[0];
      const renderedArt = item.entry.artifacts[0];
      const zipPath = path.join(distDir, `${item.id}-${item.version}-any.zip`);
      const zipBuf = fs.readFileSync(zipPath);
      const actualSha = crypto.createHash('sha256').update(zipBuf).digest('hex');

      assert.deepEqual(Object.keys(item.itemMeta), [
        'id',
        'name',
        'description',
        'kind',
        'capabilities',
        'modes',
        'latestVersion',
      ]);
      assert.deepEqual(Object.keys(item.entry), Object.keys(expectedVersion));
      assert.deepEqual(Object.keys(renderedArt), Object.keys(expectedArt));
      assert.equal(typeof renderedArt.size, 'number', `${item.id} artifact size must be a JSON number`);
      assert.ok(Number.isInteger(renderedArt.size), `${item.id} artifact size must be an integer`);
      assert.equal(renderedArt.size, zipBuf.length, `${item.id} size matches packed zip bytes`);
      assert.equal(renderedArt.sha256, actualSha, `${item.id} sha256 matches packed zip`);
      assert.equal(renderedArt.url, expectedArt.url, `${item.id} url parity`);
      assert.equal(renderedArt.os, expectedArt.os);
      assert.equal(renderedArt.arch, expectedArt.arch);
      assert.equal(renderedArt.format, 'zip');
      assert.equal(item.itemMeta.name, expectedPlugin.name);
      assert.equal(item.itemMeta.description, expectedPlugin.description);
      assert.equal(item.itemMeta.kind, expectedPlugin.kind);
      assert.deepEqual(item.itemMeta.capabilities, expectedPlugin.capabilities);
      assert.deepEqual(item.itemMeta.modes, expectedPlugin.modes);
      assert.equal(item.itemMeta.latestVersion, expectedPlugin.latestVersion);
      assert.equal(item.entry.protocolVersion, expectedVersion.protocolVersion);
      assert.deepEqual(item.entry.cliCompatibility, expectedVersion.cliCompatibility);
    }

    // Step 3: Load real Layer-1 core and simulate a live batch publish where ONLY `tavily` is bumped to 1.1.0.
    const core = await loadReleaseCore(realCoreDir);
    const apiClient = new core.GitHubApiClient({
      releaseToken: 'test-release-token-mock',
      apiBaseUrl: mock.baseUrl,
      probeAssetUrl: mock.probeAssetUrl,
    });

    const specs = loadSpecFiles(specsDir);
    const bumpedZipPath = path.join(distDir, 'tavily-1.1.0-any.zip');
    const origTavilyZip = fs.readFileSync(path.join(distDir, 'tavily-1.0.0-any.zip'));
    const bumpedBytes = Buffer.concat([origTavilyZip, Buffer.from('\n')]);
    fs.writeFileSync(bumpedZipPath, bumpedBytes);
    const expectedBumpedSha = crypto.createHash('sha256').update(bumpedBytes).digest('hex');

    const tavilySpec = specs.find((s) => s.id === 'tavily');
    tavilySpec.version = '1.1.0';
    tavilySpec.name = 'tavily-v1.1.0';
    tavilySpec.body = 'Official efetch provider plugin release tavily-v1.1.0';
    tavilySpec.assets = [bumpedZipPath];

    const liveBatch = await runReleasePlan({
      core,
      apiClient,
      specs,
      pluginId: '',
      dryRun: false,
      force: false,
      log: () => {},
    });

    assert.equal(liveBatch.skippedCount, 15);
    assert.equal(liveBatch.publishedCount, 1);
    const pubItem = liveBatch.results.find((r) => r.id === 'tavily');
    assert.equal(pubItem.action, 'published');
    assert.equal(pubItem.remoteVerification.ok, true);
    assert.deepEqual(pubItem.remoteVerification.verifiedHistoricalVersions, ['1.0.0']);

    // Verify exact committed registry/index.json schema!
    const updatedIndex = JSON.parse(mock.getIndexContent());
    assert.equal(updatedIndex.schemaVersion, 1);
    assert.equal(typeof updatedIndex.updatedAt, 'string');
    assert.equal(updatedIndex.plugins.length, 16);
    assert.deepEqual(
      updatedIndex.plugins.map((p) => p.id),
      [...updatedIndex.plugins.map((p) => p.id)].sort(),
    );

    const updatedTavily = updatedIndex.plugins.find((p) => p.id === 'tavily');
    assert.deepEqual(Object.keys(updatedTavily), [
      'id',
      'name',
      'description',
      'kind',
      'capabilities',
      'modes',
      'latestVersion',
      'versions',
    ]);
    assert.equal(updatedTavily.latestVersion, '1.1.0');
    assert.deepEqual(
      updatedTavily.versions.map((v) => v.version),
      ['1.0.0', '1.1.0'],
    );
    const v11 = updatedTavily.versions[1];
    assert.deepEqual(Object.keys(v11), [
      'version',
      'protocolVersion',
      'cliCompatibility',
      'publishedAt',
      'artifacts',
    ]);
    assert.equal(v11.protocolVersion, 1);
    assert.deepEqual(v11.artifacts[0], {
      os: 'any',
      arch: 'any',
      url: 'https://github.com/eucli-projects/eucli-fetch-plugins/releases/download/tavily-v1.1.0/tavily-1.1.0-any.zip',
      sha256: expectedBumpedSha,
      size: bumpedBytes.length,
      format: 'zip',
    });
    assert.equal(typeof v11.artifacts[0].size, 'number');

    // Step 4: Single-plugin live without force on already-published 1.1.0 MUST fail fast.
    await assert.rejects(
      () =>
        runReleasePlan({
          core,
          apiClient,
          specs,
          pluginId: 'tavily',
          dryRun: false,
          force: false,
          log: () => {},
        }),
      /必须严格大于/,
    );

    // Step 5: Single-plugin live WITH force=true on 1.1.0 overwrites cleanly without duplicating versions.
    const forced = await runReleasePlan({
      core,
      apiClient,
      specs,
      pluginId: 'tavily',
      dryRun: false,
      force: true,
      log: () => {},
    });
    assert.equal(forced.publishedCount, 1);
    const afterForce = JSON.parse(mock.getIndexContent());
    const afterForceTavily = afterForce.plugins.find((p) => p.id === 'tavily');
    assert.deepEqual(
      afterForceTavily.versions.map((v) => v.version),
      ['1.0.0', '1.1.0'],
    );

    // Step 6: Downgrade (1.0.0 < 1.1.0) MUST fail fast even with force=true!
    tavilySpec.version = '1.0.0';
    await assert.rejects(
      () =>
        runReleasePlan({
          core,
          apiClient,
          specs,
          pluginId: 'tavily',
          dryRun: false,
          force: true,
          log: () => {},
        }),
      /不允许回退/,
    );
  } finally {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
