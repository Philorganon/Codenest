<div align="center">
  <img src="client/icons/icon.svg" width="84" alt="CodeNest logo">
  <h1>CodeNest</h1>
  <p><strong>Self-hosted Web IDE, AI Coding Agent, and Multi-Client MCP Hub.</strong></p>
  <p>Local-first · Multi-provider · Granular MCP · Cloudflare Tunnel · Termux &amp; PWA</p>
  <p>
    <img src="https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white" alt="Node.js 20+">
    <img src="https://img.shields.io/badge/Frontend-Vanilla%20JS-F7DF1E?logo=javascript&logoColor=111" alt="Vanilla JavaScript">
    <img src="https://img.shields.io/badge/Backend-Express%20%2B%20WS-222222?logo=express" alt="Express and WebSocket">
    <img src="https://img.shields.io/badge/Protocol-MCP%20%2B%20OAuth%202.1-2563EB" alt="MCP and OAuth 2.1">
    <img src="https://img.shields.io/badge/Android-Termux%20%2B%20PWA-14B8A6" alt="Termux and PWA">
  </p>
</div>

**CodeNest** brings a browser-based code editor, an autonomous AI coding agent, and a Model Context Protocol (MCP) control plane into one lightweight Node.js server. It runs on Windows, Linux, macOS, and **Android (Termux)**, with an installable mobile **PWA** interface.

Connect your own API keys (Anthropic, OpenAI-compatible endpoints, Groq, local models, or AxAI), or bridge external AI clients (Claude, ChatGPT, Gemini, Cursor, CLI tools) to your local folders over HTTP or Cloudflare Tunnel with per-AI access control.

---

## Contents

