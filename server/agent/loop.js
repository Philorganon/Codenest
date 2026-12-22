import { readFile, readdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { createAdapter } from "../llm/provider.js";
import { getToolsForMode, getTool, isToolAllowed } from "../tools/registry.js";
import { checkCommand, checkCommandRisk } from "../security/deny.js";
import { runCommand } from "../tools/shell.js";
import { inspectMediaFile } from "../tools/file.js";
import { SandboxError } from "../security/sandbox.js";
import { mcpManager } from "../mcp/client.js";
import { buildSystemPrompt } from "./prompts.js";
import { waitForApproval } from "./session.js";
import { saveSession } from "./persistence.js";
import { extractCmdCommands, formatTerminalChat } from "./cmd.js";
import { extractTextToolCalls, detectTruncatedToolCall } from "./text-tools.js";
import {
  listSkills,
  readSkillContent,
  getSkillByNameOrId,
  installSkillsFromSource,
  serializeSkillsForClient,
} from "../skills/manager.js";
import {
  isContinueIntent,
  sanitizeMessages,
  buildContextWindow,
  detectCutOffProse,
  dedupeStitchOverlap,
} from "./context.js";

const MAX_TOOL_RESULT_CHARS = 32 * 1024;
const MAX_SKILL_RESULT_CHARS = 48 * 1024;
const MAX_STREAM_ATTEMPTS = 4;
const MAX_STITCH_ROUNDS = 8;
const MAX_SHELL_COMMANDS_PER_TASK = 12;
const MAP_IGNORED_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out",
  ".next", ".nuxt", ".cache", "coverage", ".vscode", ".idea",
  "__pycache__", ".venv", "venv", "target", "sessions",
]);

async function buildCompactProjectMap(projectRoot, maxEntries = 80) {
  if (!projectRoot) return "";
  const lines = [];
  let totalSeen = 0;

  async function walk(absDir, relBase, depth) {
    if (depth > 2 || lines.length >= maxEntries) return;
    const entries = await readdir(absDir, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
    for (const e of entries) {
      if (MAP_IGNORED_DIRS.has(e.name)) continue;
      totalSeen++;
      if (lines.length >= maxEntries) continue;
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      lines.push(e.isDirectory() ? `${rel}/` : rel);
      if (e.isDirectory() && depth < 2) {
        await walk(join(absDir, e.name), rel, depth + 1);
      }
    }
  }

  await walk(projectRoot, "", 1);
  if (lines.length === 0) return "";
  const suffix = totalSeen > lines.length ? `\n... (+${totalSeen - lines.length} more items; use glob/grep/read_files instead of shell loops)` : "";
  return lines.join("\n") + suffix;
}

function buildStitchPrompt(visibleText, inCodeFence) {
  const tail = String(visibleText || "").slice(-220);
  return (
    `[SYSTEM CONTINUATION]: Output kamu sebelumnya terpotong tepat pada bagian akhir berikut:\n` +
    `<<<TAIL\n${tail}\nTAIL>>>\n` +
    `Lanjutkan LANGSUNG tepat dari karakter/kata terakhir yang terpotong di atas hingga seluruh penjelasan selesai tuntas.\n` +
    `ATURAN WAJIB:\n` +
    `- JANGAN mengulangi kalimat yang sudah tertulis.\n` +
    `- JANGAN menulis kata pengantar seperti "Baik, saya lanjutkan" atau "Berikut lanjutannya".\n` +
    (inCodeFence
      ? `- Kamu sedang berada DI DALAM blok kode markdown yang belum ditutup; lanjutkan isi kodenya langsung lalu tutup dengan \`\`\` sebelum melanjutkan teks.`
      : `- Sambung langsung suku kata atau kalimat terakhir agar jika digabungkan menjadi teks yang utuh dan rapi.`)
  );
}

function send(ws, data) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));
}

function truncateForLLM(text, limit = MAX_TOOL_RESULT_CHARS) {
  if (typeof text !== "string") return "";
  if (text.length <= limit) return text;
  const half = Math.floor(limit / 2);
  return (
    text.slice(0, half) +
    `\n\n...[truncated ${text.length - limit} chars]...\n\n` +
    text.slice(-half)
  );
}

function hasUnclosedThink(text) {
  if (typeof text !== "string") return false;
  const openIdx = text.lastIndexOf("<think>");
  if (openIdx === -1) return false;
  const closeIdx = text.lastIndexOf("</think>");
  return closeIdx < openIdx;
}

function isTaskCompleteToolName(name) {
  return /^(?:task[-_\s]?complete|complete[-_\s]?task|finish[-_\s]?task|mark[-_\s]?complete)$/i.test(
    String(name || "").trim()
  );
}

function stripTaskCompleteArtifacts(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/<tool_call>\s*\{[\s\S]*?"(?:name|tool|function)"\s*:\s*"(?:task[-_\s]?complete|complete[-_\s]?task|finish[-_\s]?task|mark[-_\s]?complete)"[\s\S]*?\}\s*<\/tool_call>/gi, "")
    .replace(/<[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)[^>]*(?:task[-_\s]?complete|complete[-_\s]?task|finish[-_\s]?task)[\s\S]*?<\/[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)\s*>/gi, "")
    .replace(/<task_complete\b[^>]*>[\s\S]*?<\/task_complete>/gi, "")
    .replace(/<\/?task_complete\s*\/?>|\[TASK_COMPLETE\]/gi, "");
}

function isRetriableError(err) {
  if (!err) return false;
  if (typeof err.status === "number" && [408, 429, 500, 502, 503, 504, 520, 521, 522, 524].includes(err.status)) {
    return true;
  }
  const msg = String(err.message || err);
  return /fetch failed|network|socket|timeout|macet|econnreset|etimedout|und_err|empty response/i.test(msg);
}

function abortableSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      return reject(err);
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error("Aborted");
      err.name = "AbortError";
      reject(err);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function stringifyResult(result) {
  try {
    return JSON.stringify(result, null, 2);
  } catch {
    return String(result);
  }
}

const MAX_MEMORY_STEPS = 30;
const FILE_MUTATION_TOOLS = new Set([
  "write_file",
  "append_file",
  "edit_file",
  "multi_edit",
  "replace_lines",
  "insert_lines",
  "delete_lines",
  "delete_file",
  "undo_file",
]);

export function serializeMemory(memory) {
  if (!memory) return null;
  const steps = Array.isArray(memory.steps) ? memory.steps : [];
  const changedFiles = Array.isArray(memory.changedFiles) ? memory.changedFiles : [];
  return {
    status: memory.status,
    reason: memory.reason,
    goal: memory.goal,
    stepCount: steps.length,
    steps: steps.slice(-12),
    changedFiles: changedFiles.slice(-20),
    lastError: memory.lastError || null,
    updatedAt: memory.updatedAt,
  };
}

function emitMemory(session) {
  if (!session.memoryEnabled) {
    send(session.ws, { type: "memory.updated", memory: null });
    return;
  }
  send(session.ws, {
    type: "memory.updated",
    memory: serializeMemory(session.memory),
  });
}

function recordChangedFile(session, relPath) {
  if (!session.memoryEnabled || !session.memory || !relPath) return;
  const clean = String(relPath).trim();
  if (!clean) return;
  if (!Array.isArray(session.memory.changedFiles)) session.memory.changedFiles = [];
  if (!session.memory.changedFiles.includes(clean)) {
    session.memory.changedFiles.push(clean);
  }
}

