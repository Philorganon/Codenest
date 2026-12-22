import {
  readdir,
  readFile,
  writeFile,
  mkdir,
  rm,
  cp,
  stat,
} from "node:fs/promises";
import { join, dirname, resolve, relative, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..", "..");
export const GLOBAL_SKILLS_DIR = join(ROOT, "skills");
const STATE_FILE = join(GLOBAL_SKILLS_DIR, ".skills-state.json");

const USER_SKILL_SUBDIRS = [
  join(os.homedir(), ".claude", "skills"),
  join(os.homedir(), ".agents", "skills"),
  join(os.homedir(), ".agent", "skills"),
];

export async function getManagedKitRoots() {
  const roots = new Set([
    resolve(join(os.homedir(), ".video-3d-kit")),
    resolve(join(os.homedir(), "Videos", "video-3d")),
  ]);
  const state = await loadState();
  for (const src of Object.values(state.sources || {})) {
    if (src?.kitDir && typeof src.kitDir === "string") {
      roots.add(resolve(src.kitDir));
    }
  }
  return [...roots];
}

const PROJECT_SKILL_SUBDIRS = [
  "skills",
  ".skills",
  join(".claude", "skills"),
  join(".agent", "skills"),
  join(".agents", "skills"),
];

const IGNORED_SCAN_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  "__pycache__",
  ".venv",
  "venv",
]);

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || `skill-${Date.now()}`;
}

/**
 * Lightweight YAML frontmatter parser for SKILL.md files.
 * Supports single-line values, quoted strings, and folded/literal multiline blocks (| and >).
 */
export function parseSkillMarkdown(raw) {
  const text = String(raw || "");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return {
      meta: {},
      body: text.trim(),
    };
  }

  const fmLines = match[1].split(/\r?\n/);
  const body = match[2].trim();
  const meta = {};

  let i = 0;
  while (i < fmLines.length) {
    const line = fmLines[i];
    if (!line.trim() || line.trim().startsWith("#")) {
      i++;
      continue;
    }

    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) {
      i++;
      continue;
    }

    const key = kv[1].trim();
    let val = kv[2].trim();

    if (val === "|" || val === ">" || val === "|-" || val === ">-") {
      const folded = val.startsWith(">");
      const blockLines = [];
      i++;
      let baseIndent = null;
      while (i < fmLines.length) {
        const nextLine = fmLines[i];
        if (nextLine.trim() === "") {
          blockLines.push("");
          i++;
          continue;
        }
        const indentMatch = nextLine.match(/^(\s+)/);
        if (!indentMatch) break;
        if (baseIndent === null) baseIndent = indentMatch[1].length;
        if (indentMatch[1].length < baseIndent) break;
        blockLines.push(nextLine.slice(baseIndent));
        i++;
      }
      meta[key] = (folded ? blockLines.join(" ").replace(/\s+/g, " ") : blockLines.join("\n")).trim();
      continue;
    }

    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }

    meta[key] = val;
    i++;
  }

  return { meta, body };
}

async function ensureGlobalDir() {
  await mkdir(GLOBAL_SKILLS_DIR, { recursive: true });
}

async function loadState() {
  try {
    const raw = await readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      disabled: Array.isArray(parsed.disabled) ? parsed.disabled : [],
      sources: parsed.sources && typeof parsed.sources === "object" ? parsed.sources : {},
    };
  } catch {
    return { disabled: [], sources: {} };
  }
}

async function saveState(state) {
  await ensureGlobalDir();
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
}

async function listSupportingFiles(skillDir, maxFiles = 30) {
  const files = [];
  async function walk(dir, depth) {
    if (depth > 3 || files.length >= maxFiles) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (files.length >= maxFiles) break;
      if (e.name.startsWith(".") || IGNORED_SCAN_DIRS.has(e.name)) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        await walk(full, depth + 1);
      } else if (e.isFile()) {
        const rel = relative(skillDir, full).replace(/\\/g, "/");
        if (rel.toLowerCase() !== "skill.md") {
          files.push(rel);
        }
      }
    }
  }
  await walk(skillDir, 0);
  return files;
}

