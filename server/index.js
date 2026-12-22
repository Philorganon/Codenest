import express from "express";
import { WebSocketServer } from "ws";
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { join, dirname, resolve, extname } from "node:path";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { attachWebSocket } from "./ws/handler.js";
import { loadUiState } from "./agent/ui-state.js";
import { mcpManager } from "./mcp/client.js";
import { attachMcpBridgeRoutes } from "./mcp/server.js";
import { tunnelManager } from "./mcp/tunnel.js";
import { attachWorkspaceRoutes } from "./workspaces/routes.js";
import { IS_TERMUX, getOsLabel } from "./utils/platform.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CLIENT_DIR = join(ROOT, "client");
const AUTH_COOKIE_NAME = "ai_agent_auth";

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function makeAuthToken(password) {
  return createHmac("sha256", password).update("ai-coding-web-session-v1").digest("hex");
}

function safeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function isRequestAuthenticated(req, authPassword) {
  if (!authPassword) return true;
  const expected = makeAuthToken(authPassword);
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[AUTH_COOKIE_NAME] && safeEqualStr(cookies[AUTH_COOKIE_NAME], expected)) {
    return true;
  }
  const authHeader = String(req.headers.authorization || "");
  if (authHeader.startsWith("Bearer ") && safeEqualStr(authHeader.slice(7).trim(), authPassword)) {
    return true;
  }
  return false;
}

function renderLoginPage(errorMsg = "") {
  const errHtml = errorMsg
    ? `<div class="err">${String(errorMsg).replace(/[<>&"]/g, "")}</div>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Login - Agent Desk</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      background: #0d1117; color: #e6edf3; font-family: system-ui, -apple-system, sans-serif;
    }
    .card {
      width: 100%; max-width: 360px; padding: 28px; border-radius: 12px;
      background: #161b22; border: 1px solid #30363d; box-shadow: 0 12px 32px rgba(0,0,0,0.45);
    }
    h1 { margin: 0 0 6px; font-size: 18px; font-weight: 600; }
    p { margin: 0 0 18px; font-size: 13px; color: #8b949e; }
    label { display: block; font-size: 12px; margin-bottom: 6px; color: #c9d1d9; }
    input[type="password"] {
      width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid #30363d;
      background: #0d1117; color: #e6edf3; font-size: 14px; outline: none;
    }
    input[type="password"]:focus { border-color: #58a6ff; }
    button {
      margin-top: 14px; width: 100%; padding: 10px; border: 0; border-radius: 8px;
      background: #238636; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer;
    }
    button:hover { background: #2ea043; }
    .err {
      margin-bottom: 14px; padding: 8px 10px; border-radius: 8px; font-size: 13px;
      background: rgba(248,81,73,0.14); border: 1px solid rgba(248,81,73,0.4); color: #ff7b72;
    }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/api/login">
    <h1>Agent Desk</h1>
    <p>Enter password to access the agent panel.</p>
    ${errHtml}
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus>
    <button type="submit">Sign In</button>
  </form>
</body>
</html>`;
}

const SAFE_MEDIA_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg",
  ".mp4", ".webm", ".mov", ".mkv", ".avi",
  ".mp3", ".wav", ".flac", ".ogg", ".m4a",
]);

function isUnderRoot(abs, root) {
  if (!root) return false;
  const normAbs = resolve(abs).toLowerCase();
  const normRoot = resolve(root).toLowerCase();
  return normAbs === normRoot || normAbs.startsWith(normRoot + "\\") || normAbs.startsWith(normRoot + "/");
}

