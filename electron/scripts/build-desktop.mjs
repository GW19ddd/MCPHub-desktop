/**
 * build-desktop.mjs
 *
 * Orchestrates the full MCPHub desktop build:
 *   1. backend:build (tsc -> dist/)
 *   2. frontend:build (vite -> frontend/dist/)
 *   3. electron tsc (electron/src -> electron/dist)
 *   4. staging production dependencies (flat node_modules via npm)
 *   5. electron-builder portable target
 *
 * Any failing step prints a clear error and exits non-zero.
 */
import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(electronDir, '..');

const IS_WIN = process.platform === 'win32';

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: IS_WIN,
    ...opts,
  });
  if (result.error) {
    throw new Error(`Failed to spawn ${cmd}: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited with code ${result.status}`);
  }
}

function step(name, fn) {
  console.log(`\n[build-desktop] === ${name} ===`);
  try {
    fn();
  } catch (err) {
    console.error(`\n[build-desktop] ERROR in step "${name}":`, err.message);
    process.exit(1);
  }
}

step('backend build (tsc -> dist/)', () => {
  // Spawning pnpm on Windows requires shell:true (Node>=24 has a spawn
  // EINVAL bug for .cmd shims). See scripts/dev-backend.js for the same fix.
  run('pnpm', ['backend:build'], { cwd: repoRoot });
});

step('frontend build (vite -> frontend/dist/)', () => {
  run('pnpm', ['frontend:build'], { cwd: repoRoot });
});

step('electron build (tsc -> electron/dist)', () => {
  run('pnpm', ['--dir', 'electron', 'build'], { cwd: repoRoot });
});

step('staging production dependencies', () => {
  run('node', ['electron/scripts/gen-staging.mjs'], { cwd: repoRoot });

  const stagingDir = path.join(electronDir, 'staging');
  if (!fs.existsSync(stagingDir)) {
    throw new Error(`staging dir missing after gen-staging: ${stagingDir}`);
  }
  run('npm', ['install', '--omit=dev', '--no-package-lock', '--no-audit', '--no-fund'], {
    cwd: stagingDir,
  });
});

step('electron-builder (portable)', () => {
  // shell:true on Windows for the same pnpm/npm .cmd spawn bug.
  run('npx', ['electron-builder', '--config', 'electron-builder.yml', '--publish', 'never'], {
    cwd: electronDir,
  });
});

console.log('\n[build-desktop] Done.');
