import {
  ALL_BRIDGE_TOOLS,
  addWorkspace,
  bindClient,
  getWorkspaceState,
  issueClientCredential,
  listWorkspaceEvents,
  removeClient,
  removeWorkspace,
  restoreWorkspaceBackup,
  revokeClientCredential,
  updateClientTools,
  updateWorkspace,
  upsertClient
} from "./store.js";
import { mcpManager } from "../mcp/client.js";
import { tunnelManager } from "../mcp/tunnel.js";
import { clearMcpActivityLog, getMcpActivityLog } from "../mcp/server.js";
import { loadUiState, saveUiState } from "../agent/ui-state.js";
import { runCommand } from "../tools/shell.js";
import { IS_TERMUX, getOsLabel } from "../utils/platform.js";
import os from "node:os";
import { realpath, stat } from "node:fs/promises";

function publicClient(client) {
  const { credential, ...safe } = client;
  return {
    ...safe,
    credentialActive: Boolean(credential),
    allowedTools: Array.isArray(client.allowedTools) ? client.allowedTools : null,
  };
}

function publicServer(server) {
  return {
    id: server.id,
    enabled: Boolean(server.enabled),
    transport: server.transport,
    status: server.status || "unknown",
    tools: (server.tools || []).map((tool) => ({
      name: tool.name,
      description: tool.description
    }))
  };
}