async function main() {
  const config = await loadConfig();
  const authPassword = (process.env.AUTH_PASSWORD || "").trim();
  const port = Number(process.env.SERVER_PORT || process.env.PORT || config.server.port);
  const host =
    (process.env.HOST || "").trim() ||
    (process.env.SERVER_PORT || process.env.PORT ? "0.0.0.0" : "127.0.0.1");
  if (!authPassword && !["127.0.0.1", "::1", "localhost"].includes(host)) {
    throw new Error("AUTH_PASSWORD wajib diatur sebelum bind ke interface non-localhost.");
  }

  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ extended: false, limit: "5mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, auth: Boolean(authPassword), platform: process.platform, termux: IS_TERMUX });
  });

  attachMcpBridgeRoutes(app);

  if (authPassword) {
    app.get("/login", (req, res) => {
      if (isRequestAuthenticated(req, authPassword)) {
        return res.redirect("/");
      }
      res.type("html").send(renderLoginPage(req.query.err ? "Incorrect password." : ""));
    });

    app.post("/api/login", (req, res) => {
      const pw = String(req.body?.password || "");
      if (!safeEqualStr(pw, authPassword)) {
        if (req.is("application/json")) {
          return res.status(401).json({ ok: false, error: "Incorrect password." });
        }
        return res.redirect("/login?err=1");
      }
      const token = makeAuthToken(authPassword);
      res.setHeader(
        "Set-Cookie",
        `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
      );
      if (req.is("application/json")) {
        return res.json({ ok: true });
      }
      return res.redirect("/");
    });

    app.post("/api/logout", (_req, res) => {
      res.setHeader(
        "Set-Cookie",
        `${AUTH_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
      );
      return res.json({ ok: true });
    });

    app.use((req, res, next) => {
      if (isRequestAuthenticated(req, authPassword)) return next();
      if (req.path.startsWith("/api/")) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      return res.redirect("/login");
    });
  }
  attachWorkspaceRoutes(app);


  app.use(
    express.static(CLIENT_DIR, {
      extensions: ["html"],
      index: "index.html",
      etag: false,
      setHeaders: (res) => {
        res.setHeader("Cache-Control", "no-store, must-revalidate");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "no-referrer");
      },
    })
  );

  app.get("/chat", (_req, res) => {
    res.sendFile(join(CLIENT_DIR, "index.html"));
  });

  app.get("/api/media", async (req, res) => {
    try {
      const rawPath = String(req.query.path || "").trim();
      if (!rawPath) {
        return res.status(400).json({ error: "The path parameter is required." });
      }
      const expanded = rawPath.startsWith("~")
        ? join(homedir(), rawPath.slice(1))
        : rawPath;
      const uiState = await loadUiState().catch(() => ({}));
      const baseRoot = uiState?.projectRoot || process.cwd();
      const abs = resolve(baseRoot, expanded);
      const ext = extname(abs).toLowerCase();
      if (!SAFE_MEDIA_EXTS.has(ext)) {
        return res.status(403).json({ error: "Media file extension is not allowed." });
      }
      const home = homedir();
      const allowedRoots = [
        process.cwd(),
        uiState?.projectRoot,
        join(home, "Videos"),
        join(home, ".video-3d-kit"),
        ...(IS_TERMUX ? [join(home, "storage", "shared")] : []),
      ].filter(Boolean);
      const inKitDir = /[\\/]\.[^\\/]+-kit([\\/]|$)/i.test(abs) && isUnderRoot(abs, home);
      if (!inKitDir && !allowedRoots.some((r) => isUnderRoot(abs, r))) {
        return res.status(403).json({ error: "File access outside allowed roots is not permitted." });
      }
      if (!existsSync(abs) || !statSync(abs).isFile()) {
        return res.status(404).json({ error: "Media file not found." });
      }
      return res.sendFile(abs);
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to load media." });
    }
  });

  const server = createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  attachWebSocket(wss, config);

  server.on("upgrade", (req, socket, head) => {
    const urlPath = (req.url || "").split("?")[0];
    if (urlPath !== "/ws") {
      socket.destroy();
      return;
    }
    if (!isRequestAuthenticated(req, authPassword)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  server.listen(port, host, () => {
    tunnelManager.setTargetPort(port);
    console.log(`Agent Desk listening on http://${host}:${port}`);
    if (authPassword) {
      console.log(`Auth: ENABLED (AUTH_PASSWORD protection)`);
    }
    console.log(`MCP Bridge endpoint: http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${port}/mcp`);
    console.log(`Platform: ${getOsLabel()} (${process.platform}) | Default shell: ${config.shell.default}`);
    console.log(`Active providers: ${config.providers.map((p) => p.id).join(", ")}`);
    console.log(`Default: ${config.default.provider} / ${config.default.model}`);
    if (tunnelManager.autoStart && tunnelManager.savedToken) {
      console.log("[Tunnel] Auto-start Named Tunnel enabled, connecting...");
      tunnelManager.startSavedNamedTunnel().then((st) => {
        console.log(`[Tunnel] Named Tunnel active: ${st.publicUrl || "(hostname not set)"}`);
      }).catch((err) => {
        console.warn("[Tunnel] Auto-start failed:", err?.message || err);
      });
    }
    mcpManager.connectAllEnabled().then((st) => {
      if (st.servers.length > 0) {
        console.log(`[MCP] ${st.servers.length} server(s) loaded (${st.totalTools} active external tools)`);
      }
    }).catch((err) => {
      console.warn("[MCP] Initialization failed:", err.message);
    });
  });

  const shutdown = () => {
    console.log("\nShutting down...");
    tunnelManager.stop().catch(() => {});
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.on("unhandledRejection", (reason) => {
    console.error("[server] Unhandled Rejection:", reason);
  });
  process.on("uncaughtException", (err) => {
    console.error("[server] Uncaught Exception:", err);
  });
}

main().catch((err) => {
  console.error("Failed to start server:");
  console.error(err.message);
  process.exit(1);
});