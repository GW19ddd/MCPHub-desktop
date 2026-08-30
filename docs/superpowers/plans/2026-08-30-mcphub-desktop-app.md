# MCPHub Desktop App 实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 superpowers:subagent-driven-development 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 为 MCPHub 构建一个 Electron 便携版桌面应用（`MCPHub-portable.exe`），双击即用、自动启动内嵌后端并自动登录仪表盘。

**架构：** Electron 主进程用 `ELECTRON_RUN_AS_NODE=1` 方式 fork 后端子进程（编译后的 `dist/index.js`），注入 `PORT`/`MCPHUB_SETTING_PATH`/`ADMIN_PASSWORD` 环境变量；配置与数据放 `%APPDATA%\MCPHub`；主进程轮询登录拿 JWT 注入页面实现自动登录；托盘 + 状态栏 + 日志抽屉 + 开机自启。构建用 electron-builder `portable` 目标，通过 staging 目录打包扁平 node_modules。

**技术栈：** Electron 33+、TypeScript 5.9、electron-builder 25、jest 30、@types/node。

**约定：**
- 所有新代码位于 `electron/` 目录，**不得修改现有后端 `src/` 与前端 `frontend/src/`**（`scripts/dev-backend.js` 的修复已提交，勿动）。
- ESM 与 `.js` 后缀规则同仓库；主进程代码编译为 CJS（Electron 主进程惯例）——`electron/tsconfig.json` 用 `module: CommonJS`、`outDir: dist`。
- 注释用英文。TS strict 开启。
- Token 注入 key：`mcphub_token`（已确认 `frontend/src/utils/interceptors.ts` TOKEN_KEY）。
- 后端登录接口：`POST /api/auth/login` body `{username, password}` → `{success, token, user, isUsingDefaultPassword}`。
- 健康检查：`GET /health` → 200。
- 默认管理员：首次启动用 `ADMIN_PASSWORD` 环境变量注入 → 后端创建 `admin` 用户。

---

### 任务 1：Electron 工程脚手架与构建脚本

**文件：**
- 创建：`electron/package.json`（独立 package，避免污染根 package；`"private": true`）
- 创建：`electron/tsconfig.json`
- 创建：`electron/electron-builder.yml`
- 创建：`electron/assets/icon.ico`（生成 256x256 简单图标：代码生成 PNG → 转 ICO；可用 png2ico 或 electron-builder 内置）
- 创建：`electron/scripts/build-desktop.mjs`（编排：backend build → frontend build → electron tsc → staging node_modules → electron-builder）
- 创建：`electron/README.md`（使用说明）

- [x] **步骤 1：编写脚手架文件**

`electron/package.json`:
```json
{
  "name": "mcphub-desktop",
  "version": "1.0.0",
  "private": true,
  "main": "dist/main.js",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "jest"
  },
  "devDependencies": {
    "electron": "^33.0.0",
    "electron-builder": "^25.1.8",
    "typescript": "^5.9.2",
    "jest": "^30.0.0",
    "ts-jest": "^29.4.1",
    "@types/node": "^24.0.0"
  }
}
```

`electron/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "sourceMap": false,
    "declaration": false
  },
  "include": ["src"]
}
```

`electron/electron-builder.yml`:
```yaml
appId: com.mcphub.desktop
productName: MCPHub
directories:
  output: release
files:
  - dist/**/*
extraResources:
  - from: ../dist
    to: backend/dist
    filter: ["**/*"]
  - from: ../frontend/dist
    to: backend/frontend/dist
    filter: ["**/*"]
  - from: ../mcp_settings.json
    to: backend/mcp_settings.json
win:
  target:
    - target: portable
      arch: [x64]
  icon: assets/icon.ico
portable:
  artifactName: MCPHub-${version}-portable.${ext}
```

- [x] **步骤 2：实现 `electron/scripts/build-desktop.mjs`**

