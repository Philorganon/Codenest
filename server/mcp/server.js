import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { join, resolve, sep, extname, basename, dirname } from "node:path";
import { loadUiState } from "../agent/ui-state.js";
import { checkCommand } from "../security/deny.js";
import { isSensitiveRelativePath, redactSecrets } from "../security/secrets.js";
import { runCommand } from "../tools/shell.js";
import { backupFile } from "../agent/checkpoint.js";
import { timingSafeEqual } from "node:crypto";
import { mcpManager } from "./client.js";
import { attachMcpOAuthRoutes, getExternalOrigin, mcpOAuth } from "./oauth.js";
import { authenticateClientCredential, getWorkspaceState } from "../workspaces/store.js";

const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_CMD_OUTPUT_CHARS = 16000;
const MAX_SEARCH_RESULTS = 150;
const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out",
  ".next", ".nuxt", ".cache", "coverage", ".vscode", ".idea",
  "__pycache__", ".venv", "venv", "target", "sessions",
  "auth_info", "webview2-cache", "EBWebView",
]);

const BLOCKED_BASENAMES = new Set([
  ".env", ".env.local", ".env.development", ".env.production", ".env.test",
  "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", "credentials",
]);
const BLOCKED_EXTS = new Set([".pem", ".key", ".p12", ".pfx", ".ppk"]);
const BLOCKED_DIRS = new Set([".git", ".ssh", ".aws", ".gnupg", ".kube", "secrets"]);
const mcpRateBuckets = new Map();

function takeMcpRateLimit(key, limit) {
  const now = Date.now();
  let bucket = mcpRateBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + 60000 };
    mcpRateBuckets.set(key, bucket);
  }
  if (bucket.count >= limit) {
    return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  }
  bucket.count += 1;
  if (mcpRateBuckets.size > 4096) {
    for (const [entryKey, entry] of mcpRateBuckets) {
      if (now >= entry.resetAt) mcpRateBuckets.delete(entryKey);
    }
  }
  return 0;
}

function sendMcpRateLimit(res, retryAfter) {
  res.setHeader("Retry-After", String(retryAfter));
  return res.status(429).json({
    jsonrpc: "2.0",
    error: { code: -32029, message: "MCP request rate limit exceeded." },
    id: null
  });
}
function isBlockedRelative(relPath) {
  const parts = String(relPath || "").replace(/\\/g, "/").split("/").filter(Boolean);
  for (const seg of parts) {
    if (BLOCKED_DIRS.has(seg.toLowerCase())) return true;
  }
  return isSensitiveRelativePath(relPath);
}

async function resolveProjectRoot() {
  const uiState = await loadUiState().catch(() => ({}));
  const candidate = uiState?.projectRoot || process.env.DEFAULT_PROJECT_ROOT || process.cwd();
  return resolve(candidate);
}

function resolveSafeBridgePath(projectRoot, relativePath = ".") {
  const rootReal = realpathSync(projectRoot);
  const cleanRel = String(relativePath || ".").trim() || ".";
  if (cleanRel.startsWith("/") || cleanRel.startsWith("\\") || /^[a-zA-Z]:/.test(cleanRel)) {
    throw new Error("Access denied: absolute path tidak diizinkan.");
  }
  const joined = resolve(rootReal, cleanRel);
  const rootWithSep = rootReal.endsWith(sep) ? rootReal : rootReal + sep;
  if (joined !== rootReal && !joined.startsWith(rootWithSep)) {
    throw new Error("Access denied: path traversal di luar PROJECT_ROOT.");
  }
  const rel = joined === rootReal ? "" : joined.slice(rootWithSep.length).replace(/\\/g, "/");
  if (isBlockedRelative(rel)) {
    throw new Error(`Access denied: file sensitif "${rel}" diblokir.`);
  }
  let cursor = joined;
  while (true) {
    try {
      const targetReal = realpathSync(cursor);
      if (targetReal !== rootReal && !targetReal.startsWith(rootWithSep)) {
        throw new Error("Access denied: symlink escape di luar PROJECT_ROOT.");
      }
      break;
    } catch (err) {
      if (err?.code !== "ENOENT") throw err;
      if (cursor === rootReal) break;
      cursor = dirname(cursor);
    }
  }
  return { abs: joined, rel: rel || "." };
}

const mcpActivityLogs = [];
const MAX_ACTIVITY_LOGS = 150;
let activitySeq = 0;

export function getMcpActivityLog(limit = 80) {
  return mcpActivityLogs.slice(0, Math.min(MAX_ACTIVITY_LOGS, Math.max(1, Number(limit) || 80)));
}

export function clearMcpActivityLog() {
  mcpActivityLogs.length = 0;
}