- [Highlights](#highlights)
- [Architecture](#architecture)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Termux (Android) setup](#termux-android-setup)
- [Configuration](#configuration)
- [MCP Hub](#mcp-hub)
- [Security](#security)
- [Project structure](#project-structure)
- [Scripts & tests](#scripts--tests)
- [License](#license)

---

## Highlights

| Area | What CodeNest includes |
| --- | --- |
| **IDE & Terminal** | File explorer, tabbed code editor, syntax highlighting, diff view, quick open (`Ctrl+P`), and integrated terminal (`PowerShell`/`CMD` on Windows, `bash`/`sh` on Linux/Termux). |
| **AI Coding Agent** | Multi-provider support, autonomous loop-until-done mode, session checkpoints/undo, `AGENTS.md` auto-loading, Agent Skills (`/slash` commands & GitHub Tool-Kits), and inline image/video/audio previews. |
| **MCP Hub Pro** | Many-to-many workspace & AI client mapping, **OAuth 2.1** (Dynamic Client Registration + PKCE + Client ID/Secret) and per-client Bearer tokens, **granular per-AI tool permissions**, live color-coded activity feed with **redacted Payload Inspector**, and **1-click Cloudflare Quick/Named Tunnel** with optional auto-start on boot. |
| **Configurable Limits** | Adjust max file read size, max command length, shell timeout, max tool output size, loop rounds, context size, and MCP rate limit (`0` = unlimited) directly from the UI. |
| **Termux & Mobile PWA** | Automatic Termux environment & shell resolution (`$PREFIX/bin/bash`, `TMPDIR`, `pkg`), `fs.watch` non-recursive fallback, allowlisted device quick actions (Memory, Uptime, Wake Lock, Battery, Storage), installable PWA manifest & network-first service worker, and a mobile bottom navigation bar. |

---

## Architecture

```mermaid
flowchart LR
    User["User (Desktop / Mobile PWA)"] <-->|"HTTP + WebSocket"| Server["Node.js Server (Express)"]
    Server --> Agent["Agent Runtime & Skills"]
    Agent --> LLM["Provider Adapters (Anthropic / OpenAI-compat / AxAI)"]
    Agent --> Tools["File, Shell, Web & Media Tools"]
    Server --> Hub["MCP Hub Control Plane"]
    Hub --> Store["Workspaces & Clients Store"]
    Hub --> Gateway["MCP Bridge (/mcp & /mcp/:workspaceId)"]
    Hub --> Tunnel["Cloudflare Tunnel Manager"]
    Gateway <-->|"OAuth 2.1 / Bearer Token"| Clients["Claude / ChatGPT / Gemini / Cursor / CLI"]
    Gateway --> Security["Secrets Guard (Block + Env Sanitize + Redact)"]
    Tools --> Security
```

---

## Requirements

- **Node.js 20+** and **npm**
- An API key for at least one supported AI provider (or a local OpenAI-compatible server)
- Optional: `cloudflared` for exposing `/mcp` publicly (auto-downloaded on Windows/Linux, installed via `pkg` on Termux)

---

## Quick start

```bash
git clone https://github.com/Philorganon/Codenest.git
cd Codenest
npm install
```

Create your local configuration file:

```powershell
# Windows (PowerShell)
Copy-Item config.example.json config.json
```

```bash
# macOS / Linux / Termux
cp config.example.json config.json
```

Edit `config.json` and add at least one provider API key (keep it private; it is ignored by Git).

Start the server:

```bash
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787) in your browser.

For development with watch mode:

```bash
npm run dev
```

To expose CodeNest on your local network safely, set both `HOST` and `AUTH_PASSWORD`:

```bash
HOST=0.0.0.0 AUTH_PASSWORD=your-strong-password npm start
```

> CodeNest refuses to bind to a non-localhost interface unless `AUTH_PASSWORD` is set.

---

## Termux (Android) setup

```bash
git clone https://github.com/Philorganon/Codenest.git
cd Codenest
npm run termux:setup
npm start
```

`scripts/termux-setup.sh` installs `nodejs-lts`, `git`, and `cloudflared` via `pkg`, runs `npm install --omit=dev`, and creates `config.json` if missing.

Useful Termux tips:
- Keep the server awake in the background: `termux-wake-lock` (or use the **Wake Lock** button in **MCP Hub -> Termux Quick Actions**).
- Grant shared storage access if needed: `termux-setup-storage` (exposes `~/storage/shared`).
- Open the URL in Chrome/Edge on Android and tap **Install / App** to add CodeNest to your home screen as a standalone PWA.

---

## Configuration

`config.json` is validated at startup using Zod:

| Section | Description |
| --- | --- |
| `providers` | Array of providers (`id`, `name`, `type`: `openai-compatible` / `anthropic` / `axai`, `baseUrl`, `apiKey`, `models`, optional `textProtocol`). |
| `default` | Default `provider`, `model`, and `mode` (`plan`, `write`, `full`). |
| `shell` | Allowed shells, default shell (auto-adapted to OS), `timeoutMs`, and `maxOutputBytes`. |
| `agent` | `maxIterations`, `confirmCommands`, `enableMemory`, `enableWebSearch`, `autoContinue`, `maxContextChars`, `replyLanguage`. |
| `web` | Search provider (`auto`, `duckduckgo`, `tavily`, `brave`, `serper`, `searxng`). |
| `server` | HTTP server port (default `8787`). |

Set `"textProtocol": true` on any provider/model that does not support native OpenAI tool calling (for example, some hosted open-weight models) so CodeNest uses its text `<tool_call>` protocol automatically.

---

## MCP Hub

Open the **MCP** tab in the top bar (or bottom nav on mobile) to manage workspaces, AI clients, tunnels, and live traffic.

### Connecting AI Clients

1. **Claude / ChatGPT (Web Connectors):** Start the public tunnel (**Quick Tunnel** or saved **Named Tunnel**), copy the stable `https://<tunnel-host>/mcp` URL, and approve the OAuth consent prompt in your browser. Switch active folders anytime from **MCP Hub** without reconnecting.
2. **Gemini Web (Custom Connector):** Use the **Gemini Web** tab to copy the **Link**, **OAuth Client ID**, and **OAuth Client Secret** (automatically persisted in `server/sessions/mcp-config.json`).
3. **Cursor / Claude Desktop / Gemini CLI (Local JSON):** Use the ready-to-paste `mcpServers` JSON snippet pointing to `http://127.0.0.1:8787/mcp` with a Bearer token (no tunnel needed).

### Multi-Workspace & Granular Access

- Assign **1 AI to 1 folder**, or **multiple AIs to the same folder**.
- Workspace access levels: `read` (list/read/search), `read_write` (adds file editing when enabled globally), and `full` (adds `run_command` when **Allow Shell** is enabled globally).
- Click **Izin Tool** on any AI client card to restrict that client to an explicit subset of tools (enforced on both `tools/list` and `tools/call`).
- Use the **Active Folder** dropdown for `/mcp` to switch the project directory on the fly without issuing new tokens.

### Live Logs & Payload Inspector

Every MCP call logs the resolved AI name (`Claude`, `Gemini`, `ChatGPT`, or custom client ID), tool name, target, workspace, duration, and status—both in the terminal (ANSI colored) and in the live **MCP Hub** feed. Filter by AI or errors, and click any row to inspect redacted request arguments and responses.

### MCP CLI

```bash
npm run mcp -- list
npm run mcp -- add "Project A" "/path/to/project-a" project-a
npm run mcp -- client claude "Claude Code"
npm run mcp -- bind claude project-a read
npm run mcp -- token claude
npm run mcp -- revoke claude
npm run mcp -- restore
```

See [MD/MCP_HUB_CLIENT_SETUP.md](MD/MCP_HUB_CLIENT_SETUP.md) for additional setup notes.

---

## Security

CodeNest includes defense-in-depth protections centralized in `server/security/secrets.js`:

- **Sensitive file & directory blocking:** `.env` / `.env.*` (safe templates like `.env.example` allowed), `config.json` (`config.example.json` allowed), `sessions/`, `secrets/`, `.ssh/`, `.aws/`, `.gnupg/`, `.kube/`, `auth_info/`, `.npmrc`, `.netrc`, `.pypirc`, `credentials*.json`, `*service-account*.json`, SSH keys, and `.pem`/`.key`/`.p12`/`.pfx`/`.ppk`/`.jks`/`.keystore`/`.kdbx`.
- **Search & listing filtering:** `list_dir`, `glob`, and `grep` skip sensitive files and directories completely.
- **Shell denylist & environment sanitization:** blocks commands targeting protected files or dumping env vars (`env`, `printenv`, `set`, `Get-ChildItem Env:`, `process.env`), and strips `AUTH_PASSWORD`, `CLOUDFLARE_TUNNEL_TOKEN`, and secret-matching keys from child process environments.
- **Automatic output redaction:** masks PEM private keys, known token/API key prefixes (`gsk_*`, `sk-*`, `AIza*`, `gh*_*`, `xox*-*`, `mcp_*`, `vrl_*`), and JSON/env secret fields in shell output and the MCP Payload Inspector.

> **Disclaimer:** Application-level shell controls are defense-in-depth, not an OS-level VM/container sandbox. Keep **Allow Shell** disabled unless you trust the connected AI client, and never commit `config.json`, `.env`, or `server/sessions/`.

---

## Project structure

```text
Codenest/
├── client/                  Browser UI, CSS themes, mobile/PWA assets
│   ├── css/                 Tokens, IDE, MCP Hub, and mobile PWA styles
│   ├── icons/               SVG app icon
│   ├── js/                  IDE, chat, editor, tree, MCP Hub, app wiring
│   ├── manifest.webmanifest PWA manifest
│   └── sw.js                Network-first service worker
├── server/
│   ├── agent/               Agent loop, prompts, context, sessions, checkpoints
│   ├── llm/                 Anthropic, OpenAI-compatible, and AxAI adapters
│   ├── mcp/                 MCP client, bridge gateway, OAuth 2.1, tunnel manager
│   ├── security/            Sandbox, secrets guard, deny rules, Zod validation
│   ├── skills/              Agent Skills & GitHub Tool-Kit manager
│   ├── tools/               File, shell, watcher, web, and tool registry
│   ├── utils/               Platform & Termux shell helpers
│   ├── workspaces/          Workspace/client store & REST API routes
│   └── ws/                  WebSocket server handler
├── scripts/
│   └── termux-setup.sh      Automated Termux installer
├── tools/                   MCP Hub CLI
├── tests/                   Automated test suite
├── skills/                  Installed/local Agent Skills
├── config.example.json      Safe configuration template
├── package.json
└── README.md
```

---

## Scripts & tests

| Command | Description |
| --- | --- |
| `npm start` | Start the CodeNest server (`node server/index.js`) |
| `npm run dev` | Start in watch mode for server development |
| `npm run mcp -- <cmd>` | Manage workspaces, AI clients, and tokens from the CLI |
| `npm run termux:setup` | Install dependencies and prepare config on Termux |
| `npm test` | Run the automated test suite (`node --test`) |

---

## License

No license file has been added yet. Default copyright applies until a license (such as MIT) is chosen and added.
