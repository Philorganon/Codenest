import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "../..");
const MCP_STORE_PATH = process.env.MCP_CONFIG_FILE ||
  join(__dirname, "..", "sessions", "mcp-config.json");

const MCP_PROTOCOL_VERSION = "2025-11-25";
const DEFAULT_TIMEOUT_MS = 25000;

function sanitizeSlug(str) {
  return String(str || "server")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "mcp";
}

function makeQualifiedToolName(serverId, toolName) {
  const s = sanitizeSlug(serverId);
  const t = String(toolName || "tool")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 36);
  return `mcp__${s}__${t || "tool"}`;
}

function normalizeServerEntry(id, raw) {
  if (!raw || typeof raw !== "object") return null;
  const url = String(raw.url || raw.httpUrl || raw.serverUrl || raw.sseUrl || "").trim();
  const command = String(raw.command || "").trim();
  const args = Array.isArray(raw.args) ? raw.args.map(String) : [];
  const env = raw.env && typeof raw.env === "object" ? { ...raw.env } : {};
  const headers = raw.headers && typeof raw.headers === "object" ? { ...raw.headers } : {};
  const transport = url
    ? raw.sseUrl || raw.type === "sse" || raw.transport === "sse"
      ? "sse"
      : "http"
    : command
      ? "stdio"
      : null;
  if (!transport) return null;
  return {
    id: String(id).trim(),
    enabled: raw.enabled !== false,
    disabled: raw.disabled === true ? true : false,
    transport,
    url: url || undefined,
    command: command || undefined,
    args,
    env,
    headers,
    source: raw.source || "manual",
  };
}

class StdioMcpConnection {
  constructor(cfg) {
    this.cfg = cfg;
    this.proc = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = "";
    this.closed = false;
  }

