import { readFile, writeFile, appendFile, readdir, stat, mkdir, rm, open } from "node:fs/promises";
import { dirname, join, sep, extname } from "node:path";
import { backupFile, restoreLastBackup } from "../agent/checkpoint.js";
import {
  isSensitiveDir,
  isSensitiveBasename,
  isSensitiveRelativePath,
} from "../security/secrets.js";

const MAX_READ_BYTES = 3 * 1024 * 1024;
const MAX_GREP_FILES = 5000;
const MAX_GREP_MATCHES = 500;
const MAX_LIST_ENTRIES = 2000;

const IGNORED_DIRS = new Set([
  "node_modules", ".git", ".svn", ".hg", "dist", "build", "out",
  ".next", ".nuxt", ".cache", "coverage", ".vscode", ".idea",
  "__pycache__", ".venv", "venv", ".tox", "target",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".svgz",
  ".pdf", ".zip", ".gz", ".tar", ".7z", ".rar",
  ".mp3", ".mp4", ".mov", ".avi", ".mkv", ".webm", ".wav", ".flac",
  ".exe", ".dll", ".so", ".dylib", ".bin", ".o", ".a", ".lib",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".class", ".jar", ".war", ".pyc", ".pyo",
]);

function isBinaryExt(name) {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  return BINARY_EXTS.has(name.slice(dot).toLowerCase());
}

function globToRegex(pattern) {
  let re = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        const next = pattern[i + 2];
        if (next === "/" || next === "\\") {
          re += "(?:[^/\\\\]*[/\\\\])*";
          i += 3;
          continue;
        }
        re += ".*";
        i += 2;
        continue;
      }
      re += "[^/\\\\]*";
      i += 1;
    } else if (c === "?") {
      re += "[^/\\\\]";
      i += 1;
    } else if (c === "/" || c === "\\") {
      re += "[/\\\\]";
      i += 1;
    } else if ("\\^$.|+()[]{}".includes(c)) {
      re += "\\" + c;
      i += 1;
    } else {
      re += c;
      i += 1;
    }
  }
  return new RegExp("^" + re + "$", "i");
}

async function walkDir(root, relBase, opts = {}) {
  const out = [];
  const maxEntries = opts.maxEntries ?? 5000;
  const stack = [relBase];
  while (stack.length > 0 && out.length < maxEntries) {
    const rel = stack.pop();
    const abs = rel ? join(root, rel) : root;
    let entries;
    try {
      entries = await readdir(abs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (out.length >= maxEntries) break;
      if (e.isDirectory()) {
        if (IGNORED_DIRS.has(e.name) || isSensitiveDir(e.name)) continue;
        if (e.name.startsWith(".")) continue;
      } else if (e.isFile()) {
        if (isSensitiveBasename(e.name)) continue;
      }
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (isSensitiveRelativePath(childRel)) continue;
      if (e.isDirectory()) {
        out.push({ type: "dir", rel: childRel });
        stack.push(childRel);
      } else if (e.isFile()) {
        out.push({ type: "file", rel: childRel });
      }
    }
  }
  return out;
}

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"]);
const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".mkv", ".avi"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".flac", ".ogg", ".m4a"]);

function readImageDimensions(buf, ext) {
  if (!buf || buf.length < 24) return null;
  if (ext === ".png" && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
      } else {
        const segLen = buf.readUInt16BE(i + 2);
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  }
  return null;
}

export async function inspectMediaFile(abs) {
  const st = await stat(abs);
  if (!st.isFile()) throw new Error(`Bukan file: ${abs}`);
  const ext = extname(abs).toLowerCase();
  const mediaType = IMAGE_EXTS.has(ext)
    ? "image"
    : VIDEO_EXTS.has(ext)
      ? "video"
      : AUDIO_EXTS.has(ext)
        ? "audio"
        : "binary";
  let dims = null;
  if (mediaType === "image" && (ext === ".png" || ext === ".jpg" || ext === ".jpeg")) {
    const fh = await open(abs, "r");
    try {
      const buf = Buffer.allocUnsafe(Math.min(65536, st.size));
      const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
      dims = readImageDimensions(buf.subarray(0, bytesRead), ext);
    } finally {
      await fh.close();
    }
  }
  return {
    size: st.size,
    ext,
    mediaType,
    width: dims?.width ?? null,
    height: dims?.height ?? null,
  };
}

