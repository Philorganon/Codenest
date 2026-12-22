import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OAUTH_STORE_PATH = join(__dirname, "..", "sessions", "mcp-oauth.json");

const CODE_TTL_MS = 5 * 60 * 1000;
const ACCESS_TTL_SEC = 7 * 24 * 60 * 60;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

export function getExternalOrigin(req) {
  const rawProto = String(req.headers["x-forwarded-proto"] || req.protocol || "http");
  const proto = rawProto.split(",")[0].trim() || "http";
  const rawHost = String(req.headers["x-forwarded-host"] || req.headers.host || "127.0.0.1");
  const host = rawHost.split(",")[0].trim();
  return `${proto}://${host}`;
}

class McpOAuthProvider {
  constructor() {
    this.dynamicClients = new Map(); // client_id -> { client_id, client_secret, redirect_uris, client_name }
    this.authCodes = new Map(); // code -> { clientId, redirectUri, codeChallenge, codeChallengeMethod, scope, expiresAt }
    this.accessTokens = new Map(); // token -> { clientId, scope, expiresAt }
    this.refreshTokens = new Map(); // token -> { clientId, scope, expiresAt }
    this.loaded = false;
  }

  async ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await readFile(OAUTH_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed.dynamicClients || {})) {
        this.dynamicClients.set(k, v);
      }
      for (const [k, v] of Object.entries(parsed.accessTokens || {})) {
        if (v && v.expiresAt > now) this.accessTokens.set(k, v);
      }
      for (const [k, v] of Object.entries(parsed.refreshTokens || {})) {
        if (v && v.expiresAt > now) this.refreshTokens.set(k, v);
      }
    } catch {}
  }

  async persist() {
    try {
      this.cleanupExpired();
      await mkdir(dirname(OAUTH_STORE_PATH), { recursive: true });
      const data = {
        dynamicClients: Object.fromEntries(this.dynamicClients),
        accessTokens: Object.fromEntries(this.accessTokens),
        refreshTokens: Object.fromEntries(this.refreshTokens),
      };
      await writeFile(OAUTH_STORE_PATH, JSON.stringify(data, null, 2) + "\n", "utf8");
    } catch (err) {
      console.warn("[MCP OAuth] Failed to save state:", err.message);
    }
  }

  cleanupExpired() {
    const now = Date.now();
    for (const [k, v] of this.authCodes) {
      if (v.expiresAt <= now) this.authCodes.delete(k);
    }
    for (const [k, v] of this.accessTokens) {
      if (v.expiresAt <= now) this.accessTokens.delete(k);
    }
    for (const [k, v] of this.refreshTokens) {
      if (v.expiresAt <= now) this.refreshTokens.delete(k);
    }
  }

  validateClient(clientId, bridge) {
    if (!clientId) return null;
    if (bridge.oauthClientId && safeEqual(clientId, bridge.oauthClientId)) {
      return {
        client_id: bridge.oauthClientId,
        client_secret: bridge.oauthClientSecret || "",
        redirect_uris: null,
        client_name: "Configured MCP Connector",
      };
    }
    return this.dynamicClients.get(clientId) || null;
  }

  verifyAccessToken(token) {
    if (!token) return false;
    this.cleanupExpired();
    const rec = this.accessTokens.get(token);
    if (!rec) return false;
    if (rec.expiresAt <= Date.now()) {
      this.accessTokens.delete(token);
      return false;
    }
    return true;
  }

  getAccessTokenInfo(token) {
    if (!token) return null;
    this.cleanupExpired();
    const rec = this.accessTokens.get(token);
    if (!rec || rec.expiresAt <= Date.now()) {
      if (rec) this.accessTokens.delete(token);
      return null;
    }
    const dyn = this.dynamicClients.get(rec.clientId);
    let clientName = dyn?.client_name || "";
    if (!clientName) {
      if (/^gemini/i.test(rec.clientId || "")) clientName = "Gemini";
      else if (/claude/i.test(rec.clientId || "")) clientName = "Claude";
      else if (/chatgpt|openai/i.test(rec.clientId || "")) clientName = "ChatGPT";
      else clientName = rec.clientId || "OAuth AI";
    }
    return {
      clientId: rec.clientId || "oauth-client",
      clientName,
      scope: rec.scope || "mcp:read",
    };
  }

  issueTokens(clientId, scope = "mcp:read") {
    this.cleanupExpired();
    const accessToken = `mcp_at_${randomBytes(24).toString("hex")}`;
    const refreshToken = `mcp_rt_${randomBytes(24).toString("hex")}`;
    const now = Date.now();
    this.accessTokens.set(accessToken, {
      clientId,
      scope,
      expiresAt: now + ACCESS_TTL_SEC * 1000,
    });
    this.refreshTokens.set(refreshToken, {
      clientId,
      scope,
      expiresAt: now + REFRESH_TTL_MS,
    });
    this.persist().catch(() => {});
    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_SEC,
      refresh_token: refreshToken,
      scope,
    };
  }

  verifyPkce(codeVerifier, codeChallenge, method = "S256") {
    if (!codeChallenge) return true;
    if (!codeVerifier) return false;
    const m = String(method || "S256").toUpperCase();
    if (m === "PLAIN") {
      return safeEqual(codeVerifier, codeChallenge);
    }
    if (m === "S256") {
      const digest = createHash("sha256").update(String(codeVerifier)).digest("base64url");
      return safeEqual(digest, codeChallenge);
    }
    return false;
  }

  renderConsentPage({ clientId, clientName, redirectUri, state, scope, codeChallenge, codeChallengeMethod, origin, error = "" }) {
    const errHtml = error ? `<div class="err">${escapeHtml(error)}</div>` : "";
    const hostLabel = escapeHtml(origin);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Authorize MCP Connection</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      background: #0d1117; color: #e6edf3; font-family: system-ui, -apple-system, sans-serif; padding: 16px;
    }
    .card {
      width: 100%; max-width: 420px; padding: 26px; border-radius: 12px;
      background: #161b22; border: 1px solid #30363d; box-shadow: 0 16px 40px rgba(0,0,0,0.45);
    }
    h1 { margin: 0 0 6px; font-size: 18px; font-weight: 700; }
    p { margin: 0 0 14px; font-size: 13px; color: #8b949e; line-height: 1.5; }
    .meta {
      padding: 10px 12px; border-radius: 8px; background: #0d1117; border: 1px solid #30363d;
      font-size: 12px; margin-bottom: 16px; display: flex; flex-direction: column; gap: 6px;
    }
    .meta div { word-break: break-all; }
    .meta span { color: #8b949e; }
    .actions { display: flex; gap: 10px; }
    button {
      flex: 1; padding: 10px 14px; border: 0; border-radius: 8px;
      font-size: 13.5px; font-weight: 600; cursor: pointer;
    }
    .btn-allow { background: #238636; color: #fff; }
    .btn-allow:hover { background: #2ea043; }
    .btn-deny { background: #21262d; color: #c9d1d9; border: 1px solid #30363d; }
    .err {
      margin-bottom: 12px; padding: 8px 10px; border-radius: 8px;
      background: rgba(248,81,73,0.14); border: 1px solid rgba(248,81,73,0.4); color: #ff7b72; font-size: 13px;
    }
  </style>
</head>
<body>
  <form class="card" method="POST" action="/oauth/authorize">
    <h1>Connect AI to MCP Server</h1>
    <p>An external AI application (Gemini / Claude) is requesting permission to access the MCP endpoint at <strong>${hostLabel}</strong>.</p>
    ${errHtml}
    <div class="meta">
      <div><span>Application:</span> ${escapeHtml(clientName || clientId)}</div>
      <div><span>Client ID:</span> ${escapeHtml(clientId)}</div>
      <div><span>Scope:</span> ${escapeHtml(scope || "mcp:read")}</div>
      <div><span>Redirect:</span> ${escapeHtml(redirectUri)}</div>
    </div>
    <input type="hidden" name="client_id" value="${escapeHtml(clientId)}">
    <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}">
    <input type="hidden" name="state" value="${escapeHtml(state || "")}">
    <input type="hidden" name="scope" value="${escapeHtml(scope || "mcp:read")}">
    <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge || "")}">
    <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod || "")}">
    <div class="actions">
      <button type="submit" name="decision" value="deny" class="btn-deny">Deny</button>
      <button type="submit" name="decision" value="allow" class="btn-allow">Allow Connection</button>
    </div>
  </form>