function recordStep(session, step) {
  if (!session.memoryEnabled || !session.memory) return;
  if (!Array.isArray(session.memory.steps)) session.memory.steps = [];
  session.memory.steps.push({
    ...step,
    at: new Date().toISOString(),
  });
  if (session.memory.steps.length > MAX_MEMORY_STEPS) {
    session.memory.steps = session.memory.steps.slice(-MAX_MEMORY_STEPS);
  }
  session.memory.updatedAt = new Date().toISOString();
}

async function markInterrupted(session, reason, extra = {}) {
  if (!session.memoryEnabled || !session.memory) {
    await persist(session);
    return;
  }
  session.memory.status = "interrupted";
  session.memory.reason = reason;
  if (extra.partialAssistant !== undefined) {
    session.memory.partialAssistant = String(extra.partialAssistant || "").slice(-1500);
  }
  if (extra.lastError !== undefined) {
    session.memory.lastError = extra.lastError ? String(extra.lastError).slice(0, 400) : null;
  }
  session.memory.updatedAt = new Date().toISOString();
  await persist(session);
  emitMemory(session);
}

export async function runAgentLoop({ session, userText, config, isResume = false }) {
  const provider = config.providers.find((p) => p.id === session.providerId);
  if (!provider) throw new Error(`Provider tidak ditemukan: ${session.providerId}`);

  await mcpManager.ensureLoaded().catch(() => {});
  const adapter = createAdapter(provider);
  const tools = getToolsForMode(session.mode, {
    webSearchEnabled: session.webSearchEnabled,
  });
  let activeSkills = [];
  if (session.skillsEnabled !== false) {
    try {
      const allSkills = await listSkills(session.projectRoot);
      activeSkills = allSkills.filter((s) => s.enabled);
    } catch (err) {
      console.warn("[Skills] Gagal memuat daftar skill:", err.message);
    }
  }

  // Deteksi slash command (/video-3d ..., /video-3d-toons ..., /web-dev ...)
  let activeSlashSkill = null;
  if (!isResume && typeof userText === "string") {
    const slashMatch = userText.trim().match(/^\/([a-zA-Z0-9_.-]+)(?:\s+([\s\S]*))?$/);
    if (slashMatch) {
      const cmdName = slashMatch[1];
      const cmdArgs = (slashMatch[2] || "").trim();
      try {
        const matchedSkill = await getSkillByNameOrId(cmdName, session.projectRoot);
        if (matchedSkill) {
          const data = await readSkillContent(matchedSkill.id, null, session.projectRoot);
          const rendered = String(data.content || "").replace(
            /\$ARGUMENTS|\{\{ARGS\}\}|\{\{args\}\}/g,
            cmdArgs
          );
          activeSlashSkill = {
            command: matchedSkill.name,
            args: cmdArgs,
            content: rendered,
          };
        }
      } catch (err) {
        console.warn("[Skills] Gagal memuat slash skill:", err.message);
      }
    }
  }

  // Auto-load AGENTS.md & compact project map dari projectRoot jika tersedia
  let projectAgentsMd = null;
  let projectMap = "";
  if (session.projectRoot) {
    projectMap = await buildCompactProjectMap(session.projectRoot, 80).catch(() => "");
    const parts = [];
    for (const docName of ["00_BACA_DULU_CLAUDE.md", "AGENTS.md"]) {
      try {
        const rawDoc = await readFile(join(session.projectRoot, docName), "utf8");
        if (rawDoc.trim()) parts.push(rawDoc.trim());
      } catch {}
    }
    if (parts.length > 0) {
      projectAgentsMd = parts.join("\n\n").slice(0, 4000);
    }
  }

  session.messages = sanitizeMessages(session.messages);

  const continuing =
    isResume ||
    (isContinueIntent(userText) &&
      session.memory &&
      session.memory.goal &&
      !isContinueIntent(session.memory.goal));

  const resumeSnapshot =
    session.memoryEnabled && continuing && session.memory ? { ...session.memory } : null;

  if (session.memoryEnabled && continuing && session.memory) {
    session.memory.status = "running";
    session.memory.reason = null;
    session.memory.lastError = null;
    session.memory.updatedAt = new Date().toISOString();
    session.messages.push({
      role: "user",
      content: isResume
        ? "Lanjutkan tugas sebelumnya dari titik terakhir kamu berhenti. Jangan ulangi langkah yang sudah berhasil."
        : userText,
    });
  } else {
    if (session.memoryEnabled) {
      session.memory = {
        status: "running",
        reason: null,
        goal: userText,
        steps: [],
        changedFiles: [],
        partialAssistant: "",
        lastError: null,
        iteration: 0,
        updatedAt: new Date().toISOString(),
      };
    } else {
      session.memory = null;
    }
    session.messages.push({ role: "user", content: userText });
  }

  await persist(session);
  emitMemory(session);

  // 1. Jika user langsung mengetik perintah cmd=..., eksekusi segera
  if (!isResume && userText) {
    const userCmds = extractCmdCommands(userText);
    if (userCmds.length > 0) {
      for (const cmd of userCmds) {
        await executeAndSendTerminalChat({
          session,
          config,
          command: cmd,
          skipConfirm: true,
        });
      }
      await persist(session);
    }
  }

  const maxIter = session.maxIterations || config.agent.maxIterations || 40;
  const isTunnelProvider = /trycloudflare\.com|ngrok|loca\.lt/i.test(provider.baseUrl || "");
  const maxContextChars =
    session.maxContextChars > 0
      ? session.maxContextChars
      : provider.maxPrompt ||
        (isTunnelProvider
          ? Math.min(config.agent.maxContextChars || 96000, 56000)
          : config.agent.maxContextChars || 96000);
  const maxAutoContinueRounds = session.autoContinue ? (session.maxLoopRounds || 25) : 0;
  let autoContinueRound = 0;
  let iter = 0;

  const seenReadCache = new Map();
  const cmdBudget = { count: 0, limit: MAX_SHELL_COMMANDS_PER_TASK, seenCmds: new Set() };
  let lastFailKey = null;
  let failStreak = 0;
  let consecutiveErrorTurns = 0;
  let prematureNudges = 0;
  let totalToolsExecuted = 0;
  let goalCheckNudges = 0;
  const MAX_GOAL_CHECK_NUDGES = 8;

  send(session.ws, { type: "chat.start" });

  while (true) {
    if (iter >= maxIter) {
      if (autoContinueRound < maxAutoContinueRounds && !session.abortController?.signal?.aborted) {
        autoContinueRound += 1;
        iter = 0;
        send(session.ws, {
          type: "agent.status",
          state: "autocontinue",
          message: `Melanjutkan otomatis tahap ${autoContinueRound + 1}...`,
        });
        session.messages.push({
          role: "user",
          content: "Lanjutkan progres tugas sebelumnya hingga selesai. Jangan ulangi langkah yang sudah berhasil.",
        });
        await persist(session);
      } else {
        break;
      }
    }

    if (session.abortController?.signal?.aborted) {
      await markInterrupted(session, "aborted");
      send(session.ws, { type: "chat.done", aborted: true });
      return;
    }

    iter += 1;
    if (session.memory) session.memory.iteration = iter;

    send(session.ws, {
      type: "agent.step",
      iteration: iter,
      round: autoContinueRound + 1,
    });

    let retryTightContext = false;
    let assistantText = [];
    let reasoningText = [];
    let toolCalls = [];
    let fullAssistant = "";
    let combinedToolCalls = [];
    let aiCmds = [];
    let sawTaskCompleteTool = false;
    let taskCompleteToolSummary = "";
    let streamError = null;
    let streamMeta = null;
    let streamFinished = false;

    for (let attempt = 1; attempt <= MAX_STREAM_ATTEMPTS; attempt++) {
      if (session.abortController?.signal?.aborted) {
        const partial = assistantText.join("");
        if (partial) {
          session.messages.push({ role: "assistant", content: partial });
        }
        await markInterrupted(session, "aborted", { partialAssistant: partial });
        send(session.ws, { type: "chat.done", aborted: true });
        return;
      }

      assistantText = [];
      reasoningText = [];
      toolCalls = [];
      streamError = null;
      streamMeta = null;

      const ctx = buildContextWindow(session.messages, {
        maxChars: maxContextChars,
        keepRecent: retryTightContext ? 8 : 14,
      });
      send(session.ws, { type: "context.stats", ...ctx.stats });

      try {
        for await (const ev of adapter.stream({
          model: session.model,
          system: buildSystemPrompt({
            mode: session.mode,
            projectRoot: session.projectRoot,
            allowNativeTools: !provider.textProtocol && provider.id !== "deepseek-web",
            resumeMemory: iter === 1 && attempt === 1 ? resumeSnapshot : null,
            projectNotes: session.memoryEnabled ? session.projectNotes : [],
            skills: activeSkills,
            webSearchEnabled: session.webSearchEnabled,
            thinkingMode: session.thinkingMode || "auto",
            activeGoal: session.memory?.goal || userText,
            changedFiles: session.memory?.changedFiles || [],
            autoContinue: session.autoContinue,
            replyLanguage: session.replyLanguage || "auto",
            activeSlashSkill,
            projectAgentsMd,
            projectMap,
            mcpTools: tools.filter((t) => t.name.startsWith("mcp__")),
          }),
          messages: ctx.messages,
          tools,
          signal: session.abortController?.signal,
        })) {
          if (session.abortController?.signal?.aborted) {
            const partial = assistantText.join("");
            if (partial) {
              session.messages.push({ role: "assistant", content: partial });
            }
            await markInterrupted(session, "aborted", { partialAssistant: partial });
            send(session.ws, { type: "chat.done", aborted: true });
            return;
          }
          if (ev.type === "reasoning" && ev.text) {
            reasoningText.push(ev.text);
            send(session.ws, { type: "chat.reasoning", text: ev.text });
          } else if (ev.type === "text") {
            assistantText.push(ev.text);
            send(session.ws, { type: "chat.chunk", text: ev.text });
          } else if (ev.type === "tool_call") {
            toolCalls.push({ id: ev.id, name: ev.name, args: ev.args });
          } else if (ev.type === "meta") {
            streamMeta = ev;
          }
        }
      } catch (err) {
        if (err.name === "AbortError" || session.abortController?.signal?.aborted) {
          const partial = assistantText.join("");
          if (partial) {
            session.messages.push({ role: "assistant", content: partial });
          }
          await markInterrupted(session, "aborted", { partialAssistant: partial });
          send(session.ws, { type: "chat.done", aborted: true });
          return;
        }
        streamError = err;
      }

      fullAssistant = assistantText.join("");
      const fullReasoning = reasoningText.join("");
      const visibleSoFar = fullAssistant.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();

      // Jika stream terputus setelah menghasilkan >= 120 char teks nyata (tanpa tool call),
      // jangan ulangi dari nol agar teks tidak dobel — langsung lanjut ke fase Seamless Stitcher!
      if (streamError && visibleSoFar.length >= 120 && toolCalls.length === 0) {
        streamError = null;
        streamMeta = { finishReason: null, sawDone: false, isSse: true };
      }

      const textToolCalls = extractTextToolCalls(fullAssistant);
      combinedToolCalls = [...toolCalls, ...textToolCalls];
      const completionCalls = combinedToolCalls.filter((c) => isTaskCompleteToolName(c.name));
      if (completionCalls.length > 0) {
        sawTaskCompleteTool = true;
        for (const cc of completionCalls) {
          const s = cc.args?.summary || cc.args?.message || cc.args?.result || cc.args?.answer || cc.args?.content || cc.args?.text;
          if (typeof s === "string" && s.trim() && !taskCompleteToolSummary) {
            taskCompleteToolSummary = s.trim();
          }
        }
        combinedToolCalls = combinedToolCalls.filter((c) => !isTaskCompleteToolName(c.name));
      }
      aiCmds = extractCmdCommands(fullAssistant);

      const isEmptyOutput =
        !streamError &&
        fullAssistant.trim() === "" &&
        fullReasoning.trim() === "" &&
        combinedToolCalls.length === 0 &&
        aiCmds.length === 0 &&
        !sawTaskCompleteTool;

      const isCutOffThink =
        !streamError &&
        (hasUnclosedThink(fullAssistant) ||
          (fullAssistant.trim() === "" && fullReasoning.trim().length > 0)) &&
        combinedToolCalls.length === 0 &&
        aiCmds.length === 0 &&
        !sawTaskCompleteTool;

      const canRetry =
        attempt < MAX_STREAM_ATTEMPTS &&
        ((streamError && isRetriableError(streamError)) || isEmptyOutput || isCutOffThink);

      if (canRetry) {
        if (ctx.stats.finalChars > 40000) retryTightContext = true;
        const reasonMsg = streamError
          ? `Koneksi/provider bermasalah (${streamError.message}). Mencoba ulang (${attempt + 1}/${MAX_STREAM_ATTEMPTS})...`
          : isCutOffThink
            ? `Respons terputus saat berpikir. Mencoba ulang (${attempt + 1}/${MAX_STREAM_ATTEMPTS})...`
            : `Respons kosong dari provider. Mencoba ulang (${attempt + 1}/${MAX_STREAM_ATTEMPTS})...`;

        send(session.ws, {
          type: "agent.status",
          state: "retrying",
          attempt: attempt + 1,
          maxAttempts: MAX_STREAM_ATTEMPTS,
          message: reasonMsg,
        });

        try {
          await abortableSleep(1500 * attempt, session.abortController?.signal);
        } catch {
          await markInterrupted(session, "aborted", { partialAssistant: fullAssistant });
          send(session.ws, { type: "chat.done", aborted: true });
          return;
        }
        continue;
      }

      if (streamError) {
        if (fullAssistant) {
          session.messages.push({ role: "assistant", content: fullAssistant });
        }
        await markInterrupted(session, "error", {
          partialAssistant: fullAssistant,
          lastError: streamError.message || String(streamError),
        });
        throw streamError;
      }

      if (isEmptyOutput || isCutOffThink) {
        await markInterrupted(session, "empty_response", {
          partialAssistant: fullAssistant,
          lastError: isCutOffThink
            ? "Provider berhenti di tengah blok <think> sebelum menjawab."
            : "Provider mengembalikan respons kosong setelah beberapa percobaan.",
        });
        send(session.ws, {
          type: "error",
          message:
            "Respons AI kosong atau terputus dari provider. Klik Lanjutkan untuk meneruskan atau ganti model.",
        });
        send(session.ws, { type: "chat.done", error: true });
        return;
      }

      streamFinished = true;
      break;
    }

    if (!streamFinished) return;

    if (session.abortController?.signal?.aborted) {
      if (fullAssistant) {
        session.messages.push({ role: "assistant", content: fullAssistant });
      }
      await markInterrupted(session, "aborted", { partialAssistant: fullAssistant });
      send(session.ws, { type: "chat.done", aborted: true });
      return;
    }

    // Hindari eksekusi ganda jika AI memanggil run_command tool dan juga menulis cmd= di teks
    if (combinedToolCalls.some((c) => c.name === "run_command")) {
      aiCmds = [];
    }

    // Deteksi jika panggilan tool terpotong di tengah stream
    let trunc = detectTruncatedToolCall(fullAssistant);
    if (trunc.truncated && combinedToolCalls.length === 0 && aiCmds.length === 0) {
      const strippedPrefix = fullAssistant
        .replace(/<tool_call>[\s\S]*$/gi, "")
        .replace(/<(?:write_file|writefile|append_file|appendfile)\b[\s\S]*$/gi, "")
        .replace(/<[|\uff5c]{1,2}\s*DSML[\s\S]*$/gi, "")
        .trim();
      session.messages.push({
        role: "assistant",
        content: strippedPrefix || "[Output tool_call terpotong]",
      });
      session.messages.push({
        role: "user",
        content:
          `[System Notice]: Panggilan tool kamu terpotong sebelum selesai (${trunc.reason}). ` +
          `Ulangi dengan menaruh parameter "path" paling awal, atau bagi penulisan file panjang menggunakan write_file diikuti append_file.`,
      });
      send(session.ws, {
        type: "agent.status",
        state: "recovering",
        message: "Memulihkan tool call yang terpotong secara otomatis...",
      });
      await persist(session);
      continue;
    }

    // Seamless Multi-Part Stitching: jika respons prose terpotong (Cloudflare 100s, max_tokens, blok kode/kurung/kalimat terputus)
    if (session.autoStitch !== false && combinedToolCalls.length === 0 && aiCmds.length === 0 && !trunc.truncated) {
      let visibleText = fullAssistant.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trimEnd();
      let cutCheck = detectCutOffProse(visibleText, streamMeta);
      let stitchRound = 0;

      while (
        cutCheck.cutOff &&
        stitchRound < MAX_STITCH_ROUNDS &&
        !session.abortController?.signal?.aborted
      ) {
        stitchRound += 1;
        send(session.ws, {
          type: "agent.status",
          state: "stitching",
          message: `Respons terpotong (${cutCheck.reason}), menyambung otomatis bagian ${stitchRound + 1}...`,
        });

        const stitchCtx = buildContextWindow(session.messages, {
          maxChars: maxContextChars,
          keepRecent: 10,
        });
        const stitchMessages = [
          ...stitchCtx.messages,
          { role: "assistant", content: fullAssistant },
          { role: "user", content: buildStitchPrompt(visibleText, cutCheck.inCodeFence) },
        ];

        let contVisible = "";
        let contMeta = null;
        let contToolCalls = [];
        let contErr = null;

        for (let cAttempt = 1; cAttempt <= 2; cAttempt++) {
          let leadBuf = "";
          let leadFlushed = false;
          let inContThink = false;
          let checkedThinkOpen = false;
          let thinkPrefixBuf = "";
          contVisible = "";
          contMeta = null;
          contToolCalls = [];
          contErr = null;

          const flushLead = () => {
            if (leadFlushed) return;
            leadFlushed = true;
            const cleanLead = dedupeStitchOverlap(visibleText, leadBuf);
            leadBuf = "";
            if (cleanLead) {
              contVisible += cleanLead;
              send(session.ws, { type: "chat.chunk", text: cleanLead });
            }
          };

          try {
            for await (const ev of adapter.stream({
              model: session.model,
              system: buildSystemPrompt({
                mode: session.mode,
                projectRoot: session.projectRoot,
                allowNativeTools: !provider.textProtocol && provider.id !== "deepseek-web",
                resumeMemory: null,
                projectNotes: session.memoryEnabled ? session.projectNotes : [],
                skills: activeSkills,
                webSearchEnabled: session.webSearchEnabled,
                thinkingMode: session.thinkingMode || "auto",
                activeGoal: session.memory?.goal || userText,
                changedFiles: session.memory?.changedFiles || [],
                autoContinue: session.autoContinue,
                replyLanguage: session.replyLanguage || "auto",
                activeSlashSkill,
                projectAgentsMd,
                projectMap,
                mcpTools: tools.filter((t) => t.name.startsWith("mcp__")),
              }),
              messages: stitchMessages,
              tools,
              signal: session.abortController?.signal,
            })) {
              if (session.abortController?.signal?.aborted) break;
              if (ev.type === "reasoning" && ev.text) {
                send(session.ws, { type: "chat.reasoning", text: ev.text });
              } else if (ev.type === "tool_call") {
                contToolCalls.push({ id: ev.id, name: ev.name, args: ev.args });
              } else if (ev.type === "meta") {
                contMeta = ev;
              } else if (ev.type === "text" && ev.text) {
                let chunk = ev.text;

                if (!checkedThinkOpen) {
                  thinkPrefixBuf += chunk;
                  const trimmedLeft = thinkPrefixBuf.trimStart();
                  if (trimmedLeft.length < 7 && "<think>".startsWith(trimmedLeft.toLowerCase())) {
                    continue;
                  }
                  checkedThinkOpen = true;
                  if (trimmedLeft.toLowerCase().startsWith("<think>")) {
                    inContThink = true;
                    const closeIdx = thinkPrefixBuf.toLowerCase().indexOf("</think>");
                    if (closeIdx !== -1) {
                      const thinkPart = thinkPrefixBuf.slice(0, closeIdx + "</think>".length);
                      send(session.ws, { type: "chat.chunk", text: thinkPart });
                      inContThink = false;
                      chunk = thinkPrefixBuf.slice(closeIdx + "</think>".length);
                    } else {
                      send(session.ws, { type: "chat.chunk", text: thinkPrefixBuf });
                      continue;
                    }
                  } else {
                    chunk = thinkPrefixBuf;
                  }
                } else if (inContThink) {
                  const closeIdx = chunk.toLowerCase().indexOf("</think>");
                  if (closeIdx !== -1) {
                    const thinkPart = chunk.slice(0, closeIdx + "</think>".length);
                    send(session.ws, { type: "chat.chunk", text: thinkPart });
                    inContThink = false;
                    chunk = chunk.slice(closeIdx + "</think>".length);
                  } else {
                    send(session.ws, { type: "chat.chunk", text: chunk });
                    continue;
                  }
                }

                if (!chunk) continue;

                if (!leadFlushed) {
                  leadBuf += chunk;
                  if (leadBuf.length >= 80) {
                    flushLead();
                  }
                } else {
                  contVisible += chunk;
                  send(session.ws, { type: "chat.chunk", text: chunk });
                }
              }
            }

            if (!checkedThinkOpen && thinkPrefixBuf) {
              leadBuf += thinkPrefixBuf;
            }
            flushLead();
            break;
          } catch (err) {
            if (err.name === "AbortError" || session.abortController?.signal?.aborted) {
              flushLead();
              if (contVisible) {
                fullAssistant += contVisible;
              }
              if (fullAssistant) {
                session.messages.push({ role: "assistant", content: fullAssistant });
              }
              await markInterrupted(session, "aborted", { partialAssistant: fullAssistant });
              send(session.ws, { type: "chat.done", aborted: true });
              return;
            }
            contErr = err;
            flushLead();
            if (contVisible.trim().length >= 80) {
              contErr = null;
              contMeta = { finishReason: null, sawDone: false, isSse: true };
              break;
            }
            if (cAttempt < 2 && isRetriableError(err)) {
              try {
                await abortableSleep(1500, session.abortController?.signal);
              } catch {
                break;
              }
              continue;
            }
            break;
          }
        }

        if (contErr || (contVisible.trim().length === 0 && contToolCalls.length === 0)) {
          break;
        }

        fullAssistant += contVisible;
        visibleText = fullAssistant.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trimEnd();

        const contTextTools = extractTextToolCalls(contVisible);
        const contCmds = extractCmdCommands(contVisible);
        const allContTools = [...contToolCalls, ...contTextTools];
        const contCompletionCalls = allContTools.filter((c) => isTaskCompleteToolName(c.name));
        if (contCompletionCalls.length > 0) {
          sawTaskCompleteTool = true;
          for (const cc of contCompletionCalls) {
            const s = cc.args?.summary || cc.args?.message || cc.args?.result || cc.args?.answer || cc.args?.content || cc.args?.text;
            if (typeof s === "string" && s.trim() && !taskCompleteToolSummary) {
              taskCompleteToolSummary = s.trim();
            }
          }
        }
        const realContTools = allContTools.filter((c) => !isTaskCompleteToolName(c.name));
        if (realContTools.length > 0 || contCmds.length > 0) {
          combinedToolCalls = realContTools;
          aiCmds = combinedToolCalls.some((c) => c.name === "run_command") ? [] : contCmds;
          trunc = detectTruncatedToolCall(fullAssistant);
          break;
        }

        cutCheck = detectCutOffProse(visibleText, contMeta);
      }
    }

    const hasTaskComplete =
      sawTaskCompleteTool ||
      /<\/?task_complete\b[^>]*\/?>|\[TASK_COMPLETE\]/i.test(fullAssistant);
    fullAssistant = stripTaskCompleteArtifacts(fullAssistant).trimEnd();
    const visibleAfterStrip = fullAssistant.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
    if (!visibleAfterStrip && taskCompleteToolSummary) {
      fullAssistant = fullAssistant ? `${fullAssistant}\n\n${taskCompleteToolSummary}` : taskCompleteToolSummary;
      send(session.ws, { type: "chat.chunk", text: taskCompleteToolSummary });
    }

    if (fullAssistant.trim().length > 0 || combinedToolCalls.length > 0) {
      session.messages.push({
        role: "assistant",
        content: fullAssistant,
        toolCalls: combinedToolCalls.length > 0 ? combinedToolCalls : undefined,
      });
    }

    // Jika tidak ada tool calls dan tidak ada perintah cmd=
    if (combinedToolCalls.length === 0 && aiCmds.length === 0) {
      const visibleText = fullAssistant.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();

      if (visibleText === "" && !hasTaskComplete && prematureNudges < 4) {
        prematureNudges += 1;
        session.messages.push({
          role: "user",
          content:
            "[System Notice]: Kamu baru menulis blok <think> tanpa jawaban akhir atau tool call. Segera jalankan tool yang diperlukan atau tuliskan hasil akhirnya sekarang.",
        });
        send(session.ws, {
          type: "agent.status",
          state: "autocontinue",
          message: "Melanjutkan otomatis setelah proses berpikir...",
        });
        await persist(session);
        continue;
      }

      if (session.autoContinue && !hasTaskComplete && goalCheckNudges < MAX_GOAL_CHECK_NUDGES) {
        const isInteractiveSkillPause =
          visibleText.includes("\u2605") ||
          /\bCARTESIA_API_KEY\b|\bELEVENLABS_API_KEY\b|\.env\.example/i.test(visibleText) ||
          (Boolean(activeSlashSkill) && (/\?\s*$/.test(visibleText) || /\bOK\b/.test(visibleText.slice(-200))));

        const goalStr = String(session.memory?.goal || userText || "");
        const asksUserNext =
          /\?\s*$/.test(visibleText.slice(-300)) ||
          /(apa yang ingin anda|apakah (anda |kamu )?(ingin|mau)|mau saya lanjutkan|silakan pilih|langkah selanjutnya yang ingin|what would you like|should i continue|shall i proceed|would you like me to)/i.test(
            visibleText.slice(-400)
          );
        const goalRequiresAction =
          /\b(buat|buatkan|tulis|rekonstruksi|ubah|edit|hapus|perbaiki|implementasi|refactor|reverse|decompile|analisis|bongkar|konversi|create|write|reconstruct|build|fix|update|generate|implement)\b/i.test(
            goalStr
          );
        const hasChangedFiles = (session.memory?.changedFiles?.length || 0) > 0;
        const shouldCheckCompletion =
          !isInteractiveSkillPause &&
          (goalRequiresAction ||
            hasChangedFiles ||
            (asksUserNext && goalStr.trim().length >= 20) ||
            (totalToolsExecuted > 0 && visibleText.length < 160));

        if (shouldCheckCompletion) {
          goalCheckNudges += 1;
          const changedList =
            session.memory?.changedFiles?.length > 0
              ? session.memory.changedFiles.join(", ")
              : "(BELUM ADA FILE YANG DIBUAT/DIUBAH)";
          session.messages.push({
            role: "user",
            content:
              `[AUTONOMOUS LOOP CHECK]: Mode Loop Sampai Selesai sedang AKTIF, namun kamu berhenti tanpa tag <task_complete/>.\n` +
              `Tujuan utama user:\n"""\n${goalStr.slice(0, 1500)}\n"""\n` +
              `File yang sudah dibuat/diubah sejauh ini: ${changedList}\n\n` +
              `Evaluasi sekarang:\n` +
              `1. Jika masih ada file, source code, atau tahapan dari tujuan user yang BELUM dibuat/diselesaikan, JANGAN bertanya ke user — langsung panggil tool (write_file / append_file / replace_lines / run_command) sekarang juga!\n` +
              `2. Jika 100% seluruh permintaan dan file sudah benar-benar selesai dibuat, tulis ringkasan akhirnya dan akhiri dengan teks biasa <task_complete/> (JANGAN panggil task_complete sebagai tool_call).`,
          });
          send(session.ws, {
            type: "agent.status",
            state: "autocontinue",
            message: `Loop otomatis: memverifikasi ketuntasan tugas (${goalCheckNudges}/${MAX_GOAL_CHECK_NUDGES})...`,
          });
          await persist(session);
          continue;
        }
      }

      if (session.memory) {
        session.memory.status = "completed";
        session.memory.reason = null;
        session.memory.partialAssistant = "";
        session.memory.lastError = null;
        session.memory.updatedAt = new Date().toISOString();
      }
      await persist(session);
      emitMemory(session);
      send(session.ws, { type: "chat.done" });
      return;
    }

    prematureNudges = 0;

    // 4. Jalankan tool calls
    let turnSuccessCount = 0;
    let turnFailCount = 0;

    for (const call of combinedToolCalls) {
      if (session.abortController?.signal?.aborted) {
        await markInterrupted(session, "aborted", { partialAssistant: fullAssistant });
        send(session.ws, { type: "chat.done", aborted: true });
        return;
      }
      totalToolsExecuted += 1;
      const outcome = await handleToolCall({
        session,
        config,
        call,
        provider,
        seenReadCache,
        cmdBudget,
        onSkillsRefreshed: (allSkills) => {
          activeSkills = (allSkills || []).filter((s) => s.enabled);
        },
      });
      if (outcome && outcome.ok === false) {
        turnFailCount += 1;
        const key = `${call.name}:${JSON.stringify(call.args || {})}`;
        failStreak = key === lastFailKey ? failStreak + 1 : 1;
        lastFailKey = key;
        if (failStreak >= 3) {
          session.messages.push({
            role: "user",
            content: `[System Notice]: Tool "${call.name}" dengan argumen yang sama gagal 3 kali berturut-turut. Ubah pendekatan atau gunakan tool lain.`,
          });
          failStreak = 0;
          lastFailKey = null;
        }
      } else {
        turnSuccessCount += 1;
        failStreak = 0;
        lastFailKey = null;
      }
      await persist(session);
    }

    // 5. Jalankan perintah cmd= jika ada (dibatasi maks 3 per giliran & budget total agar tidak looping 100+ cmd)
    const limitedAiCmds = aiCmds.slice(0, 3);
    if (aiCmds.length > 3) {
      session.messages.push({
        role: "user",
        content: `[System Notice]: Hanya 3 perintah cmd= pertama yang dijalankan sekaligus (dari ${aiCmds.length}). Gunakan directory_tree, grep, atau read_files untuk memeriksa banyak file sekaligus.`,
      });
    }
    for (const cmd of limitedAiCmds) {
      if (session.abortController?.signal?.aborted) {
        await markInterrupted(session, "aborted", { partialAssistant: fullAssistant });
        send(session.ws, { type: "chat.done", aborted: true });
        return;
      }
      const normCmd = String(cmd || "").trim().toLowerCase();
      if (cmdBudget.seenCmds.has(normCmd)) {
        session.messages.push({
          role: "user",
          content: `[System Notice]: Command "cmd=${cmd}" sudah pernah dijalankan di sesi ini. Gunakan hasil sebelumnya atau pakai read_files / grep, jangan ulangi command yang sama.`,
        });
        continue;
      }
      if (cmdBudget.count >= cmdBudget.limit) {
        session.messages.push({
          role: "user",
          content: `[System Notice]: Batas ${cmdBudget.limit} shell command per tugas tercapai untuk mencegah loop berulang. Jangan jalankan command lagi — rangkum hasil dan berikan jawaban final sekarang (atau gunakan read_files jika butuh baca file).`,
        });
        break;
      }
      cmdBudget.count += 1;
      cmdBudget.seenCmds.add(normCmd);
      totalToolsExecuted += 1;
      const cmdRes = await executeAndSendTerminalChat({ session, config, command: cmd });
      if (cmdRes && cmdRes.exitCode === 0 && !cmdRes.killed) turnSuccessCount += 1;
      else turnFailCount += 1;
      if (cmdBudget.count === 6) {
        session.messages.push({
          role: "user",
          content: `[System Notice]: Kamu sudah menjalankan 6 shell command. Gunakan read_files(paths: [...]), grep, atau directory_tree untuk inspeksi massal daripada menjalankan command 1-per-1.`,
        });
      }
      await persist(session);
    }

    if (trunc.truncated && combinedToolCalls.length > 0) {
      session.messages.push({
        role: "user",
        content:
          `[System Notice]: Ada panggilan tool berikutnya di balasanmu yang terpotong (${trunc.reason}). ` +
          `Lanjutkan bagian yang belum selesai dengan write_file / append_file.`,
      });
    }

    if (turnFailCount > 0 && turnSuccessCount === 0) {
      consecutiveErrorTurns += 1;
      if (consecutiveErrorTurns >= 6) {
        await markInterrupted(session, "error", {
          partialAssistant: fullAssistant,
          lastError: "Terlalu banyak kegagalan tool berturut-turut (6 iterasi).",
        });
        send(session.ws, {
          type: "error",
          message: "Loop dihentikan karena 6 iterasi berturut-turut semua tool gagal.",
        });
        send(session.ws, { type: "chat.done", error: true });
        return;
      }
    } else if (turnSuccessCount > 0) {
      consecutiveErrorTurns = 0;
    }

    await persist(session);
  }

  send(session.ws, {
    type: "chat.chunk",
    text: "\n\n[Maksimum iterasi agen tercapai. Klik Lanjutkan untuk meneruskan dari memori terakhir.]",
  });
  await markInterrupted(session, "limit_reached");
  send(session.ws, { type: "chat.done", limitReached: true });
}