export async function readFileTool({ sandbox, args, maxReadBytes }) {
  const abs = sandbox.resolve(args.path);
  const st = await stat(abs);
  if (!st.isFile()) throw new Error(`Bukan file: ${args.path}`);
  if (isBinaryExt(abs)) {
    const meta = await inspectMediaFile(abs);
    return {
      binary: true,
      path: sandbox.relative(abs),
      ...meta,
      hint: "Ini adalah file biner/media. Gunakan show_media(path) untuk menampilkannya ke user.",
    };
  }
  const readLimit =
    typeof maxReadBytes === "number" && maxReadBytes > 0 ? maxReadBytes : MAX_READ_BYTES;
  if (st.size > readLimit) {
    throw new Error(
      `File terlalu besar (${st.size} bytes, maks ${readLimit}). Gunakan grep, baca sebagian, atau naikkan batas di Pengaturan Agen.`
    );
  }

  const raw = await readFile(abs, "utf8");
  const allLines = raw.split(/\r?\n/);
  const totalLines = allLines.length;

  let start = 1;
  let end = totalLines;

  if (typeof args.start_line === "number" && args.start_line > 0) {
    start = Math.min(args.start_line, totalLines);
  } else if (typeof args.offset === "number" && args.offset > 0) {
    start = Math.min(args.offset + 1, totalLines);
  }

  if (typeof args.end_line === "number" && args.end_line >= start) {
    end = Math.min(args.end_line, totalLines);
  } else if (typeof args.limit === "number" && args.limit > 0) {
    end = Math.min(start + args.limit - 1, totalLines);
  }

  const selectedLines = allLines.slice(start - 1, end);
  const showLineNumbers = args.line_numbers !== false;
  const padWidth = String(end).length;

  const content = showLineNumbers
    ? selectedLines
      .map((line, idx) => {
        const lineNum = String(start + idx).padStart(padWidth, " ");
        return `${lineNum} | ${line}`;
      })
      .join("\n")
    : selectedLines.join("\n");

  return {
    path: sandbox.relative(abs),
    totalLines,
    startLine: start,
    endLine: end,
    returnedLines: selectedLines.length,
    lineNumbers: showLineNumbers,
    content,
  };
}

