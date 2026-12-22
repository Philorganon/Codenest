import { readdir, stat, readFile, writeFile, mkdir, rm, rename, open } from "node:fs/promises";
import { dirname, extname } from "node:path";
import {
  getConfig,
  getPublicProviders,
  getEditableProviders,
  saveProviderConfig,
  deleteProviderConfig,
  addModelToProvider,
  updateModelInProvider,
  deleteModelFromProvider,
} from "../config.js";
import { Sandbox, SandboxError } from "../security/sandbox.js";
import { parseMessage } from "../security/validate.js";
import { createSession, resolveApproval } from "../agent/session.js";
import { runAgentLoop, serializeMemory } from "../agent/loop.js";
import {
  loadSessionData,
  saveSession,
  clearSession,
  listThreads,
  createThread,
  switchThread,
  renameThread,
  deleteThread,
} from "../agent/persistence.js";
import { compactSessionMessagesInPlace, buildContextWindow } from "../agent/context.js";
import { loadUiState, saveUiState } from "../agent/ui-state.js";
import { createProjectWatcher } from "../tools/watcher.js";
import { createAdapter } from "../llm/provider.js";
import { backupFile, readLastBackup, restoreLastBackup } from "../agent/checkpoint.js";
import { globTool, grepTool, readFilesTool } from "../tools/file.js";
import { checkCommand } from "../security/deny.js";
import { runCommand } from "../tools/shell.js";
import { mcpManager } from "../mcp/client.js";
import { tunnelManager } from "../mcp/tunnel.js";
import {
  listSkills,
  serializeSkillsForClient,
  installSkillsFromSource,
  createCustomSkill,
  toggleSkill,
  deleteSkill,
  readSkillContent,
} from "../skills/manager.js";

const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out",
  ".next", ".nuxt", ".cache", "coverage", ".vscode", ".idea",
  "__pycache__", ".venv", "venv", ".tox", "target",
]);

function serializeSessionSettings(session) {
  return {
    confirmCommands: session.commandConfirm,
    memoryEnabled: session.memoryEnabled,
    webSearchEnabled: session.webSearchEnabled,
    autoContinue: session.autoContinue,
    autoStitch: session.autoStitch,
    skillsEnabled: session.skillsEnabled,
    autoWatchFiles: session.autoWatchFiles,
    thinkingMode: session.thinkingMode,
    replyLanguage: session.replyLanguage,
    maxIterations: session.maxIterations,
    maxLoopRounds: session.maxLoopRounds,
    maxContextChars: session.maxContextChars,
    maxReadFileKB: session.maxReadFileKB,
    maxCommandLength: session.maxCommandLength,
    shellTimeoutSec: session.shellTimeoutSec,
    maxToolOutputChars: session.maxToolOutputChars,
  };
}

function attachWatcher(session) {
  if (session.watcher) {
    try {
      session.watcher.close();
    } catch {}
    session.watcher = null;
  }
  if (!session.autoWatchFiles) return;
  if (session.projectRoot) {
    session.watcher = createProjectWatcher(session.projectRoot, (paths) => {
      send(session.ws, { type: "project.fsChanged", paths });
    });
  }
}

function formatDisplayableMessages(loaded) {
  return (loaded || [])
    .filter(
      (m) =>
        (m.role === "user" && typeof m.content === "string") ||
        (m.role === "assistant" &&
          typeof m.content === "string" &&
          m.content.length > 0)
    )
    .map((m) => ({
      role: m.role,
      content: m.content,
      terminalResult: m.terminalResult,
    }));
}