async function persist(session) {
  const mem = session.memoryEnabled ? session.memory : null;
  const notes = Array.isArray(session.projectNotes) ? session.projectNotes : [];
  if (session.projectRoot && (session.messages.length > 0 || mem || notes.length > 0)) {
    await saveSession(session.projectRoot, session.messages, mem, notes, session.threadId);
  }
}

async function handleToolCall({ session, config, call, provider, seenReadCache = null, cmdBudget = null, onSkillsRefreshed = null }) {
  if (isTaskCompleteToolName(call?.name)) {
    return { ok: true, completed: true };
  }
  send(session.ws, {
    type: "tool.call",
    id: call.id,
    name: call.name,
    args: call.args,
  });

  if (!isToolAllowed(session.mode, call.name, { webSearchEnabled: session.webSearchEnabled })) {
    const extra =
      !session.webSearchEnabled && (call.name === "web_search" || call.name === "fetch_url")
        ? " (Web Search sedang nonaktif di pengaturan)"
        : "";
    return pushToolResult(session, call, {
      ok: false,
      error: `Tool "${call.name}" tidak diizinkan di mode ${session.mode}${extra}.`,
    }, provider);
  }

  const tool = getTool(call.name);
  if (!tool) {
    return pushToolResult(session, call, {
      ok: false,
      error: `Tool tidak dikenal: ${call.name}`,
    }, provider);
  }

  if (!session.sandbox) {
    try {
      const { Sandbox } = await import("../security/sandbox.js");
      session.sandbox = await Sandbox.create(process.cwd());
      session.projectRoot = session.sandbox.root;
      send(session.ws, {
        type: "project.changed",
        root: session.projectRoot,
      });
      console.log(`[Agent] Project folder otomatis diset ke: ${session.projectRoot}`);
    } catch {
      return pushToolResult(session, call, {
        ok: false,
        error: "Belum ada project folder yang dipilih. Silakan pilih folder project di UI.",
      }, provider);
    }
  }

  console.log(
    `[Agent Tool Call] ${call.name} (id: ${call.id})`,
    call.args?.path || call.args?.command || call.args?.query || call.args?.url || call.args?.name || ""
  );

  try {
    if (call.name === "list_skills") {
      const skills = await listSkills(session.projectRoot);
      const summaryList = skills
        .filter((s) => s.enabled)
        .map((s) => ({
          id: s.id,
          name: s.name,
          description: s.description,
          scope: s.scope,
          files: s.files,
        }));
      return pushToolResult(
        session,
        call,
        { ok: true, result: { count: summaryList.length, skills: summaryList } },
        provider
      );
    }
    if (call.name === "read_skill") {
      const skillName = String(call.args?.name || call.args?.skill || call.args?.id || "").trim();
      if (!skillName) {
        return pushToolResult(
          session,
          call,
          { ok: false, error: "Parameter 'name' wajib diisi untuk read_skill." },
          provider
        );
      }
      const relFile = call.args?.file ? String(call.args.file).trim() : null;
      const cacheKey = `${skillName.toLowerCase()}::${(relFile || "SKILL.md").toLowerCase()}`;
      if (seenReadCache && seenReadCache.has(cacheKey)) {
        return pushToolResult(
          session,
          call,
          {
            ok: true,
            result: `Skill "${skillName}" (${relFile || "SKILL.md"}) sudah dibaca lengkap di percakapan ini. Gunakan instruksi yang sudah dimuat sebelumnya tanpa memanggil read_skill lagi.`,
          },
          provider
        );
      }
      const skillData = await readSkillContent(skillName, relFile, session.projectRoot);
      if (seenReadCache) seenReadCache.set(cacheKey, true);
      return pushToolResult(session, call, { ok: true, result: skillData }, provider);
    }
    if (call.name === "install_skill") {
      const source = String(call.args?.source || call.args?.url || "").trim();
      if (!source) {
        return pushToolResult(
          session,
          call,
          { ok: false, error: "Parameter 'source' wajib diisi untuk install_skill." },
          provider
        );
      }
      const res = await installSkillsFromSource(source);
      const allSkills = await listSkills(session.projectRoot);
      onSkillsRefreshed?.(allSkills);
      send(session.ws, {
        type: "skills.updated",
        skills: serializeSkillsForClient(allSkills),
      });
      return pushToolResult(session, call, { ok: true, result: res }, provider);
    }
    if (call.name === "show_media") {
      const rawPath = String(call.args?.path || "").trim();
      if (!rawPath) {
        return pushToolResult(
          session,
          call,
          { ok: false, error: "Parameter 'path' wajib diisi untuk show_media." },
          provider
        );
      }
      const abs = session.sandbox.resolve(rawPath);
      const meta = await inspectMediaFile(abs);
      const cleanAbs = abs.replace(/\\/g, "/");
      send(session.ws, {
        type: "chat.media",
        path: cleanAbs,
        url: `/api/media?path=${encodeURIComponent(abs)}`,
        name: basename(abs),
        caption: typeof call.args?.caption === "string" ? call.args.caption.trim() : "",
        ...meta,
      });
      return pushToolResult(
        session,
        call,
        { ok: true, result: { path: cleanAbs, ...meta, displayedInChat: true } },
        provider
      );
    }
    if (call.name === "save_memory") {
      if (!session.memoryEnabled) {
        return pushToolResult(
          session,
          call,
          { ok: false, error: "Fitur memori sedang nonaktif." },
          provider
        );
      }
      const text = String(call.args?.text || "").trim().slice(0, 500);
      if (!text) {
        return pushToolResult(
          session,
          call,
          { ok: false, error: "Teks memori tidak boleh kosong." },
          provider
        );
      }
      if (!Array.isArray(session.projectNotes)) session.projectNotes = [];
      const now = new Date().toISOString();
      const note = {
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        text,
        source: "agent",
        createdAt: now,
        updatedAt: now,
      };
      session.projectNotes.push(note);
      if (session.projectNotes.length > 50) {
        session.projectNotes = session.projectNotes.slice(-50);
      }
      await persist(session);
      send(session.ws, {
        type: "memory.notesUpdated",
        notes: session.projectNotes,
      });
      return pushToolResult(
        session,
        call,
        { ok: true, result: `Memori tersimpan: ${text}` },
        provider
      );
    }
    if (call.name === "run_command") {
      const rawCmd = String(call.args?.command ?? call.args?.cmd ?? "").trim();
      const normCmd = rawCmd.toLowerCase();
      if (cmdBudget) {
        if (normCmd && cmdBudget.seenCmds.has(normCmd)) {
          return pushToolResult(
            session,
            call,
            {
              ok: true,
              result: `Command "${rawCmd}" sudah pernah dijalankan pada tugas ini. Gunakan output sebelumnya dan lanjutkan ke langkah berikutnya atau pakai read_files / grep.`,
            },
            provider
          );
        }
        if (cmdBudget.count >= cmdBudget.limit) {
          return pushToolResult(
            session,
            call,
            {
              ok: false,
              error: `Batas ${cmdBudget.limit} shell command per tugas tercapai untuk mencegah loop berulang. Gunakan read_files / grep atau segera rangkum jawaban akhir dari data yang sudah ada.`,
            },
            provider
          );
        }
        cmdBudget.count += 1;
        if (normCmd) cmdBudget.seenCmds.add(normCmd);
      }
      const result = await handleShell({ session, config, call });
      if (cmdBudget && cmdBudget.count === 6 && result?.ok !== false) {
        result.hint = "Sudah 6 shell command dijalankan. Untuk membaca banyak file sekaligus, gunakan read_files(paths: [...]) atau grep daripada command 1-per-1.";
      }
      if (session.autoWatchFiles !== false) {
        send(session.ws, { type: "project.fsChanged", paths: ["."] });
      }
      return pushToolResult(session, call, result, provider);
    }
    if (tool.isMcp) {
      const mcpRes = await mcpManager.callTool(call.name, call.args || {});
      return pushToolResult(session, call, { ok: true, result: mcpRes }, provider);
    }
    // Deduplicate identical read-only inspection calls within the same turn
    const isRepeatableRead = call.name === "list_dir" || call.name === "directory_tree" || call.name === "read_file";
    const readCacheKey = isRepeatableRead ? `tool::${call.name}::${JSON.stringify(call.args || {})}` : null;
    if (readCacheKey && seenReadCache?.has(readCacheKey)) {
      return pushToolResult(
        session,
        call,
        {
          ok: true,
          result: `Hasil ${call.name} untuk argumen yang sama sudah dibaca sebelumnya di tugas ini. Gunakan data sebelumnya dan lanjutkan tanpa mengulang pembacaan yang sama.`,
        },
        provider
      );
    }
    const result = await tool.handler({
      sandbox: session.sandbox,
      args: call.args || {},
      config,
      maxReadBytes: (session.maxReadFileKB || 3072) * 1024,
    });
    if (readCacheKey && seenReadCache) {
      seenReadCache.set(readCacheKey, true);
    }
    if (FILE_MUTATION_TOOLS.has(call.name)) {
      if (seenReadCache) seenReadCache.clear();
      if (cmdBudget) cmdBudget.seenCmds.clear();
      if (call.args?.path) recordChangedFile(session, call.args.path);
      if (session.autoWatchFiles !== false) {
        send(session.ws, { type: "project.fsChanged", paths: [call.args?.path || "."] });
      }
    }
    return pushToolResult(session, call, { ok: true, result }, provider);
  } catch (err) {
    const message =
      err instanceof SandboxError ? err.message : err.message || String(err);
    console.error(`[Agent Tool Error] ${call.name}:`, message);
    return pushToolResult(session, call, { ok: false, error: message }, provider);
  }
}

