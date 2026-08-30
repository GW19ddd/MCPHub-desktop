/**
 * gen-staging.mjs
 *
 * Reads the backend's production `dependencies` from the repository root
 * package.json and writes a self-contained `package.json` into
 * electron/staging. This lets `npm install --omit=dev` produce a flat
 * node_modules tree (avoiding pnpm symlinks that conflict with
 * electron-builder packaging).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(electronDir, '..');

const rootPkgPath = path.join(repoRoot, 'package.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));

const deps = rootPkg.dependencies || {};

const stagingPkg = {
  name: 'mcphub-staging',
  version: '1.0.0',
  private: true,
  dependencies: deps,
};

const stagingDir = path.join(electronDir, 'staging');
fs.mkdirSync(stagingDir, { recursive: true });
const stagingPkgPath = path.join(stagingDir, 'package.json');
fs.writeFileSync(stagingPkgPath, JSON.stringify(stagingPkg, null, 2) + '\n', 'utf8');

console.log(`[gen-staging] Wrote ${stagingPkgPath}`);
console.log(`[gen-staging] ${Object.keys(deps).length} production dependencies copied.`);