export function attachWorkspaceRoutes(app) {
  app.get("/api/workspaces", async (_req, res) => {
    try {
      const state = await getWorkspaceState();
      res.json({
        ...state,
        clients: state.clients.map(publicClient)
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/workspaces", async (req, res) => {
    try {
      res.status(201).json(await addWorkspace(req.body));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.patch("/api/workspaces/:id", async (req, res) => {
    try {
      res.json(await updateWorkspace(req.params.id, req.body));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete("/api/workspaces/:id", async (req, res) => {
    try {
      res.json(await removeWorkspace(req.params.id));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/workspaces/clients", async (req, res) => {
    try {
      res.status(201).json(await upsertClient(req.body));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/workspaces/clients/:id/credential", async (req, res) => {
    try {
      res.status(201).json(await issueClientCredential(req.params.id));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete("/api/workspaces/clients/:id/credential", async (req, res) => {
    try {
      res.json(await revokeClientCredential(req.params.id));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete("/api/workspaces/clients/:id", async (req, res) => {
    try {
      res.json(await removeClient(req.params.id));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.put("/api/workspaces/clients/:id/tools", async (req, res) => {
    try {
      const updated = await updateClientTools(req.params.id, req.body?.allowedTools);
      res.json(publicClient(updated));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.put("/api/workspaces/:workspaceId/access/:clientId", async (req, res) => {
    try {
      res.json(await bindClient(
        req.params.clientId,
        req.params.workspaceId,
        req.body.access
      ));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/mcp/dashboard", async (_req, res) => {
    try {
      await mcpManager.ensureLoaded();
      const state = await getWorkspaceState();
      const status = mcpManager.getStatus();
      const uiState = await loadUiState().catch(() => ({}));
      res.json({
        bridge: status.bridge,
        tunnel: tunnelManager.getStatus(),
        isTermux: IS_TERMUX,
        osLabel: getOsLabel(),
        allBridgeTools: ALL_BRIDGE_TOOLS,
        activeProjectRoot: uiState?.projectRoot || process.cwd(),
        totalTools: status.totalTools,
        servers: status.servers.map(publicServer),
        clients: state.clients.map(publicClient),
        workspaces: state.workspaces,
        events: await listWorkspaceEvents(40),
        liveLogs: getMcpActivityLog(80)
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/mcp/logs", (_req, res) => {
    res.json({ logs: getMcpActivityLog(120) });
  });

  app.delete("/api/mcp/logs", (_req, res) => {
    clearMcpActivityLog();
    res.json({ ok: true, logs: [] });
  });

  app.post("/api/mcp/tunnel/start", async (req, res) => {
    try {
      const mode = req.body?.mode === "token" ? "token" : "quick";
      const token = String(req.body?.token || "").trim();
      const customHostname = String(req.body?.customHostname || "").trim();
      const st = await tunnelManager.start({ mode, token, customHostname });
      res.json(st);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/mcp/tunnel/hostname", async (req, res) => {
    try {
      const hostname = String(req.body?.hostname || "").trim();
      const st = tunnelManager.setHostname(hostname);
      res.json(st);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/mcp/tunnel/stop", async (_req, res) => {
    try {
      const st = await tunnelManager.stop();
      res.json(st);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/mcp/tunnel/autostart", async (req, res) => {
    try {
      const st = tunnelManager.setAutoStart(Boolean(req.body?.autoStart));
      res.json(st);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  const TERMUX_ACTIONS = {
    wake_lock: "termux-wake-lock",
    wake_unlock: "termux-wake-unlock",
    battery: "termux-battery-status",
    info: "termux-info",
    storage: "df -h",
  };

  app.post("/api/termux/action", async (req, res) => {
    const action = String(req.body?.action || "").trim();
    if (action === "memory") {
      const mem = process.memoryUsage();
      const totalMb = Math.round(os.totalmem() / (1024 * 1024));
      const freeMb = Math.round(os.freemem() / (1024 * 1024));
      const usedMb = totalMb - freeMb;
      const rssMb = Math.round(mem.rss / (1024 * 1024));
      const heapMb = Math.round(mem.heapUsed / (1024 * 1024));
      return res.json({
        ok: true,
        action,
        output: `OS: ${getOsLabel()} (${process.platform}/${process.arch})\nRAM: ${usedMb} MB / ${totalMb} MB (free ${freeMb} MB)\nNode RSS: ${rssMb} MB | Heap: ${heapMb} MB`,
      });
    }
    if (action === "uptime") {
      const procSec = Math.floor(process.uptime());
      const osSec = Math.floor(os.uptime());
      const fmt = (s) => {
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        return `${h}h ${m}m ${sec}s`;
      };
      return res.json({
        ok: true,
        action,
        output: `OS: ${getOsLabel()} | Termux: ${IS_TERMUX ? "Yes" : "No"}\nServer Uptime: ${fmt(procSec)}\nDevice Uptime: ${fmt(osSec)}`,
      });
    }
    const cmd = TERMUX_ACTIONS[action];
    if (!cmd) {
      return res.status(400).json({ ok: false, error: `Unknown action: ${action}` });
    }
    if (!IS_TERMUX) {
      return res.json({
        ok: false,
        action,
        error: "This action is only available on Android (Termux).",
      });
    }
    try {
      const r = await runCommand({ command: cmd, shell: "bash", timeoutMs: 15000 });
      const out = [r.stdout, r.stderr].filter(Boolean).join("\n").trim() || "(completed with no output)";
      return res.json({ ok: r.exitCode === 0, action, exitCode: r.exitCode, output: out });
    } catch (err) {
      return res.status(500).json({ ok: false, action, error: err?.message || String(err) });
    }
  });

  app.post("/api/mcp/active-workspace", async (req, res) => {
    try {
      const workspaceId = String(req.body?.workspaceId || "").trim();
      const rawPath = String(req.body?.path || "").trim();
      let targetPath = "";
      let activeWorkspaceId = null;

      if (workspaceId) {
        const state = await getWorkspaceState();
        const ws = (state.workspaces || []).find((w) => w.id === workspaceId);
        if (!ws) {
          return res.status(404).json({ error: "Workspace not found." });
        }
        targetPath = ws.path;
        activeWorkspaceId = ws.id;
      } else if (rawPath) {
        targetPath = rawPath;
      } else {
        return res.status(400).json({ error: "workspaceId or path is required." });
      }

      const resolved = await realpath(targetPath);
      const st = await stat(resolved);
      if (!st.isDirectory()) {
        return res.status(400).json({ error: "Path is not a directory." });
      }

      await saveUiState({ projectRoot: resolved });
      res.json({
        ok: true,
        activeProjectRoot: resolved,
        workspaceId: activeWorkspaceId,
      });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to change active folder." });
    }
  });
}