function pushToolResult(session, call, payload, provider) {
  const content = stringifyResult(payload);
  const limit = call.name === "read_skill" ? MAX_SKILL_RESULT_CHARS : MAX_TOOL_RESULT_CHARS;
  const isTextCompat = provider?.textProtocol || provider?.id === "deepseek-web";
  console.log(`[Agent Tool Result] ${call.name}: ${payload.ok !== false ? "SUCCESS" : "ERROR"}`);

  if (isTextCompat) {
    session.messages.push({
      role: "user",
      content: `[Tool Result untuk "${call.name}"]:\n\`\`\`json\n${truncateForLLM(content, limit)}\n\`\`\``,
    });
  } else {
    session.messages.push({
      role: "tool",
      toolCallId: call.id,
      content: truncateForLLM(content, limit),
      isError: payload.ok === false,
    });
  }

  recordStep(session, {
    type: "tool",
    name: call.name,
    target: String(
      call.args?.path || call.args?.command || call.args?.query || call.args?.url || call.args?.name || ""
    ).slice(0, 120),
    ok: payload.ok !== false,
  });

  send(session.ws, {
    type: "tool.result",
    id: call.id,
    name: call.name,
    ok: payload.ok !== false,
    summary: summarize(payload),
    result: payload.result,
    error: payload.error,
  });

  return { ok: payload.ok !== false };
}