const ANSI = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
};

function colorForAi(name) {
  const n = String(name || "").toLowerCase();
  if (n.includes("claude")) return ANSI.magenta;
  if (n.includes("gemini")) return ANSI.cyan;
  if (n.includes("chatgpt") || n.includes("openai")) return ANSI.green;
  return ANSI.yellow;
}

function recordMcpActivity({
  aiName,
  clientId,
  workspaceId,
  workspaceName,
  access,
  tool,
  target,
  durationMs,
  ok,
  status,
  argsPreview = "",
  resultPreview = "",
}) {
  const at = new Date().toISOString();
  const entry = {
    id: ++activitySeq,
    at,
    aiName: String(aiName || clientId || "Unknown AI"),
    clientId: String(clientId || "unknown"),
    workspaceId: String(workspaceId || "active-project"),
    workspaceName: String(workspaceName || workspaceId || "active-project"),
    access: String(access || ""),
    tool: String(tool || ""),
    target: String(target || ""),
    durationMs: typeof durationMs === "number" ? durationMs : null,
    ok: Boolean(ok),
    status: String(status || (ok ? "OK" : "ERR")),
    argsPreview: argsPreview ? redactSecrets(String(argsPreview)).slice(0, 1500) : "",
    resultPreview: resultPreview ? redactSecrets(String(resultPreview)).slice(0, 2000) : "",
  };
  mcpActivityLogs.unshift(entry);
  if (mcpActivityLogs.length > MAX_ACTIVITY_LOGS) mcpActivityLogs.length = MAX_ACTIVITY_LOGS;

  const hhmmss = at.slice(11, 19);
  const aiColor = colorForAi(entry.aiName);
  const stColor = entry.ok ? ANSI.green : ANSI.red;
  const dur = entry.durationMs !== null ? `${entry.durationMs}ms` : "-";
  const wsLabel = entry.workspaceName || entry.workspaceId;
  console.log(
    `${ANSI.dim}[MCP ${hhmmss}]${ANSI.reset} ` +
    `${aiColor}${entry.aiName.padEnd(10)}${ANSI.reset} | ` +
    `${entry.tool.padEnd(16)} | ` +
    `${entry.target || wsLabel} ` +
    `${ANSI.dim}(${dur} Â· ${wsLabel})${ANSI.reset} | ` +
    `${stColor}${entry.status}${ANSI.reset}`
  );
  return entry;
}

function auditLog(tool, detail, status) {
  const ts = new Date().toISOString().slice(11, 19);
  const ok = !/ERR|DENIED|BLOCKED/i.test(String(status || ""));
  const stColor = ok ? ANSI.green : ANSI.red;
  console.log(
    `${ANSI.dim}[MCP ${ts}]${ANSI.reset} ${tool} | ${detail} | ${stColor}${status}${ANSI.reset}`
  );
}

async function listDirTree(absDir, baseRel, depth, maxDepth, out) {
  if (depth > maxDepth || out.length >= 200) return;
  const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
  entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  for (const e of entries) {
    if (out.length >= 200) break;
    if (IGNORED_DIRS.has(e.name)) continue;
    const rel = baseRel && baseRel !== "." ? `${baseRel}/${e.name}` : e.name;
    if (isBlockedRelative(rel)) continue;
    out.push(e.isDirectory() ? `${rel}/` : rel);
    if (e.isDirectory() && depth < maxDepth) {
      await listDirTree(join(absDir, e.name), rel, depth + 1, maxDepth, out);
    }
  }
}

async function walkFilesForSearch(rootAbs, out = []) {
  const stack = [""];
  while (stack.length > 0 && out.length < 3000) {
    const relDir = stack.pop();
    const absDir = relDir ? join(rootAbs, relDir) : rootAbs;
    const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (out.length >= 3000) break;
      if (IGNORED_DIRS.has(e.name)) continue;
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      if (isBlockedRelative(rel)) continue;
      if (e.isDirectory()) stack.push(rel);
      else if (e.isFile()) out.push(rel);
    }
  }
  return out;
}

