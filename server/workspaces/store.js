import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import {
  mkdir,
  open,
  readFile,
  rename,
  stat,
  unlink,
  writeFile
} from "node:fs/promises";
import { realpath } from "node:fs/promises";
import { join, dirname, parse } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = process.env.MCP_WORKSPACES_FILE ||
  join(dirname(fileURLToPath(import.meta.url)), "..", "sessions", "mcp-workspaces.json");
const ROOT = dirname(FILE);
const BACKUP = FILE + ".bak";
const LOCK = FILE + ".lock";
let queue = Promise.resolve();

export const ALL_BRIDGE_TOOLS = [
  "list_directory",
  "read_file",
  "read_files",
  "search_text",
  "get_project_info",
  "write_file",
  "replace_lines",
  "run_command",
];

const VALID_BRIDGE_TOOL_SET = new Set(ALL_BRIDGE_TOOLS);

const empty = () => ({
  version: 1,
  clients: [],
  workspaces: [],
  events: []
});

function parseState(raw) {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid workspace JSON format.");
  }
  if (parsed.version !== undefined && parsed.version !== 1) {
    throw new Error("Unsupported workspace JSON version.");
  }
  return {
    ...empty(),
    ...parsed,
    version: 1,
    clients: Array.isArray(parsed.clients) ? parsed.clients : [],
    workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : [],
    events: Array.isArray(parsed.events) ? parsed.events : []
  };
}

async function load() {
  try {
    return parseState(await readFile(FILE, "utf8"));
  } catch (primaryError) {
    try {
      const recovered = parseState(await readFile(BACKUP, "utf8"));
      console.warn("MCP workspace JSON is corrupted; using latest backup.");
      return recovered;
    } catch (backupError) {
      if (primaryError.code === "ENOENT" && backupError.code === "ENOENT") {
        return empty();
      }
      throw new Error(
        "Workspace JSON dan backup tidak dapat dibaca: " +
        primaryError.message + " | " + backupError.message
      );
    }
  }
}