function summarize(payload) {
  if (payload.ok === false) return payload.error || "Error";
  if (typeof payload.result === "string") return payload.result.slice(0, 120);
  return "ok";
}

/**
 * Eksekusi perintah command umum (baik via tool call maupun cmd= protocol),
 * kemudian mengirimkan hasil terminal sebagai pesan chat ke klien dan menyimpannya ke session.
 */
async function executeAndSendTerminalChat({ session, config, command, shell, skipConfirm }) {
  const toolCallId = `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const resolvedShell = shell || config.shell.default;

  const res = await runCommandCore({
    session,
    config,
    command,
    shell: resolvedShell,
    toolCallId,
    skipConfirm,
  });

  const termChat = formatTerminalChat({
    command,
    exitCode: res.exitCode,
    stdout: res.stdout,
    stderr: res.stderr,
    killed: res.killed,
    killReason: res.killReason,
  });

  // Kirim hasil terminal ke antarmuka chat
  send(session.ws, {
    type: "chat.terminalResult",
    toolCallId,
    command: termChat.command,
    shell: resolvedShell,
    exitCode: termChat.exitCode,
    output: termChat.output,
    killed: termChat.killed,
    killReason: termChat.killReason,
  });

  // Masukkan ke history percakapan agar AI dapat melihat hasilnya
  const promptMessage = `[Hasil Terminal untuk "cmd=${command}" (exit ${termChat.exitCode})]:\n\`\`\`\n${termChat.output}\n\`\`\``;
  session.messages.push({
    role: "user",
    content: promptMessage,
  });

  recordStep(session, {
    type: "cmd",
    name: "cmd",
    target: String(command).slice(0, 120),
    ok: termChat.exitCode === 0 && !termChat.killed,
  });

  if (session.autoWatchFiles !== false) {
    send(session.ws, { type: "project.fsChanged", paths: ["."] });
  }
  return res;
}

