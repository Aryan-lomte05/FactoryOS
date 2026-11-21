/**
 * Build the desktop application.
 *
 * A thin wrapper around electron-builder that exists for one reason: to keep
 * every byte this build downloads or writes on the same drive as the project.
 *
 * By default Electron and electron-builder cache their toolchains under the
 * user profile — on Windows that is C:\Users\<name>\AppData\Local, which is
 * usually the system drive and usually the one with least room. The caches
 * run to several hundred megabytes and are invisible: nothing in the project
 * hints that building it filled up C:. Pointing them at a directory beside
 * the repo makes the cost visible and puts it where there is space for it.
 *
 *   node scripts/build-desktop.mjs            # installer + portable exe
 *   node scripts/build-desktop.mjs --dir      # unpacked, much faster
 */

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Caches live beside the repository, not under the user profile.
 * `FACTORYOS_CACHE_DIR` overrides it for anyone whose project drive is small.
 */
const cacheRoot = process.env['FACTORYOS_CACHE_DIR'] ?? resolve(root, '..', 'dev-cache');
const electronCache = join(cacheRoot, 'electron');
const builderCache = join(cacheRoot, 'electron-builder');

for (const dir of [electronCache, builderCache]) mkdirSync(dir, { recursive: true });

const passthrough = process.argv.slice(2);

console.log(`FactoryOS desktop build`);
console.log(`  project        ${root}`);
console.log(`  electron cache ${electronCache}`);
console.log(`  builder cache  ${builderCache}`);
console.log();

const isWindows = process.platform === 'win32';

const child = spawn(
  isWindows ? 'npx.cmd' : 'npx',
  ['electron-builder', ...passthrough],
  {
    cwd: join(root, 'apps', 'desktop'),
    stdio: 'inherit',
    // Node 22 refuses to spawn a .cmd without a shell (EINVAL). Everything
    // passed through here is our own argv, not user input, so this is safe.
    shell: isWindows,
    env: {
      ...process.env,
      ELECTRON_CACHE: electronCache,
      ELECTRON_BUILDER_CACHE: builderCache,
      // electron-builder writes unpacked output here before packaging.
      TMPDIR: process.env['TMPDIR'] ?? join(cacheRoot, 'tmp'),
    },
  },
);

child.on('exit', (code) => process.exit(code ?? 1));