function getBridgeTools(allowWrite, allowShell) {
  const readOnlyAnn = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const tools = [
    {
      name: "list_directory",
      description: "List files and folders inside the project (compact tree, max 200 entries). Prefer this over shell dir/ls.",
      annotations: { title: "List Directory", ...readOnlyAnn },
      inputSchema: {
        type: "object",
        properties: {
          relativePath: { type: "string", description: "Relative path from project root (default '.')" },
          maxDepth: { type: "integer", minimum: 1, maximum: 4, description: "Folder depth (default 2)" },
        },
      },
    },
    {
      name: "read_file",
      description: "Read a single text file with line numbers and optional startLine/endLine range.",
      annotations: { title: "Read File", ...readOnlyAnn },
      inputSchema: {
        type: "object",
        properties: {
          relativePath: { type: "string", description: "File path relative to project root" },
          startLine: { type: "integer", minimum: 1 },
          endLine: { type: "integer", minimum: 1 },
        },
        required: ["relativePath"],
      },
    },
    {
      name: "read_files",
      description: "Read MULTIPLE files in ONE single call (up to 15 files). ALWAYS use this instead of calling read_file or run_command one by one.",
      annotations: { title: "Read Multiple Files", ...readOnlyAnn },
      inputSchema: {
        type: "object",
        properties: {
          relativePaths: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 15,
            description: "Array of relative file paths",
          },
          maxLinesPerFile: { type: "integer", minimum: 20, maximum: 500, description: "Max lines per file (default 200)" },
        },
        required: ["relativePaths"],
      },
    },
    {
      name: "search_text",
      description: "Search for text across all project files in 1 call. Returns matching file paths and line numbers.",
      annotations: { title: "Search Text", ...readOnlyAnn },
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Text to search" },
          relativePath: { type: "string", description: "Optional subfolder" },
          fileExt: { type: "string", description: "Optional extension filter, e.g. .js" },
        },
        required: ["query"],
      },
    },
    {
      name: "get_project_info",
      description: "Return project root name, OS/shell info, key config files, and compact top-level structure.",
      annotations: { title: "Get Project Info", ...readOnlyAnn },
      inputSchema: { type: "object", properties: {} },
    },
  ];
  if (allowShell) {
    tools.push({
      name: "run_command",
      description: `Run a shell command inside the project root (${process.platform === "win32" ? "PowerShell/CMD" : "bash/sh"}) and return exitCode, stdout, and stderr. Do NOT use run_command 1-by-1 to list or read files; use list_directory / read_files / search_text for that.`,
      annotations: {
        title: "Run Command",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      inputSchema: {
        type: "object",
        properties: {
          command: { type: "string", description: "Shell command to execute" },
          cwd: { type: "string", description: "Optional relative subfolder inside project root" },
          timeoutMs: { type: "integer", minimum: 1000, maximum: 180000, description: "Timeout in ms (default 45000)" },
        },
        required: ["command"],
      },
    });
  }
  if (allowWrite) {
    tools.push({
      name: "write_file",
      description: "Create or overwrite a file inside the project (creates checkpoint backup automatically).",
      annotations: {
        title: "Write File",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        type: "object",
        properties: {
          relativePath: { type: "string" },
          content: { type: "string" },
        },
        required: ["relativePath", "content"],
      },
    });
    tools.push({
      name: "replace_lines",
      description: "Surgically replace lines from startLine to endLine (1-indexed inclusive) in a file.",
      annotations: {
        title: "Replace Lines",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        type: "object",
        properties: {
          relativePath: { type: "string" },
          startLine: { type: "integer", minimum: 1 },
          endLine: { type: "integer", minimum: 1 },
          newContent: { type: "string" },
        },
        required: ["relativePath", "startLine", "endLine", "newContent"],
      },
    });
  }
  return tools;
}