async function handleShell({ session, config, call }) {
  const args = call.args || {};
  const command = String(args.command ?? args.cmd ?? args.script ?? "").trim();
  if (!command) return { ok: false, error: "Command kosong." };

  let shell = args.shell ? String(args.shell) : config.shell.default;
  if (
    !args.shell &&
    config.shell.allowed.includes("cmd") &&
    /\bdir\s+\/[sbda]|\b(?:1|2)?>\s*nul\b|\brd\s+\/s\s+\/q\b|\bdel\s+\/[fqsa]\b/i.test(command) &&
    !/\b(Get-|Set-|Write-Host|Invoke-|Select-Object|Where-Object|ForEach-Object|\$[a-zA-Z_])/i.test(
      command
    )
  ) {
    shell = "cmd";
  }
  const toolCallId = call.id;
  const isLongRender = /\bepisode\.py\s+video\b|\btoons\.py\b/i.test(command);
  const rawTimeout =
    typeof args.timeoutMs === "number" && args.timeoutMs > 0
      ? args.timeoutMs
      : isLongRender
        ? 2400000
        : (session.shellTimeoutSec || Math.round((config.shell.timeoutMs || 180000) / 1000)) * 1000;
  const timeoutMs = Math.max(1000, Math.min(3600000, rawTimeout));

  let customCwd = session.sandbox.root;
  if (typeof args.cwd === "string" && args.cwd.trim()) {
    customCwd = session.sandbox.resolve(args.cwd.trim());
  }

  const res = await runCommandCore({
    session,
    config,
    command,
    shell,
    toolCallId,
    timeoutMs,
    cwd: customCwd,
  });

  const termChat = formatTerminalChat({
    command,
    exitCode: res.exitCode,
    stdout: res.stdout,
    stderr: res.stderr,
    killed: res.killed,
    killReason: res.killReason,
  });

  // Kirim juga hasil terminal ke chat untuk native tool call
  send(session.ws, {
    type: "chat.terminalResult",
    toolCallId,
    command: termChat.command,
    shell: res.shell,
    exitCode: termChat.exitCode,
    output: termChat.output,
    killed: termChat.killed,
    killReason: termChat.killReason,
  });

  const outputLimit = session.maxToolOutputChars || MAX_TOOL_RESULT_CHARS;
  return {
    ok: res.exitCode === 0 && !res.killed,
    result: {
      command,
      shell: res.shell,
      exitCode: res.exitCode,
      killed: res.killed,
      killReason: res.killReason,
      stdout: truncateForLLM(res.stdout, outputLimit),
      stderr: truncateForLLM(res.stderr, outputLimit),
      stdoutTruncated: res.stdoutTruncated,
      stderrTruncated: res.stderrTruncated,
    },
  };
}

