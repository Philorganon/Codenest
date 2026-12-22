import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CKPT_DIR = join(__dirname, "..", "sessions", "checkpoints");

const MAX_SIZE = 4 * 1024 * 1024;

function projectKey(root) {
  return createHash("sha1")
    .update(String(root).toLowerCase())
    .digest("hex")
    .slice(0, 16);
}

export async function backupFile(projectRoot, relPath, absPath) {
  try {
    const raw = await readFile(absPath);
    if (raw.length > MAX_SIZE) return null;

    const dir = join(CKPT_DIR, projectKey(projectRoot));
    await mkdir(dir, { recursive: true });

    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const safeName = relPath.replace(/[\\/]/g, "__").slice(0, 200);
    const file = join(dir, `${ts}__${safeName}.bak`);
    await writeFile(file, raw);
    return file;
  } catch (err) {
    if (err.code === "ENOENT") return null;
    console.error("[checkpoint] backup error:", err.message);
    return null;
  }
}

export async function restoreLastBackup(projectRoot, relPath, absPath) {
  try {
    const { readdir } = await import("node:fs/promises");
    const dir = join(CKPT_DIR, projectKey(projectRoot));
    const entries = await readdir(dir).catch(() => []);
    const safeName = relPath.replace(/[\\/]/g, "__").slice(0, 200);
    const suffix = `__${safeName}.bak`;
    const matched = entries.filter((e) => e.endsWith(suffix)).sort().reverse();
    if (matched.length === 0) {
      throw new Error(`Tidak ada backup checkpoint ditemukan untuk ${relPath}.`);
    }
    const latestBak = join(dir, matched[0]);
    const content = await readFile(latestBak);
    await writeFile(absPath, content);
    return { restoredFrom: matched[0], bytes: content.length };
  } catch (err) {
    throw new Error(`Gagal restore backup: ${err.message}`);
  }
}

export async function readLastBackup(projectRoot, relPath) {
  try {
    const { readdir } = await import("node:fs/promises");
    const dir = join(CKPT_DIR, projectKey(projectRoot));
    const entries = await readdir(dir).catch(() => []);
    const safeName = relPath.replace(/[\\/]/g, "__").slice(0, 200);
    const suffix = `__${safeName}.bak`;
    const matched = entries.filter((e) => e.endsWith(suffix)).sort().reverse();
    if (matched.length === 0) return { found: false, content: null, backupName: null };
    const latestBak = join(dir, matched[0]);
    const content = await readFile(latestBak, "utf8");
    return { found: true, content, backupName: matched[0] };
  } catch {
    return { found: false, content: null, backupName: null };
  }
}