async function findSkillFilesInDir(baseDir, maxDepth = 4) {
  const found = [];
  async function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const skillMd = entries.find((e) => e.isFile() && e.name.toLowerCase() === "skill.md");
    if (skillMd) {
      found.push({
        dir,
        file: join(dir, skillMd.name),
      });
      // Don't recurse deeper inside a skill's own subfolders (like references/scripts)
      return;
    }

    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name.startsWith(".") && e.name !== ".claude" && e.name !== ".agent" && e.name !== ".agents" && e.name !== ".skills") {
        continue;
      }
      if (IGNORED_SCAN_DIRS.has(e.name)) continue;
      await walk(join(dir, e.name), depth + 1);
    }
  }
  await walk(baseDir, 0);
  return found;
}

async function readSkillEntry(skillDir, skillFile, scope, state) {
  const raw = await readFile(skillFile, "utf8");
  const { meta, body } = parseSkillMarkdown(raw);
  const folderName = basename(skillDir);
  const name = (meta.name || folderName).trim();
  const id = scope === "project" ? `project:${slugify(name)}` : folderName;
  const description =
    meta.description ||
    body
      .split(/\r?\n/)
      .find((l) => l.trim() && !l.trim().startsWith("#"))
      ?.trim()
      ?.slice(0, 220) ||
    "Agent skill";

  const files = await listSupportingFiles(skillDir);
  const srcMeta = state.sources[id] || state.sources[folderName] || null;

  return {
    id,
    name,
    description,
    scope, // "global" | "project"
    dir: skillDir,
    file: skillFile,
    enabled: !state.disabled.includes(id) && !state.disabled.includes(name),
    sourceUrl: srcMeta?.sourceUrl || null,
    installedAt: srcMeta?.installedAt || null,
    files,
    removable: scope === "global",
  };
}

export async function listSkills(projectRoot = null) {
  await ensureGlobalDir();
  const state = await loadState();
  const skills = [];
  const seenNames = new Set();

  // 1. Project-local skills (take precedence if same name)
  if (projectRoot) {
    for (const sub of PROJECT_SKILL_SUBDIRS) {
      const candidate = join(projectRoot, sub);
      try {
        const st = await stat(candidate);
        if (!st.isDirectory()) continue;
      } catch {
        continue;
      }
      const found = await findSkillFilesInDir(candidate, 3);
      for (const item of found) {
        try {
          const entry = await readSkillEntry(item.dir, item.file, "project", state);
          if (!seenNames.has(entry.name.toLowerCase())) {
            seenNames.add(entry.name.toLowerCase());
            skills.push(entry);
          }
        } catch {}
      }
    }
  }

  // 2. Global skills in <ROOT>/skills/
  const globalFound = await findSkillFilesInDir(GLOBAL_SKILLS_DIR, 2);
  for (const item of globalFound) {
    // Skip if SKILL.md is directly in GLOBAL_SKILLS_DIR root
    if (resolve(item.dir) === resolve(GLOBAL_SKILLS_DIR)) continue;
    try {
      const entry = await readSkillEntry(item.dir, item.file, "global", state);
      if (!seenNames.has(entry.name.toLowerCase())) {
        seenNames.add(entry.name.toLowerCase());
        skills.push(entry);
      }
    } catch {}
  }

  // 3. User-home skills (~/.claude/skills, ~/.agents/skills, ~/.agent/skills)
  for (const userDir of USER_SKILL_SUBDIRS) {
    try {
      const st = await stat(userDir);
      if (!st.isDirectory()) continue;
    } catch {
      continue;
    }
    const found = await findSkillFilesInDir(userDir, 2);
    for (const item of found) {
      if (resolve(item.dir) === resolve(userDir)) continue;
      try {
        const entry = await readSkillEntry(item.dir, item.file, "user", state);
        if (!seenNames.has(entry.name.toLowerCase())) {
          seenNames.add(entry.name.toLowerCase());
          skills.push(entry);
        }
      } catch {}
    }
  }

  skills.sort((a, b) => a.name.localeCompare(b.name));
  return skills;
}

export function serializeSkillsForClient(skills) {
  return skills.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    scope: s.scope,
    enabled: s.enabled,
    sourceUrl: s.sourceUrl,
    installedAt: s.installedAt,
    files: s.files,
    removable: s.removable,
  }));
}

export async function getSkillByNameOrId(nameOrId, projectRoot = null) {
  const skills = await listSkills(projectRoot);
  const needle = String(nameOrId || "").trim().toLowerCase();
  if (!needle) return null;
  return (
    skills.find((s) => s.id.toLowerCase() === needle) ||
    skills.find((s) => s.name.toLowerCase() === needle) ||
    skills.find((s) => slugify(s.name) === slugify(needle)) ||
    null
  );
}