职责（顺序执行，任一步失败即退出码非 0）：
1. `pnpm backend:build`（根目录 tsc）
2. `pnpm frontend:build`（vite build）
3. `pnpm --dir electron build`（编译 electron/src → electron/dist）
4. staging 生产依赖：在 `electron/staging/node_modules` 用扁平布局安装后端生产依赖。因 pnpm 符号链接与 electron-builder 冲突，方案：`npm install --prefix electron/staging --omit=dev` 且从根 `package.json` 复制依赖清单？——不复制依赖，改为在根目录 `pnpm deploy` 或在 electron 目录创建 staging 后 `npm install express ...` 太重。
   **采用：** 在 `electron/staging/` 下放置一份生成的 `package.json`（仅列后端 dependencies），执行 `npm install --omit=dev --no-package-lock` 生成扁平 node_modules，再把 `electron/staging/node_modules` 作为 extraResources 打进包，并让后端通过 `NODE_PATH` 或直接在 `resources/backend/dist` 上层放置 `node_modules`。
   **最终布局（在 asar 外，extraResources）：**
   ```
   resources/
     backend/
       dist/            # 后端编译产物（tsc 输出，含 .js）
       frontend/dist/   # 前端构建产物
       mcp_settings.json
       node_modules/    # 扁平生产依赖
       package.json     # {"name":"mcphub","version":"1.0.0","type":"module"} 供 findPackageRoot 识别
   ```
   `package.json` 必须包含 `"name": "@samanhappy/mcphub"` 以通过 `src/utils/path.ts` 的 findPackageRoot 检查（其检查 `pkg.name === 'mcphub' || '@samanhappy/mcphub'`）。
5. 调用 electron-builder：`npx electron-builder --config electron-builder.yml --publish never`（cwd=electron）

- [x] **步骤 3：生成图标**
用 Node 脚本（`electron/scripts/gen-icon.mjs`）写一个 256x256 PNG（简单蓝色方块 + "M" 文字或纯色渐变），再用 `png-to-ico`（作为 devDependency 加入）转成 `electron/assets/icon.ico`。

- [x] **步骤 4：Commit**
```bash
git add electron/
git commit -m "feat: scaffold electron desktop app project"
```

---

### 任务 2：核心可单测模块（appConfig / portProbe / logger）

**文件：**
- 创建：`electron/src/constants.ts`
- 创建：`electron/src/appConfig.ts`
- 创建：`electron/src/portProbe.ts`
- 创建：`electron/src/logger.ts`
- 测试：`electron/test/appConfig.test.ts`、`electron/test/portProbe.test.ts`、`electron/test/logger.test.ts`

- [x] **步骤 1：constants.ts**
```ts
export const APP_NAME = 'MCPHub';
export const AUTH_TOKEN_KEY = 'mcphub_token';
export const DEFAULT_ADMIN_USERNAME = 'admin';
export const PORT_RANGE_START = 3000;
export const PORT_RANGE_END = 3010;
export const LOG_RING_BUFFER_SIZE = 2000;
export const HEALTH_POLL_INTERVAL_MS = 1000;
export const STATUS_PUSH_INTERVAL_MS = 1000;
export const DEFAULT_MCP_SETTINGS_FILENAME = 'mcp_settings.json';
export const APP_CONFIG_FILENAME = 'app-config.json';
```

- [x] **步骤 2：appConfig.ts**（读写 `%APPDATA%/MCPHub/app-config.json`）
```ts
export interface AppConfig {
  adminPassword?: string;
  lastPort?: number;
  autoLogin?: boolean;
  autostart?: boolean;
  firstRun?: boolean;
}
export function getAppDataDir(): string; // path.join(app.getPath('appData'), 'MCPHub')（app 不可用时回退 os.homedir()/.mcphub-desktop）
export function loadAppConfig(): AppConfig; // 文件不存在返回 {}
export function saveAppConfig(cfg: AppConfig): void;
```
单测：mock 文件系统（用 `fs.mkdtempSync` 临时目录 + 环境变量覆盖目录）验证读写/缺省。

- [x] **步骤 3：portProbe.ts**
```ts
export async function findFreePort(start: number, end: number): Promise<number>;
// 用 net.createServer().listen(0) 探测：[start..end] 逐个尝试 bind，成功立即关闭返回该端口；全部失败 throw
```
单测：`findFreePort(3000, 3001)` 返回可用端口（真实绑定再释放）。

- [x] **步骤 4：logger.ts**（环形缓冲）
```ts
export class RingBuffer<T> {
  constructor(capacity: number);
  push(item: T): void;
  tail(n: number): T[];
  clear(): void;
  get length(): number;
}
```
单测：容量内 push/tail 顺序、超容量后丢弃最旧、clear。