</body>
</html>`;
  }
}

export const mcpOAuth = new McpOAuthProvider();

export function attachMcpOAuthRoutes(app, getBridgeConfig) {
  const sendProtectedResourceMeta = (req, res) => {
    const origin = getExternalOrigin(req);
    const wsId = String(req.params?.workspaceId || "").trim();
    res.json({
      resource: wsId ? `${origin}/mcp/${wsId}` : `${origin}/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      scopes_supported: ["mcp:read", "mcp:write"],
    });
  };

  app.get("/.well-known/oauth-protected-resource", sendProtectedResourceMeta);
  app.get("/.well-known/oauth-protected-resource/mcp", sendProtectedResourceMeta);
  app.get("/.well-known/oauth-protected-resource/mcp/:workspaceId", sendProtectedResourceMeta);

  const sendAuthServerMeta = (req, res) => {
    const origin = getExternalOrigin(req);
    res.json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token", "client_credentials"],
      token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic", "none"],
      code_challenge_methods_supported: ["S256", "plain"],
      scopes_supported: ["mcp:read", "mcp:write"],
    });
  };

  app.get("/.well-known/oauth-authorization-server", sendAuthServerMeta);
  app.get("/.well-known/openid-configuration", sendAuthServerMeta);

  // RFC 7591 Dynamic Client Registration (used by Gemini / Claude / MCP Inspector)
  app.post("/oauth/register", (req, res) => {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
    const clientName = String(body.client_name || "MCP OAuth Client").slice(0, 120);
    const clientId = `mcp_dyn_${randomBytes(12).toString("hex")}`;
    const clientSecret = `mcp_sec_${randomBytes(20).toString("hex")}`;

    mcpOAuth.dynamicClients.set(clientId, {
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uris: redirectUris,
      client_name: clientName,
    });
    mcpOAuth.persist().catch(() => {});

    res.status(201).json({
      client_id: clientId,
      client_secret: clientSecret,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_secret_expires_at: 0,
      redirect_uris: redirectUris,
      client_name: clientName,
      token_endpoint_auth_method: body.token_endpoint_auth_method || "client_secret_post",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    });
  });

  app.get("/oauth/authorize", async (req, res) => {
    const bridge = await getBridgeConfig();
    const clientId = String(req.query.client_id || "").trim();
    const redirectUri = String(req.query.redirect_uri || "").trim();
    const state = String(req.query.state || "");
    const scope = String(req.query.scope || "mcp:read");
    const codeChallenge = String(req.query.code_challenge || "");
    const codeChallengeMethod = String(req.query.code_challenge_method || "");

    if (!redirectUri) {
      return res.status(400).send("The redirect_uri parameter is required.");
    }

    const client = mcpOAuth.validateClient(clientId, bridge);
    if (!client) {
      // Also allow first-time Gemini/Claude connectors if client_id was supplied before registration
      if (!clientId) {
        return res.status(400).send("Invalid or unregistered Client ID.");
      }
    }

    res.type("html").send(
      mcpOAuth.renderConsentPage({
        clientId: clientId || bridge.oauthClientId,
        clientName: client?.client_name || "AI Connector (Gemini / Claude)",
        redirectUri,
        state,
        scope,
        codeChallenge,
        codeChallengeMethod,
        origin: getExternalOrigin(req),
      })
    );
  });

  app.post("/oauth/authorize", async (req, res) => {
    const bridge = await getBridgeConfig();
    const clientId = String(req.body?.client_id || "").trim();
    const redirectUri = String(req.body?.redirect_uri || "").trim();
    const state = String(req.body?.state || "");
    const scope = String(req.body?.scope || "mcp:read");
    const codeChallenge = String(req.body?.code_challenge || "");
    const codeChallengeMethod = String(req.body?.code_challenge_method || "");
    const decision = String(req.body?.decision || "allow");

    if (!redirectUri) {
      return res.status(400).send("The redirect_uri parameter is required.");
    }

    let targetUrl;
    try {
      targetUrl = new URL(redirectUri);
    } catch {
      return res.status(400).send("Invalid redirect_uri.");
    }

    if (decision !== "allow") {
      targetUrl.searchParams.set("error", "access_denied");
      if (state) targetUrl.searchParams.set("state", state);
      return res.redirect(targetUrl.toString());
    }

    const code = `mcp_code_${randomBytes(20).toString("hex")}`;
    mcpOAuth.authCodes.set(code, {
      clientId: clientId || bridge.oauthClientId,
      redirectUri,
      codeChallenge,
      codeChallengeMethod,
      scope,
      expiresAt: Date.now() + CODE_TTL_MS,
    });

    targetUrl.searchParams.set("code", code);
    if (state) targetUrl.searchParams.set("state", state);
    return res.redirect(targetUrl.toString());
  });

  app.post("/oauth/token", async (req, res) => {
    await mcpOAuth.ensureLoaded();
    const bridge = await getBridgeConfig();
    const body = req.body && typeof req.body === "object" ? req.body : {};

    let clientId = String(body.client_id || "").trim();
    let clientSecret = String(body.client_secret || "").trim();

    const authHeader = String(req.headers.authorization || "");
    if (authHeader.startsWith("Basic ")) {
      try {
        const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
        const colon = decoded.indexOf(":");
        if (colon !== -1) {
          if (!clientId) clientId = decodeURIComponent(decoded.slice(0, colon));
          if (!clientSecret) clientSecret = decodeURIComponent(decoded.slice(colon + 1));
        }
      } catch {}
    }

    const grantType = String(body.grant_type || "authorization_code");

    if (grantType === "authorization_code") {
      const code = String(body.code || "").trim();
      const redirectUri = String(body.redirect_uri || "").trim();
      const codeVerifier = String(body.code_verifier || "").trim();
      const rec = mcpOAuth.authCodes.get(code);
      if (!rec || rec.expiresAt <= Date.now()) {
        return res.status(400).json({ error: "invalid_grant", error_description: "Invalid or expired authorization code." });
      }
      mcpOAuth.authCodes.delete(code);

      if (rec.redirectUri && redirectUri && rec.redirectUri !== redirectUri) {
        return res.status(400).json({ error: "invalid_grant", error_description: "redirect_uri mismatch." });
      }
      if (!mcpOAuth.verifyPkce(codeVerifier, rec.codeChallenge, rec.codeChallengeMethod)) {
        return res.status(400).json({ error: "invalid_grant", error_description: "Invalid PKCE code_verifier." });
      }

      const client = mcpOAuth.validateClient(clientId || rec.clientId, bridge);
      if (client && client.client_secret && clientSecret && !safeEqual(clientSecret, client.client_secret)) {
        return res.status(401).json({ error: "invalid_client", error_description: "Incorrect client secret." });
      }

      console.log(`[MCP OAuth] Access token issued for client "${clientId || rec.clientId}"`);
      return res.json(mcpOAuth.issueTokens(clientId || rec.clientId, rec.scope));
    }

    if (grantType === "refresh_token") {
      const rt = String(body.refresh_token || "").trim();
      const rec = mcpOAuth.refreshTokens.get(rt);
      if (!rec || rec.expiresAt <= Date.now()) {
        return res.status(400).json({ error: "invalid_grant", error_description: "Invalid refresh token." });
      }
      mcpOAuth.refreshTokens.delete(rt);
      return res.json(mcpOAuth.issueTokens(rec.clientId, rec.scope));
    }

    if (grantType === "client_credentials") {
      const client = mcpOAuth.validateClient(clientId, bridge);
      if (!client || !client.client_secret || !safeEqual(clientSecret, client.client_secret)) {
        return res.status(401).json({ error: "invalid_client", error_description: "Incorrect Client ID or Client Secret." });
      }
      return res.json(mcpOAuth.issueTokens(client.client_id, String(body.scope || "mcp:read")));
    }

    return res.status(400).json({ error: "unsupported_grant_type" });
  });
}