async function executeBridgeTool(name, args, projectRoot, allowWrite, allowShell) {
  const uiLimits = await loadUiState().catch(() => ({}));
  const maxFileBytes =
    typeof uiLimits.maxReadFileKB === "number" && uiLimits.maxReadFileKB >= 32
      ? Math.floor(uiLimits.maxReadFileKB) * 1024
      : DEFAULT_MAX_FILE_BYTES;
  const maxCmdLength =
    typeof uiLimits.maxCommandLength === "number" && uiLimits.maxCommandLength >= 256
      ? Math.floor(uiLimits.maxCommandLength)
      : 8192;
  const defaultShellTimeoutMs =
    typeof uiLimits.shellTimeoutSec === "number" && uiLimits.shellTimeoutSec >= 5
      ? Math.floor(uiLimits.shellTimeoutSec) * 1000
      : 45000;
  const maxCmdOutputChars =
    typeof uiLimits.maxToolOutputChars === "number" && uiLimits.maxToolOutputChars >= 2000
      ? Math.floor(uiLimits.maxToolOutputChars)
      : MAX_CMD_OUTPUT_CHARS;

  if (name === "list_directory") {
    const { abs, rel } = resolveSafeBridgePath(projectRoot, args?.relativePath || ".");
    const maxDepth = Math.max(1, Math.min(4, Number(args?.maxDepth || 2)));
    const st = await stat(abs);
    if (!st.isDirectory()) throw new Error(`Bukan direktori: ${rel}`);
    const entries = [];
    await listDirTree(abs, rel === "." ? "" : rel, 1, maxDepth, entries);
    auditLog("list_directory", `${rel} (${entries.length})`, "ALLOWED");
    return {
      root: basename(projectRoot),
      path: rel,
      count: entries.length,
      truncated: entries.length >= 200,
      entries,
    };
  }

  if (name === "read_files") {
    const rawPaths = Array.isArray(args?.relativePaths)
      ? args.relativePaths
      : Array.isArray(args?.paths)
        ? args.paths
        : [];
    const list = [...new Set(rawPaths.map((p) => String(p || "").trim()).filter(Boolean))].slice(0, 15);
    if (list.length === 0) throw new Error("Parameter relativePaths wajib berisi minimal 1 path.");
    const maxLines = Math.max(20, Math.min(500, Number(args?.maxLinesPerFile || 200)));
    const files = [];
    let totalChars = 0;
    for (const p of list) {
      try {
        const { abs, rel } = resolveSafeBridgePath(projectRoot, p);
        const st = await stat(abs);
        if (!st.isFile()) {
          files.push({ path: rel, error: "Bukan file" });
          continue;
        }
        if (st.size > DEFAULT_MAX_FILE_BYTES) {
          files.push({ path: rel, error: `File terlalu besar (${st.size} bytes)` });
          continue;
        }
        const raw = await readFile(abs, "utf8");
        const lines = raw.split(/\r?\n/);
        const slice = lines.slice(0, maxLines);
        let content = slice.map((l, i) => `${i + 1} | ${l}`).join("\n");
        if (totalChars + content.length > 160000) {
          const room = Math.max(0, 160000 - totalChars);
          content = room > 200 ? content.slice(0, room) + "\n...[truncated]" : "[batch size limit reached]";
        }
        totalChars += content.length;
        files.push({ path: rel, totalLines: lines.length, returnedLines: slice.length, content });
      } catch (err) {
        files.push({ path: p, error: err?.message || String(err) });
      }
    }
    auditLog("read_files", `${list.length} files`, "ALLOWED");
    return { count: files.length, files };
  }

  if (name === "run_command") {
    if (!allowShell) {
      auditLog("run_command", args?.command || "", "BLOCKED (shell disabled)");
      throw new Error("Shell command disabled: aktifkan 'Izinkan Jalankan Command (Allow Shell)' di MCP Bridge.");
    }
    const command = String(args?.command || args?.cmd || "").trim();
    if (!command) throw new Error("Parameter command wajib diisi.");
    const chk = checkCommand(command, { maxLength: maxCmdLength });
    if (chk.denied) {
      auditLog("run_command", command.slice(0, 100), `BLOCKED (${chk.reason})`);
      throw new Error(`Command diblokir oleh kebijakan keamanan: ${chk.reason}`);
    }
    let cwd = projectRoot;
    if (args?.cwd && String(args.cwd).trim()) {
      const resolvedCwd = resolveSafeBridgePath(projectRoot, String(args.cwd).trim());
      cwd = resolvedCwd.abs;
    }
    const timeoutMs = Math.max(1000, Math.min(3600000, Number(args?.timeoutMs || defaultShellTimeoutMs)));
    auditLog("run_command", command.slice(0, 120), "RUNNING");
    const res = await runCommand({
      command,
      cwd,
      timeoutMs,
      maxOutputBytes: Math.max(256 * 1024, maxCmdOutputChars * 2),
    });
    const trimOut = (s) => {
      const str = String(s || "");
      if (str.length <= maxCmdOutputChars) return { text: str, truncated: false };
      const head = Math.floor(maxCmdOutputChars * 0.4);
      const tail = maxCmdOutputChars - head;
      return {
        text: str.slice(0, head) + `\n... [truncated ${str.length - maxCmdOutputChars} chars] ...\n` + str.slice(-tail),
        truncated: true,
      };
    };
    const out = trimOut(redactSecrets(res.stdout));
    const err = trimOut(redactSecrets(res.stderr));
    auditLog("run_command", `${command.slice(0, 80)} -> exit ${res.exitCode}`, "DONE");
    return {
      command,
      exitCode: res.exitCode,
      killed: Boolean(res.killed),
      killReason: res.killReason || null,
      stdout: out.text,
      stderr: err.text,
      truncated: out.truncated || err.truncated,
    };
  }

  if (name === "read_file") {
    const relInput = String(args?.relativePath || args?.path || "").trim();
    if (!relInput) throw new Error("Parameter relativePath wajib diisi.");
    const { abs, rel } = resolveSafeBridgePath(projectRoot, relInput);
    const st = await stat(abs);
    if (!st.isFile()) throw new Error(`Bukan file: ${rel}`);
    if (st.size > maxFileBytes) {
      auditLog("read_file", rel, "BLOCKED (too large)");
      throw new Error(`File melebihi batas ${maxFileBytes} bytes.`);
    }
    const raw = await readFile(abs, "utf8");
    const lines = raw.split(/\r?\n/);
    const start = args?.startLine ? Math.max(1, Number(args.startLine)) : 1;
    const end = args?.endLine ? Math.min(lines.length, Number(args.endLine)) : lines.length;
    const slice = lines.slice(start - 1, end);
    auditLog("read_file", `${rel}:${start}-${end}`, "ALLOWED");
    return {
      path: rel,
      totalLines: lines.length,
      startLine: start,
      endLine: Math.max(start, start + slice.length - 1),
      content: slice.join("\n"),
    };
  }

  if (name === "search_text") {
    const query = String(args?.query || "").trim();
    if (!query) throw new Error("Parameter query wajib diisi.");
    const { abs, rel } = resolveSafeBridgePath(projectRoot, args?.relativePath || ".");
    const extFilter = args?.fileExt ? String(args.fileExt).toLowerCase() : "";
    const files = await walkFilesForSearch(abs);
    const matches = [];
    const qLower = query.toLowerCase();
    for (const f of files) {
      if (matches.length >= MAX_SEARCH_RESULTS) break;
      if (extFilter && !f.toLowerCase().endsWith(extFilter)) continue;
      const full = join(abs, f);
      const st = await stat(full).catch(() => null);
      if (!st || !st.isFile() || st.size > DEFAULT_MAX_FILE_BYTES) continue;
      const txt = await readFile(full, "utf8").catch(() => null);
      if (!txt || txt.includes("\u0000")) continue;
      const lines = txt.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(qLower)) {
          matches.push({
            file: rel === "." ? f : `${rel}/${f}`,
            line: i + 1,
            text: lines[i].trim().slice(0, 220),
          });
          if (matches.length >= MAX_SEARCH_RESULTS) break;
        }
      }
    }
    auditLog("search_text", `${query} (${matches.length} hits)`, "ALLOWED");
    return { query, count: matches.length, matches };
  }

  if (name === "get_project_info") {
    const top = await readdir(projectRoot, { withFileTypes: true }).catch(() => []);
    const items = top
      .filter((e) => !IGNORED_DIRS.has(e.name) && !isBlockedRelative(e.name))
      .map((e) => ({ name: e.name, type: e.isDirectory() ? "dir" : "file" }));
    const keyFiles = items.filter((i) => i.type === "file" && /^(package\.json|README\.md|pyproject\.toml|requirements\.txt|Cargo\.toml|go\.mod)$/i.test(i.name)).map((i) => i.name);
    auditLog("get_project_info", basename(projectRoot), "ALLOWED");
    return {
      projectName: basename(projectRoot),
      platform: process.platform,
      shell: process.platform === "win32" ? "powershell" : "bash",
      allowWrite,
      allowShell,
      keyFiles,
      topLevelCount: items.length,
      topLevel: items.slice(0, 60),
    };
  }

  if (name === "write_file") {
    if (!allowWrite) {
      auditLog("write_file", args?.relativePath || "", "BLOCKED (read-only)");
      throw new Error("Write disabled: aktifkan allowWrite di MCP Bridge untuk menulis file.");
    }
    const relInput = String(args?.relativePath || "").trim();
    if (!relInput) throw new Error("Parameter relativePath wajib diisi.");
    const { abs, rel } = resolveSafeBridgePath(projectRoot, relInput);
    await backupFile(projectRoot, rel, abs).catch(() => {});
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, String(args?.content ?? ""), "utf8");
    auditLog("write_file", rel, "ALLOWED");
    return { ok: true, path: rel };
  }

  if (name === "replace_lines") {
    if (!allowWrite) {
      auditLog("replace_lines", args?.relativePath || "", "BLOCKED (read-only)");
      throw new Error("Write disabled: aktifkan allowWrite di MCP Bridge untuk mengedit file.");
    }
    const relInput = String(args?.relativePath || "").trim();
    if (!relInput) throw new Error("Parameter relativePath wajib diisi.");
    const { abs, rel } = resolveSafeBridgePath(projectRoot, relInput);
    const raw = await readFile(abs, "utf8");
    const eol = raw.includes("\r\n") ? "\r\n" : "\n";
    const lines = raw.split(/\r?\n/);
    const start = Math.max(1, Number(args?.startLine || 1));
    const end = Math.min(lines.length, Math.max(start, Number(args?.endLine || start)));
    const replLines = String(args?.newContent ?? "").split(/\r?\n/);
    await backupFile(projectRoot, rel, abs).catch(() => {});
    lines.splice(start - 1, end - start + 1, ...replLines);
    await writeFile(abs, lines.join(eol), "utf8");
    auditLog("replace_lines", `${rel}:${start}-${end}`, "ALLOWED");
    return { ok: true, path: rel, replacedLines: end - start + 1, newTotalLines: lines.length };
  }

  throw new Error(`Unknown MCP bridge tool: ${name}`);
}