async function runCommandCore({ session, config, command, shell, toolCallId, skipConfirm, timeoutMs, cwd }) {
  if (!session.sandbox) {
    return {
      exitCode: -1,
      stdout: "",
      stderr: "Belum ada project folder yang dipilih.",
      killed: false,
      killReason: null,
      shell: shell || config.shell.default,
    };
  }

  const deny = checkCommand(command, { maxLength: session.maxCommandLength || 8192 });
  if (deny.denied) {
    send(session.ws, {
      type: "chat.terminalResult",
      toolCallId,
      command,
      exitCode: -1,
      output: `[Command diblokir oleh keamanan]: ${deny.reason}`,
      killed: false,
    });
    return {
      exitCode: -1,
      stdout: "",
      stderr: `Command diblokir: ${deny.reason}`,
      killed: false,
      killReason: "denied",
      shell,
    };
  }

  let chosenShell = String(shell || config.shell.default);
  if (!config.shell.allowed.includes(chosenShell)) chosenShell = config.shell.default;

  const risk = checkCommandRisk(command);
  const needsApproval = risk.dangerous || (session.commandConfirm && !skipConfirm);

  if (needsApproval) {
    send(session.ws, {
      type: "terminal.pending",
      toolCallId,
      command,
      shell: chosenShell,
      dangerous: risk.dangerous,
      reason: risk.reason,
    });

    let approved = false;
    try {
      approved = await waitForApproval(session, toolCallId);
    } catch (err) {
      send(session.ws, {
        type: "terminal.cancelled",
        toolCallId,
        reason: err.message,
      });
      return {
        exitCode: -1,
        stdout: "",
        stderr: `Approval gagal: ${err.message}`,
        killed: false,
        killReason: "approval_error",
        shell: chosenShell,
      };
    }
    if (!approved) {
      send(session.ws, { type: "terminal.cancelled", toolCallId });
      return {
        exitCode: -1,
        stdout: "",
        stderr: "User menolak menjalankan command.",
        killed: false,
        killReason: "user_rejected",
        shell: chosenShell,
      };
    }
  }

  send(session.ws, {
    type: "terminal.run",
    toolCallId,
    command,
    shell: chosenShell,
  });

  let result;
  try {
    result = await runCommand({
      command,
      shell: chosenShell,
      cwd: cwd || session.sandbox.root,
      timeoutMs: timeoutMs || config.shell.timeoutMs,
      maxOutputBytes: config.shell.maxOutputBytes,
      signal: session.abortController?.signal,
      onStdout: (chunk) =>
        send(session.ws, {
          type: "terminal.stdout",
          toolCallId,
          data: chunk,
        }),
      onStderr: (chunk) =>
        send(session.ws, {
          type: "terminal.stderr",
          toolCallId,
          data: chunk,
        }),
    });
  } catch (err) {
    send(session.ws, {
      type: "terminal.exit",
      toolCallId,
      code: -1,
    });
    return {
      exitCode: -1,
      stdout: "",
      stderr: `Gagal menjalankan command: ${err.message}`,
      killed: false,
      killReason: err.message,
      shell: chosenShell,
    };
  }

  send(session.ws, {
    type: "terminal.exit",
    toolCallId,
    code: result.exitCode,
    killed: result.killed,
    killReason: result.killReason,
  });

  return {
    ...result,
    shell: chosenShell,
  };
}