export async function readFilesTool({ sandbox, args }) {
  const rawPaths = Array.isArray(args.paths)
    ? args.paths
    : typeof args.paths === "string"
      ? args.paths.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
      : [];

  const uniquePaths = [];
  const seen = new Set();
  for (const p of rawPaths) {
    const clean = String(p || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    uniquePaths.push(clean);
    if (uniquePaths.length >= 15) break;
  }

  if (uniquePaths.length === 0) {
    throw new Error("Parameter paths wajib berupa array minimal 1 path file.");
  }

  const maxLinesPerFile = Math.max(
    20,
    Math.min(1000, Number(args.max_lines_per_file || args.limit || 350))
  );
  const lineNumbers = args.line_numbers !== false;
  const TOTAL_CHAR_BUDGET = 90000;

  const rawResults = await Promise.all(
    uniquePaths.map(async (p) => {
      try {
        const res = await readFileTool({
          sandbox,
          args: {
            path: p,
            start_line: 1,
            end_line: maxLinesPerFile,
            line_numbers: lineNumbers,
          },
        });
        return { ok: true, ...res };
      } catch (err) {
        return { ok: false, path: p, error: err?.message || String(err) };
      }
    })
  );

  let usedChars = 0;
  const files = [];
  for (const item of rawResults) {
    if (!item.ok || item.binary) {
      files.push(item);
      continue;
    }
    const content = String(item.content || "");
    const remaining = TOTAL_CHAR_BUDGET - usedChars;
    if (remaining <= 200) {
      files.push({
        ok: false,
        path: item.path,
        error: "Batas ukuran batch tercapai; baca file ini terpisah dengan read_file.",
      });
      continue;
    }
    if (content.length > remaining) {
      files.push({
        ...item,
        content: content.slice(0, remaining) + "\n... [truncated due to batch size limit]",
        truncated: true,
      });
      usedChars = TOTAL_CHAR_BUDGET;
    } else {
      files.push(item);
      usedChars += content.length;
    }
  }

  return {
    count: files.length,
    succeeded: files.filter((f) => f.ok).length,
    files,
  };
}

export async function listDirTool({ sandbox, args }) {
  const rel = typeof args.path === "string" ? args.path : "";
  const abs = sandbox.resolve(rel || ".");
  const st = await stat(abs);
  if (!st.isDirectory()) throw new Error(`Bukan folder: ${rel || "."}`);

  const entries = await readdir(abs, { withFileTypes: true });
  const result = [];
  for (const e of entries) {
    if (result.length >= MAX_LIST_ENTRIES) break;
    if (IGNORED_DIRS.has(e.name)) continue;
    if (e.isDirectory() && isSensitiveDir(e.name)) continue;
    if (e.isFile() && isSensitiveBasename(e.name)) continue;
    const childAbs = join(abs, e.name);
    let size = null;
    if (e.isFile()) {
      try {
        size = (await stat(childAbs)).size;
      } catch { }
    }
    result.push({
      name: e.name,
      type: e.isDirectory() ? "dir" : "file",
      size,
    });
  }
  result.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { path: sandbox.relative(abs) || ".", entries: result };
}

export async function globTool({ sandbox, args }) {
  const pattern = String(args.pattern || "").trim();
  if (!pattern) throw new Error("pattern wajib diisi.");

  const re = globToRegex(pattern);
  const all = await walkDir(sandbox.root, "", { maxEntries: 20000 });
  const files = all.filter((e) => e.type === "file" && re.test(e.rel));

  return {
    pattern,
    count: files.length,
    files: files.slice(0, 500).map((f) => f.rel),
    truncated: files.length > 500,
  };
}

export async function grepTool({ sandbox, args, maxReadBytes }) {
  const pattern = String(args.pattern || "");
  if (!pattern) throw new Error("pattern wajib diisi.");
  if (pattern.length > 512) throw new Error("pattern terlalu panjang.");
  const readLimit =
    typeof maxReadBytes === "number" && maxReadBytes > 0 ? maxReadBytes : MAX_READ_BYTES;

  const flags = args.caseSensitive ? "" : "i";
  let re;
  try {
    re = new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(`Regex tidak valid: ${err.message}`);
  }

  const globFilter = args.glob ? globToRegex(String(args.glob)) : null;
  const searchRoot = args.path ? sandbox.resolve(args.path) : sandbox.root;

  const all = await walkDir(searchRoot, "", { maxEntries: 20000 });
  const matches = [];
  let filesScanned = 0;
  let truncated = false;

  for (const entry of all) {
    if (entry.type !== "file") continue;
    if (filesScanned >= MAX_GREP_FILES) {
      truncated = true;
      break;
    }
    if (globFilter && !globFilter.test(entry.rel)) continue;
    if (isBinaryExt(entry.rel)) continue;
    if (isSensitiveRelativePath(entry.rel)) continue;

    const abs = join(searchRoot, entry.rel);
    let content;
    try {
      const st = await stat(abs);
      if (st.size > readLimit) continue;
      content = await readFile(abs, "utf8");
    } catch {
      continue;
    }
    filesScanned += 1;

    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      if (re.test(lines[i])) {
        matches.push({
          path: sandbox.relative(abs),
          line: i + 1,
          text: lines[i].slice(0, 400),
        });
        if (matches.length >= MAX_GREP_MATCHES) {
          truncated = true;
          break;
        }
      }
    }
    if (truncated) break;
  }

  return {
    pattern,
    filesScanned,
    count: matches.length,
    truncated,
    matches,
  };
}

export async function writeFileTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const content = typeof args.content === "string" ? args.content : "";
  if (content.length > 2 * 1024 * 1024) {
    throw new Error("Konten terlalu besar (maks 2MB).");
  }

  // Default overwrite=true karena backup checkpoint selalu dibuat otomatis jika file sudah ada
  const overwrite = args.overwrite !== false;
  let exists = false;
  try {
    const st = await stat(abs);
    exists = st.isFile();
  } catch { }

  let backup = null;
  if (exists) {
    backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);
  }

  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, content, "utf8");

  return {
    path: sandbox.relative(abs),
    bytes: Buffer.byteLength(content, "utf8"),
    overwritten: exists,
    backup: backup ? "created" : null,
  };
}