export function attachWebSocket(wss, config) {
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        try {
          client.terminate();
        } catch {}
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {}
    }
  }, 25000);
  heartbeat.unref?.();

  const unsubTunnel = tunnelManager.onUpdate((st) => {
    for (const client of wss.clients) {
      send(client, { type: "mcp.tunnelUpdated", ...st });
    }
  });

  wss.on("close", () => {
    unsubTunnel();
    clearInterval(heartbeat);
  });

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    const session = createSession(ws, config);

    const initReady = (async () => {
      const saved = await loadUiState();

      if (saved.providerId && saved.model) {
        const prov = config.providers.find((p) => p.id === saved.providerId);
        if (prov && prov.models.includes(saved.model)) {
          session.providerId = prov.id;
          session.model = saved.model;
        }
      }
      if (["plan", "write", "full"].includes(saved.mode)) {
        session.mode = saved.mode;
      }
      if (typeof saved.confirmCommands === "boolean") {
        session.commandConfirm = saved.confirmCommands;
      }
      if (typeof saved.memoryEnabled === "boolean") {
        session.memoryEnabled = saved.memoryEnabled;
      }
      if (typeof saved.webSearchEnabled === "boolean") {
        session.webSearchEnabled = saved.webSearchEnabled;
      }
      if (typeof saved.autoContinue === "boolean") {
        session.autoContinue = saved.autoContinue;
      }
      if (typeof saved.autoStitch === "boolean") {
        session.autoStitch = saved.autoStitch;
      }
      if (typeof saved.skillsEnabled === "boolean") {
        session.skillsEnabled = saved.skillsEnabled;
      }
      if (typeof saved.autoWatchFiles === "boolean") {
        session.autoWatchFiles = saved.autoWatchFiles;
      }
      if (["auto", "on", "off"].includes(saved.thinkingMode)) {
        session.thinkingMode = saved.thinkingMode;
      }
      if (["auto", "id", "en"].includes(saved.replyLanguage)) {
        session.replyLanguage = saved.replyLanguage;
      }
      if (typeof saved.maxIterations === "number" && saved.maxIterations >= 1 && saved.maxIterations <= 200) {
        session.maxIterations = Math.floor(saved.maxIterations);
      }
      if (typeof saved.maxLoopRounds === "number" && saved.maxLoopRounds >= 1 && saved.maxLoopRounds <= 50) {
        session.maxLoopRounds = Math.floor(saved.maxLoopRounds);
      }
      if (typeof saved.maxContextChars === "number" && saved.maxContextChars >= 0 && saved.maxContextChars <= 500000) {
        session.maxContextChars = Math.floor(saved.maxContextChars);
      }
      if (typeof saved.maxReadFileKB === "number" && saved.maxReadFileKB >= 32 && saved.maxReadFileKB <= 51200) {
        session.maxReadFileKB = Math.floor(saved.maxReadFileKB);
      }
      if (typeof saved.maxCommandLength === "number" && saved.maxCommandLength >= 256 && saved.maxCommandLength <= 65536) {
        session.maxCommandLength = Math.floor(saved.maxCommandLength);
      }
      if (typeof saved.shellTimeoutSec === "number" && saved.shellTimeoutSec >= 5 && saved.shellTimeoutSec <= 3600) {
        session.shellTimeoutSec = Math.floor(saved.shellTimeoutSec);
      }
      if (typeof saved.maxToolOutputChars === "number" && saved.maxToolOutputChars >= 2000 && saved.maxToolOutputChars <= 200000) {
        session.maxToolOutputChars = Math.floor(saved.maxToolOutputChars);
      }

      let initialRoot = saved.projectRoot || "";
      if (!initialRoot && process.env.DEFAULT_PROJECT_ROOT) {
        initialRoot = process.env.DEFAULT_PROJECT_ROOT.trim();
      }
      if (initialRoot) {
        try {
          const sandbox = await Sandbox.create(initialRoot);
          session.sandbox = sandbox;
          session.projectRoot = sandbox.root;
          const { messages: loaded, memory, projectNotes, threadId, threads } = await loadSessionData(sandbox.root);
          session.messages = loaded;
          session.memory = memory;
          session.projectNotes = projectNotes || [];
          session.threadId = threadId || null;
          session.threads = threads || [];
          session.sessionLoaded = true;
          attachWatcher(session);
        } catch {
          // Fallback ke DEFAULT_PROJECT_ROOT jika saved.projectRoot tidak valid di OS ini (mis. path Windows di Linux)
          const envRoot = (process.env.DEFAULT_PROJECT_ROOT || "").trim();
          if (envRoot && envRoot !== initialRoot) {
            try {
              await mkdir(envRoot, { recursive: true });
              const sandbox = await Sandbox.create(envRoot);
              session.sandbox = sandbox;
              session.projectRoot = sandbox.root;
              const { messages: loaded, memory, projectNotes } = await loadSessionData(sandbox.root);
              session.messages = loaded;
              session.memory = memory;
              session.projectNotes = projectNotes || [];
              session.sessionLoaded = true;
              attachWatcher(session);
            } catch {
              session.projectRoot = null;
              session.sandbox = null;
            }
          } else if (envRoot) {
            try {
              await mkdir(envRoot, { recursive: true });
              const sandbox = await Sandbox.create(envRoot);
              session.sandbox = sandbox;
              session.projectRoot = sandbox.root;
              session.sessionLoaded = true;
              attachWatcher(session);
            } catch {
              session.projectRoot = null;
              session.sandbox = null;
            }
          } else {
            try {
              const sandbox = await Sandbox.create(process.cwd());
              session.sandbox = sandbox;
              session.projectRoot = sandbox.root;
              const { messages: loaded, memory, projectNotes } = await loadSessionData(sandbox.root);
              session.messages = loaded;
              session.memory = memory;
              session.projectNotes = projectNotes || [];
              session.sessionLoaded = true;
              attachWatcher(session);
            } catch {
              session.projectRoot = null;
              session.sandbox = null;
            }
          }
        }
      }

      const activeCfg = getConfig();
      send(ws, {
        type: "hello",
        providers: getPublicProviders(),
        default: { provider: session.providerId, model: session.model },
        mode: session.mode,
        projectRoot: session.projectRoot,
        platform: process.platform,
        shells: activeCfg.shell.allowed,
        defaultShell: activeCfg.shell.default,
        ...serializeSessionSettings(session),
      });

      if (session.projectRoot) {
        send(ws, { type: "project.changed", root: session.projectRoot });
        const displayable = formatDisplayableMessages(session.messages);
        send(ws, {
          type: "session.loaded",
          count: displayable.length,
          messages: displayable,
          memory: session.memoryEnabled ? serializeMemory(session.memory) : null,
          projectNotes: session.projectNotes,
        });
        const ctx = buildContextWindow(session.messages, {
          maxChars: config.agent.maxContextChars || 96000,
          keepRecent: 14,
        });
          send(ws, { type: "context.stats", ...ctx.stats });
        if (session.threads?.length) {
          send(ws, {
            type: "thread.list",
            activeThreadId: session.threadId,
            threads: session.threads,
          });
        }
      }

      emitSkillsList(session).catch(() => {});
      emitMcpStatus(session).catch(() => {});
      send(ws, { type: "mcp.tunnelUpdated", ...tunnelManager.getStatus() });
    })();

    ws.on("message", async (raw) => {
      await initReady.catch(() => {});
      const parsed = parseMessage(raw.toString("utf8"));
      if (!parsed.ok) {
        return send(ws, { type: "error", message: parsed.error });
      }
      try {
        await handleMessage(session, parsed.data);
      } catch (err) {
        console.error("[ws] handler error:", err);
        send(ws, { type: "error", message: err.message || String(err) });
      }
    });

    ws.on("close", () => {
      if (session.watcher) {
        try {
          session.watcher.close();
        } catch {}
        session.watcher = null;
      }
      if (session.busy && session.memoryEnabled && session.memory && session.projectRoot) {
        session.memory.status = "interrupted";
        session.memory.reason = "disconnected";
        session.memory.updatedAt = new Date().toISOString();
        saveSession(
          session.projectRoot,
          session.messages,
          session.memory,
          session.projectNotes
        ).catch(() => {});
      }
      try {
        session.abortController?.abort();
      } catch {}
      try {
        session.modelTestAbort?.abort();
      } catch {}
      try {
        session.userTermAbort?.abort();
      } catch {}
      for (const [, pending] of session.pendingApprovals) {
        try {
          pending.resolve(false);
        } catch {}
      }
      session.pendingApprovals.clear();
    });

    ws.on("error", (err) => {
      console.error("[ws] socket error:", err.message);
    });
  });
}

function send(ws, data) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));
}

async function ensureSandbox(session) {
  if (session.sandbox) return session.sandbox;
  const sandbox = await Sandbox.create(process.cwd());
  session.sandbox = sandbox;
  session.projectRoot = sandbox.root;
  attachWatcher(session);
  send(session.ws, {
    type: "project.changed",
    root: session.projectRoot,
  });
  return sandbox;
}

const IDE_BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp",
  ".pdf", ".zip", ".gz", ".tar", ".7z", ".rar",
  ".exe", ".dll", ".so", ".dylib", ".bin", ".o", ".a", ".lib",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".mp3", ".mp4", ".wav", ".flac", ".avi", ".mkv", ".webm",
]);

function normRel(p) {
  return String(p || "").replace(/\\/g, "/");
}

