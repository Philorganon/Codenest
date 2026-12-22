import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, chmod, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { IS_TERMUX, TERMUX_PREFIX } from "../utils/platform.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIN_DIR = join(__dirname, "..", "sessions", "bin");
const TUNNEL_STATE_PATH = join(__dirname, "..", "sessions", "mcp-tunnel.json");
const IS_WIN = process.platform === "win32";

function sanitizeHostname(raw) {
  return String(raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .trim();
}

function extractJwtToken(raw) {
  const clean = String(raw || "").trim();
  const match = clean.match(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]*)?\b/) ||
    clean.match(/\beyJ[A-Za-z0-9_-]{10,}\b/);
  return match ? match[0] : clean;
}

function getLocalBinName() {
  return IS_WIN ? "cloudflared.exe" : "cloudflared";
}

function getOfficialDownloadUrl() {
  const arch = process.arch;
  if (IS_WIN) {
    return arch === "ia32"
      ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-386.exe"
      : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe";
  }
  if (process.platform === "darwin") {
    return arch === "arm64"
      ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz"
      : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz";
  }
  // Linux
  if (arch === "arm64") {
    return "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64";
  }
  if (arch === "arm") {
    return "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm";
  }
  return "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64";
}

function findCloudflaredBinary() {
  const localBin = join(BIN_DIR, getLocalBinName());
  if (existsSync(localBin)) return localBin;

  if (IS_WIN) {
    const downloadsDir = join(os.homedir(), "Downloads");
    const winCandidates = [
      join(process.env.ProgramFiles || "C:\\Program Files", "cloudflared", "cloudflared.exe"),
      join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "cloudflared", "cloudflared.exe"),
      join(process.env.LOCALAPPDATA || join(os.homedir(), "AppData", "Local"), "Microsoft", "WinGet", "Links", "cloudflared.exe"),
      join(downloadsDir, "cloudflared.exe"),
      join(downloadsDir, "cloudflared-windows-amd64.exe"),
      join(downloadsDir, "cloudflared-windows-386.exe"),
    ];
    for (const c of winCandidates) {
      if (existsSync(c)) return c;
    }
    const whereRes = spawnSync("where.exe", ["cloudflared"], { encoding: "utf8", windowsHide: true });
    if (whereRes.status === 0 && whereRes.stdout) {
      const first = whereRes.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (first && existsSync(first)) return first;
    }
  } else {
    const linuxCandidates = [
      ...(IS_TERMUX || process.env.PREFIX ? [join(TERMUX_PREFIX, "bin", "cloudflared")] : []),
      "/usr/local/bin/cloudflared",
      "/usr/bin/cloudflared",
      join(os.homedir(), ".local", "bin", "cloudflared"),
    ];
    for (const c of linuxCandidates) {
      if (existsSync(c)) return c;
    }
    const whichRes = spawnSync("which", ["cloudflared"], { encoding: "utf8" });
    if (whichRes.status === 0 && whichRes.stdout) {
      const first = whichRes.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
      if (first && existsSync(first)) return first;
    }
  }

  return null;
}

class CloudflareTunnelManager {
  constructor() {
    this.targetPort = 8787;
    this.proc = null;
    this.status = "stopped"; // stopped | downloading | starting | running | error
    this.mode = "quick";
    this.savedToken = "";
    this.customHostname = "";
    this.autoStart = false;
    this.publicUrl = null;
    this.error = null;
    this.logs = [];
    this.listeners = new Set();
    this.loadSavedConfig();
  }

  loadSavedConfig() {
    try {
      if (!existsSync(TUNNEL_STATE_PATH)) return;
      const parsed = JSON.parse(readFileSync(TUNNEL_STATE_PATH, "utf8"));
      if (parsed && typeof parsed === "object") {
        this.mode = parsed.mode === "token" ? "token" : "quick";
        this.savedToken = extractJwtToken(parsed.token || "");
        this.customHostname = sanitizeHostname(parsed.customHostname || "");
        this.autoStart = Boolean(parsed.autoStart);
      }
    } catch {}
  }

  async saveConfig() {
    try {
      await mkdir(dirname(TUNNEL_STATE_PATH), { recursive: true });
      await writeFile(
        TUNNEL_STATE_PATH,
        JSON.stringify(
          {
            mode: this.mode,
            token: this.savedToken,
            customHostname: this.customHostname,
            autoStart: this.autoStart,
          },
          null,
          2
        ) + "\n",
        "utf8"
      );
    } catch {}
  }