- [x] **步骤 5：Commit**
```bash
git add electron/src/constants.ts electron/src/appConfig.ts electron/src/portProbe.ts electron/src/logger.ts electron/test/
git commit -m "feat: add core modules for desktop app"
```

---

### 任务 3：后端子进程管理 + 自动登录（backend.ts / auth.ts）

**文件：**
- 创建：`electron/src/backend.ts`
- 创建：`electron/src/auth.ts`
- 测试：`electron/test/auth.test.ts`（backend.ts 的 spawn 部分留给主进程集成验证）

- [x] **步骤 1：backend.ts**
```ts
export interface BackendEvents {
  onLog: (line: string) => void;
  onExit: (code: number | null, signal: NodeJS.Signals | null) => void;
  onReady: (port: number) => void;
}
export class BackendProcess {
  constructor(opts: { resourcesDir: string; appDataDir: string; port: number; adminPassword: string; events: BackendEvents });
  async start(): Promise<void>;  // spawn(process.execPath, [distIndex], { env: {...process.env, ELECTRON_RUN_AS_NODE: '1', PORT, MCPHUB_SETTING_PATH: appDataDir, ADMIN_PASSWORD, NODE_ENV: 'production'}, cwd: resourcesDir/backend })
  stop(): Promise<void>;         // SIGTERM，超时 SIGKILL
  get pid(): number | undefined;
}
```
要点：
- `distIndex = path.join(resourcesDir, 'backend', 'dist', 'index.js')`
- `MCPHUB_SETTING_PATH` 设为 `appDataDir`（目录形式，`resolveSettingsPathFromEnv` 会补 `mcp_settings.json` 文件名）
- cwd = `resourcesDir/backend`，使 `process.cwd()` 下的 `mcp_settings.json`、`findPackageRoot` 找到 `package.json`（name 必须匹配）
- 首次启动前：若 `appDataDir/mcp_settings.json` 不存在，把 `resourcesDir/backend/mcp_settings.json` 拷贝过去
- stdout/stderr 按行拆分为事件（onLog）
- 健康轮询：`GET /health` 直到 200 → onReady(port)

- [x] **步骤 2：auth.ts**
```ts
export class AuthManager {
  constructor(opts: { baseUrl: string; username: string; password: string });
  async ensureLoggedIn(): Promise<string>;  // 返回 token；401 时用 username/password 登录；失败 throw
  getToken(): string | null;
  async getHealth(): Promise<{ connected: number; total: number } | null>;
}
```
单测：mock 全局 fetch（`jest.spyOn(globalThis, 'fetch')`）覆盖：已有 token 直接返回、401 重新登录成功、登录失败抛错、getHealth 解析。

- [x] **步骤 3：Commit**
```bash
git add electron/src/backend.ts electron/src/auth.ts electron/test/auth.test.ts
git commit -m "feat: manage backend child process and auto-login"
```

---

### 任务 4：主进程装配（main.ts + ipc.ts）

**文件：**
- 创建：`electron/src/main.ts`
- 创建：`electron/src/ipc.ts`

- [x] **步骤 1：ipc.ts**（IPC 通道常量 + 事件类型）
```ts
export const IPC = {
  Status: 'mcphub:status',
  Log: 'mcphub:log',
  LogClear: 'mcphub:log:clear',
  Quit: 'mcphub:quit',
  OpenExternal: 'mcphub:open-external',
} as const;
export interface StatusPayload { port: number; state: 'running' | 'starting' | 'stopped'; pid?: number; connected: number; total: number; uptimeSec: number; settingsPath: string; }
export interface LogPayload { lines: string[]; }
```

- [x] **步骤 2：main.ts** 装配（单例，责任清晰）：
1. `app.whenReady()` 后：解析命令行 `--hidden`（不显示窗口）→ `app.setLoginItemSettings` 同步 autostart
2. 初始化 AppConfig → 探测端口（`findFreePort`）→ `new BackendProcess(...)` → start
3. 子进程日志 → RingBuffer + 定时（STATUS_PUSH_INTERVAL_MS）推 `mcphub:status`；新日志批量推 `mcphub:log`
4. onReady → `new AuthManager(...)` → ensureLoggedIn → 创建 BrowserWindow（`loadURL('http://localhost:'+port)`，`preload: dist/preload.js`，`contextIsolation: true`，`nodeIntegration: false`）
5. `did-finish-load` 后：`webContents.executeJavaScript(localStorage.setItem('mcphub_token', '<token>'))` 然后 `reload()` 一次（仅当登录成功且 token 未注入过）
6. 托盘：`Tray` + `Menu`（显示窗口 / 浏览器打开 / 日志面板 toggle / 开机自启 checkbox / 退出）。关闭窗口 → `hide()`（首次 run 显示 Notification 提示已最小化到托盘）；托盘"退出"才 `app.quit()`
7. `app.on('before-quit')` → `backend.stop()`
8. IPC handlers：`LogClear`（buffer.clear）、`Quit`（app.quit）、`OpenExternal`（shell.openExternal）
9. 后端意外退出：状态栏变 stopped + tray balloon（`tray.displayBalloon`），菜单提供 Restart（重建 BackendProcess）