async function save(data) {
  await mkdir(ROOT, { recursive: true });
  const suffix = randomUUID();
  const backupTemp = BACKUP + "." + suffix + ".tmp";
  const temp = FILE + "." + suffix + ".tmp";
  const current = await readFile(FILE, "utf8").catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

  if (current !== null) {
    try {
      parseState(current);
      await writeFile(backupTemp, current, { encoding: "utf8", mode: 0o600 });
      await rename(backupTemp, BACKUP);
    } catch (error) {
      await unlink(backupTemp).catch(() => {});
      if (!(error instanceof SyntaxError) &&
          error.message !== "Invalid workspace JSON format." &&
          error.message !== "Unsupported workspace JSON version.") {
        throw error;
      }
      }

  }

  try {
    await writeFile(temp, JSON.stringify(data, null, 2) + "\n", {
      encoding: "utf8",
      mode: 0o600
    });
    await rename(temp, FILE);
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

function record(data, type, detail) {
  data.events.unshift({
    id: randomUUID(),
    type,
    detail,
    at: new Date().toISOString()
  });
  data.events = data.events.slice(0, 500);
}

async function withLock(task) {
  await mkdir(ROOT, { recursive: true });
  const started = Date.now();
  let handle;
  while (!handle) {
    try {
      handle = await open(LOCK, "wx", 0o600);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const lockStat = await stat(LOCK).catch(() => null);
      if (lockStat && Date.now() - lockStat.mtimeMs > 30000) {
        await unlink(LOCK).catch(() => {});
        continue;
      }
      if (Date.now() - started > 15000) {
        throw new Error("Timed out waiting for workspace JSON lock.");
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  try {
    return await task();
  } finally {
    await handle.close().catch(() => {});
    await unlink(LOCK).catch(() => {});
  }
}

function serialize(task) {
  const next = queue.then(() => withLock(task), () => withLock(task));
  queue = next.catch(() => {});
  return next;
}

function makeTokenHash(token, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(token, salt, 64).toString("hex");
  return { salt, hash };
}

async function validateWorkspacePath(rawPath) {
  const path = await realpath(String(rawPath || "").trim());
  if (!(await stat(path)).isDirectory()) {
    throw new Error("Path is not a directory.");
  }
  if (path.toLowerCase() === parse(path).root.toLowerCase()) {
    throw new Error("Root filesystem tidak boleh dijadikan workspace.");
  }
  return path;
}

export async function getWorkspaceState() {
  return load();
}

export async function restoreWorkspaceBackup() {
  return serialize(async () => {
    const data = parseState(await readFile(BACKUP, "utf8"));
    record(data, "store.restored", "backup");
    await save(data);
    return { ok: true };
  });
}

export async function addWorkspace(input = {}) {
  return serialize(async () => {
    const name = String(input.name || "").trim().slice(0, 80);
    const rawPath = String(input.path || "").trim();
    if (!name || !rawPath) throw new Error("Workspace name and path are required.");
    const path = await validateWorkspacePath(rawPath);
    const data = await load();
    if (data.workspaces.some((item) => item.path.toLowerCase() === path.toLowerCase())) {
      throw new Error("This folder is already registered.");
    }
    const workspace = {
      id: String(input.id || randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48),
      name,
      path,
      access: {},
      createdAt: new Date().toISOString()
    };
    if (!workspace.id || data.workspaces.some((item) => item.id === workspace.id)) {
      throw new Error("Invalid or duplicate workspace ID.");
    }
    data.workspaces.push(workspace);
    record(data, "workspace.created", workspace.id);
    await save(data);
    return workspace;
  });
}

export async function updateWorkspace(id, patch = {}) {
  return serialize(async () => {
    const data = await load();
    const workspace = data.workspaces.find((item) => item.id === id);
    if (!workspace) throw new Error("Workspace not found.");
    if (patch.name !== undefined) {
      const name = String(patch.name).trim().slice(0, 80);
      if (!name) throw new Error("Workspace name cannot be empty.");
      workspace.name = name;
    }
    if (patch.path !== undefined) {
      const path = await validateWorkspacePath(patch.path);
      if (data.workspaces.some((item) =>
        item.id !== id && item.path.toLowerCase() === path.toLowerCase()
      )) {
        throw new Error("This folder is already registered.");
      }
      workspace.path = path;
    }
    if (patch.access !== undefined) {
      if (!patch.access || typeof patch.access !== "object" ||
          Array.isArray(patch.access)) {
        throw new Error("Access must be an object.");
      }
      const access = {};
      for (const [client, level] of Object.entries(patch.access)) {
        if (!/^[a-zA-Z0-9_-]{1,48}$/.test(client)) continue;
        if (!["read", "read_write", "full"].includes(level)) continue;
        access[client] = level;
      }
      workspace.access = access;
    }
    workspace.updatedAt = new Date().toISOString();
    record(data, "workspace.updated", id);
    await save(data);
    return workspace;
  });
}

export async function removeWorkspace(id) {
  return serialize(async () => {
    const data = await load();
    const before = data.workspaces.length;
    data.workspaces = data.workspaces.filter((item) => item.id !== id);
    if (before === data.workspaces.length) throw new Error("Workspace not found.");
    record(data, "workspace.removed", id);
    await save(data);
    return { ok: true };
  });
}

export async function upsertClient(input = {}) {
  return serialize(async () => {
    const id = String(input.id || "").trim();
    const name = String(input.name || "").trim().slice(0, 80);
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || !name) {
      throw new Error("Invalid AI client ID or name.");
    }
    const data = await load();
    const client = data.clients.find((item) => item.id === id);
    if (client) client.name = name;
    else data.clients.push({ id, name, createdAt: new Date().toISOString() });
    record(data, "client.saved", id);
    await save(data);
    return data.clients.find((item) => item.id === id);
  });
}

export async function issueClientCredential(id) {
  return serialize(async () => {
    const data = await load();
    const client = data.clients.find((item) => item.id === id);
    if (!client) throw new Error("AI client not found.");
    const secret = "mcp." + id + "." + randomBytes(36).toString("base64url");
    const { salt, hash } = makeTokenHash(secret);
    client.credential = { salt, hash, createdAt: new Date().toISOString() };
    record(data, "client.credential_issued", id);
    await save(data);
    return { clientId: id, secret };
  });
}

export async function revokeClientCredential(id) {
  return serialize(async () => {
    const data = await load();
    const client = data.clients.find((item) => item.id === id);
    if (!client) throw new Error("AI client not found.");
    delete client.credential;
    record(data, "client.credential_revoked", id);
    await save(data);
    return { ok: true };
  });
}

export async function authenticateClientCredential(token, workspaceId) {
  const value = String(token || "");
  if (!value || value.length > 256 || !workspaceId) return null;
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "mcp" ||
      !/^[a-zA-Z0-9_-]{1,48}$/.test(parts[1])) return null;
  const data = await load();
  const client = data.clients.find((item) => item.id === parts[1]);
  const credential = client?.credential;
  if (!/^[a-f0-9]{32}$/.test(credential?.salt || "") ||
      !/^[a-f0-9]{128}$/.test(credential?.hash || "")) return null;
  const candidate = scryptSync(value, credential.salt, 64);
  const expected = Buffer.from(credential.hash, "hex");
  if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) {
    return null;
  }
  const workspace = data.workspaces.find((item) => item.id === workspaceId);
  const access = workspace?.access?.[client.id];
  if (!workspace || !["read", "read_write", "full"].includes(access)) return null;
  return {
    clientId: client.id,
    clientName: client.name,
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    workspacePath: workspace.path,
    access,
    allowedTools: Array.isArray(client.allowedTools) ? client.allowedTools : null,
  };
}

export async function updateClientTools(id, allowedTools) {
  return serialize(async () => {
    const cleanId = String(id || "").trim();
    const data = await load();
    const client = data.clients.find((item) => item.id === cleanId);
    if (!client) throw new Error("AI client not found.");
    if (allowedTools === null || allowedTools === undefined) {
      delete client.allowedTools;
      record(data, "client.tools_updated", `${cleanId}:default`);
    } else if (Array.isArray(allowedTools)) {
      const filtered = [...new Set(
        allowedTools.map((t) => String(t || "").trim()).filter((t) => VALID_BRIDGE_TOOL_SET.has(t))
      )];
      client.allowedTools = filtered;
      record(data, "client.tools_updated", `${cleanId}:${filtered.join(",") || "none"}`);
    } else {
      throw new Error("allowedTools must be an array or null.");
    }
    await save(data);
    return client;
  });
}

export async function bindClient(id, workspaceId, access) {
  return serialize(async () => {
    if (!["read", "read_write", "full"].includes(access)) {
      throw new Error("Invalid access level.");
    }
    const data = await load();
    const client = data.clients.find((item) => item.id === id);
    const workspace = data.workspaces.find((item) => item.id === workspaceId);
    if (!client || !workspace) throw new Error("AI client or workspace not found.");
    workspace.access ||= {};
    workspace.access[id] = access;
    record(data, "access.changed", id + ":" + workspaceId + ":" + access);
    await save(data);
    return workspace;
  });
}

export async function removeClient(id) {
  return serialize(async () => {
    const cleanId = String(id || "").trim();
    if (!cleanId) throw new Error("Client ID is required.");
    const data = await load();
    const before = data.clients.length;
    data.clients = data.clients.filter((item) => item.id !== cleanId);
    if (before === data.clients.length) {
      throw new Error("AI client not found.");
    }
    for (const ws of data.workspaces) {
      if (ws.access && Object.prototype.hasOwnProperty.call(ws.access, cleanId)) {
        delete ws.access[cleanId];
      }
    }
    record(data, "client.removed", cleanId);
    await save(data);
    return { ok: true, id: cleanId };
  });
}

export async function listWorkspaceEvents(limit = 100) {
  const data = await load();
  return data.events.slice(0, Math.max(1, Math.min(500, limit)));
}
