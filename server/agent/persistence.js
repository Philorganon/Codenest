import { readFile, writeFile, mkdir, unlink } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSIONS_DIR = join(__dirname, "..", "sessions");

const MAX_MESSAGES = 200;
const MAX_NOTES = 50;
const MAX_THREADS = 40;
const DEFAULT_THREAD_TITLE = "Chat Baru";

function projectKey(root) {
  return createHash("sha1")
    .update(String(root).toLowerCase())
    .digest("hex")
    .slice(0, 16);
}

function legacySessionFile(root) {
  return join(SESSIONS_DIR, `${projectKey(root)}.json`);
}

function projectThreadsDir(root) {
  return join(SESSIONS_DIR, projectKey(root));
}

function threadsIndexFile(root) {
  return join(projectThreadsDir(root), "threads.json");
}

function threadDataFile(root, threadId) {
  const safeId = String(threadId || "default").replace(/[^a-zA-Z0-9_-]/g, "");
  return join(projectThreadsDir(root), `${safeId || "default"}.json`);
}

function newThreadId() {
  return `t_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
}

function sanitizeNotes(rawNotes) {
  if (!Array.isArray(rawNotes)) return [];
  return rawNotes
    .filter((n) => n && typeof n.id === "string" && typeof n.text === "string" && n.text.trim())
    .slice(-MAX_NOTES)
    .map((n) => ({
      id: n.id,
      text: n.text.trim().slice(0, 500),
      source: n.source === "agent" ? "agent" : "user",
      createdAt: n.createdAt || new Date().toISOString(),
      updatedAt: n.updatedAt || n.createdAt || new Date().toISOString(),
    }));
}

function deriveTitleFromMessages(messages) {
  const firstUser = (messages || []).find(
    (m) =>
      m?.role === "user" &&
      typeof m.content === "string" &&
      m.content.trim().length > 0 &&
      !m.content.startsWith("[Tool Result") &&
      !m.content.startsWith("[Hasil Terminal")
  );
  if (!firstUser) return DEFAULT_THREAD_TITLE;
  const firstLine = firstUser.content.split(/\r?\n/)[0].replace(/\s+/g, " ").trim();
  return firstLine.length > 48 ? firstLine.slice(0, 47) + "…" : firstLine || DEFAULT_THREAD_TITLE;
}

async function readOrInitIndex(projectRoot) {
  const idxPath = threadsIndexFile(projectRoot);
  try {
    const raw = await readFile(idxPath, "utf8");
    const parsed = JSON.parse(raw);
    const threads = Array.isArray(parsed.threads) && parsed.threads.length > 0 ? parsed.threads : [];
    const projectNotes = sanitizeNotes(parsed.projectNotes);
    if (threads.length > 0) {
      const activeThreadId = threads.some((t) => t.id === parsed.activeThreadId)
        ? parsed.activeThreadId
        : threads[0].id;
      return { projectRoot, activeThreadId, threads, projectNotes };
    }
  } catch {}

  // Seamless migration from legacy single-file session (<hash>.json) if present
  const now = new Date().toISOString();
  const id = "t_default";
  let legacyMsgs = [];
  let legacyMemory = null;
  let legacyNotes = [];
  try {
    const raw = await readFile(legacySessionFile(projectRoot), "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.messages)) legacyMsgs = parsed.messages.slice(-MAX_MESSAGES);
    if (parsed.memory && typeof parsed.memory === "object") legacyMemory = parsed.memory;
    legacyNotes = sanitizeNotes(parsed.projectNotes);
  } catch {}

  const title = deriveTitleFromMessages(legacyMsgs);
  const index = {
    projectRoot,
    activeThreadId: id,
    projectNotes: legacyNotes,
    threads: [
      {
        id,
        title,
        createdAt: now,
        updatedAt: now,
        messageCount: legacyMsgs.length,
      },
    ],
  };

  if (legacyMsgs.length > 0 || legacyMemory || legacyNotes.length > 0) {
    await mkdir(projectThreadsDir(projectRoot), { recursive: true });
    await writeFile(idxPath, JSON.stringify(index, null, 2), "utf8");
    await writeFile(
      threadDataFile(projectRoot, id),
      JSON.stringify({ id, updatedAt: now, messages: legacyMsgs, memory: legacyMemory }, null, 2),
      "utf8"
    );
  }

  return index;
}

async function writeIndex(projectRoot, index) {
  await mkdir(projectThreadsDir(projectRoot), { recursive: true });
  const trimmed = {
    projectRoot,
    activeThreadId: index.activeThreadId,
    projectNotes: sanitizeNotes(index.projectNotes),
    threads: (index.threads || []).slice(0, MAX_THREADS),
  };
  await writeFile(threadsIndexFile(projectRoot), JSON.stringify(trimmed, null, 2), "utf8");
  return trimmed;
}

async function readThreadFile(projectRoot, threadId) {
  try {
    const raw = await readFile(threadDataFile(projectRoot, threadId), "utf8");
    const parsed = JSON.parse(raw);
    const messages = Array.isArray(parsed.messages)
      ? parsed.messages.slice(-MAX_MESSAGES)
      : [];
    const memory =
      parsed.memory && typeof parsed.memory === "object" ? parsed.memory : null;
    if (memory && memory.status === "running") {
      memory.status = "interrupted";
      memory.reason = memory.reason || "disconnected";
    }
    return { messages, memory };
  } catch (err) {
    if (err.code !== "ENOENT") {
      console.error("[persistence] load thread error:", err.message);
    }
    return { messages: [], memory: null };
  }
}

export async function listThreads(projectRoot) {
  const index = await readOrInitIndex(projectRoot);
  return {
    activeThreadId: index.activeThreadId,
    threads: index.threads,
    projectNotes: index.projectNotes,
  };
}

export async function createThread(projectRoot, title = DEFAULT_THREAD_TITLE) {
  const index = await readOrInitIndex(projectRoot);
  const now = new Date().toISOString();
  const cleanTitle = String(title || DEFAULT_THREAD_TITLE).trim().slice(0, 80) || DEFAULT_THREAD_TITLE;
  const thread = {
    id: newThreadId(),
    title: cleanTitle,
    createdAt: now,
    updatedAt: now,
    messageCount: 0,
  };
  index.threads = [thread, ...(index.threads || [])].slice(0, MAX_THREADS);
  index.activeThreadId = thread.id;
  await writeIndex(projectRoot, index);
  await writeFile(
    threadDataFile(projectRoot, thread.id),
    JSON.stringify({ id: thread.id, updatedAt: now, messages: [], memory: null }, null, 2),
    "utf8"
  );
  return {
    thread,
    activeThreadId: index.activeThreadId,
    threads: index.threads,
    projectNotes: index.projectNotes,
  };
}

export async function switchThread(projectRoot, threadId) {
  const index = await readOrInitIndex(projectRoot);
  const target = index.threads.find((t) => t.id === threadId);
  if (!target) {
    throw new Error(`Thread "${threadId}" tidak ditemukan.`);
  }
  index.activeThreadId = target.id;
  await writeIndex(projectRoot, index);
  const { messages, memory } = await readThreadFile(projectRoot, target.id);
  return {
    activeThreadId: target.id,
    threads: index.threads,
    messages,
    memory,
    projectNotes: index.projectNotes,
  };
}

export async function renameThread(projectRoot, threadId, newTitle) {
  const index = await readOrInitIndex(projectRoot);
  const target = index.threads.find((t) => t.id === threadId);
  if (!target) throw new Error(`Thread "${threadId}" tidak ditemukan.`);
  const clean = String(newTitle || "").trim().slice(0, 80);
  if (!clean) throw new Error("Judul thread tidak boleh kosong.");
  target.title = clean;
  target.updatedAt = new Date().toISOString();
  await writeIndex(projectRoot, index);
  return { activeThreadId: index.activeThreadId, threads: index.threads };
}

export async function deleteThread(projectRoot, threadId) {
  const index = await readOrInitIndex(projectRoot);
  const idx = index.threads.findIndex((t) => t.id === threadId);
  if (idx === -1) throw new Error(`Thread "${threadId}" tidak ditemukan.`);

  index.threads.splice(idx, 1);
  await unlink(threadDataFile(projectRoot, threadId)).catch(() => {});

  if (index.threads.length === 0) {
    const now = new Date().toISOString();
    const fresh = {
      id: newThreadId(),
      title: DEFAULT_THREAD_TITLE,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
    };
    index.threads = [fresh];
    index.activeThreadId = fresh.id;
  } else if (index.activeThreadId === threadId) {
    index.activeThreadId = index.threads[0].id;
  }

  await writeIndex(projectRoot, index);
  const { messages, memory } = await readThreadFile(projectRoot, index.activeThreadId);
  return {
    activeThreadId: index.activeThreadId,
    threads: index.threads,
    messages,
    memory,
    projectNotes: index.projectNotes,
  };
}

export async function loadSessionData(projectRoot, threadId = null) {
  const index = await readOrInitIndex(projectRoot);
  const activeId =
    threadId && index.threads.some((t) => t.id === threadId)
      ? threadId
      : index.activeThreadId;
  const { messages, memory } = await readThreadFile(projectRoot, activeId);
  return {
    messages,
    memory,
    projectNotes: index.projectNotes,
    threadId: activeId,
    threads: index.threads,
  };
}

export async function loadSession(projectRoot, threadId = null) {
  const { messages } = await loadSessionData(projectRoot, threadId);
  return messages;
}

export async function saveSession(
  projectRoot,
  messages,
  memory = null,
  projectNotes = [],
  threadId = null
) {
  try {
    const index = await readOrInitIndex(projectRoot);
    const activeId =
      threadId && index.threads.some((t) => t.id === threadId)
        ? threadId
        : index.activeThreadId;

    const list = Array.isArray(messages) ? messages : [];
    let trimmed;
    if (list.length > MAX_MESSAGES) {
      const cutStart = list.length - (MAX_MESSAGES - 1);
      let tail = list.slice(cutStart);
      while (tail.length > 0 && tail[0]?.role === "tool") {
        tail = tail.slice(1);
      }
      const firstGoalIdx = list.findIndex(
        (m) =>
          m?.role === "user" &&
          typeof m.content === "string" &&
          !m.content.startsWith("[Tool Result") &&
          !m.content.startsWith("[Hasil Terminal")
      );
      if (firstGoalIdx >= 0 && firstGoalIdx < cutStart) {
        trimmed = [list[firstGoalIdx], ...tail];
      } else {
        trimmed = list.slice(-MAX_MESSAGES);
      }
    } else {
      trimmed = list;
    }

    const now = new Date().toISOString();
    let meta = index.threads.find((t) => t.id === activeId);
    if (!meta) {
      meta = {
        id: activeId,
        title: DEFAULT_THREAD_TITLE,
        createdAt: now,
        updatedAt: now,
        messageCount: 0,
      };
      index.threads.unshift(meta);
    }
    if (!meta.title || meta.title === DEFAULT_THREAD_TITLE) {
      meta.title = deriveTitleFromMessages(trimmed);
    }
    meta.updatedAt = now;
    meta.messageCount = trimmed.length;
    index.activeThreadId = activeId;
    index.projectNotes = sanitizeNotes(projectNotes);

    await writeIndex(projectRoot, index);
    await writeFile(
      threadDataFile(projectRoot, activeId),
      JSON.stringify({ id: activeId, updatedAt: now, messages: trimmed, memory: memory || null }, null, 2),
      "utf8"
    );
  } catch (err) {
    console.error("[persistence] save error:", err.message);
  }
}

export async function clearSession(projectRoot, { keepNotes = true, threadId = null } = {}) {
  try {
    const index = await readOrInitIndex(projectRoot);
    const activeId =
      threadId && index.threads.some((t) => t.id === threadId)
        ? threadId
        : index.activeThreadId;
    const notes = keepNotes ? index.projectNotes : [];
    const meta = index.threads.find((t) => t.id === activeId);
    if (meta) {
      meta.title = DEFAULT_THREAD_TITLE;
      meta.messageCount = 0;
      meta.updatedAt = new Date().toISOString();
    }
    await saveSession(projectRoot, [], null, notes, activeId);
  } catch {}
}