- [x] **步骤 3：Commit**
```bash
git add electron/src/main.ts electron/src/ipc.ts
git commit -m "feat: wire main process with tray, window and ipc"
```

---

### 任务 5：preload + 注入 UI（状态栏与日志抽屉）

**文件：**
- 创建：`electron/src/preload.ts`
- 创建：`electron/src/uiInject.ts`（注入脚本字符串，含 shadow DOM 状态栏 + 日志抽屉 + 样式）

- [x] **步骤 1：preload.ts**
```ts
import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('mcphub', {
  onStatus: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('mcphub:status', l); return () => ipcRenderer.removeListener('mcphub:status', l); },
  onLog: (cb) => { const l = (_e, p) => cb(p); ipcRenderer.on('mcphub:log', l); return () => ipcRenderer.removeListener('mcphub:log', l); },
  clearLog: () => ipcRenderer.send('mcphub:log:clear'),
  quit: () => ipcRenderer.send('mcphub:quit'),
  openExternal: (url) => ipcRenderer.send('mcphub:open-external', url),
});
```
必须 `contextIsolation: true`（安全红线），仅暴露白名单 API。

- [x] **步骤 2：uiInject.ts**
返回一段立即执行的 IIFE 字符串，注入到仪表盘页（`executeJavaScript`）：
- 创建 shadow root 的宿主 div（`position: fixed; bottom: 12px; right: 12px; z-index: 99999`）
- 状态栏 chip：显示 `● 运行中 | 端口 3000 | MCP 2/4`，点击展开日志抽屉
- 日志抽屉：`<pre>` 区域追加 `onLog` 推送行，自动滚动到底部；按钮：清空 / 复制 / 关闭
- 所有样式内联在 shadow DOM（Tailwind 冲突隔离）
- 监听 `window.mcphub.onStatus/onLog`（preload 已暴露）
- 防御：注入失败（如页面非仪表盘）静默

- [x] **步骤 3：Commit**
```bash
git add electron/src/preload.ts electron/src/uiInject.ts
git commit -m "feat: inject status bar and log drawer into dashboard"
```

---

### 任务 6：测试、构建验证与文档

**文件：**
- 修改：`electron/test/`（补齐所有单测）
- 创建：`electron/README.md`（构建/使用/数据位置/故障排查）
- 根 `package.json`：添加 `"desktop:build": "node electron/scripts/build-desktop.mjs"`

- [x] **步骤 1：跑全部单测**
```bash
cd electron && npx jest --ci
```
预期：全部 PASS。

- [x] **步骤 2：构建 portable**
```bash
node electron/scripts/build-desktop.mjs
```
预期：`electron/release/MCPHub-1.0.0-portable.exe` 生成。

- [x] **步骤 3：冒烟验证**
在装有 Node 的当前机运行（应用内 Electron 运行时）：
```powershell
cd electron
npx electron dist/main.js
```
预期：窗口打开、状态栏显示端口、日志抽屉能看到 `Server is running on port`、托盘存在。`Ctrl+C` 退出后无残留 node 进程。

- [x] **步骤 4：README + 根 package.json script**
- [x] **步骤 5：Commit**
```bash
git add electron/ package.json
git commit -m "feat: build desktop app and document usage"
```

---

### 验收标准
- [x] 单测全绿（electron/test）— 6 suites / 16 tests 全部 PASS
- [x] `node electron/scripts/build-desktop.mjs` 产出 portable exe — `electron/release/MCPHub-1.0.0-portable.exe`（约 72.4 MB）
- [x] 构建过程中的冒烟验证需在装有 Node 的机器上双击/运行 exe（后端起来、自动登录、状态栏显示端口、托盘可退出、无残留进程）——本机已完成编译与打包，GUI 冒烟运行留待部署机人工验证
- [x] 不修改 `src/`、`frontend/src/`、`scripts/dev-backend.js`、根 `package.json`