  setTargetPort(port) {
    if (Number.isFinite(Number(port)) && Number(port) > 0) {
      this.targetPort = Number(port);
    }
  }

  setHostname(hostname) {
    const host = sanitizeHostname(hostname);
    this.customHostname = host;
    this.saveConfig().catch(() => {});
    if (this.mode === "token" && this.status === "running") {
      this.publicUrl = host ? `https://${host}` : null;
    }
    this.emit();
    return this.getStatus();
  }

  setAutoStart(enabled) {
    this.autoStart = Boolean(enabled);
    this.saveConfig().catch(() => {});
    this.emit();
    return this.getStatus();
  }

  async startQuickTunnel() {
    return this.start({ mode: "quick" });
  }

  async startSavedNamedTunnel() {
    if (!this.savedToken) {
      throw new Error("No Named Tunnel token saved. Enter it once in Named Tunnel mode.");
    }
    return this.start({
      mode: "token",
      token: this.savedToken,
      customHostname: this.customHostname,
    });
  }

  onUpdate(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    const snap = this.getStatus();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {}
    }
  }

  pushLog(line) {
    const clean = String(line || "").trim();
    if (!clean) return;
    this.logs.push(clean.slice(0, 300));
    if (this.logs.length > 30) this.logs = this.logs.slice(-30);
  }

  getStatus() {
    const binaryPath = findCloudflaredBinary();
    const effectiveUrl =
      this.publicUrl ||
      (this.mode === "token" && this.status === "running" && this.customHostname
        ? `https://${this.customHostname}`
        : null);
    return {
      status: this.status,
      running: this.status === "running",
      starting: this.status === "starting",
      mode: this.mode,
      customHostname: this.customHostname || "",
      hasSavedToken: Boolean(this.savedToken),
      autoStart: Boolean(this.autoStart),
      targetPort: this.targetPort,
      binaryFound: Boolean(binaryPath),
      binaryPath: binaryPath || null,
      publicUrl: effectiveUrl,
      mcpUrl: effectiveUrl ? `${effectiveUrl}/mcp` : null,
      healthUrl: effectiveUrl ? `${effectiveUrl}/api/mcp/bridge-health` : null,
      error: this.error,
      logs: [...this.logs],
    };
  }

  async installBinary() {
    const existing = findCloudflaredBinary();
    if (existing) return this.getStatus();

    if (IS_TERMUX) {
      this.status = "downloading";
      this.error = null;
      this.pushLog("Termux detected: installing cloudflared via pkg install -y cloudflared...");
      this.emit();
      try {
        await new Promise((resolve, reject) => {
          const proc = spawn("pkg", ["install", "-y", "cloudflared"], {
            stdio: ["ignore", "pipe", "pipe"],
          });
          const onData = (d) => {
            for (const line of d.toString("utf8").split(/\r?\n/)) {
              if (line.trim()) this.pushLog(line);
            }
            this.emit();
          };
          proc.stdout.on("data", onData);
          proc.stderr.on("data", onData);
          proc.on("error", reject);
          proc.on("close", (code) => {
            if (code === 0) resolve();
            else reject(new Error(`pkg install exited with code ${code}`));
          });
        });
      } catch (err) {
        this.pushLog(`Error pkg install: ${err?.message || String(err)}`);
      }
      if (!findCloudflaredBinary()) {
        this.status = "error";
        this.error =
          "Failed to automatically install cloudflared on Termux. Run manually: pkg update && pkg install cloudflared";
        this.emit();
        throw new Error(this.error);
      }
      this.status = "stopped";
      this.pushLog("cloudflared installed successfully via pkg.");
      this.emit();
      return this.getStatus();
    }

    const url = getOfficialDownloadUrl();
    if (url.endsWith(".tgz")) {
      throw new Error("For macOS, please install via Homebrew: brew install cloudflared");
    }

    this.status = "downloading";
    this.error = null;
    this.pushLog(`Downloading official cloudflared from ${url}...`);
    this.emit();

    try {
      await mkdir(BIN_DIR, { recursive: true });
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120000) });
      if (!res.ok) {
        throw new Error(`Failed to download cloudflared (HTTP ${res.status})`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      const dest = join(BIN_DIR, getLocalBinName());
      await writeFile(dest, buf);
      if (!IS_WIN) {
        await chmod(dest, 0o755);
      }
      this.status = "stopped";
      this.pushLog(`cloudflared installed successfully at ${dest}`);
      this.emit();
      return this.getStatus();
    } catch (err) {
      this.status = "error";
      this.error = err?.message || String(err);
      this.pushLog(`Error download: ${this.error}`);
      this.emit();
      throw err;
    }
  }

  async start({ mode = "quick", token = "", customHostname = "" } = {}) {
    await this.stop();

    let bin = findCloudflaredBinary();
    if (!bin) {
      await this.installBinary();
      bin = findCloudflaredBinary();
    }
    if (!bin) {
      this.status = "error";
      this.error = "cloudflared binary not found.";
      this.emit();
      throw new Error(this.error);
    }

    this.mode = mode === "token" ? "token" : "quick";
    this.publicUrl = null;
    if (customHostname !== undefined && String(customHostname).trim()) {
      this.customHostname = sanitizeHostname(customHostname);
    }
    this.error = null;
    this.logs = [];
    this.status = "starting";

    let cleanToken = extractJwtToken(token || "");
    if (this.mode === "token") {
      if (cleanToken) {
        this.savedToken = cleanToken;
      } else if (this.savedToken) {
        cleanToken = this.savedToken;
      }
      if (!cleanToken) {
        this.status = "error";
        this.error = "Cloudflare Named Tunnel token is required.";
        this.emit();
        throw new Error(this.error);
      }
      await this.saveConfig();
    } else {
      await this.saveConfig();
    }
    const args =
      this.mode === "token" && cleanToken
        ? ["tunnel", "--no-autoupdate", "run", "--token", cleanToken]
        : ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${this.targetPort}`];

    this.pushLog(`Running: ${bin} ${this.mode === "token" ? "tunnel run --token ***" : args.join(" ")}`);
    this.emit();

    return new Promise((resolve, reject) => {
      let settled = false;
      const proc = spawn(bin, args, {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
      this.proc = proc;

      const processLine = (rawLine) => {
        const line = rawLine.replace(/\x1b\[[0-9;]*m/g, "").trim();
        if (!line) return;
        this.pushLog(line);

        const quickMatch = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (quickMatch && !this.publicUrl) {
          this.publicUrl = quickMatch[0].replace(/\/+$/, "");
          this.status = "running";
          this.emit();
          if (!settled) {
            settled = true;
            resolve(this.getStatus());
          }
          return;
        }

        if (this.mode === "token" && /Registered tunnel connection/i.test(line)) {
          this.publicUrl = this.customHostname ? `https://${this.customHostname}` : null;
          this.status = "running";
          this.emit();
          if (!settled) {
            settled = true;
            resolve(this.getStatus());
          }
        }
      };

      const makeChunkHandler = () => {
        let buf = "";
        return (chunk) => {
          buf += chunk.toString("utf8");
          let nl;
          while ((nl = buf.indexOf("\n")) !== -1) {
            const line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            processLine(line);
          }
          // Check partial buffer too in case banner line hasn't ended with \n yet
          const quickMatch = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
          if (quickMatch && !this.publicUrl) {
            this.publicUrl = quickMatch[0].replace(/\/+$/, "");
            this.status = "running";
            if (!settled) {
              settled = true;
              resolve(this.getStatus());
            }
          }
          this.emit();
        };
      };

      proc.stdout.on("data", makeChunkHandler());
      proc.stderr.on("data", makeChunkHandler());

      proc.on("error", (err) => {
        this.status = "error";
        this.error = err?.message || String(err);
        this.proc = null;
        this.emit();
        if (!settled) {
          settled = true;
          reject(err);
        }
      });

      proc.on("exit", (code, signal) => {
        const wasStoppedByUser = this.proc !== proc;
        this.proc = null;
        if (!wasStoppedByUser) {
          this.status = this.publicUrl ? "stopped" : "error";
          if (!this.publicUrl && !this.error) {
            this.error = `cloudflared exited (code=${code ?? -1}, signal=${signal || "none"})`;
          }
          this.publicUrl = null;
          this.emit();
          if (!settled) {
            settled = true;
            reject(new Error(this.error || "Tunnel stopped before URL was created."));
          }
        }
      });

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(this.getStatus());
        }
      }, 22000);
      timer.unref?.();
    });
  }

  async stop() {
    const proc = this.proc;
    this.proc = null;
    if (proc) {
      try {
        if (IS_WIN && proc.pid) {
          spawnSync("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
            windowsHide: true,
            stdio: "ignore",
          });
        } else {
          proc.kill("SIGTERM");
        }
      } catch {}
    }
    this.status = "stopped";
    this.publicUrl = null;
    this.error = null;
    this.emit();
    return this.getStatus();
  }
}

export const tunnelManager = new CloudflareTunnelManager();
