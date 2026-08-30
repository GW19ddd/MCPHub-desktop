# MCPHub — 桌面应用

[English](README.md) | [Français](README.fr.md) | 中文版

MCPHub 是一款桌面应用，将多个 MCP（Model Context Protocol）服务器聚合在同一个易于管理的中枢之后。它内置 Electron 外壳、Node.js/Express 后端和 React 管理面板——安装后即可添加 MCP 服务器，并通过简单的 HTTP/SSE 端点将它们暴露给 AI 客户端（Claude Desktop、Cursor 等）。

![控制面板预览](assets/dashboard.zh.png)

## ✨ 功能亮点

- **集中式管理** - 在统一管理面板中监控和管理所有 MCP 服务器
- **灵活路由** - 通过 HTTP/SSE 访问全部服务器、特定分组或单个服务器
- **细粒度分组可见性** - 在分组内独立控制每个服务器的 Tool、Prompt 与 Resource 可见性
- **服务器级共享** - 服务器可保持私有、共享给指定用户或设为公开
- **智能路由** - 基于向量语义搜索的 AI 工具发现
- **MCP Apps 代理** - 在单服务器路由上透明转发交互式 MCP Apps
- **工具结果压缩** - 在返回客户端前压缩大型文本工具输出
- **热插拔配置** - 无需停机即可添加、移除或更新服务器
- **OAuth 2.0 支持** - 客户端和服务端两种模式，实现安全认证
- **系统托盘** - 从托盘图标快速打开面板、查看日志或退出

## 📦 下载与安装

从 [Releases 页面](https://github.com/GW19ddd/MCPHub-desktop/releases) 下载最新的 Windows 安装包：

- `MCPHub-<version>-setup.exe` — NSIS 安装版（推荐）

安装步骤：

1. 运行安装包，按向导完成安装（可自定义安装目录）。
2. 从桌面或开始菜单快捷方式启动 **MCPHub**。
3. 应用会启动内置服务（端口 `3000`）并自动打开管理面板。

> 若安全软件对安装包有提示，请将其加入白名单——应用未签名（无代码签名证书）。

## 🚀 快速开始

1. 使用默认凭据登录：`admin` / `admin123`。
2. 在 **Servers** 页面添加你的 MCP 服务器（如 `npx -y time-mcp`、`uvx mcp-server-fetch`），或直接编辑应用数据目录下的 `mcp_settings.json`。
3. 连接你的 AI 客户端：

```
http://localhost:3000/mcp           # 所有服务器
http://localhost:3000/mcp/{group}   # 特定分组
http://localhost:3000/mcp/{server}  # 特定服务器
http://localhost:3000/mcp/$smart    # 智能路由
```

> **安全提示**：MCP 端点默认需要身份验证。若要允许匿名访问，请在密钥设置中关闭 **启用 Bearer 认证**。仅建议在受信任环境中使用。

## 📚 文档

- [English README](https://github.com/GW19ddd/MCPHub-desktop/blob/main/README.md)
- [开发者文档 (docs/)](https://github.com/GW19ddd/MCPHub-desktop/tree/main/docs)
- [报告问题 / 提需求](https://github.com/GW19ddd/MCPHub-desktop/issues)

## 🧑‍💻 本地开发

```bash
git clone https://github.com/GW19ddd/MCPHub-desktop.git
cd MCPHub-desktop
pnpm install
pnpm dev
```

本地开发默认使用 `admin` / `admin123`，可写配置副本保存在 `data/mcp_settings.dev.json`。

> Windows 用户请分别启动后端和前端：`pnpm backend:dev`、`pnpm frontend:dev`。

构建桌面应用：

```bash
cd electron
pnpm install
pnpm build        # 编译 Electron 主进程
cd ..
npx electron-builder --config electron/electron-builder.yml
```

安装包输出到 `release/MCPHub-<version>-setup.exe`。

## 🔍 技术栈

- **桌面外壳**：Electron
- **后端**：Node.js、Express、TypeScript（ESM）
- **前端**：React、Vite、Tailwind CSS
- **存储**：默认基于文件的 `mcp_settings.json`；可选 PostgreSQL（TypeORM + pgvector，用于智能路由）
- **认证**：JWT + bcrypt；Bearer Key；内置 OAuth 2.0 服务端（`@node-oauth/oauth2-server`）
- **协议**：Model Context Protocol SDK

## 📄 许可证

本项目采用 [Apache 2.0 许可证](LICENSE)。
