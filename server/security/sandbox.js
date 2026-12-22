import { resolve, join, sep } from "node:path";
import { stat } from "node:fs/promises";
import os from "node:os";
import { isSensitiveDir, isSensitiveBasename } from "./secrets.js";

export class SandboxError extends Error {
  constructor(message) {
    super(message);
    this.name = "SandboxError";
  }
}

function expandHome(p) {
  const s = String(p || "").trim();
  if (s === "~") return os.homedir();
  if (s.startsWith("~/") || s.startsWith("~\\")) {
    return join(os.homedir(), s.slice(2));
  }
  return s;
}

function isManagedKitPath(abs) {
  const home = resolve(os.homedir());
  const homeWithSep = home.endsWith(sep) ? home : home + sep;
  if (!abs.startsWith(homeWithSep)) return null;
  const firstSeg = abs.slice(homeWithSep.length).split(sep)[0] || "";
  if (/^\.[a-z0-9][a-z0-9_-]*-kit$/i.test(firstSeg)) {
    const kitRoot = join(home, firstSeg);
    return {
      root: kitRoot,
      rootWithSep: kitRoot.endsWith(sep) ? kitRoot : kitRoot + sep,
    };
  }
  return null;
}

export class Sandbox {
  constructor(root, extraRoots = []) {
    this.root = resolve(root);
    this.rootWithSep = this.root.endsWith(sep) ? this.root : this.root + sep;
    const defaults = [
      join(os.homedir(), ".video-3d-kit"),
      join(os.homedir(), "Videos", "video-3d"),
      ...extraRoots,
    ];
    const seen = new Set([this.root]);
    this.extraRoots = [];
    for (const r of defaults) {
      if (!r) continue;
      const rr = resolve(String(r));
      if (!seen.has(rr)) {
        seen.add(rr);
        this.extraRoots.push({
          root: rr,
          rootWithSep: rr.endsWith(sep) ? rr : rr + sep,
        });
      }
    }
  }

  static async create(rootPath, extraRoots = []) {
    if (typeof rootPath !== "string" || rootPath.trim().length === 0) {
      throw new SandboxError("Path project root tidak valid.");
    }
    if (rootPath.length > 4096) {
      throw new SandboxError("Path project root terlalu panjang.");
    }
    const abs = resolve(expandHome(rootPath));
    let st;
    try {
      st = await stat(abs);
    } catch {
      throw new SandboxError(`Folder tidak ditemukan: ${abs}`);
    }
    if (!st.isDirectory()) {
      throw new SandboxError(`Bukan folder: ${abs}`);
    }
    return new Sandbox(abs, extraRoots);
  }

  resolve(inputPath) {
    if (typeof inputPath !== "string" || inputPath.length === 0) {
      throw new SandboxError("Path harus string non-kosong.");
    }
    if (inputPath.length > 4096) {
      throw new SandboxError("Path terlalu panjang.");
    }

    const expanded = expandHome(inputPath);
    const isAbs =
      /^[a-zA-Z]:[\\/]/.test(expanded) ||
      expanded.startsWith("\\\\") ||
      expanded.startsWith("/");
    const abs = isAbs
      ? resolve(expanded)
      : resolve(this.root, expanded.replace(/^[\\/]+/, ""));

    let matchedRoot = null;
    if (abs === this.root || abs.startsWith(this.rootWithSep)) {
      matchedRoot = this.root;
    } else {
      for (const er of this.extraRoots) {
        if (abs === er.root || abs.startsWith(er.rootWithSep)) {
          matchedRoot = er.root;
          break;
        }
      }
      if (!matchedRoot) {
        const kit = isManagedKitPath(abs);
        if (kit) matchedRoot = kit.root;
      }
    }

    if (!matchedRoot) {
      throw new SandboxError(
        `Akses ditolak: "${inputPath}" berada di luar project root.`
      );
    }

    const relParts = abs
      .slice(matchedRoot.length)
      .split(sep)
      .filter((p) => p.length > 0);

    for (const part of relParts) {
      if (isSensitiveDir(part)) {
        throw new SandboxError(`Akses ditolak: folder "${part}" dilindungi.`);
      }
      if (isSensitiveBasename(part)) {
        throw new SandboxError(`Akses ditolak: file "${part}" dilindungi.`);
      }
    }

    return abs;
  }

  relative(abs) {
    if (abs === this.root) return ".";
    if (abs.startsWith(this.rootWithSep)) {
      return abs.slice(this.rootWithSep.length).split(sep).join("/");
    }
    return abs.split(sep).join("/");
  }
}