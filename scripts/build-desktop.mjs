/**
 * Build the desktop application.
 *
 * This wrapper exists for two reasons, both of them about keeping
 * electron-builder away from the repository.
 *
 * 1. CACHES. Electron and electron-builder cache their toolchains under the
 *    user profile by default — on Windows, C:\Users\<name>\AppData\Local,
 *    which is usually the system drive and usually the one with least room.
 *    They run to several hundred megabytes and nothing in the project hints
 *    that building it filled up C:. They are pointed at `dev-cache/` inside
 *    the repo instead, which git ignores.
 *
 * 2. STAGING. electron-builder runs an "install production dependencies" step
 *    inside the app directory. In an npm workspace that reifies the *root*
 *    tree and prunes every devDependency — including app-builder-bin, the
 *    binary electron-builder is in the middle of invoking. It deletes its own
 *    toolchain halfway through and then fails with ENOENT on it.
 *
 *    So nothing is packaged from inside the workspace. The three files the
 *    desktop app actually consists of — the main process, the preload, and
 *    the built web bundle — are copied into a standalone directory whose
 *    package.json declares no dependencies whatsoever. That step then has
 *    nothing to install and nothing to prune, and it cannot reach the repo.
 *
 *   npm run desktop          # installer + portable exe
 *   npm run desktop:dir      # unpacked app folder, much faster
 *
 * A NOTE ON SIGNING. electron-builder downloads a code-signing toolchain that
 * contains macOS symlinks, and unpacking those on Windows needs a privilege
 * an ordinary account does not hold, so the step fails with "Cannot create
 * symbolic link". The application itself is already built and complete at
 * that point -- only the signature is missing, and an unsigned build is what
 * an in-person demo runs anyway. To get past it and produce the NSIS
 * installer, turn on Windows Developer Mode (Settings > System > For
 * developers), which permits symlink creation, or run the build elevated.
 */

import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';

/** Caches live inside the repository (git ignores them), never under the user profile. */
const cacheRoot = process.env['FACTORYOS_CACHE_DIR'] ?? resolve(root, 'dev-cache');
const electronCache = join(cacheRoot, 'electron');
const builderCache = join(cacheRoot, 'electron-builder');
/* The stage must sit outside the workspace (see STAGING above), so it goes
 * to the system temp folder, and is removed when the build ends: a few
 * megabytes, there only while electron-builder runs. */
const stage = join(tmpdir(), 'factoryos-desktop-stage');

const webDist = join(root, 'apps', 'web', 'dist');
const desktopDir = join(root, 'apps', 'desktop');

if (!existsSync(join(webDist, 'index.html'))) {
  console.error(
    `No web build found at ${webDist}.\n` +
      `Run "npm run build -w @factoryos/web" first, or use "npm run desktop", which does it for you.`,
  );
  process.exit(1);
}

/* The electron version is pinned in the staged manifest rather than resolved
 * from node_modules, because the staging directory deliberately has none. */
const electronVersion = JSON.parse(
  await import('node:fs').then((fs) => fs.promises.readFile(join(desktopDir, 'package.json'), 'utf8')),
).devDependencies.electron;

/* ---- stage ------------------------------------------------------------- */

rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

cpSync(join(desktopDir, 'main.cjs'), join(stage, 'main.cjs'));
cpSync(join(desktopDir, 'preload.cjs'), join(stage, 'preload.cjs'));
cpSync(webDist, join(stage, 'dist'), { recursive: true });

const manifest = {
  name: 'factoryos',
  productName: 'FactoryOS',
  version: '0.1.0',
  description: 'FactoryOS — cost accounting intelligence. Cost, traced.',
  author: 'Aryan Lomte',
  main: 'main.cjs',
  // No dependencies, by design. See the note at the top of this file.
  build: {
    appId: 'in.factoryos.app',
    productName: 'FactoryOS',
    electronVersion,
    directories: { output: join(desktopDir, 'release') },
    files: ['main.cjs', 'preload.cjs', 'dist/**/*'],
    win: { target: ['nsis', 'portable'] },
    nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
    // Nothing native is bundled, so there is nothing to rebuild.
    npmRebuild: false,
    nodeGypRebuild: false,
  },
};

writeFileSync(join(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log('FactoryOS desktop build');
console.log(`  staged at      ${stage}`);
console.log(`  electron       ${electronVersion}`);
console.log(`  electron cache ${electronCache}`);
console.log(`  builder cache  ${builderCache}`);
console.log(`  output         ${join(desktopDir, 'release')}`);
console.log();

/* ---- package ------------------------------------------------------------ */

for (const dir of [electronCache, builderCache]) mkdirSync(dir, { recursive: true });

const builder = join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');

const child = spawn(process.execPath, [builder, ...process.argv.slice(2)], {
  cwd: stage,
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_CACHE: electronCache,
    ELECTRON_BUILDER_CACHE: builderCache,
  },
  shell: false,
});

child.on('exit', (code) => {
  rmSync(stage, { recursive: true, force: true });
  process.exit(code ?? 1);
});
