import { watch } from "node:fs";

const IGNORED_SEGMENTS = new Set([
  "node_modules",
  ".git",
  ".svn",
  ".hg",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  ".cache",
  "coverage",
  "__pycache__",
  ".venv",
  "venv",
  "target",
]);

function isIgnoredPath(filename) {
  if (!filename) return false;
  const parts = String(filename).replace(/\\/g, "/").split("/");
  return parts.some((p) => IGNORED_SEGMENTS.has(p));
}

export function createProjectWatcher(rootPath, onChange) {
  if (!rootPath || typeof onChange !== "function") {
    return { close() {} };
  }

  let watcher = null;
  let timer = null;
  const changed = new Set();

  const flush = () => {
    timer = null;
    if (changed.size === 0) return;
    const paths = [...changed].slice(0, 25);
    changed.clear();
    try {
      onChange(paths);
    } catch {}
  };

  const handleWatchEvent = (_eventType, filename) => {
    const rel = filename ? String(filename).replace(/\\/g, "/") : ".";
    if (isIgnoredPath(rel)) return;
    changed.add(rel);
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 350);
  };

  try {
    watcher = watch(rootPath, { recursive: true }, handleWatchEvent);
    watcher.on("error", () => {});
  } catch (err) {
    try {
      watcher = watch(rootPath, handleWatchEvent);
      watcher.on("error", () => {});
    } catch (fallbackErr) {
      console.warn("[watcher] gagal memantau folder:", fallbackErr?.message || err.message);
    }
  }

  return {
    close() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      changed.clear();
      try {
        watcher?.close();
      } catch {}
      watcher = null;
    },
  };
}