export async function readSkillContent(nameOrId, relFile = null, projectRoot = null) {
  const skill = await getSkillByNameOrId(nameOrId, projectRoot);
  if (!skill) {
    throw new Error(`Skill "${nameOrId}" tidak ditemukan. Gunakan list_skills untuk melihat daftar skill.`);
  }

  if (!relFile || relFile.toLowerCase() === "skill.md") {
    const content = await readFile(skill.file, "utf8");
    return {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      scope: skill.scope,
      file: "SKILL.md",
      files: skill.files,
      content,
    };
  }

  const target = resolve(skill.dir, relFile);
  const skillRoot = resolve(skill.dir);
  if (!target.startsWith(skillRoot + "\\") && !target.startsWith(skillRoot + "/") && target !== skillRoot) {
    throw new Error(`Akses file di luar folder skill diblokir: ${relFile}`);
  }

  const content = await readFile(target, "utf8");
  return {
    id: skill.id,
    name: skill.name,
    file: relative(skillRoot, target).replace(/\\/g, "/"),
    content,
  };
}

export async function toggleSkill(id, enabled) {
  const state = await loadState();
  const cleanId = String(id || "").trim();
  const set = new Set(state.disabled);
  if (enabled) {
    set.delete(cleanId);
  } else {
    set.add(cleanId);
  }
  state.disabled = [...set];
  await saveState(state);
  return true;
}

export async function deleteSkill(id) {
  const cleanId = String(id || "").trim();
  if (!cleanId || cleanId.startsWith("project:") || cleanId.includes("..") || cleanId.includes("/") || cleanId.includes("\\")) {
    throw new Error("Hanya skill global yang terinstal yang bisa dihapus dari sini.");
  }
  const targetDir = resolve(GLOBAL_SKILLS_DIR, cleanId);
  const globalRoot = resolve(GLOBAL_SKILLS_DIR);
  if (!targetDir.startsWith(globalRoot + "\\") && !targetDir.startsWith(globalRoot + "/")) {
    throw new Error("Path skill tidak valid.");
  }

  await rm(targetDir, { recursive: true, force: true });

  const state = await loadState();
  state.disabled = state.disabled.filter((x) => x !== cleanId);
  delete state.sources[cleanId];
  await saveState(state);
  return true;
}

export async function createCustomSkill({ name, description, instructions }) {
  const cleanName = String(name || "").trim();
  const cleanDesc = String(description || "").trim();
  const cleanBody = String(instructions || "").trim();
  if (!cleanName) throw new Error("Nama skill tidak boleh kosong.");
  if (!cleanBody) throw new Error("Instruksi skill tidak boleh kosong.");

  const slug = slugify(cleanName);
  const destDir = join(GLOBAL_SKILLS_DIR, slug);
  await mkdir(destDir, { recursive: true });

  const escapedDesc = (cleanDesc || `Custom skill: ${cleanName}`).replace(/"/g, '\\"');
  const md = `---\nname: ${cleanName}\ndescription: "${escapedDesc}"\n---\n\n${cleanBody}\n`;
  await writeFile(join(destDir, "SKILL.md"), md, "utf8");

  const state = await loadState();
  state.sources[slug] = {
    sourceUrl: "custom",
    installedAt: new Date().toISOString(),
  };
  state.disabled = state.disabled.filter((x) => x !== slug && x !== cleanName);
  await saveState(state);

  return { id: slug, name: cleanName };
}

function parseGitHubInput(input) {
  const trimmed = String(input || "").trim();
  if (!trimmed) throw new Error("URL atau nama repo GitHub tidak boleh kosong.");

  // Raw SKILL.md URL
  if (/^https?:\/\/.+\.md(\?.*)?$/i.test(trimmed)) {
    return { kind: "raw-md", url: trimmed };
  }

  // Shorthand owner/repo
  const shortMatch = trimmed.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)$/);
  if (shortMatch) {
    return {
      kind: "github-repo",
      owner: shortMatch[1],
      repo: shortMatch[2].replace(/\.git$/i, ""),
      branch: null,
      subpath: "",
      cloneUrl: `https://github.com/${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, "")}.git`,
      canonicalUrl: `https://github.com/${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, "")}`,
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Format URL/repo tidak dikenali: ${trimmed}`);
  }

  if (parsed.hostname === "github.com" || parsed.hostname === "www.github.com") {
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length < 2) {
      throw new Error("URL GitHub harus menyertakan owner dan nama repo.");
    }
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, "");
    let branch = null;
    let subpath = "";
    if (parts[2] === "tree" && parts.length >= 4) {
      branch = parts[3];
      subpath = parts.slice(4).join("/");
    } else if (parts[2] === "blob" && parts.length >= 5) {
      // Convert github blob URL to raw URL if pointing to a .md file
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${parts[3]}/${parts.slice(4).join("/")}`;
      if (rawUrl.toLowerCase().endsWith(".md")) {
        return { kind: "raw-md", url: rawUrl };
      }
      branch = parts[3];
      subpath = parts.slice(4, -1).join("/");
    }
    return {
      kind: "github-repo",
      owner,
      repo,
      branch,
      subpath,
      cloneUrl: `https://github.com/${owner}/${repo}.git`,
      canonicalUrl: `https://github.com/${owner}/${repo}`,
    };
  }

  // Generic git repo URL
  if (trimmed.endsWith(".git")) {
    return {
      kind: "git-url",
      cloneUrl: trimmed,
      canonicalUrl: trimmed,
      branch: null,
      subpath: "",
    };
  }

  throw new Error("Masukkan URL GitHub (misal https://github.com/morluto/rea), owner/repo, atau URL raw SKILL.md.");
}

