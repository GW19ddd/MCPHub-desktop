# MCPHub Desktop

An Electron portable desktop app for MCPHub. It bundles the MCPHub backend and
dashboard into a single double-clickable `MCPHub-1.0.0-portable.exe` that
starts the embedded backend automatically and auto-logs into the dashboard.

This directory is an isolated npm/TypeScript project (independent `package.json`)
so it does not pollute the repository root. It never modifies `src/`,
`frontend/src/`, or the root `package.json`.

## What this is

- **Electron main process** forks the compiled backend (`dist/index.js`) using
  `ELECTRON_RUN_AS_NODE=1` and injects `PORT`, `MCPHUB_SETTING_PATH`,
  `ADMIN_PASSWORD` environment variables.
- Config and runtime data live under `%APPDATA%\MCPHub` (e.g.
  `C:\Users\<you>\AppData\Roaming\MCPHub`).
- A tray icon, status bar, and log drawer are injected into the dashboard page.

## Requirements

- Node.js 18+ (pnpm available at the repo root).
- Run from the repository root so the backend/frontend build commands resolve.

## How to build

```powershell
node electron/scripts/build-desktop.mjs
```

This runs (in order): `pnpm backend:build` → `pnpm frontend:build` →
`pnpm --dir electron build` → generates `electron/staging` production
dependencies → `electron-builder` (portable target).

## Output

- Portable exe: `electron/release/MCPHub-1.0.0-portable.exe`

## Where data lives

- App data & settings: `%APPDATA%\MCPHub` (contains `app-config.json`,
  `mcp_settings.json`, and logs).

## Development

To run from source inside this directory (before the app is fully assembled):

```powershell
cd electron
npm install
node scripts/gen-icon.mjs        # generate assets/icon.png + icon.ico
npx electron dist/main.js        # requires dist/main.js to exist (built by `pnpm --dir electron build`)
```

> Note: until the main-process assembly is complete, `dist/main.js` does not
> exist yet, so `npx electron dist/main.js` will fail. Build the whole portable
> app with `node electron/scripts/build-desktop.mjs` once all tasks are done.

## Scripts

| Script | Purpose |
| ------ | ------- |
| `node electron/scripts/build-desktop.mjs` | Full portable build (backend + frontend + electron + package) |
| `node electron/scripts/gen-staging.mjs` | Generate `electron/staging/package.json` from root dependencies |
| `node electron/scripts/gen-icon.mjs` | Generate `assets/icon.png` and `assets/icon.ico` |