  async connect() {
    if (this.proc && !this.closed) return;
    const isWin = process.platform === "win32";
    let cmd = this.cfg.command;
    let args = this.cfg.args || [];
    if (isWin && /^(npx|npm|pnpm|yarn|uvx)$/i.test(cmd)) {
      cmd = `${cmd}.cmd`;
    }
    this.closed = false;
    this.buffer = "";
    this.proc = spawn(cmd, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: isWin && !cmd.includes("\\") && !cmd.includes("/") && !cmd.endsWith(".exe"),
      env: { ...process.env, ...(this.cfg.env || {}) },
    });

    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk) => this.onData(chunk));
    this.proc.stderr.setEncoding("utf8");
    this.proc.stderr.on("data", (chunk) => {
      const line = String(chunk).trim();
      if (line) console.warn(`[MCP:${this.cfg.id} stderr]`, line.slice(0, 300));
    });
    this.proc.on("error", (err) => {
      this.failAll(err);
    });
    this.proc.on("exit", (code) => {
      this.closed = true;
      this.failAll(new Error(`Proses MCP "${this.cfg.id}" berhenti (exit ${code ?? -1})`));
    });

    await this.request("initialize", {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "agent-desk", version: "2.0.0" },
    });
    this.notify("notifications/initialized", {});
  }

  onData(chunk) {
    this.buffer += chunk;
    let nl;
    while ((nl = this.buffer.indexOf("\n")) !== -1) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject, timer } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        clearTimeout(timer);
        if (msg.error) {
          reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        } else {
          resolve(msg.result);
        }
      }
    }
  }

  failAll(err) {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
  }

  notify(method, params = {}) {
    if (!this.proc || !this.proc.stdin.writable) return;
    const payload = JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n";
    this.proc.stdin.write(payload);
  }

  request(method, params = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.closed || !this.proc.stdin.writable) {
        return reject(new Error(`MCP stdio "${this.cfg.id}" tidak terhubung.`));
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout memanggil ${method} di MCP "${this.cfg.id}"`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
      this.proc.stdin.write(payload);
    });
  }

  async close() {
    this.closed = true;
    this.failAll(new Error("MCP connection closed"));
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {}
      this.proc = null;
    }
  }
}

class HttpMcpConnection {
  constructor(cfg) {
    this.cfg = cfg;
    this.sessionId = null;
    this.initialized = false;
    this.protocolVersion = null;
  }

  async connect() {
    if (this.initialized) return;
    const initialized = await this.request("initialize", {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "agent-desk", version: "3.1.0" }
    });
    this.protocolVersion = initialized?.protocolVersion || MCP_PROTOCOL_VERSION;
    await this.notify("notifications/initialized", {});
    this.initialized = true;
  }

  buildHeaders() {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(this.protocolVersion ? {
        "MCP-Protocol-Version": this.protocolVersion
      } : {}),
      ...(this.cfg.headers || {})
    };
    if (this.sessionId) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    return headers;
  }


  async notify(method, params = {}) {
    try {
      await fetch(this.cfg.url, {
        method: "POST",
        headers: this.buildHeaders(),
        body: JSON.stringify({ jsonrpc: "2.0", method, params }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {}
  }

  parseSseOrJson(rawText, contentType, expectedId) {
    const trimmed = String(rawText || "").trim();
    if (!trimmed) return null;
    if (contentType.includes("text/event-stream") || trimmed.startsWith("event:") || trimmed.startsWith("data:")) {
      const blocks = trimmed.split(/\r?\n\r?\n/);
      let lastData = null;
      for (const blk of blocks) {
        const dataLines = blk
          .split(/\r?\n/)
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim());
        if (dataLines.length === 0) continue;
        const joined = dataLines.join("\n");
        if (!joined || joined === "[DONE]") continue;
        try {
          const parsed = JSON.parse(joined);
          if (expectedId !== undefined && parsed.id === expectedId) return parsed;
          lastData = parsed;
        } catch {}
      }
      return lastData;
    }
    return JSON.parse(trimmed);
  }

  async request(method, params = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
    const id = this.nextId++;
    const res = await fetch(this.cfg.url, {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    const sid = res.headers.get("mcp-session-id");
    if (sid) this.sessionId = sid;

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const raw = await res.text();
    if (!res.ok) {
      let msg = raw.slice(0, 300);
      try {
        const j = this.parseSseOrJson(raw, ct, id);
        if (j?.error?.message) msg = j.error.message;
      } catch {}
      throw new Error(`HTTP ${res.status} dari MCP "${this.cfg.id}": ${msg}`);
    }
    const parsed = this.parseSseOrJson(raw, ct, id);
    if (!parsed) throw new Error(`Respons kosong dari MCP "${this.cfg.id}"`);
    if (parsed.error) {
      throw new Error(parsed.error.message || JSON.stringify(parsed.error));
    }
    return parsed.result;
  }

  async close() {
    this.initialized = false;
    this.sessionId = null;
  }
}

class McpManager {
  constructor() {
    this.store = {
      servers: {},
      bridge: {
        enabled: true,
        allowWrite: false,
        allowShell: false,
        shellPolicyVersion: 0,
        rateLimitPerMinute: 120,
        authMode: "oauth",
        token: "",
        oauthClientId: "",
        oauthClientSecret: "",
      },
    };
    this.connections = new Map(); // serverId -> { cfg, conn, status, error, tools: [] }
    this.toolIndex = new Map(); // qualifiedName -> { serverId, remoteName, schema }
    this.loaded = false;
  }

  async ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;

    // 1. Read optional mcpServers from config.json
    try {
      const cfgRaw = await readFile(join(ROOT, "config.json"), "utf8");
      const parsed = JSON.parse(cfgRaw);
      if (parsed.mcpServers && typeof parsed.mcpServers === "object") {
        for (const [id, rawEntry] of Object.entries(parsed.mcpServers)) {
          const norm = normalizeServerEntry(id, { ...rawEntry, source: "config.json" });
          if (norm) this.store.servers[id] = norm;
        }
      }
      if (parsed.mcpBridge && typeof parsed.mcpBridge === "object") {
        this.store.bridge = { ...this.store.bridge, ...parsed.mcpBridge };
      }
    } catch {}

    // 2. Read persisted sessions/mcp-config.json (overrides/adds UI edits)
    try {
      const raw = await readFile(MCP_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed.servers && typeof parsed.servers === "object") {
        for (const [id, rawEntry] of Object.entries(parsed.servers)) {
          const norm = normalizeServerEntry(id, rawEntry);
          if (norm) this.store.servers[id] = norm;
        }
      }
      if (parsed.bridge && typeof parsed.bridge === "object") {
        this.store.bridge = { ...this.store.bridge, ...parsed.bridge };
      }
    } catch {}


    let needSave = false;
    if (this.store.bridge.shellPolicyVersion !== 1) {
      this.store.bridge.allowShell = false;
      this.store.bridge.shellPolicyVersion = 1;
      needSave = true;
    }
    if (process.env.MCP_ALLOW_WRITE === "true") {
      this.store.bridge.allowWrite = true;
    }
    if (process.env.MCP_ALLOW_SHELL === "true") {
      this.store.bridge.allowShell = true;
    }
    if (process.env.MCP_ALLOW_SHELL === "false") {
      this.store.bridge.allowShell = false;
    }
    if (typeof this.store.bridge.allowShell !== "boolean") {
      this.store.bridge.allowShell = false;
    }
    if (
      typeof this.store.bridge.rateLimitPerMinute !== "number" ||
      !Number.isFinite(this.store.bridge.rateLimitPerMinute) ||
      this.store.bridge.rateLimitPerMinute < 0
    ) {
      this.store.bridge.rateLimitPerMinute = 120;
      needSave = true;
    }
    if (!["oauth", "token"].includes(this.store.bridge.authMode)) {
      this.store.bridge.authMode = "oauth";
      needSave = true;
    }
    if (!this.store.bridge.oauthClientId) {
      this.store.bridge.oauthClientId = `gemini_mcp_${randomBytes(8).toString("hex")}`;
      needSave = true;
    }
    if (!this.store.bridge.oauthClientSecret) {
      this.store.bridge.oauthClientSecret = `mcp_sec_${randomBytes(20).toString("hex")}`;
      needSave = true;
    }
    if (!this.store.bridge.token) {
      this.store.bridge.token = `mcp_tok_${randomBytes(16).toString("hex")}`;
      needSave = true;
    }
    if (needSave) await this.saveStore().catch(() => {});
  }

  async saveStore() {
    await mkdir(dirname(MCP_STORE_PATH), { recursive: true });
    await writeFile(MCP_STORE_PATH, JSON.stringify(this.store, null, 2) + "\n", "utf8");
  }

  async connectServer(id) {
    await this.ensureLoaded();
    const cfg = this.store.servers[id];
    if (!cfg) return null;

    await this.disconnectServer(id);

    if (!cfg.enabled || cfg.disabled) {
      const rec = { cfg, conn: null, status: "disabled", error: null, tools: [] };
      this.connections.set(id, rec);
      this.rebuildToolIndex();
      return rec;
    }

    const conn = cfg.transport === "stdio" ? new StdioMcpConnection(cfg) : new HttpMcpConnection(cfg);
    const rec = { cfg, conn, status: "connecting", error: null, tools: [] };
    this.connections.set(id, rec);

    try {
      await conn.connect();
      const res = await conn.request("tools/list", {});
      const remoteTools = Array.isArray(res?.tools) ? res.tools : [];
      rec.tools = remoteTools.map((t) => ({
        qualifiedName: makeQualifiedToolName(id, t.name),
        remoteName: t.name,
        serverId: id,
        description: `[MCP:${id}] ${t.description || t.name}`.slice(0, 600),
        input_schema:
          t.inputSchema && typeof t.inputSchema === "object"
            ? t.inputSchema
            : { type: "object", properties: {} },
      }));
      rec.status = "connected";
      rec.error = null;
    } catch (err) {
      rec.status = "error";
      rec.error = err?.message || String(err);
      try {
        await conn.close();
      } catch {}
    }

    this.rebuildToolIndex();
    return rec;
  }

  async disconnectServer(id) {
    const prev = this.connections.get(id);
    if (prev?.conn) {
      try {
        await prev.conn.close();
      } catch {}
    }
    this.connections.delete(id);
    this.rebuildToolIndex();
  }

  async connectAllEnabled() {
    await this.ensureLoaded();
    const ids = Object.keys(this.store.servers);
    await Promise.all(ids.map((id) => this.connectServer(id)));
    return this.getStatus();
  }

  rebuildToolIndex() {
    this.toolIndex.clear();
    for (const [id, rec] of this.connections.entries()) {
      if (rec.status !== "connected") continue;
      for (const t of rec.tools) {
        this.toolIndex.set(t.qualifiedName, {
          ...t,
          serverId: id,
        });
      }
    }
  }

  getActiveTools() {
    const out = [];
    for (const t of this.toolIndex.values()) {
      out.push({
        name: t.qualifiedName,
        description: t.description,
        input_schema: t.input_schema,
      });
    }
    return out;
  }

  getToolDefinition(name) {
    const entry = this.toolIndex.get(name);
    if (!entry) return null;
    return {
      name: entry.qualifiedName,
      description: entry.description,
      input_schema: entry.input_schema,
      isMcp: true,
      serverId: entry.serverId,
      remoteName: entry.remoteName,
    };
  }

  async callTool(qualifiedName, args = {}) {
    await this.ensureLoaded();
    const entry = this.toolIndex.get(qualifiedName);
    if (!entry) {
      throw new Error(`MCP tool "${qualifiedName}" tidak ditemukan atau server tidak terhubung.`);
    }
    const rec = this.connections.get(entry.serverId);
    if (!rec || !rec.conn || rec.status !== "connected") {
      await this.connectServer(entry.serverId);
    }
    const activeRec = this.connections.get(entry.serverId);
    if (!activeRec || activeRec.status !== "connected") {
      throw new Error(`MCP server "${entry.serverId}" tidak terhubung: ${activeRec?.error || "unknown"}`);
    }

    let res;
    try {
      res = await activeRec.conn.request("tools/call", {
        name: entry.remoteName,
        arguments: args && typeof args === "object" ? args : {},
      }, 45000);
    } catch (err) {
      // Retry once if HTTP session expired or stdio restarted
      await this.connectServer(entry.serverId);
      const retryRec = this.connections.get(entry.serverId);
      if (!retryRec || retryRec.status !== "connected") throw err;
      res = await retryRec.conn.request("tools/call", {
        name: entry.remoteName,
        arguments: args && typeof args === "object" ? args : {},
      }, 45000);
    }

    const contentArr = Array.isArray(res?.content) ? res.content : [];
    const textParts = [];
    for (const item of contentArr) {
      if (item?.type === "text" && typeof item.text === "string") {
        textParts.push(item.text);
      } else if (item?.type === "resource" && item.resource?.text) {
        textParts.push(item.resource.text);
      } else if (item) {
        textParts.push(JSON.stringify(item));
      }
    }
    const textOutput = textParts.join("\n\n") || JSON.stringify(res);
    if (res?.isError) {
      throw new Error(textOutput);
    }
    return {
      server: entry.serverId,
      tool: entry.remoteName,
      output: textOutput,
    };
  }

  async upsertServer(id, rawConfig) {
    await this.ensureLoaded();
    const cleanId = String(id || "").trim();
    if (!cleanId) throw new Error("ID server MCP wajib diisi.");
    const norm = normalizeServerEntry(cleanId, rawConfig);
    if (!norm) throw new Error("Konfigurasi MCP harus memiliki url/httpUrl atau command.");
    this.store.servers[cleanId] = norm;
    await this.saveStore();
    await this.connectServer(cleanId);
    return this.getStatus();
  }

  async importMcpJson(rawJson, sourceLabel = "import") {
    await this.ensureLoaded();
    let parsed;
    try {
      parsed = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
    } catch (err) {
      throw new Error(`JSON tidak valid: ${err.message}`);
    }
    const map =
      parsed?.mcpServers && typeof parsed.mcpServers === "object"
        ? parsed.mcpServers
        : parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed
          : null;
    if (!map) throw new Error('Format JSON harus berisi object "mcpServers" atau daftar server.');

    const imported = [];
    for (const [id, entry] of Object.entries(map)) {
      const norm = normalizeServerEntry(id, { ...entry, source: sourceLabel });
      if (!norm) continue;
      this.store.servers[id] = norm;
      imported.push(id);
    }
    if (imported.length === 0) {
      throw new Error("Tidak ada server MCP valid (butuh command atau url/httpUrl) di JSON tersebut.");
    }
    await this.saveStore();
    await Promise.all(imported.map((id) => this.connectServer(id)));
    return { imported, ...this.getStatus() };
  }

  async discoverLocalAiConfigs() {
    await this.ensureLoaded();
    const home = os.homedir();
    const candidates = [
      { label: "Gemini CLI", path: join(home, ".gemini", "settings.json") },
      { label: "Antigravity", path: join(home, ".gemini", "antigravity", "mcp_config.json") },
      { label: "Claude Code", path: join(home, ".claude.json") },
      { label: "Cursor", path: join(home, ".cursor", "mcp.json") },
      {
        label: "Claude Desktop",
        path:
          process.platform === "win32"
            ? join(process.env.APPDATA || join(home, "AppData", "Roaming"), "Claude", "claude_desktop_config.json")
            : process.platform === "darwin"
              ? join(home, "Library", "Application Support", "Claude", "claude_desktop_config.json")
              : join(home, ".config", "Claude", "claude_desktop_config.json"),
      },
    ];

    const foundSources = [];
    const importedIds = [];

    for (const cand of candidates) {
      if (!existsSync(cand.path)) continue;
      try {
        const raw = await readFile(cand.path, "utf8");
        const parsed = JSON.parse(raw);
        const servers = parsed?.mcpServers;
        if (!servers || typeof servers !== "object") continue;
        let countHere = 0;
        for (const [id, entry] of Object.entries(servers)) {
          // Avoid self-importing local-ide-bridge loop if pointing to ourselves
          const norm = normalizeServerEntry(id, { ...entry, source: cand.label });
          if (!norm) continue;
          this.store.servers[id] = norm;
          importedIds.push(id);
          countHere++;
        }
        if (countHere > 0) {
          foundSources.push({ label: cand.label, path: cand.path, count: countHere });
        }
      } catch {}
    }

    if (importedIds.length > 0) {
      await this.saveStore();
      await Promise.all([...new Set(importedIds)].map((id) => this.connectServer(id)));
    }

    return {
      foundSources,
      importedCount: importedIds.length,
      ...this.getStatus(),
    };
  }

  async toggleServer(id, enabled) {
    await this.ensureLoaded();
    const cfg = this.store.servers[id];
    if (!cfg) throw new Error(`MCP server "${id}" tidak ditemukan.`);
    cfg.enabled = Boolean(enabled);
    cfg.disabled = !cfg.enabled;
    await this.saveStore();
    await this.connectServer(id);
    return this.getStatus();
  }

  async deleteServer(id) {
    await this.ensureLoaded();
    await this.disconnectServer(id);
    delete this.store.servers[id];
    await this.saveStore();
    return this.getStatus();
  }

  async updateBridgeConfig(patch = {}) {
    await this.ensureLoaded();
    if (typeof patch.enabled === "boolean") this.store.bridge.enabled = patch.enabled;
    if (typeof patch.allowWrite === "boolean") this.store.bridge.allowWrite = patch.allowWrite;
    if (typeof patch.allowShell === "boolean") {
      this.store.bridge.allowShell = patch.allowShell;
      this.store.bridge.shellPolicyVersion = 1;
    }
    if (patch.rateLimitPerMinute !== undefined) {
      const n = Number.parseInt(String(patch.rateLimitPerMinute), 10);
      if (Number.isFinite(n) && n >= 0) {
        this.store.bridge.rateLimitPerMinute = Math.min(10000, n);
      }
    }
    if (patch.authMode === "oauth" || patch.authMode === "token") {
      this.store.bridge.authMode = patch.authMode;
    }
    if (typeof patch.token === "string" && patch.token.trim()) {
      this.store.bridge.token = patch.token.trim();
    }
    if (patch.regenerateOAuth) {
      this.store.bridge.oauthClientId = `gemini_mcp_${randomBytes(8).toString("hex")}`;
      this.store.bridge.oauthClientSecret = `mcp_sec_${randomBytes(20).toString("hex")}`;
    }
    if (patch.regenerateToken) {
      this.store.bridge.token = `mcp_tok_${randomBytes(16).toString("hex")}`;
    }
    await this.saveStore();
    return this.getStatus();
  }

  getBridgeConfig() {
    return { ...this.store.bridge };
  }

  getStatus() {
    const servers = Object.values(this.store.servers).map((cfg) => {
      const rec = this.connections.get(cfg.id);
      return {
        id: cfg.id,
        enabled: cfg.enabled && !cfg.disabled,
        transport: cfg.transport,
        url: cfg.url || null,
        command: cfg.command || null,
        args: cfg.args || [],
        source: cfg.source || "manual",
        status: rec?.status || (cfg.enabled ? "idle" : "disabled"),
        error: rec?.error || null,
        tools: (rec?.tools || []).map((t) => ({
          name: t.qualifiedName,
          remoteName: t.remoteName,
          description: t.description,
        })),
      };
    });

    return {
      servers,
      totalTools: this.toolIndex.size,
      bridge: {
        enabled: Boolean(this.store.bridge.enabled),
        allowWrite: Boolean(this.store.bridge.allowWrite),
        allowShell: this.store.bridge.allowShell === true,
        rateLimitPerMinute:
          typeof this.store.bridge.rateLimitPerMinute === "number"
            ? this.store.bridge.rateLimitPerMinute
            : 120,
        authMode: this.store.bridge.authMode || "oauth",
        token: this.store.bridge.token || "",
        oauthClientId: this.store.bridge.oauthClientId || "",
        oauthClientSecret: this.store.bridge.oauthClientSecret || "",
      }
    };
  }
}

export const mcpManager = new McpManager();
