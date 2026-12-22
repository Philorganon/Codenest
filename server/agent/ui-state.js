import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SESSIONS_DIR = join(__dirname, "..", "sessions");
const STATE_FILE = join(SESSIONS_DIR, "ui-state.json");

const ALLOWED_KEYS = [
  "providerId",
  "model",
  "mode",
  "projectRoot",
  "confirmCommands",
  "memoryEnabled",
  "webSearchEnabled",
  "autoContinue",
  "autoStitch",
  "skillsEnabled",
  "autoWatchFiles",
  "thinkingMode",
  "replyLanguage",
  "maxIterations",
  "maxLoopRounds",
  "maxContextChars",
  "maxReadFileKB",
  "maxCommandLength",
  "shellTimeoutSec",
  "maxToolOutputChars",
];

let cachedState = null;

export async function loadUiState() {
  if (cachedState) return { ...cachedState };
  try {
    const raw = await readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const clean = {};
    if (parsed && typeof parsed === "object") {
      for (const k of ALLOWED_KEYS) {
        if (parsed[k] !== undefined && parsed[k] !== null) {
          clean[k] = parsed[k];
        }
      }
    }
    cachedState = clean;
    return { ...cachedState };
  } catch {
    cachedState = {};
    return {};
  }
}

export async function saveUiState(patch = {}) {
  try {
    const current = cachedState ? { ...cachedState } : await loadUiState();
    for (const k of ALLOWED_KEYS) {
      if (patch[k] !== undefined) {
        current[k] = patch[k];
      }
    }
    cachedState = current;
    await mkdir(SESSIONS_DIR, { recursive: true });
    await writeFile(STATE_FILE, JSON.stringify(current, null, 2), "utf8");
  } catch (err) {
    console.error("[ui-state] gagal menyimpan:", err.message);
  }
}