async function handleMessage(session, msg) {
  switch (msg.type) {
    case "chat.send":
      return handleChatSend(session, msg);
    case "chat.resume":
      return handleChatResume(session);
    case "memory.dismiss":
      return handleMemoryDismiss(session);
    case "memory.noteAdd":
      return handleMemoryNoteAdd(session, msg);
    case "memory.noteUpdate":
      return handleMemoryNoteUpdate(session, msg);
    case "memory.noteDelete":
      return handleMemoryNoteDelete(session, msg);
    case "memory.notesClear":
      return handleMemoryNotesClear(session);
    case "chat.cancel":
      console.log("[ws] Permintaan batalkan (chat.cancel) diterima.");
      if (session.abortController) {
        session.abortController.abort();
      }
      for (const [, pending] of session.pendingApprovals) {
        try {
          pending.resolve(false);
        } catch {}
      }
      session.pendingApprovals.clear();
      session.busy = false;
      send(session.ws, { type: "chat.done", aborted: true });
      return;
    case "mode.set":
      return handleModeSet(session, msg);
    case "model.set":
      return handleModelSet(session, msg);
    case "model.test":
      return handleModelTest(session, msg);
    case "model.testCancel":
      if (session.modelTestAbort) {
        session.modelTestAbort.abort();
      }
      return;
    case "project.set":
      return handleProjectSet(session, msg);
    case "project.tree":
      return handleProjectTree(session, msg);
    case "file.read":
      return handleFileRead(session, msg);
    case "file.write":
      return handleFileWrite(session, msg);
    case "file.create":
      return handleFileCreate(session, msg);
    case "file.delete":
      return handleFileDelete(session, msg);
    case "file.rename":
      return handleFileRename(session, msg);
    case "file.listAll":
      return handleFileListAll(session);
    case "file.diff":
      return handleFileDiff(session, msg);
    case "file.revert":
      return handleFileRevert(session, msg);
    case "thread.list":
      return handleThreadList(session);
    case "thread.create":
      return handleThreadCreate(session, msg);
    case "thread.switch":
      return handleThreadSwitch(session, msg);
    case "thread.rename":
      return handleThreadRename(session, msg);
    case "thread.delete":
      return handleThreadDelete(session, msg);
    case "mcp.list":
      return emitMcpStatus(session);
    case "mcp.refresh":
      await mcpManager.connectAllEnabled();
      return emitMcpStatus(session);
    case "mcp.discoverLocal":
      return handleMcpDiscoverLocal(session);
    case "mcp.saveServer":
      return handleMcpSaveServer(session, msg);
    case "mcp.toggleServer":
      return handleMcpToggleServer(session, msg);
    case "mcp.deleteServer":
      return handleMcpDeleteServer(session, msg);
    case "mcp.importJson":
      return handleMcpImportJson(session, msg);
    case "mcp.updateBridge":
      return handleMcpUpdateBridge(session, msg);
    case "mcp.tunnelStatus":
      return send(session.ws, { type: "mcp.tunnelUpdated", ...tunnelManager.getStatus() });
    case "mcp.tunnelInstall":
      return handleMcpTunnelInstall(session);
    case "mcp.tunnelStart":
      return handleMcpTunnelStart(session, msg);
    case "mcp.tunnelSetHostname":
      return send(session.ws, {
        type: "mcp.tunnelUpdated",
        ...tunnelManager.setHostname(msg.hostname),
      });
    case "mcp.tunnelStop":
      await tunnelManager.stop();
      return send(session.ws, { type: "mcp.tunnelUpdated", ...tunnelManager.getStatus() });
    case "file.search":
      return handleFileSearch(session, msg);
    case "terminal.exec":
      return handleTerminalExec(session, msg);
    case "terminal.kill":
      session.userTermAbort?.abort();
      return;
    case "terminal.approve":
      return handleApproval(session, msg.toolCallId, true);
    case "terminal.deny":
      return handleApproval(session, msg.toolCallId, false);
    case "settings.setConfirmCommands":
      return handleSetConfirm(session, msg);
    case "settings.setMemory":
      return handleSetMemory(session, msg);
    case "settings.setWebSearch":
      return handleSetWebSearch(session, msg);
    case "settings.setAutoContinue":
      return handleSetAutoContinue(session, msg);
    case "settings.setThinking":
      return handleSetThinking(session, msg);
    case "settings.update":
      return handleSettingsUpdate(session, msg);
    case "session.compact":
      return handleSessionCompact(session);
    case "skills.list":
      return emitSkillsList(session);
    case "skills.install":
      return handleSkillsInstall(session, msg);
    case "skills.create":
      return handleSkillsCreate(session, msg);
    case "skills.toggle":
      return handleSkillsToggle(session, msg);
    case "skills.delete":
      return handleSkillsDelete(session, msg);
    case "skills.read":
      return handleSkillsRead(session, msg);
    case "session.clear":
      return handleSessionClear(session);
    case "config.listProviders":
      return send(session.ws, {
        type: "config.providers",
        providers: getPublicProviders(),
      });
    case "config.listEditable":
      return handleConfigListEditable(session);
    case "config.providerSave":
      return handleConfigProviderSave(session, msg);
    case "config.providerDelete":
      return handleConfigProviderDelete(session, msg);
    case "config.modelAdd":
      return handleConfigModelAdd(session, msg);
    case "config.modelUpdate":
      return handleConfigModelUpdate(session, msg);
    case "config.modelDelete":
      return handleConfigModelDelete(session, msg);
    case "ping":
      return send(session.ws, { type: "pong" });
  }
}

async function handleChatSend(session, msg) {
  if (session.busy) {
    return send(session.ws, {
      type: "error",
      message: "Masih ada request berjalan. Tunggu atau batalkan.",
    });
  }
  if (!session.projectRoot) {
    try {
      const { Sandbox } = await import("../security/sandbox.js");
      const sandbox = await Sandbox.create(process.cwd());
      session.sandbox = sandbox;
      session.projectRoot = sandbox.root;
      send(session.ws, {
        type: "project.changed",
        root: session.projectRoot,
      });
    } catch {}
  }

  let finalUserText = msg.text;
  if (Array.isArray(msg.files) && msg.files.length > 0 && session.sandbox) {
    try {
      const batch = await readFilesTool({
        sandbox: session.sandbox,
        args: {
          paths: msg.files,
          max_lines_per_file: 450,
          line_numbers: true,
        },
      });
      const blocks = [];
      for (const f of batch.files || []) {
        if (f.ok && !f.binary) {
          const rangeNote =
            f.totalLines && f.endLine && f.endLine < f.totalLines
              ? ` (lines ${f.startLine}-${f.endLine} of ${f.totalLines})`
              : ` (${f.totalLines || f.returnedLines || 0} lines)`;
          blocks.push(`=== FILE: ${f.path}${rangeNote} ===\n\`\`\`\n${f.content}\n\`\`\``);
        } else if (f.binary) {
          blocks.push(`=== FILE: ${f.path} (binary ${f.mediaType || "file"}, ${f.size || 0} bytes) ===`);
        } else {
          blocks.push(`=== FILE: ${f.path} (error: ${f.error || "gagal dibaca"}) ===`);
        }
      }
      if (blocks.length > 0) {
        finalUserText = `${msg.text}\n\n[Attached Project Files — dikirim langsung sekaligus, tidak perlu memanggil read_file ulang untuk file-file ini kecuali butuh baris lanjutan]\n\n${blocks.join("\n\n")}`;
      }
    } catch (err) {
      send(session.ws, {
        type: "error",
        message: `Gagal melampirkan file: ${err?.message || err}`,
      });
    }
  }

  // Inline @terminal & @diff context tags
  if (Array.isArray(msg.contextTags) && msg.contextTags.length > 0) {
    const extraCtx = [];
    if (msg.contextTags.includes("terminal") && session.lastTerminalOutput) {
      const t = session.lastTerminalOutput;
      extraCtx.push(
        `=== @terminal (command: ${t.command} | exit: ${t.exitCode}) ===\n\`\`\`\n${String(t.output || "").slice(-8000)}\n\`\`\``
      );
    }
    if (msg.contextTags.includes("diff") && session.projectRoot) {
      try {
        const diffRes = await runCommand({
          command: "git diff --no-color",
          cwd: session.projectRoot,
          timeoutMs: 12000,
          maxOutputBytes: 64000,
        });
        const diffText = (diffRes.stdout || "").trim();
        extraCtx.push(
          diffText
            ? `=== @diff (git diff) ===\n\`\`\`diff\n${diffText.slice(0, 24000)}\n\`\`\``
            : `=== @diff ===\n(Tidak ada perubahan git diff saat ini.)`
        );
      } catch {}
    }
    if (extraCtx.length > 0) {
      finalUserText = `${finalUserText}\n\n${extraCtx.join("\n\n")}`;
    }
  }

  session.busy = true;
  session.abortController = new AbortController();

  try {
    await runAgentLoop({
      session,
      userText: finalUserText,
      config: getConfig(),
    });
    if (session.projectRoot) {
      const tl = await listThreads(session.projectRoot).catch(() => null);
      if (tl) {
        session.threadId = tl.activeThreadId;
        session.threads = tl.threads;
        send(session.ws, {
          type: "thread.list",
          activeThreadId: tl.activeThreadId,
          threads: tl.threads,
        });
      }
    }
  } catch (err) {
    console.error("[chat] error:", err.message);
    send(session.ws, { type: "error", message: err.message || String(err) });
    send(session.ws, { type: "chat.done", error: true });
  } finally {
    session.busy = false;
    session.abortController = null;
  }
}

async function handleChatResume(session) {
  if (session.busy) {
    return send(session.ws, {
      type: "error",
      message: "Masih ada request berjalan. Tunggu atau batalkan.",
    });
  }
  if (!session.memoryEnabled) {
    return send(session.ws, {
      type: "error",
      message: "Fitur memori sedang nonaktif. Aktifkan di Settings untuk melanjutkan.",
    });
  }
  if (!session.memory || session.memory.status !== "interrupted") {
    return send(session.ws, {
      type: "error",
      message: "Tidak ada tugas terhenti untuk dilanjutkan.",
    });
  }

  session.busy = true;
  session.abortController = new AbortController();

  try {
    await runAgentLoop({
      session,
      userText: null,
      config: getConfig(),
      isResume: true,
    });
  } catch (err) {
    console.error("[chat.resume] error:", err.message);
    send(session.ws, { type: "error", message: err.message || String(err) });
    send(session.ws, { type: "chat.done", error: true });
  } finally {
    session.busy = false;
    session.abortController = null;
  }
}