async function checkMcpRequestAuth(req, res, bridge) {
  const auth = String(req.headers.authorization || "");
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const apiKey = String(req.headers["x-api-key"] || "").trim();
  const token = bearer || apiKey;
  const pathWorkspace = String(req.params?.workspaceId || "").trim();
  const headerWorkspace = String(req.headers["mcp-workspace"] || "").trim();
  if (pathWorkspace && headerWorkspace && pathWorkspace !== headerWorkspace) {
    res.status(400).json({
      jsonrpc: "2.0",
      error: { code: -32020, message: "Workspace URL dan header tidak cocok." },
      id: req.body?.id ?? null
    });
    return null;
  }
  const workspaceId = pathWorkspace || headerWorkspace;

  if (!token) {
    const origin = getExternalOrigin(req);
    res.setHeader(
      "WWW-Authenticate",
      `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`
    );
    res.status(401).json({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: "Token autentikasi MCP wajib diisi (OAuth atau Bearer token)."
      },
      id: req.body?.id ?? null
    });
    return null;
  }

  if (workspaceId) {
    const identity = await authenticateClientCredential(token, workspaceId);
    if (identity) {
      const wsState = await getWorkspaceState().catch(() => ({ workspaces: [], clients: [] }));
      const ws = (wsState.workspaces || []).find((w) => w.id === workspaceId);
      const cl = (wsState.clients || []).find((c) => c.id === identity.clientId);
      return {
        ...identity,
        aiName: cl?.name || identity.clientId,
        workspaceName: ws?.name || basename(identity.workspacePath || workspaceId),
      };
    }
  }

  await mcpOAuth.ensureLoaded();
  const oauthInfo = mcpOAuth.getAccessTokenInfo(token);
  const isOAuthValid = Boolean(oauthInfo);
  let isBridgeTokenValid = false;
  if (bridge?.token && token.length === bridge.token.length) {
    isBridgeTokenValid = timingSafeEqual(Buffer.from(token, "utf8"), Buffer.from(bridge.token, "utf8"));
  }

  if (isOAuthValid || isBridgeTokenValid) {
    let workspacePath = null;
    let workspaceName = "";
    if (workspaceId) {
      const wsState = await getWorkspaceState().catch(() => ({ workspaces: [] }));
      const ws = (wsState.workspaces || []).find((w) => w.id === workspaceId);
      if (ws) {
        workspacePath = ws.path;
        workspaceName = ws.name;
      }
    }
    if (!workspacePath) {
      workspacePath = await resolveProjectRoot();
    }
    if (!workspaceName) {
      workspaceName = basename(workspacePath);
    }
    const access = bridge?.allowShell ? "full" : (bridge?.allowWrite !== false ? "read_write" : "read");
    return {
      clientId: isOAuthValid ? oauthInfo.clientId : "bridge-token",
      aiName: isOAuthValid ? oauthInfo.clientName : "Bearer / CLI",
      workspaceId: workspaceId || "active-project",
      workspaceName,
      workspacePath,
      access,
    };
  }

  res.status(403).json({
    jsonrpc: "2.0",
    error: {
      code: -32003,
      message: workspaceId
        ? "Credential tidak valid atau client tidak memiliki akses ke workspace."
        : "Token tidak valid atau sudah kedaluwarsa."
    },
    id: req.body?.id ?? null
  });
  return null;
}

