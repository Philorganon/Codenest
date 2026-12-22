import { spawn, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { IS_WIN, IS_TERMUX, TERMUX_PREFIX, resolvePosixShell } from "../utils/platform.js";
import { sanitizeChildEnv, redactSecrets } from "../security/secrets.js";

const DEFAULT_SHELL = IS_WIN ? "powershell" : "bash";

export function runCommand({
  command,
  shell = DEFAULT_SHELL,
  cwd,
  timeoutMs = 180000,
  maxOutputBytes = 1024 * 1024,
  signal,
  onStdout,
  onStderr,
}) {
  return new Promise((resolve, reject) => {
    const isWin = IS_WIN;
    let exe;
    let args;
    if (shell === "cmd" && isWin) {
      exe = "cmd.exe";
      args = ["/d", "/s", "/c", `chcp 65001>nul & ${command}`];
    } else if (shell === "powershell" && isWin) {
      exe = "powershell.exe";
      args = [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; ${command}`,
      ];
    } else if (isWin) {
      exe = "powershell.exe";
      args = [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; ${command}`,
      ];
    } else {
      const resolved = resolvePosixShell(shell === "sh" ? "sh" : "bash");
      exe = resolved.exe;
      args = [...resolved.argsPrefix, command];
    }

    const env = { ...sanitizeChildEnv(process.env), PYTHONIOENCODING: "utf-8" };
    if (IS_TERMUX) {
      const termuxBin = join(TERMUX_PREFIX, "bin");
      env.PREFIX = env.PREFIX || TERMUX_PREFIX;
      const pathParts = String(env.PATH || "").split(":").filter(Boolean);
      if (!pathParts.includes(termuxBin)) {
        env.PATH = [termuxBin, ...pathParts].join(":");
      }
      env.TMPDIR = env.TMPDIR || join(TERMUX_PREFIX, "tmp");
      env.HOME = env.HOME || homedir();
    }

    let child;
    try {
      child = spawn(exe, args, {
        cwd,
        windowsHide: true,
        detached: !isWin,
        stdio: ["ignore", "pipe", "pipe"],
        env,
      });
    } catch (err) {
      return reject(err);
    }

    let stdout = "";
    let stderr = "";
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let killed = false;
    let killReason = null;

    const appendStdout = (chunk) => {
      const room = maxOutputBytes - Buffer.byteLength(stdout, "utf8");
      if (room <= 0) {
        stdoutTruncated = true;
        return;
      }
      stdout += chunk;
      onStdout?.(redactSecrets(chunk));
    };
    const appendStderr = (chunk) => {
      const room = maxOutputBytes - Buffer.byteLength(stderr, "utf8");
      if (room <= 0) {
        stderrTruncated = true;
        return;
      }
      stderr += chunk;
      onStderr?.(redactSecrets(chunk));
    };

    const timeout = setTimeout(() => {
      killed = true;
      killReason = "timeout";
      killTree(child.pid);
    }, timeoutMs);

    const onAbort = () => {
      killed = true;
      killReason = "aborted";
      killTree(child.pid);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const outDecoder = new StringDecoder("utf8");
    const errDecoder = new StringDecoder("utf8");
    child.stdout.on("data", (d) => appendStdout(outDecoder.write(d)));
    child.stderr.on("data", (d) => appendStderr(errDecoder.write(d)));

    child.on("error", (err) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      reject(err);
    });

    child.on("close", (code) => {
      const outRest = outDecoder.end();
      const errRest = errDecoder.end();
      if (outRest) appendStdout(outRest);
      if (errRest) appendStderr(errRest);
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      resolve({
        stdout: redactSecrets(stdout),
        stderr: redactSecrets(stderr),
        exitCode: typeof code === "number" ? code : -1,
        killed,
        killReason,
        stdoutTruncated,
        stderrTruncated,
      });
    });
  });
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else {
      try {
        process.kill(-pid, "SIGKILL");
      } catch {
        process.kill(pid, "SIGKILL");
      }
    }
  } catch {}
}