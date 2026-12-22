import { existsSync } from "node:fs";
import { join } from "node:path";

export const IS_WIN = process.platform === "win32";
export const IS_ANDROID = process.platform === "android";

export function detectTermux(env = process.env, platform = process.platform) {
  return (
    platform === "android" ||
    Boolean(env?.TERMUX_VERSION) ||
    String(env?.PREFIX || "").includes("com.termux")
  );
}

export const IS_TERMUX = detectTermux();
export const TERMUX_PREFIX = process.env.PREFIX || "/data/data/com.termux/files/usr";

export function getOsLabel(env = process.env, platform = process.platform) {
  if (platform === "win32") return "Windows";
  if (detectTermux(env, platform)) return "Android (Termux)";
  if (platform === "darwin") return "macOS";
  return "Linux";
}

export function resolvePosixShell(
  shell = "bash",
  { env = process.env, platform = process.platform } = {}
) {
  const isTermux = detectTermux(env, platform);
  const prefix = env?.PREFIX || (isTermux ? "/data/data/com.termux/files/usr" : "");

  let candidates;
  if (shell === "sh") {
    candidates = [
      prefix ? join(prefix, "bin", "sh") : null,
      "/bin/sh",
      "/system/bin/sh",
    ];
  } else {
    candidates = [
      prefix ? join(prefix, "bin", "bash") : null,
      env?.SHELL && /bash$/i.test(env.SHELL) ? env.SHELL : null,
      "/bin/bash",
      "/usr/bin/bash",
      prefix ? join(prefix, "bin", "sh") : null,
      "/bin/sh",
      "/system/bin/sh",
    ];
  }

  let exe = null;
  for (const cand of candidates) {
    if (cand && existsSync(cand)) {
      exe = cand;
      break;
    }
  }
  if (!exe) {
    exe = shell === "sh" ? "sh" : "bash";
  }

  const argsPrefix = isTermux ? ["-c"] : shell === "sh" ? ["-c"] : ["-lc"];
  return { exe, argsPrefix };
}