function detectLineEnding(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function applyEdit(source, oldStr, newStr, replaceAll, pathLabel) {
  if (oldStr === newStr) return source;
  const idx = source.indexOf(oldStr);
  if (idx === -1) {
    throw new Error(`old_string tidak ditemukan di ${pathLabel}.`);
  }
  if (!replaceAll) {
    const second = source.indexOf(oldStr, idx + oldStr.length);
    if (second !== -1) {
      throw new Error(
        `old_string muncul lebih dari sekali di ${pathLabel}. Perjelas konteks atau set replace_all=true.`
      );
    }
    return source.slice(0, idx) + newStr + source.slice(idx + oldStr.length);
  }
  return source.split(oldStr).join(newStr);
}

export async function editFileTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const oldStr = String(args.old_string ?? "");
  const newStr = String(args.new_string ?? "");
  if (oldStr.length === 0) throw new Error("old_string wajib diisi.");
  if (oldStr.length > 512 * 1024) throw new Error("old_string terlalu panjang.");

  const raw = await readFile(abs, "utf8");
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);

  const eol = detectLineEnding(raw);
  const normalized = raw.replace(/\r\n/g, "\n");
  const oldN = oldStr.replace(/\r\n/g, "\n");
  const newN = newStr.replace(/\r\n/g, "\n");

  const updated = applyEdit(
    normalized,
    oldN,
    newN,
    Boolean(args.replace_all),
    args.path
  );

  const final = eol === "\r\n" ? updated.replace(/\n/g, "\r\n") : updated;
  await writeFile(abs, final, "utf8");

  return {
    path: sandbox.relative(abs),
    replaced: Boolean(args.replace_all) ? "all" : "one",
    deltaBytes: Buffer.byteLength(final) - Buffer.byteLength(raw),
    backup: backup ? "created" : null,
  };
}

export async function multiEditTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const edits = Array.isArray(args.edits) ? args.edits : [];
  if (edits.length === 0) throw new Error("edits wajib array tidak kosong.");
  if (edits.length > 50) throw new Error("Maksimum 50 edits per panggilan.");

  const raw = await readFile(abs, "utf8");
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);

  const eol = detectLineEnding(raw);
  let current = raw.replace(/\r\n/g, "\n");

  let applied = 0;
  for (let i = 0; i < edits.length; i += 1) {
    const e = edits[i];
    const oldN = String(e.old_string ?? "").replace(/\r\n/g, "\n");
    const newN = String(e.new_string ?? "").replace(/\r\n/g, "\n");
    if (!oldN) throw new Error(`Edit #${i + 1}: old_string kosong.`);
    current = applyEdit(
      current,
      oldN,
      newN,
      Boolean(e.replace_all),
      `${args.path} (edit #${i + 1})`
    );
    applied += 1;
  }

  const final = eol === "\r\n" ? current.replace(/\n/g, "\r\n") : current;
  await writeFile(abs, final, "utf8");

  return {
    path: sandbox.relative(abs),
    editsApplied: applied,
    deltaBytes: Buffer.byteLength(final) - Buffer.byteLength(raw),
    backup: backup ? "created" : null,
  };
}

export async function replaceLinesTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const startLine = parseInt(args.start_line, 10);
  const endLine = parseInt(args.end_line, 10);
  if (isNaN(startLine) || startLine < 1) {
    throw new Error("start_line harus bilangan bulat positif (>= 1).");
  }
  if (isNaN(endLine) || endLine < startLine) {
    throw new Error("end_line harus >= start_line.");
  }
  const newContent = typeof args.new_content === "string" ? args.new_content : "";

  const raw = await readFile(abs, "utf8");
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);
  const eol = detectLineEnding(raw);
  const lines = raw.split(/\r?\n/);

  if (startLine > lines.length) {
    throw new Error(`start_line (${startLine}) melebihi jumlah baris file (${lines.length}).`);
  }
  const boundedEnd = Math.min(endLine, lines.length);
  const replacementLines = newContent.length > 0 ? newContent.split(/\r?\n/) : [];

  lines.splice(startLine - 1, boundedEnd - startLine + 1, ...replacementLines);

  const final = lines.join(eol);
  await writeFile(abs, final, "utf8");

  return {
    path: sandbox.relative(abs),
    replacedLines: `${startLine}-${boundedEnd}`,
    oldLinesCount: boundedEnd - startLine + 1,
    newLinesCount: replacementLines.length,
    totalLines: lines.length,
    backup: backup ? "created" : null,
  };
}

export async function insertLinesTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const lineNum = parseInt(args.line ?? args.at_line, 10);
  if (isNaN(lineNum) || lineNum < 0) {
    throw new Error("line harus bilangan bulat non-negatif (0 = paling awal file).");
  }
  const content = typeof args.content === "string" ? args.content : "";
  const position = String(args.position || "after").toLowerCase();

  const raw = await readFile(abs, "utf8");
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);
  const eol = detectLineEnding(raw);
  const lines = raw.split(/\r?\n/);

  let insertIdx = lineNum;
  if (position === "before") {
    insertIdx = Math.max(0, lineNum - 1);
  } else {
    insertIdx = Math.min(lines.length, lineNum);
  }

  const newLines = content.split(/\r?\n/);
  lines.splice(insertIdx, 0, ...newLines);

  const final = lines.join(eol);
  await writeFile(abs, final, "utf8");

  return {
    path: sandbox.relative(abs),
    insertedAtLine: insertIdx + 1,
    linesInserted: newLines.length,
    totalLines: lines.length,
    backup: backup ? "created" : null,
  };
}