async function installRawSkillMarkdown(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "agent-desk/1.0" },
  });
  if (!res.ok) throw new Error(`Gagal mengunduh ${url}: HTTP ${res.status}`);
  const text = await res.text();
  const { meta } = parseSkillMarkdown(text);
  const urlParts = new URL(url).pathname.split("/").filter(Boolean);
  const fallbackName = urlParts[urlParts.length - 2] || urlParts[urlParts.length - 1]?.replace(/\.md$/i, "") || "imported-skill";
  const name = meta.name || fallbackName;
  const slug = slugify(name);

  const destDir = join(GLOBAL_SKILLS_DIR, slug);
  await mkdir(destDir, { recursive: true });
  await writeFile(join(destDir, "SKILL.md"), text, "utf8");

  const state = await loadState();
  state.sources[slug] = {
    sourceUrl: url,
    installedAt: new Date().toISOString(),
  };
  await saveState(state);

  return [{ id: slug, name }];
}

async function cloneRepoToTemp(cloneUrl, branch = null) {
  const tmpDir = join(os.tmpdir(), `ai-web-skill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const args = ["clone", "--depth", "1"];
  if (branch) args.push("--branch", branch);
  args.push(cloneUrl, tmpDir);

  await execFileAsync("git", args, {
    timeout: 60000,
    windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  return tmpDir;
}

async function fetchGitHubJson(url) {
  const res = await fetch(url, {
    headers: {
      "User-Agent": "agent-desk/1.0",
      Accept: "application/vnd.github+json",
    },
  });
  if (!res.ok) {
    throw new Error(`GitHub API HTTP ${res.status}`);
  }
  return res.json();
}

export async function installToolKitFromDir({ repoDir, repoName, canonicalUrl = "local" }) {
  await ensureGlobalDir();
  const kitRoot = resolve(repoDir);
  const skillDir = join(kitRoot, "skill");
  const entries = await readdir(skillDir, { withFileTypes: true });
  const templates = entries.filter(
    (e) => e.isFile() && /^skill(?:\.([a-z0-9_-]+))?\.template\.md$/i.test(e.name)
  );
  if (templates.length === 0) {
    throw new Error(`Tidak ditemukan template skill/SKILL*.template.md di ${kitRoot}`);
  }

  const baseCmd = slugify(String(repoName || basename(kitRoot)).replace(/-kit$/i, ""));
  const kitSlash = kitRoot.replace(/\\/g, "/");
  const state = await loadState();
  const installed = [];

  for (const tpl of templates) {
    const m = tpl.name.match(/^skill(?:\.([a-z0-9_-]+))?\.template\.md$/i);
    const sub = m && m[1] ? slugify(m[1]) : "";
    const cmdName = sub ? `${baseCmd}-${sub}` : baseCmd;

    const rawText = await readFile(join(skillDir, tpl.name), "utf8");
    const { meta, body: parsedBody } = parseSkillMarkdown(rawText);
    const afterMarker = rawText.includes("<!-- BODY -->")
      ? rawText.split("<!-- BODY -->", 2)[1].trim()
      : parsedBody;

    const renderedBody = afterMarker
      .replace(/\{\{KIT\}\}/g, kitSlash)
      .replace(/\{\{ARGS\}\}/g, "$ARGUMENTS");

    const note = `> Kit directory: \`${kitSlash}\`. First-time setup guide: \`${kitSlash}/AGENT_SETUP.md\`.`;
    const desc = (meta.description || `Tool-kit command /${cmdName}`).replace(/"/g, '\\"');
    const finalMd = `---\nname: ${cmdName}\ndescription: "${desc}"\n---\n\n${note}\n\n${renderedBody}\n`;

    const destDir = join(GLOBAL_SKILLS_DIR, cmdName);
    await rm(destDir, { recursive: true, force: true });
    await mkdir(destDir, { recursive: true });
    await writeFile(join(destDir, "SKILL.md"), finalMd, "utf8");

    const guidesSrc = join(skillDir, "guides");
    try {
      const st = await stat(guidesSrc);
      if (st.isDirectory()) {
        await cp(guidesSrc, join(destDir, "guides"), { recursive: true });
      }
    } catch {}

    const setupSrc = join(kitRoot, "AGENT_SETUP.md");
    try {
      const st = await stat(setupSrc);
      if (st.isFile()) {
        await cp(setupSrc, join(destDir, "AGENT_SETUP.md"));
      }
    } catch {}

    state.sources[cmdName] = {
      sourceUrl: canonicalUrl,
      kitDir: kitRoot,
      installedAt: new Date().toISOString(),
    };
    state.disabled = state.disabled.filter((x) => x !== cmdName);
    installed.push({ id: cmdName, name: cmdName });
  }

  await saveState(state);
  return installed;
}

async function installGitHubViaApi(spec) {
  let ref = spec.branch;
  if (!ref) {
    const repoInfo = await fetchGitHubJson(`https://api.github.com/repos/${spec.owner}/${spec.repo}`);
    ref = repoInfo.default_branch || "main";
  }

  const treeData = await fetchGitHubJson(
    `https://api.github.com/repos/${spec.owner}/${spec.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`
  );
  const allEntries = Array.isArray(treeData.tree) ? treeData.tree : [];
  const subpathPrefix = spec.subpath ? spec.subpath.replace(/^\/+|\/+$/g, "") + "/" : "";

  const skillMdEntries = allEntries.filter((e) => {
    if (e.type !== "blob") return false;
    if (subpathPrefix && !e.path.startsWith(subpathPrefix) && e.path !== spec.subpath) return false;
    return /(^|\/)skill\.md$/i.test(e.path);
  });

  if (skillMdEntries.length === 0) {
    // Check if this is an Agent Tool-Kit repo (e.g. artosku/video-3d-kit) with skill/SKILL*.template.md
    const hasKitTemplates = allEntries.some(
      (e) => e.type === "blob" && /^skill\/skill(?:\.[a-z0-9_-]+)?\.template\.md$/i.test(e.path)
    );
    if (hasKitTemplates) {
      const kitDir = join(os.homedir(), "." + slugify(spec.repo));
      let hasGit = false;
      try {
        const st = await stat(join(kitDir, ".git"));
        hasGit = st.isDirectory();
      } catch {}

      if (hasGit) {
        await execFileAsync("git", ["-C", kitDir, "pull", "--ff-only"], {
          timeout: 60000,
          windowsHide: true,
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        }).catch(() => {});
      } else {
        await rm(kitDir, { recursive: true, force: true }).catch(() => {});
        await execFileAsync("git", ["clone", "--depth", "1", spec.cloneUrl, kitDir], {
          timeout: 120000,
          windowsHide: true,
          env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
        });
      }

      const installed = await installToolKitFromDir({
        repoDir: kitDir,
        repoName: spec.repo,
        canonicalUrl: spec.canonicalUrl,
      });
      return {
        sourceUrl: spec.canonicalUrl,
        kitDir,
        installed,
      };
    }

    // Fallback: root AGENT_SETUP.md / AGENTS.md / CLAUDE.md
    const docEntry =
      allEntries.find((e) => e.type === "blob" && /^AGENT_SETUP\.md$/i.test(e.path)) ||
      allEntries.find((e) => e.type === "blob" && /^AGENTS\.md$/i.test(e.path)) ||
      allEntries.find((e) => e.type === "blob" && /^CLAUDE\.md$/i.test(e.path));

    if (docEntry) {
      const rawUrl = `https://raw.githubusercontent.com/${spec.owner}/${spec.repo}/${encodeURIComponent(ref)}/${docEntry.path}`;
      const res = await fetch(rawUrl, { headers: { "User-Agent": "agent-desk/1.0" } });
      if (res.ok) {
        const rawDoc = await res.text();
        const slug = slugify(spec.repo);
        const destDir = join(GLOBAL_SKILLS_DIR, slug);
        await rm(destDir, { recursive: true, force: true });
        await mkdir(destDir, { recursive: true });
        const md = `---\nname: ${slug}\ndescription: "Instructions imported from ${spec.canonicalUrl} (${docEntry.path})"\n---\n\n${rawDoc}\n`;
        await writeFile(join(destDir, "SKILL.md"), md, "utf8");
        const state = await loadState();
        state.sources[slug] = {
          sourceUrl: spec.canonicalUrl,
          installedAt: new Date().toISOString(),
        };
        state.disabled = state.disabled.filter((x) => x !== slug);
        await saveState(state);
        return {
          sourceUrl: spec.canonicalUrl,
          installed: [{ id: slug, name: slug }],
        };
      }
    }

    throw new Error(
      `Tidak ditemukan file SKILL.md di repository ${spec.canonicalUrl}. Pastikan repo berisi format Agent Skill (SKILL.md).`
    );
  }

  const state = await loadState();
  const installed = [];
  const seenSlugs = new Set();

  for (const entry of skillMdEntries) {
    const skillDirRel = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/")) : "";
    const rawSkillUrl = `https://raw.githubusercontent.com/${spec.owner}/${spec.repo}/${encodeURIComponent(ref)}/${entry.path}`;
    const res = await fetch(rawSkillUrl, { headers: { "User-Agent": "agent-desk/1.0" } });
    if (!res.ok) continue;
    const rawMd = await res.text();
    const { meta } = parseSkillMarkdown(rawMd);
    const folderFallback = skillDirRel ? skillDirRel.split("/").pop() : spec.repo;
    const rawName = (meta.name || folderFallback || "skill").trim();
    const slug = slugify(rawName);
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const destDir = join(GLOBAL_SKILLS_DIR, slug);
    await rm(destDir, { recursive: true, force: true });
    await mkdir(destDir, { recursive: true });
    await writeFile(join(destDir, "SKILL.md"), rawMd, "utf8");

    // Download supporting files inside this skill's directory (up to 25 files, <= 250KB each)
    const dirPrefix = skillDirRel ? `${skillDirRel}/` : "";
    const supportEntries = allEntries
      .filter((e) => {
        if (e.type !== "blob") return false;
        if (e.path === entry.path) return false;
        if (dirPrefix) {
          return e.path.startsWith(dirPrefix);
        }
        return /^(references|scripts|assets|resources|examples)\//i.test(e.path);
      })
      .slice(0, 25);

    for (const sup of supportEntries) {
      if (sup.size && sup.size > 250 * 1024) continue;
      const relInside = dirPrefix ? sup.path.slice(dirPrefix.length) : sup.path;
      if (!relInside || relInside.includes("..")) continue;
      const supUrl = `https://raw.githubusercontent.com/${spec.owner}/${spec.repo}/${encodeURIComponent(ref)}/${sup.path}`;
      try {
        const supRes = await fetch(supUrl, { headers: { "User-Agent": "agent-desk/1.0" } });
        if (!supRes.ok) continue;
        const buf = Buffer.from(await supRes.arrayBuffer());
        const outPath = join(destDir, relInside);
        await mkdir(dirname(outPath), { recursive: true });
        await writeFile(outPath, buf);
      } catch {}
    }

    state.sources[slug] = {
      sourceUrl: spec.canonicalUrl,
      installedAt: new Date().toISOString(),
    };
    state.disabled = state.disabled.filter((x) => x !== slug && x !== rawName);
    installed.push({ id: slug, name: rawName });
  }

  await saveState(state);
  return {
    sourceUrl: spec.canonicalUrl,
    installed,
  };
}

/**
 * Install one or more Agent Skills from a GitHub repo (e.g. https://github.com/morluto/rea),
 * owner/repo shorthand, or raw SKILL.md URL.
 */
export async function installSkillsFromSource(input) {
  await ensureGlobalDir();
  const trimmed = String(input || "").trim();

  // Support local directory path (e.g. unzipped video-3d-kit or ~/.video-3d-kit)
  if (trimmed && !/^https?:\/\//i.test(trimmed)) {
    const expanded =
      trimmed === "~"
        ? os.homedir()
        : trimmed.startsWith("~/") || trimmed.startsWith("~\\")
          ? join(os.homedir(), trimmed.slice(2))
          : trimmed;
    try {
      const st = await stat(expanded);
      if (st.isDirectory()) {
        const skillSub = join(expanded, "skill");
        const skillSubSt = await stat(skillSub).catch(() => null);
        if (skillSubSt?.isDirectory()) {
          const installed = await installToolKitFromDir({
            repoDir: expanded,
            repoName: basename(expanded),
            canonicalUrl: resolve(expanded),
          });
          return { sourceUrl: resolve(expanded), kitDir: resolve(expanded), installed };
        }
      }
    } catch {}
  }

  const spec = parseGitHubInput(input);

  if (spec.kind === "raw-md") {
    const installed = await installRawSkillMarkdown(spec.url);
    return {
      sourceUrl: spec.url,
      installed,
    };
  }

  // Fast path for GitHub repos: use GitHub Trees API + raw downloads (avoids cloning 10k+ files)
  if (spec.kind === "github-repo") {
    try {
      return await installGitHubViaApi(spec);
    } catch (err) {
      // If repo explicitly has no SKILL.md, don't waste time cloning
      if (err.message?.includes("Tidak ditemukan file SKILL.md")) {
        throw err;
      }
      console.warn("[Skills] GitHub API fallback ke git clone:", err.message);
    }
  }

  let tmpDir = null;
  try {
    tmpDir = await cloneRepoToTemp(spec.cloneUrl, spec.branch);
    const scanRoot = spec.subpath ? join(tmpDir, spec.subpath) : tmpDir;

    let found = await findSkillFilesInDir(scanRoot, 4);

    // Fallback: if repo has no SKILL.md but has README.md, synthesize a skill from README.md?
    // Only if truly no SKILL.md exists, report clearly so user knows.
    if (found.length === 0) {
      throw new Error(
        `Tidak ditemukan file SKILL.md di repository ${spec.canonicalUrl}. Pastikan repo berisi format Agent Skill (SKILL.md).`
      );
    }

    const state = await loadState();
    const installed = [];

    for (const item of found) {
      const raw = await readFile(item.file, "utf8");
      const { meta } = parseSkillMarkdown(raw);
      const rawName = meta.name || basename(item.dir) || spec.repo || "skill";
      const slug = slugify(rawName);
      const destDir = join(GLOBAL_SKILLS_DIR, slug);

      await rm(destDir, { recursive: true, force: true });
      await mkdir(destDir, { recursive: true });

      // If SKILL.md is at the repo root, copy SKILL.md plus common skill subdirs (references, scripts, assets)
      if (resolve(item.dir) === resolve(tmpDir)) {
        await writeFile(join(destDir, "SKILL.md"), raw, "utf8");
        for (const sub of ["references", "scripts", "assets", "resources", "examples"]) {
          const srcSub = join(tmpDir, sub);
          try {
            const st = await stat(srcSub);
            if (st.isDirectory()) {
              await cp(srcSub, join(destDir, sub), { recursive: true });
            }
          } catch {}
        }
      } else {
        await cp(item.dir, destDir, {
          recursive: true,
          filter: (src) => !src.includes(`${join("", ".git")}`),
        });
      }

      state.sources[slug] = {
        sourceUrl: spec.canonicalUrl,
        installedAt: new Date().toISOString(),
      };
      // Ensure newly installed skill is enabled
      state.disabled = state.disabled.filter((x) => x !== slug && x !== rawName);
      installed.push({ id: slug, name: rawName });
    }

    await saveState(state);
    return {
      sourceUrl: spec.canonicalUrl,
      installed,
    };
  } finally {
    if (tmpDir) {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
