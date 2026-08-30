# MCPHub Desktop App — Design

Date: 2026-08-30
Status: Approved

## 1. Goal

Ship a portable Windows desktop app for MCPHub that opens directly (double-click
`.exe`), with zero dependency on the user's Node/pnpm/port/process environment.
The app embeds the MCPHub backend (compiled `dist/index.js`) and the built
frontend (`frontend/dist`), auto-logs-in, and provides a tray + status bar +
log panel.

## 2. Constraints

- Portable single-file EXE (electron-builder `portable` target).
- Target machine has NO Node.js / pnpm. Only the bundled Electron runtime.
- Backend must run as a child process (isolation, restartable, observable logs).
- Config/data must live in `%APPDATA%\MCPHub` (portable dir is read-only/rebuildable).
- Do NOT modify existing backend source (except the already-committed
  `scripts/dev-backend.js` fix). All new code lives under `electron/`.

## 3. Architecture

### 3.1 Process model

```
Electron main process (electron/dist/main.js)
  ├─ spawns backend child: ELECTRON_RUN_AS_NODE=1 <electron> dist/index.js
  │     env: PORT=<freePort>, MCPHUB_SETTING_PATH=%APPDATA%\MCPHub,
  │          ADMIN_PASSWORD=<from app-config.json | generated>,
  │          NODE_ENV=production
  ├─ pipes child stdout/stderr -> ring buffer (last 2000 lines) -> IPC
  ├─ polls GET /health until 200, then POST /api/auth/login (admin/<pw>)
  ├─ saves JWT to memory; injects into dashboard page via preload on load
  ├─ BrowserWindow -> http://localhost:<port> (dashboard served by backend)
  ├─ Tray: show window / open in browser / toggle log panel / autostart / quit
  └─ on quit: kill backend child (no orphans)
```

### 3.2 Data locations (`%APPDATA%\MCPHub`)

| File | Purpose |
| --- | --- |
| `mcp_settings.json` | MCPHub settings (servers, users, groups, OAuth) |
| `data/` | Runtime data dir (backups, temp) |
| `app-config.json` | Desktop app state: adminPassword, lastPort, autoLogin, autostart |

First run: copy packaged default `mcp_settings.json` into `%APPDATA%\MCPHub`
if absent; generate admin password, store in `app-config.json`, pass via
`ADMIN_PASSWORD` so backend seeds `admin` user on first boot.

### 3.3 Port policy

Probe 3000..3010, pick first free port; persist `lastPort` in app-config.
Backend `PORT` env set accordingly.

### 3.4 Auto-login

- First boot: password from app-config (or generated) -> login succeeds.
- Subsequent: reuse stored JWT; if 401, re-login with stored password;
  if that fails, show login page for manual entry.
- Injection: preload script waits for `did-finish-load`, sets
  `localStorage.setItem(<authKey>, token)` then reloads once. Auth key must
  match the dashboard's storage key (verified against `frontend/src`).

### 3.5 UI shell (injected, style-isolated)

- Status bar: fixed bottom-right chip (shadow DOM): backend port, state
  (running/stopped), MCP connected/total count (polled via authenticated API
  from main process, pushed over IPC), settings path tooltip.
- Log drawer: click chip -> drawer listing ring-buffer tail live; auto-scroll;
  clear + copy buttons. Opened via IPC, not part of dashboard React tree.
- Window close (X) -> hide to tray (first run shows a one-time toast hint).

### 3.6 Tray & autostart

- Tray menu: Show window / Open in browser / Logs / Autostart (checkbox) / Quit.
- Autostart: `app.setLoginItemSettings({ openAtLogin, args:['--hidden'] })`.
  Launched with `--hidden` -> tray-only, no window.

### 3.7 IPC surface (preload exposes `window.mcphub`)

| Channel | Direction | Payload |
| --- | --- | --- |
| `mcphub:status` | main->renderer | `{ port, state, pid, connected, total, uptime, settingsPath }` (throttled 1s) |
| `mcphub:log` | main->renderer | `{ lines: string[] }` (batched) |
| `mcphub:log:clear` | renderer->main | - |
| `mcphub:quit` | renderer->main | - (tray Quit) |
| `mcphub:open-external` | renderer->main | url (browser) |

## 4. Build & packaging

- Script `pnpm desktop:build`:
  1. `pnpm backend:build` (tsc -> dist/)
  2. `pnpm frontend:build` (vite -> frontend/dist)
  3. compile `electron/` via `tsc -p electron/tsconfig.json` -> `electron/dist/`
  4. stage production node_modules with hoisted layout (pnpm issue: symlinks;
     use `pnpm deploy` or npm install --omit=dev into staging) under
     `electron/resources/app/node_modules`
  5. `electron-builder --config electron/electron-builder.yml`
     - `portable` target, `extraResources` for dist/ + frontend/dist +
       default mcp_settings.json
- App icon: generate simple PNG/ICO under `electron/assets/`.

## 5. Error handling

- Backend exits unexpectedly: show tray balloon + status bar "stopped",
  offer Restart (respawn with same port) or Quit.
- Port probe exhausted: error dialog.
- Login fails repeatedly: surface login page (manual auth still works).
- MCP external servers missing (uvx etc.): backend logs error; app unaffected;
  visible in log drawer.

## 6. Testing

- Unit (jest, `electron/` focused, no Electron): port probe, ring buffer,
  login token manager (mocked fetch), app-config read/write.
- Manual checklist: first-run on clean machine (no Node), autostart,
  tray quit kills backend, log drawer shows MCP connect lines, upgrade keeps
  `%APPDATA%\MCPHub` config.
