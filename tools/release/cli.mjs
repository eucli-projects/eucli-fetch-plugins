#!/usr/bin/env node
/**
 * CLI entrypoint for the eucli-fetch-plugins Layer-2 release driver.
 * Loads Layer-1 `eucli-projects/release-workflows` dynamically from `--core`
 * and executes single-plugin or batch releases from emitted JSON publish specs.
 */
import { loadReleaseCore, loadSpecFiles, runReleasePlan } from './driver.mjs';

function printUsage() {
  console.log(`Usage:
  node tools/release/cli.mjs --core <release-workflows-dir> --specs-dir <dir> [options]

Options:
  --core <dir>            Path to checked-out Layer-1 eucli-projects/release-workflows
  --specs-dir <dir>       External directory containing emitted Layer-1 JSON specs
  --plugin <id>           Target single plugin ID (omit to run batch mode for all specs)
  --dry-run               Verify against remote index without mutating GitHub Releases or index
  --force                 Force-overwrite same-version Release assets & index snapshot
  --skip-remote-verify    Explicitly skip post-publish remote index verification
  --json                  Print machine-readable JSON summary to stdout
  -h, --help              Show this help message`);
}

function takeValue(argv, index, flag) {
  const val = argv[index];
  if (val === undefined || val.startsWith('--')) {
    throw new Error(`参数 ${flag} 缺少值`);
  }
  return val;
}

function parseArgs(argv) {
  const opts = {
    coreDir: '',
    specsDir: '',
    pluginId: '',
    dryRun: false,
    force: false,
    skipRemoteVerify: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--core':
        opts.coreDir = takeValue(argv, ++i, '--core');
        break;
      case '--specs-dir':
        opts.specsDir = takeValue(argv, ++i, '--specs-dir');
        break;
      case '--plugin':
        opts.pluginId = takeValue(argv, ++i, '--plugin');
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--skip-remote-verify':
        opts.skipRemoteVerify = true;
        break;
      case '--json':
        opts.json = true;
        break;
      default:
        throw new Error(`未知参数：${arg}`);
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }
  if (!opts.coreDir) {
    throw new Error('必须提供 --core <release-workflows-dir>');
  }
  if (!opts.specsDir) {
    throw new Error('必须提供 --specs-dir <dir>');
  }

  const core = await loadReleaseCore(opts.coreDir);
  const specs = loadSpecFiles(opts.specsDir);
  const apiClient = new core.GitHubApiClient();
  const logger = opts.json ? (line) => console.error(line) : (line) => console.log(line);

  const summary = await runReleasePlan({
    core,
    apiClient,
    specs,
    pluginId: opts.pluginId,
    dryRun: opts.dryRun,
    force: opts.force,
    skipRemoteVerify: opts.skipRemoteVerify,
    log: logger,
  });

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    const label = summary.dryRun ? 'DRY-RUN COMPLETE' : 'RELEASE COMPLETE';
    console.log(
      `[${label}] mode=${summary.mode} published=${summary.publishedCount} skipped=${summary.skippedCount}`,
    );
  }
}

main().catch((err) => {
  const code = err?.code ? `[${err.code}] ` : '';
  console.error(`ERROR: ${code}${err?.message || String(err)}`);
  process.exit(1);
});