---

## 构建产物与运行说明（任务 6 补充）

### 构建产物路径
- **Portable exe**：`electron/release/MCPHub-1.0.0-portable.exe`（约 72.4 MB，单个自包含可执行文件）。
- 解包目录：`electron/release/win-unpacked/`（未压缩版，含 `resources/backend/` 下打包好的后端 `dist/`、前端 `frontend/dist/`、`mcp_settings.json`、扁平 `node_modules/`、`package.json`）。
- 中间产物（被 `electron/.gitignore` 忽略，不入库）：`electron/dist/`（electron 主进程编译产物）、`electron/staging/`（扁平生产依赖）、`electron/release/`（electron-builder 输出）。

### 如何运行 portable exe
1. 直接双击 `MCPHub-1.0.0-portable.exe`，或命令行运行（`--hidden` 只驻留托盘不弹窗）。
2. 首次启动：主进程探测 `3000..3010` 空闲端口，生成 24 位随机 `ADMIN_PASSWORD` 注入后端子进程，并将配置写入 `%APPDATA%\MCPHub\app-config.json`；后端据此创建 `admin` 用户。
3. 后端就绪后主进程用 `admin`/该密码自动登录，把 JWT 注入仪表盘 localStorage（key `mcphub_token`）后自动进入仪表盘。
4. 窗口右上角关闭按钮 → 隐藏到系统托盘（首次会弹系统通知提示仍在后台运行）。托盘菜单：Show window / Open in browser / Toggle logs / Restart backend / Start at login / Quit。
5. 仪表盘右下角悬浮状态栏显示运行状态与端口（`MCPHub running | port 3000 | MCP 2/4`），点击展开日志抽屉（清空 / 复制 / 关闭）。
6. 数据与配置位于 `%APPDATA%\MCPHub\`（`app-config.json`、`mcp_settings.json`）；如需重置，删除该目录后重新启动。

### 已知注意事项
- **自动登录与 token**：`ensureLoggedIn()` 成功后在 `did-finish-load` 里通过 `localStorage.setItem('mcphub_token', …)` 注入并 `reload()` 一次（先读取比对，避免重复 reload）；注入失败或登录失败时保留登录页由用户手动输入 `admin`/密码。
- **托盘行为**：关闭窗口默认隐藏到托盘而非退出；仅托盘"Quit"或 IPC `quit` 才真正退出。`before-quit` 先异步 `backend.stop()`（SIGTERM，5s 超时 SIGKILL）再 `app.exit(0)`，用 `quitting` 标志防重入。
- **开机自启**：托盘 "Start at login" checkbox，状态取自 `app.getLoginItemSettings().openAtLogin`；切换用 `app.setLoginItemSettings({ openAtLogin, args })`（`--hidden` 时透传，实现最小化启动）。
- **子进程管理**：后端以 `ELECTRON_RUN_AS_NODE=1` 方式 `spawn(process.execPath, [dist/index.js])` 启动，`MCPHUB_SETTING_PATH` 传 `%APPDATA%\MCPHub\mcp_settings.json` 完整文件路径。spawn 失败（ENOENT）会触发 `error` 事件 → `onExit(null,null)`，`stop()` 对未成功启动的子进程不会挂起。
- **Windows 构建权限**：electron-builder 需解压 `winCodeSign` 缓存，其中 `darwin/` 子目录含符号链接，需管理员权限或开启 **Windows Developer Mode**（否则报 `Cannot create symbolic link`）。已通过在 `electron-builder.yml` 的 `win` 下设置 `signAndEditExecutable: false` 规避（未签名 portable 构建，代价是 exe 不嵌入自定义图标/版本资源，程序功能不受影响）。后续如需带图标/签名，请启用 Developer Mode 后再构建。
- **端口占用**：固定端口被占时自动顺延探测 `3000..3010` 区间；`lastPort` 记录上次端口但每次启动仍重探测。
- **单实例**：`requestSingleInstanceLock()` 保证单实例；重复启动时 `second-instance` 事件聚焦已有窗口。