export async function deleteLinesTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const startLine = parseInt(args.start_line, 10);
  const endLine = parseInt(args.end_line, 10);
  if (isNaN(startLine) || startLine < 1) throw new Error("start_line harus >= 1");
  if (isNaN(endLine) || endLine < startLine) throw new Error("end_line harus >= start_line");

  const raw = await readFile(abs, "utf8");
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);
  const eol = detectLineEnding(raw);
  const lines = raw.split(/\r?\n/);

  if (startLine > lines.length) {
    throw new Error(`start_line (${startLine}) melebihi jumlah baris file (${lines.length}).`);
  }
  const boundedEnd = Math.min(endLine, lines.length);
  const count = boundedEnd - startLine + 1;
  lines.splice(startLine - 1, count);

  const final = lines.join(eol);
  await writeFile(abs, final, "utf8");

  return {
    path: sandbox.relative(abs),
    deletedLines: `${startLine}-${boundedEnd}`,
    deletedCount: count,
    totalLines: lines.length,
    backup: backup ? "created" : null,
  };
}

export async function directoryTreeTool({ sandbox, args }) {
  const rel = typeof args.path === "string" ? args.path : "";
  const maxDepth = Math.min(8, Math.max(1, Number(args.max_depth) || 3));
  const abs = sandbox.resolve(rel || ".");

  async function buildTree(dirAbs, currentDepth) {
    if (currentDepth > maxDepth) return [];
    let entries;
    try {
      entries = await readdir(dirAbs, { withFileTypes: true });
    } catch {
      return [];
    }
    const nodes = [];
    for (const e of entries) {
      if (e.name.startsWith(".") && e.name !== ".env.example") continue;
      if (e.isDirectory() && IGNORED_DIRS.has(e.name)) continue;
      if (e.isDirectory()) {
        const children = await buildTree(join(dirAbs, e.name), currentDepth + 1);
        nodes.push({ name: e.name + "/", type: "dir", children });
      } else {
        nodes.push({ name: e.name, type: "file" });
      }
    }
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return nodes;
  }

  const tree = await buildTree(abs, 1);

  function formatAscii(nodes, prefix = "") {
    let result = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isLast = i === nodes.length - 1;
      const branch = isLast ? "└── " : "├── ";
      result.push(`${prefix}${branch}${n.name}`);
      if (n.children && n.children.length > 0) {
        const nextPrefix = prefix + (isLast ? "    " : "│   ");
        result = result.concat(formatAscii(n.children, nextPrefix));
      }
    }
    return result;
  }

  const ascii = formatAscii(tree).join("\n");
  return {
    root: sandbox.relative(abs) || ".",
    maxDepth,
    tree: ascii || "(folder kosong)",
  };
}

export async function deleteFileTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const backup = await backupFile(sandbox.root, sandbox.relative(abs), abs);
  await rm(abs, { force: true });
  return {
    path: sandbox.relative(abs),
    deleted: true,
    backup: backup ? "created" : null,
  };
}

export async function undoFileTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const rel = sandbox.relative(abs);
  const res = await restoreLastBackup(sandbox.root, rel, abs);
  return {
    path: rel,
    restored: true,
    ...res,
  };
}

export async function appendFileTool({ sandbox, args }) {
  const abs = sandbox.resolve(args.path);
  const content = typeof args.content === "string" ? args.content : "";
  if (content.length > 2 * 1024 * 1024) {
    throw new Error("Konten terlalu besar (maks 2MB).");
  }

  let exists = false;
  try {
    const st = await stat(abs);
    exists = st.isFile();
  } catch { }

  if (exists && args.create_backup !== false) {
    await backupFile(sandbox.root, sandbox.relative(abs), abs);
  }

  await mkdir(dirname(abs), { recursive: true });
  await appendFile(abs, content, "utf8");

  return {
    path: sandbox.relative(abs),
    appendedBytes: Buffer.byteLength(content, "utf8"),
    existed: exists,
  };
}