async function handleMemoryDismiss(session) {
  session.memory = null;
  if (session.projectRoot) {
    await saveSession(session.projectRoot, session.messages, null, session.projectNotes);
  }
  send(session.ws, { type: "memory.updated", memory: null });
}

async function handleMemoryNoteAdd(session, msg) {
  if (!session.projectRoot) {
    return send(session.ws, {
      type: "error",
      message: "Pilih folder project terlebih dahulu untuk menyimpan memori.",
    });
  }
  const text = String(msg.text || "").trim().slice(0, 500);
  if (!text) return;
  if (!Array.isArray(session.projectNotes)) session.projectNotes = [];
  const now = new Date().toISOString();
  session.projectNotes.push({
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text,
    source: "user",
    createdAt: now,
    updatedAt: now,
  });
  if (session.projectNotes.length > 50) {
    session.projectNotes = session.projectNotes.slice(-50);
  }
  await saveSession(
    session.projectRoot,
    session.messages,
    session.memoryEnabled ? session.memory : null,
    session.projectNotes
  );
  send(session.ws, { type: "memory.notesUpdated", notes: session.projectNotes });
}

async function handleMemoryNoteUpdate(session, msg) {
  if (!Array.isArray(session.projectNotes)) return;
  const note = session.projectNotes.find((n) => n.id === msg.id);
  if (!note) return;
  const text = String(msg.text || "").trim().slice(0, 500);
  if (!text) return;
  note.text = text;
  note.updatedAt = new Date().toISOString();
  if (session.projectRoot) {
    await saveSession(
      session.projectRoot,
      session.messages,
      session.memoryEnabled ? session.memory : null,
      session.projectNotes
    );
  }
  send(session.ws, { type: "memory.notesUpdated", notes: session.projectNotes });
}

async function handleMemoryNoteDelete(session, msg) {
  if (!Array.isArray(session.projectNotes)) return;
  session.projectNotes = session.projectNotes.filter((n) => n.id !== msg.id);
  if (session.projectRoot) {
    await saveSession(
      session.projectRoot,
      session.messages,
      session.memoryEnabled ? session.memory : null,
      session.projectNotes
    );
  }
  send(session.ws, { type: "memory.notesUpdated", notes: session.projectNotes });
}

async function handleMemoryNotesClear(session) {
  session.projectNotes = [];
  if (session.projectRoot) {
    await saveSession(
      session.projectRoot,
      session.messages,
      session.memoryEnabled ? session.memory : null,
      []
    );
  }
  send(session.ws, { type: "memory.notesUpdated", notes: [] });
}

function handleModeSet(session, msg) {
  session.mode = msg.mode;
  saveUiState({ mode: session.mode });
  send(session.ws, { type: "mode.changed", mode: session.mode });
}

function handleModelSet(session, msg) {
  const config = getConfig();
  const provider = config.providers.find((p) => p.id === msg.provider);
  if (!provider) {
    return send(session.ws, { type: "error", message: "Provider tidak ditemukan." });
  }
  if (!provider.models.includes(msg.model)) {
    return send(session.ws, {
      type: "error",
      message: "Model tidak tersedia untuk provider ini.",
    });
  }
  session.providerId = msg.provider;
  session.model = msg.model;
  saveUiState({ providerId: session.providerId, model: session.model });
  send(session.ws, {
    type: "model.changed",
    provider: session.providerId,
    model: session.model,
  });
}

function syncSessionProviderSelection(session, preferredProvider = null, preferredModel = null) {
  const cfg = getConfig();
  let nextProv =
    (preferredProvider && cfg.providers.find((p) => p.id === preferredProvider)) ||
    cfg.providers.find((p) => p.id === session.providerId) ||
    cfg.providers.find((p) => p.id === cfg.default.provider) ||
    cfg.providers[0];

  let nextModel = session.model;
  if (preferredModel && nextProv.models.includes(preferredModel)) {
    nextModel = preferredModel;
  } else if (!nextProv.models.includes(nextModel)) {
    nextModel = nextProv.models[0];
  }

  const changed = session.providerId !== nextProv.id || session.model !== nextModel;
  session.providerId = nextProv.id;
  session.model = nextModel;
  if (changed) {
    saveUiState({ providerId: session.providerId, model: session.model });
    send(session.ws, {
      type: "model.changed",
      provider: session.providerId,
      model: session.model,
    });
  }
}

async function emitConfigUpdated(session, res, preferredProvider = null, preferredModel = null) {
  syncSessionProviderSelection(session, preferredProvider, preferredModel);
  send(session.ws, { type: "config.providers", providers: res.providers });
  send(session.ws, { type: "config.editable", providers: res.editable });
}