function applyMcpCors(req, res) {
  const origin = String(req.headers.origin || "");
  if (!origin) return true;
  const allowed = new Set(
    String(process.env.MCP_ALLOWED_ORIGINS || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );
  const sameOrigin = `${req.protocol}://${req.get("host")}`;
  if (origin !== sameOrigin && !allowed.has(origin)) {
    res.status(403).end();
    return false;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  return true;
}

export function attachMcpBridgeRoutes(app) {
  attachMcpOAuthRoutes(app, async () => {
    await mcpManager.ensureLoaded();
    return mcpManager.getBridgeConfig();
  });

  app.get("/api/mcp/bridge-health", async (_req, res) => {
    await mcpManager.ensureLoaded();
    const bridge = mcpManager.getBridgeConfig();
    const projectRoot = await resolveProjectRoot();
    res.json({
      status: bridge.enabled ? "ok" : "disabled",
      root: basename(projectRoot),
      mode: bridge.allowWrite ? "read-write" : "read-only",
      authMode: "per-client",
      allowWrite: bridge.allowWrite
    });
  });

  app.options("/mcp", (req, res) => {
    if (!applyMcpCors(req, res)) return;
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-API-Key, MCP-Workspace, MCP-Protocol-Version, Mcp-Method, Mcp-Name"
    );
    res.status(204).end();
  });
  app.options("/mcp/:workspaceId", (req, res) => {
    if (!applyMcpCors(req, res)) return;
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-API-Key, MCP-Protocol-Version, Mcp-Method, Mcp-Name"
    );
    res.status(204).end();
  });

  app.get("/mcp", async (req, res) => {
    if (!applyMcpCors(req, res)) return;
    await mcpManager.ensureLoaded();
    const bridge = mcpManager.getBridgeConfig();
    const identity = await checkMcpRequestAuth(req, res, bridge);
    if (!identity) return;
    res.status(405).json({
      error: "Method Not Allowed (stateless Streamable HTTP MCP endpoint)"
    });
  });

  app.delete("/mcp", (req, res) => {
    if (!applyMcpCors(req, res)) return;
    res.status(405).json({ error: "Method Not Allowed (stateless)" });
  });
  app.get("/mcp/:workspaceId", async (req, res) => {
    if (!applyMcpCors(req, res)) return;
    await mcpManager.ensureLoaded();
    const bridge = mcpManager.getBridgeConfig();
    const identity = await checkMcpRequestAuth(req, res, bridge);
    if (!identity) return;
    res.status(405).json({ error: "Method Not Allowed (POST only)" });
  });
  app.delete("/mcp/:workspaceId", (req, res) => {
    if (!applyMcpCors(req, res)) return;
    res.status(405).json({ error: "Method Not Allowed (stateless)" });
  });
  const handleMcpPost = async (req, res) => {
    if (!applyMcpCors(req, res)) return;
    const remote = String(req.socket?.remoteAddress || "unknown");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-API-Key, MCP-Workspace, MCP-Protocol-Version, Mcp-Method, Mcp-Name"
    );
    await mcpManager.ensureLoaded();
    const bridge = mcpManager.getBridgeConfig();
    if (!bridge.enabled) {
      return res.status(503).json({
        jsonrpc: "2.0",
        error: { code: -32000, message: "MCP Bridge sedang dinonaktifkan." },
        id: req.body?.id ?? null
      });
    }

    const identity = await checkMcpRequestAuth(req, res, bridge);
    if (!identity) return;
    const envRateLimitRaw = process.env.MCP_RATE_LIMIT_PER_MINUTE;
    const envRateLimit = envRateLimitRaw === undefined ? NaN : Number(envRateLimitRaw);
    const bridgeRateLimit =
      Number.isInteger(envRateLimit) && envRateLimit >= 0
        ? envRateLimit
        : typeof bridge.rateLimitPerMinute === "number" && Number.isFinite(bridge.rateLimitPerMinute)
          ? bridge.rateLimitPerMinute
          : 120;
    // 0 = tanpa batas dari server ini
    if (bridgeRateLimit > 0) {
      const ipRetry = takeMcpRateLimit("ip:" + remote, Math.max(bridgeRateLimit * 2, 300));
      if (ipRetry) return sendMcpRateLimit(res, ipRetry);
    }
    const clientLimit = bridgeRateLimit > 0 ? Math.min(10000, Math.max(10, bridgeRateLimit)) : 0;
    if (clientLimit > 0) {
      const clientRetry = takeMcpRateLimit("client:" + identity.clientId, clientLimit);
      if (clientRetry) return sendMcpRateLimit(res, clientRetry);
    }

    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({
        jsonrpc: "2.0",
        error: { code: -32600, message: "Invalid JSON-RPC Request" },
        id: null
      });
    }

    const { id = null, method, params = {} } = body;
    const protocolHeader = String(req.headers["mcp-protocol-version"] || "");
    const metaVersion = String(
      params?._meta?.["io.modelcontextprotocol/protocolVersion"] || ""
    );
    const modernProtocol = protocolHeader === "2026-07-28";
    const legacyVersions = ["2025-03-26", "2025-06-18", "2025-11-25"];
    const supportedVersions = [...legacyVersions, "2026-07-28"];

    if (protocolHeader && !supportedVersions.includes(protocolHeader)) {
      return res.status(400).json({
        jsonrpc: "2.0",
        id,
        error: {
          code: -32021,
          message: "Unsupported protocol version. Supported: " +
            supportedVersions.join(", ")
        }
      });
    }

    if (modernProtocol) {
      const headerMethod = String(req.headers["mcp-method"] || "");
      const headerName = String(req.headers["mcp-name"] || "");
      const mismatch = metaVersion !== protocolHeader ||
        headerMethod !== method ||
        (method === "tools/call" && headerName !== String(params?.name || ""));
      if (mismatch) {
        return res.status(400).json({
          jsonrpc: "2.0",
          id,
          error: {
            code: -32020,
            message: "MCP header mismatch: version, method, atau name tidak cocok."
          }
        });
      }
    } else if (metaVersion) {
      return res.status(400).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32020, message: "Protocol metadata tidak valid." }
      });
    }

    const allowWrite = bridge.allowWrite !== false && identity.access !== "read";
    const allowShell = bridge.allowShell !== false && identity.access === "full";

    try {
      if (String(method || "").startsWith("notifications/")) {
        return res.status(202).end();
      }

      if (method === "initialize" && !modernProtocol) {
        const requested = String(params?.protocolVersion || "2025-03-26");
        if (!legacyVersions.includes(requested)) {
          return res.status(400).json({
            jsonrpc: "2.0",
            id,
            error: {
              code: -32021,
              message: "Unsupported protocol version. Supported: " +
                legacyVersions.join(", ")
            }
          });
        }
        res.setHeader("MCP-Protocol-Version", requested);
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: requested,
            capabilities: { tools: {} },
            serverInfo: { name: "local-ide-bridge", version: "3.1.0" }
          }
        });
      }

      if (method === "ping") {
        return res.json({ jsonrpc: "2.0", id, result: {} });
      }

      if (method === "tools/list") {
        let tools = getBridgeTools(allowWrite, allowShell);
        if (Array.isArray(identity.allowedTools)) {
          const allowedSet = new Set(identity.allowedTools);
          tools = tools.filter((t) => allowedSet.has(t.name));
        }
        return res.json({
          jsonrpc: "2.0",
          id,
          result: { tools }
        });
      }

      if (method === "tools/call") {
        const configuredRoot = identity.workspacePath;
        const projectRoot = realpathSync(configuredRoot);
        const sameRoot = process.platform === "win32" ?
          projectRoot.toLowerCase() === configuredRoot.toLowerCase() :
          projectRoot === configuredRoot;
        if (!sameRoot || !(await stat(projectRoot)).isDirectory()) {
          throw new Error("Workspace root berubah atau tidak lagi tersedia.");
        }
        const toolName = String(params?.name || "");
        const toolArgs = params?.arguments || {};
        if (Array.isArray(identity.allowedTools) && !identity.allowedTools.includes(toolName)) {
          throw new Error(`Tool "${toolName}" tidak diizinkan untuk AI client "${identity.clientId}".`);
        }
        const targetLabel =
          toolArgs.relativePath ||
          (Array.isArray(toolArgs.relativePaths) ? `${toolArgs.relativePaths.length} files` : "") ||
          toolArgs.query ||
          toolArgs.command?.slice(0, 60) ||
          identity.workspaceName ||
          identity.workspaceId;
        const started = Date.now();
        const result = await executeBridgeTool(
          toolName,
          toolArgs,
          projectRoot,
          allowWrite,
          allowShell
        );
        recordMcpActivity({
          aiName: identity.aiName || identity.clientId,
          clientId: identity.clientId,
          workspaceId: identity.workspaceId,
          workspaceName: identity.workspaceName || basename(projectRoot),
          access: identity.access,
          tool: toolName,
          target: String(targetLabel || ""),
          durationMs: Date.now() - started,
          ok: true,
          status: `OK (${identity.access})`,
          argsPreview: JSON.stringify(toolArgs, null, 2),
          resultPreview: JSON.stringify(result, null, 2),
        });
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(result) }]
          }
        });
      }

      return res.status(modernProtocol ? 404 : 400).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      });
    } catch (err) {
      const msg = err?.message || String(err);
      recordMcpActivity({
        aiName: identity.aiName || identity.clientId,
        clientId: identity.clientId,
        workspaceId: identity.workspaceId,
        workspaceName: identity.workspaceName || identity.workspaceId,
        access: identity.access,
        tool: params?.name || method || "unknown",
        target: msg.slice(0, 100),
        durationMs: null,
        ok: false,
        status: "ERR",
        argsPreview: params?.arguments ? JSON.stringify(params.arguments, null, 2) : "",
        resultPreview: msg,
      });
      if (method === "tools/call") {
        return res.json({
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [{ type: "text", text: msg }]
          }
        });
      }
      return res.status(500).json({
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: msg }
      });
    }
  };
  app.post("/mcp", handleMcpPost);
  app.post("/mcp/:workspaceId", handleMcpPost);
}