async function handleConfigListEditable(session) {
  try {
    const editable = await getEditableProviders();
    send(session.ws, { type: "config.editable", providers: editable });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function handleConfigProviderSave(session, msg) {
  try {
    const res = await saveProviderConfig(msg);
    const preferredProv =
      msg.originalId && session.providerId === msg.originalId ? msg.id : null;
    await emitConfigUpdated(session, res, preferredProv);
    send(session.ws, { type: "config.saved", action: "providerSave", id: msg.id });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function handleConfigProviderDelete(session, msg) {
  try {
    const res = await deleteProviderConfig(msg.id);
    await emitConfigUpdated(session, res);
    send(session.ws, { type: "config.saved", action: "providerDelete", id: msg.id });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function handleConfigModelAdd(session, msg) {
  try {
    const res = await addModelToProvider(msg.provider, msg.model);
    await emitConfigUpdated(session, res);
    send(session.ws, { type: "config.saved", action: "modelAdd", id: msg.provider });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function handleConfigModelUpdate(session, msg) {
  try {
    const res = await updateModelInProvider(msg.provider, msg.oldModel, msg.newModel);
    const preferredModel =
      session.providerId === msg.provider && session.model === msg.oldModel
        ? msg.newModel
        : null;
    await emitConfigUpdated(session, res, null, preferredModel);
    send(session.ws, { type: "config.saved", action: "modelUpdate", id: msg.provider });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function handleConfigModelDelete(session, msg) {
  try {
    const res = await deleteModelFromProvider(msg.provider, msg.model);
    await emitConfigUpdated(session, res);
    send(session.ws, { type: "config.saved", action: "modelDelete", id: msg.provider });
  } catch (err) {
    send(session.ws, { type: "config.error", message: err.message || String(err) });
  }
}

async function probeSingleModel(adapter, model, parentSignal, timeoutMs = 15000) {
  const start = Date.now();
  const ac = new AbortController();
  const onParentAbort = () => ac.abort();
  if (parentSignal.aborted) ac.abort();
  else parentSignal.addEventListener("abort", onParentAbort, { once: true });

  const timer = setTimeout(() => ac.abort(), timeoutMs);

  try {
    let text = "";
    for await (const ev of adapter.stream({
      model,
      system: "",
      messages: [{ role: "user", content: "Reply with only: OK" }],
      tools: [],
      signal: ac.signal,
      noFallback: true,
    })) {
      if (ev.type === "text" && ev.text) {
        text += ev.text;
        if (text.trim().length > 0) {
          ac.abort();
          break;
        }
      }
    }
    const latencyMs = Date.now() - start;
    if (text.trim().length === 0) {
      return { ok: false, latencyMs, error: "Respons kosong" };
    }
    return { ok: true, latencyMs, sample: text.trim().slice(0, 60) };
  } catch (err) {
    const latencyMs = Date.now() - start;
    if (parentSignal.aborted) {
      return { ok: false, latencyMs, cancelled: true, error: "Dibatalkan" };
    }
    if (err.name === "AbortError") {
      return { ok: false, latencyMs, error: `Timeout (${Math.round(timeoutMs / 1000)}s)` };
    }
    return {
      ok: false,
      latencyMs,
      error: String(err.message || err).slice(0, 140),
    };
  } finally {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}

async function handleModelTest(session, msg) {
  const config = getConfig();
  const provider = config.providers.find((p) => p.id === msg.provider);
  if (!provider) {
    return send(session.ws, { type: "error", message: "Provider tidak ditemukan." });
  }

  const targets = msg.model
    ? provider.models.includes(msg.model)
      ? [msg.model]
      : null
    : [...provider.models];

  if (!targets) {
    return send(session.ws, {
      type: "error",
      message: "Model tidak tersedia untuk provider ini.",
    });
  }

  if (session.modelTestAbort) {
    try {
      session.modelTestAbort.abort();
    } catch {}
  }

  const ac = new AbortController();
  session.modelTestAbort = ac;
  const adapter = createAdapter(provider);

  send(session.ws, {
    type: "model.test.start",
    provider: provider.id,
    models: targets,
  });

  let okCount = 0;
  let failCount = 0;
  let cursor = 0;
  const concurrency = Math.min(4, targets.length);

  async function worker() {
    while (cursor < targets.length && !ac.signal.aborted) {
      const model = targets[cursor++];
      const res = await probeSingleModel(adapter, model, ac.signal);
      if (res.cancelled) break;
      if (res.ok) okCount++;
      else failCount++;
      send(session.ws, {
        type: "model.test.result",
        provider: provider.id,
        model,
        ok: res.ok,
        latencyMs: res.latencyMs,
        sample: res.sample || null,
        error: res.error || null,
      });
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (session.modelTestAbort === ac) {
    session.modelTestAbort = null;
  }

  send(session.ws, {
    type: "model.test.done",
    provider: provider.id,
    okCount,
    failCount,
    cancelled: ac.signal.aborted,
  });
}

function handleSetConfirm(session, msg) {
  session.commandConfirm = msg.value;
  saveUiState({ confirmCommands: session.commandConfirm });
  send(session.ws, {
    type: "settings.changed",
    confirmCommands: session.commandConfirm,
  });
}

function handleSetMemory(session, msg) {
  session.memoryEnabled = Boolean(msg.value);
  saveUiState({ memoryEnabled: session.memoryEnabled });
  send(session.ws, {
    type: "settings.changed",
    memoryEnabled: session.memoryEnabled,
  });
  send(session.ws, {
    type: "memory.updated",
    memory: session.memoryEnabled ? serializeMemory(session.memory) : null,
  });
}

function handleSetWebSearch(session, msg) {
  session.webSearchEnabled = Boolean(msg.value);
  saveUiState({ webSearchEnabled: session.webSearchEnabled });
  send(session.ws, {
    type: "settings.changed",
    webSearchEnabled: session.webSearchEnabled,
  });
}

function handleSetAutoContinue(session, msg) {
  session.autoContinue = Boolean(msg.value);
  saveUiState({ autoContinue: session.autoContinue });
  send(session.ws, {
    type: "settings.changed",
    autoContinue: session.autoContinue,
  });
}

function handleSetThinking(session, msg) {
  session.thinkingMode = msg.value;
  saveUiState({ thinkingMode: session.thinkingMode });
  send(session.ws, {
    type: "settings.changed",
    ...serializeSessionSettings(session),
  });
}

function handleSettingsUpdate(session, msg) {
  const p = msg.patch || {};
  const toSave = {};

  if (typeof p.confirmCommands === "boolean") {
    session.commandConfirm = p.confirmCommands;
    toSave.confirmCommands = session.commandConfirm;
  }
  if (typeof p.memoryEnabled === "boolean") {
    session.memoryEnabled = p.memoryEnabled;
    toSave.memoryEnabled = session.memoryEnabled;
  }
  if (typeof p.webSearchEnabled === "boolean") {
    session.webSearchEnabled = p.webSearchEnabled;
    toSave.webSearchEnabled = session.webSearchEnabled;
  }
  if (typeof p.autoContinue === "boolean") {
    session.autoContinue = p.autoContinue;
    toSave.autoContinue = session.autoContinue;
  }
  if (typeof p.autoStitch === "boolean") {
    session.autoStitch = p.autoStitch;
    toSave.autoStitch = session.autoStitch;
  }
  if (typeof p.skillsEnabled === "boolean") {
    session.skillsEnabled = p.skillsEnabled;
    toSave.skillsEnabled = session.skillsEnabled;
  }
  if (typeof p.autoWatchFiles === "boolean") {
    session.autoWatchFiles = p.autoWatchFiles;
    toSave.autoWatchFiles = session.autoWatchFiles;
    attachWatcher(session);
  }
  if (p.thinkingMode) {
    session.thinkingMode = p.thinkingMode;
    toSave.thinkingMode = session.thinkingMode;
  }
  if (p.replyLanguage) {
    session.replyLanguage = p.replyLanguage;
    toSave.replyLanguage = session.replyLanguage;
  }
  if (typeof p.maxIterations === "number") {
    session.maxIterations = p.maxIterations;
    toSave.maxIterations = session.maxIterations;
  }
  if (typeof p.maxLoopRounds === "number") {
    session.maxLoopRounds = p.maxLoopRounds;
    toSave.maxLoopRounds = session.maxLoopRounds;
  }
  if (typeof p.maxContextChars === "number") {
    session.maxContextChars = p.maxContextChars;
    toSave.maxContextChars = session.maxContextChars;
  }
  if (typeof p.maxReadFileKB === "number") {
    session.maxReadFileKB = p.maxReadFileKB;
    toSave.maxReadFileKB = session.maxReadFileKB;
  }
  if (typeof p.maxCommandLength === "number") {
    session.maxCommandLength = p.maxCommandLength;
    toSave.maxCommandLength = session.maxCommandLength;
  }
  if (typeof p.shellTimeoutSec === "number") {
    session.shellTimeoutSec = p.shellTimeoutSec;
    toSave.shellTimeoutSec = session.shellTimeoutSec;
  }
  if (typeof p.maxToolOutputChars === "number") {
    session.maxToolOutputChars = p.maxToolOutputChars;
    toSave.maxToolOutputChars = session.maxToolOutputChars;
  }

  saveUiState(toSave);
  send(session.ws, {
    type: "settings.changed",
    ...serializeSessionSettings(session),
  });
  if (typeof p.memoryEnabled === "boolean") {
    send(session.ws, {
      type: "memory.updated",
      memory: session.memoryEnabled ? serializeMemory(session.memory) : null,
    });
  }
}

async function handleSessionCompact(session) {
  if (session.busy) {
    return send(session.ws, {
      type: "error",
      message: "Tidak bisa meringkas konteks saat AI sedang bekerja.",
    });
  }
  const summary = compactSessionMessagesInPlace(session.messages, { keepRecent: 8 });
  if (session.projectRoot) {
    await saveSession(
      session.projectRoot,
      session.messages,
      session.memoryEnabled ? session.memory : null,
      session.projectNotes
    );
  }
  const cfg = getConfig();
  const ctx = buildContextWindow(session.messages, {
    maxChars: cfg.agent.maxContextChars || 96000,
    keepRecent: 14,
  });
  send(session.ws, { type: "context.stats", ...ctx.stats });
  send(session.ws, { type: "session.compacted", ...summary });
}

async function emitSkillsList(session) {
  const skills = await listSkills(session.projectRoot);
  send(session.ws, {
    type: "skills.updated",
    skills: serializeSkillsForClient(skills),
  });
}

async function handleSkillsInstall(session, msg) {
  send(session.ws, { type: "skills.installing", source: msg.source });
  try {
    const res = await installSkillsFromSource(msg.source);
    const skills = await listSkills(session.projectRoot);
    send(session.ws, {
      type: "skills.installed",
      ok: true,
      sourceUrl: res.sourceUrl,
      installed: res.installed,
      skills: serializeSkillsForClient(skills),
    });
  } catch (err) {
    send(session.ws, {
      type: "skills.installed",
      ok: false,
      error: err.message || String(err),
    });
  }
}

async function handleSkillsCreate(session, msg) {
  try {
    const created = await createCustomSkill({
      name: msg.name,
      description: msg.description,
      instructions: msg.instructions,
    });
    const skills = await listSkills(session.projectRoot);
    send(session.ws, {
      type: "skills.created",
      ok: true,
      skill: created,
      skills: serializeSkillsForClient(skills),
    });
  } catch (err) {
    send(session.ws, {
      type: "skills.created",
      ok: false,
      error: err.message || String(err),
    });
  }
}

async function handleSkillsToggle(session, msg) {
  await toggleSkill(msg.id, msg.enabled);
  await emitSkillsList(session);
}

async function handleSkillsDelete(session, msg) {
  try {
    await deleteSkill(msg.id);
    await emitSkillsList(session);
  } catch (err) {
    send(session.ws, { type: "error", message: err.message || String(err) });
  }
}

async function handleSkillsRead(session, msg) {
  try {
    const data = await readSkillContent(msg.id, null, session.projectRoot);
    send(session.ws, {
      type: "skills.content",
      ok: true,
      ...data,
    });
  } catch (err) {
    send(session.ws, {
      type: "skills.content",
      ok: false,
      error: err.message || String(err),
    });
  }
}

async function handleSessionClear(session) {
  session.messages = [];
  session.memory = null;
  if (session.projectRoot) {
    await clearSession(session.projectRoot, { keepNotes: true });
  }
  send(session.ws, { type: "memory.updated", memory: null });
  send(session.ws, { type: "context.stats", rawCount: 0, rawChars: 0, finalCount: 0, finalChars: 0, compacted: false });
  send(session.ws, { type: "session.cleared" });
}

async function handleProjectSet(session, msg) {
  try {
    const sandbox = await Sandbox.create(msg.path);
    session.sandbox = sandbox;
    session.projectRoot = sandbox.root;

    const { messages: loaded, memory, projectNotes, threadId, threads } = await loadSessionData(
      sandbox.root
    );
    session.messages = loaded;
    session.memory = memory;
    session.projectNotes = projectNotes || [];
    session.threadId = threadId || null;
    session.threads = threads || [];
    session.sessionLoaded = true;
    saveUiState({ projectRoot: session.projectRoot });
    attachWatcher(session);

    send(session.ws, {
      type: "project.changed",
      root: session.projectRoot,
    });
    const displayable = formatDisplayableMessages(loaded);

    send(session.ws, {
      type: "session.loaded",
      count: displayable.length,
      messages: displayable,
      memory: session.memoryEnabled ? serializeMemory(memory) : null,
      projectNotes: session.projectNotes,
    });
    send(session.ws, {
      type: "thread.list",
      activeThreadId: session.threadId,
      threads: session.threads,
    });
    const cfg = getConfig();
    const ctx = buildContextWindow(session.messages, {
      maxChars: cfg.agent.maxContextChars || 96000,
      keepRecent: 14,
    });
    send(session.ws, { type: "context.stats", ...ctx.stats });
    emitSkillsList(session).catch(() => {});
  } catch (err) {
    const message = err instanceof SandboxError ? err.message : String(err);
    send(session.ws, { type: "error", message });
  }
}

async function handleProjectTree(session, msg) {
  if (!session.sandbox) {
    return send(session.ws, {
      type: "error",
      message: "Belum ada project folder.",
    });
  }
  try {
    const rel = msg.path || "";
    const abs = session.sandbox.resolve(rel || ".");
    const st = await stat(abs);
    if (!st.isDirectory()) throw new SandboxError(`Bukan folder: ${rel || "."}`);

    const entries = await readdir(abs, { withFileTypes: true });
    const result = [];
    for (const e of entries) {
      if (IGNORED_DIRS.has(e.name)) continue;
      result.push({
        name: e.name,
        type: e.isDirectory() ? "dir" : "file",
      });
    }
    result.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    send(session.ws, {
      type: "project.tree",
      path: session.sandbox.relative(abs) || ".",
      entries: result,
    });
  } catch (err) {
    const message = err instanceof SandboxError ? err.message : String(err);
    send(session.ws, { type: "error", message });
  }
}

function handleApproval(session, toolCallId, approved) {
  const found = resolveApproval(session, toolCallId, approved);
  if (!found) {
    send(session.ws, {
      type: "error",
      message: "Approval tidak ditemukan atau sudah kadaluarsa.",
    });
  }
}

async function handleFileRead(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const abs = sandbox.resolve(msg.path);
    const rel = normRel(sandbox.relative(abs));
    const st = await stat(abs);
    if (!st.isFile()) {
      return send(session.ws, {
        type: "file.content",
        path: rel || msg.path,
        ok: false,
        error: "Bukan file.",
      });
    }

    const ext = extname(abs).toLowerCase();
    if (IDE_BINARY_EXTS.has(ext)) {
      return send(session.ws, {
        type: "file.content",
        path: rel,
        absPath: abs,
        ok: true,
        binary: true,
        tooLarge: false,
        size: st.size,
        mtimeMs: st.mtimeMs,
        content: "",
      });
    }

    const MAX_FULL_BYTES = 1024 * 1024;
    const PREVIEW_BYTES = 64 * 1024;

    if (st.size > MAX_FULL_BYTES) {
      const fh = await open(abs, "r");
      try {
        const buf = Buffer.allocUnsafe(Math.min(PREVIEW_BYTES, st.size));
        const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
        const slice = buf.subarray(0, bytesRead);
        if (slice.subarray(0, 4096).includes(0)) {
          return send(session.ws, {
            type: "file.content",
            path: rel,
            absPath: abs,
            ok: true,
            binary: true,
            tooLarge: false,
            size: st.size,
            mtimeMs: st.mtimeMs,
            content: "",
          });
        }
        return send(session.ws, {
          type: "file.content",
          path: rel,
          ok: true,
          binary: false,
          tooLarge: true,
          size: st.size,
          mtimeMs: st.mtimeMs,
          content: slice.toString("utf8"),
        });
      } finally {
        await fh.close();
      }
    }

    const buf = await readFile(abs);
    if (buf.subarray(0, 4096).includes(0)) {
      return send(session.ws, {
        type: "file.content",
        path: rel,
        absPath: abs,
        ok: true,
        binary: true,
        tooLarge: false,
        size: st.size,
        mtimeMs: st.mtimeMs,
        content: "",
      });
    }

    send(session.ws, {
      type: "file.content",
      path: rel,
      ok: true,
      binary: false,
      tooLarge: false,
      size: st.size,
      mtimeMs: st.mtimeMs,
      content: buf.toString("utf8"),
    });
  } catch (err) {
    send(session.ws, {
      type: "file.content",
      path: normRel(msg.path),
      ok: false,
      error: err instanceof SandboxError ? err.message : err.message || String(err),
    });
  }
}

async function handleFileWrite(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const abs = sandbox.resolve(msg.path);
    const rel = normRel(sandbox.relative(abs));

    try {
      const st = await stat(abs);
      if (st.isFile()) {
        await backupFile(sandbox.root, rel, abs);
      }
    } catch {}

    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, msg.content, "utf8");
    const stAfter = await stat(abs);

    send(session.ws, {
      type: "file.saved",
      path: rel,
      ok: true,
      size: stAfter.size,
      mtimeMs: stAfter.mtimeMs,
    });
  } catch (err) {
    send(session.ws, {
      type: "file.saved",
      path: normRel(msg.path),
      ok: false,
      error: err instanceof SandboxError ? err.message : err.message || String(err),
    });
  }
}

async function handleFileCreate(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const abs = sandbox.resolve(msg.path);
    const rel = normRel(sandbox.relative(abs));

    if (msg.kind === "dir") {
      await mkdir(abs, { recursive: true });
    } else {
      let exists = false;
      try {
        await stat(abs);
        exists = true;
      } catch {}
      if (exists) {
        return send(session.ws, {
          type: "file.created",
          ok: false,
          path: rel,
          kind: msg.kind,
          error: "File sudah ada.",
        });
      }
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, "", "utf8");
    }

    send(session.ws, {
      type: "file.created",
      ok: true,
      path: rel,
      kind: msg.kind,
    });
  } catch (err) {
    send(session.ws, {
      type: "file.created",
      ok: false,
      path: normRel(msg.path),
      kind: msg.kind,
      error: err instanceof SandboxError ? err.message : err.message || String(err),
    });
  }
}

async function handleFileDelete(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const abs = sandbox.resolve(msg.path);
    const rel = normRel(sandbox.relative(abs));
    if (!rel || rel === ".") {
      throw new SandboxError("Tidak boleh menghapus root folder project.");
    }
    try {
      const st = await stat(abs);
      if (st.isFile()) {
        await backupFile(sandbox.root, rel, abs);
      }
    } catch {}
    await rm(abs, { recursive: true, force: true });
    send(session.ws, {
      type: "file.deleted",
      ok: true,
      path: rel,
    });
  } catch (err) {
    send(session.ws, {
      type: "file.deleted",
      ok: false,
      path: normRel(msg.path),
      error: err instanceof SandboxError ? err.message : err.message || String(err),
    });
  }
}

async function handleFileRename(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const oldAbs = sandbox.resolve(msg.oldPath);
    const newAbs = sandbox.resolve(msg.newPath);
    const oldRel = normRel(sandbox.relative(oldAbs));
    const newRel = normRel(sandbox.relative(newAbs));
    if (!oldRel || oldRel === "." || !newRel || newRel === ".") {
      throw new SandboxError("Path rename tidak valid.");
    }
    await mkdir(dirname(newAbs), { recursive: true });
    await rename(oldAbs, newAbs);
    send(session.ws, {
      type: "file.renamed",
      ok: true,
      oldPath: oldRel,
      newPath: newRel,
    });
  } catch (err) {
    send(session.ws, {
      type: "file.renamed",
      ok: false,
      oldPath: normRel(msg.oldPath),
      newPath: normRel(msg.newPath),
      error: err instanceof SandboxError ? err.message : err.message || String(err),
    });
  }
}

async function handleFileListAll(session) {
  try {
    const sandbox = await ensureSandbox(session);
    const res = await globTool({ sandbox, args: { pattern: "**/*" } });
    send(session.ws, {
      type: "file.allList",
      ok: true,
      files: (res.files || []).map(normRel),
      truncated: Boolean(res.truncated),
    });
  } catch (err) {
    send(session.ws, {
      type: "file.allList",
      ok: false,
      files: [],
      error: err.message || String(err),
    });
  }
}

async function handleFileSearch(session, msg) {
  try {
    const sandbox = await ensureSandbox(session);
    const pattern = msg.isRegex
      ? msg.query
      : msg.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const res = await grepTool({
      sandbox,
      args: {
        pattern,
        glob: msg.glob || undefined,
        caseSensitive: Boolean(msg.caseSensitive),
      },
    });
    send(session.ws, {
      type: "file.searchResults",
      ok: true,
      query: msg.query,
      matches: (res.matches || []).map((m) => ({ ...m, path: normRel(m.path) })),
      count: res.count || 0,
      filesScanned: res.filesScanned || 0,
      truncated: Boolean(res.truncated),
    });
  } catch (err) {
    send(session.ws, {
      type: "file.searchResults",
      ok: false,
      query: msg.query,
      matches: [],
      count: 0,
      error: err.message || String(err),
    });
  }
}

async function handleTerminalExec(session, msg) {
  if (session.userTermAbort) {
    return send(session.ws, {
      type: "error",
      message: "Masih ada command terminal berjalan. Hentikan dulu.",
    });
  }
  const chk = checkCommand(msg.command);
  if (chk.denied) {
    return send(session.ws, {
      type: "error",
      message: "Command ditolak: " + chk.reason,
    });
  }

  try {
    await ensureSandbox(session);
  } catch (err) {
    return send(session.ws, {
      type: "error",
      message: err.message || "Belum ada folder project.",
    });
  }

  const id = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const activeCfg = getConfig();
  const shell =
    msg.shell && activeCfg.shell.allowed.includes(msg.shell)
      ? msg.shell
      : activeCfg.shell.default;
  const ac = new AbortController();
  session.userTermAbort = ac;

  send(session.ws, {
    type: "terminal.run",
    toolCallId: id,
    command: msg.command,
    shell,
  });

  try {
    const res = await runCommand({
      command: msg.command,
      shell,
      cwd: session.projectRoot,
      signal: ac.signal,
      onStdout: (data) => send(session.ws, { type: "terminal.stdout", toolCallId: id, data }),
      onStderr: (data) => send(session.ws, { type: "terminal.stderr", toolCallId: id, data }),
    });
    session.lastTerminalOutput = {
      command: msg.command,
      exitCode: res.exitCode,
      output: [res.stdout, res.stderr].filter(Boolean).join("\n"),
    };
    send(session.ws, {
      type: "terminal.exit",
      toolCallId: id,
      code: res.exitCode,
      killed: Boolean(res.killed),
      killReason: res.killReason || null,
    });
  } catch (err) {
    send(session.ws, {
      type: "terminal.stderr",
      toolCallId: id,
      data: (err.message || String(err)) + "\n",
    });
    send(session.ws, {
      type: "terminal.exit",
      toolCallId: id,
      code: -1,
      killed: false,
      killReason: null,
    });
  } finally {
    session.userTermAbort = null;
  }
}

function buildLineDiff(oldText, newText) {
  const a = String(oldText ?? "").split(/\r?\n/);
  const b = String(newText ?? "").split(/\r?\n/);
  const maxN = 600;
  const aLines = a.slice(0, maxN);
  const bLines = b.slice(0, maxN);
  const n = aLines.length;
  const m = bLines.length;

  // LCS table for clean unified diff
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (aLines[i] === bLines[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (aLines[i] === bLines[j]) {
      ops.push({ type: "ctx", oldLine: i + 1, newLine: j + 1, text: aLines[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "del", oldLine: i + 1, newLine: null, text: aLines[i] });
      i++;
    } else {
      ops.push({ type: "add", oldLine: null, newLine: j + 1, text: bLines[j] });
      j++;
    }
  }
  while (i < n) {
    ops.push({ type: "del", oldLine: i + 1, newLine: null, text: aLines[i] });
    i++;
  }
  while (j < m) {
    ops.push({ type: "add", oldLine: null, newLine: j + 1, text: bLines[j] });
    j++;
  }

  // Keep changed lines + 3 context lines around each change
  const keep = new Uint8Array(ops.length);
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type !== "ctx") {
      for (let c = Math.max(0, k - 3); c <= Math.min(ops.length - 1, k + 3); c++) {
        keep[c] = 1;
      }
    }
  }

  const hunks = [];
  let lastKept = -1;
  let added = 0;
  let removed = 0;
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type === "add") added++;
    if (ops[k].type === "del") removed++;
    if (!keep[k]) continue;
    if (lastKept !== -1 && k - lastKept > 1) {
      hunks.push({ type: "sep", text: "···" });
    }
    hunks.push(ops[k]);
    lastKept = k;
  }

  return { hunks, added, removed, truncated: a.length > maxN || b.length > maxN };
}

async function handleFileDiff(session, msg) {
  if (!session.sandbox || !session.projectRoot) {
    return send(session.ws, { type: "file.diffResult", ok: false, path: msg.path, error: "Belum ada folder project." });
  }
  try {
    const abs = session.sandbox.resolve(msg.path);
    const rel = normRel(session.sandbox.relative(abs));
    const current = await readFile(abs, "utf8").catch(() => "");
    const bak = await readLastBackup(session.projectRoot, rel);
    if (bak.found) {
      const diff = buildLineDiff(bak.content, current);
      return send(session.ws, {
        type: "file.diffResult",
        ok: true,
        path: rel,
        source: "checkpoint",
        canRevert: true,
        ...diff,
      });
    }
    // Fallback to git diff if no checkpoint backup exists
    const gitRes = await runCommand({
      command: `git show HEAD:"${rel.replace(/"/g, '\\"')}"`,
      cwd: session.projectRoot,
      timeoutMs: 8000,
      maxOutputBytes: 512000,
    }).catch(() => ({ exitCode: 1, stdout: "" }));
    if (gitRes.exitCode === 0) {
      const diff = buildLineDiff(gitRes.stdout, current);
      return send(session.ws, {
        type: "file.diffResult",
        ok: true,
        path: rel,
        source: "git",
        canRevert: false,
        ...diff,
      });
    }
    const diff = buildLineDiff("", current);
    return send(session.ws, {
      type: "file.diffResult",
      ok: true,
      path: rel,
      source: "new",
      canRevert: false,
      ...diff,
    });
  } catch (err) {
    return send(session.ws, {
      type: "file.diffResult",
      ok: false,
      path: msg.path,
      error: err?.message || String(err),
    });
  }
}

async function handleFileRevert(session, msg) {
  if (!session.sandbox || !session.projectRoot) {
    return send(session.ws, { type: "error", message: "Belum ada folder project." });
  }
  try {
    const abs = session.sandbox.resolve(msg.path);
    const rel = normRel(session.sandbox.relative(abs));
    const res = await restoreLastBackup(session.projectRoot, rel, abs);
    send(session.ws, {
      type: "file.reverted",
      ok: true,
      path: rel,
      bytes: res.bytes,
    });
  } catch (err) {
    send(session.ws, {
      type: "file.reverted",
      ok: false,
      path: msg.path,
      error: err?.message || String(err),
    });
  }
}

async function emitLoadedThreadState(session, data) {
  session.threadId = data.activeThreadId;
  session.threads = data.threads;
  session.messages = data.messages || [];
  session.memory = data.memory || null;
  if (Array.isArray(data.projectNotes)) {
    session.projectNotes = data.projectNotes;
  }
  const displayable = formatDisplayableMessages(session.messages);
  send(session.ws, {
    type: "session.loaded",
    count: displayable.length,
    messages: displayable,
    memory: session.memoryEnabled ? serializeMemory(session.memory) : null,
    projectNotes: session.projectNotes,
  });
  send(session.ws, {
    type: "thread.list",
    activeThreadId: session.threadId,
    threads: session.threads,
  });
  const cfg = getConfig();
  const ctx = buildContextWindow(session.messages, {
    maxChars: cfg.agent.maxContextChars || 96000,
    keepRecent: 14,
  });
  send(session.ws, { type: "context.stats", ...ctx.stats });
}

async function handleThreadList(session) {
  if (!session.projectRoot) return;
  const data = await listThreads(session.projectRoot);
  session.threadId = data.activeThreadId;
  session.threads = data.threads;
  send(session.ws, {
    type: "thread.list",
    activeThreadId: data.activeThreadId,
    threads: data.threads,
  });
}

async function handleThreadCreate(session, msg) {
  if (session.busy) {
    return send(session.ws, { type: "error", message: "Tunggu proses AI selesai sebelum membuat thread baru." });
  }
  if (!session.projectRoot) {
    return send(session.ws, { type: "error", message: "Pilih folder project terlebih dahulu." });
  }
  const data = await createThread(session.projectRoot, msg.title);
  await emitLoadedThreadState(session, { ...data, messages: [], memory: null });
}

async function handleThreadSwitch(session, msg) {
  if (session.busy) {
    return send(session.ws, { type: "error", message: "Tunggu proses AI selesai sebelum pindah thread." });
  }
  if (!session.projectRoot) return;
  const data = await switchThread(session.projectRoot, msg.threadId);
  await emitLoadedThreadState(session, data);
}

async function handleThreadRename(session, msg) {
  if (!session.projectRoot) return;
  const data = await renameThread(session.projectRoot, msg.threadId, msg.title);
  session.threads = data.threads;
  send(session.ws, {
    type: "thread.list",
    activeThreadId: data.activeThreadId,
    threads: data.threads,
  });
}

async function handleThreadDelete(session, msg) {
  if (session.busy) {
    return send(session.ws, { type: "error", message: "Tunggu proses AI selesai sebelum menghapus thread." });
  }
  if (!session.projectRoot) return;
  const data = await deleteThread(session.projectRoot, msg.threadId);
  await emitLoadedThreadState(session, data);
}

async function emitMcpStatus(session) {
  await mcpManager.ensureLoaded();
  const status = mcpManager.getStatus();
  send(session.ws, { type: "mcp.updated", ...status });
}

async function handleMcpDiscoverLocal(session) {
  try {
    const res = await mcpManager.discoverLocalAiConfigs();
    send(session.ws, {
      type: "mcp.updated",
      ...res,
      notice:
        res.importedCount > 0
          ? `Berhasil mengimpor ${res.importedCount} MCP server dari ${res.foundSources.map((s) => s.label).join(", ")}.`
          : "Tidak ditemukan konfigurasi MCP lokal di Gemini CLI / Claude / Cursor.",
    });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpSaveServer(session, msg) {
  try {
    const res = await mcpManager.upsertServer(msg.id, msg.config);
    send(session.ws, { type: "mcp.updated", ...res, notice: `MCP server "${msg.id}" disimpan.` });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpToggleServer(session, msg) {
  try {
    const res = await mcpManager.toggleServer(msg.id, msg.enabled);
    send(session.ws, { type: "mcp.updated", ...res });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpDeleteServer(session, msg) {
  try {
    const res = await mcpManager.deleteServer(msg.id);
    send(session.ws, { type: "mcp.updated", ...res, notice: `MCP server "${msg.id}" dihapus.` });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpImportJson(session, msg) {
  try {
    const res = await mcpManager.importMcpJson(msg.json, "json-import");
    send(session.ws, {
      type: "mcp.updated",
      ...res,
      notice: `Berhasil mengimpor ${res.imported.length} MCP server (${res.imported.join(", ")}).`,
    });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpUpdateBridge(session, msg) {
  try {
    const res = await mcpManager.updateBridgeConfig(msg.patch || {});
    send(session.ws, { type: "mcp.updated", ...res, notice: "Pengaturan MCP Bridge diperbarui." });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
  }
}

async function handleMcpTunnelInstall(session) {
  try {
    const st = await tunnelManager.installBinary();
    send(session.ws, { type: "mcp.tunnelUpdated", ...st });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
    send(session.ws, { type: "mcp.tunnelUpdated", ...tunnelManager.getStatus() });
  }
}

async function handleMcpTunnelStart(session, msg) {
  try {
    const st = await tunnelManager.start({
      mode: msg.mode || "quick",
      token: msg.token || "",
      customHostname: msg.customHostname || "",
    });
    send(session.ws, { type: "mcp.tunnelUpdated", ...st });
  } catch (err) {
    send(session.ws, { type: "error", message: err?.message || String(err) });
    send(session.ws, { type: "mcp.tunnelUpdated", ...tunnelManager.getStatus() });
  }
}