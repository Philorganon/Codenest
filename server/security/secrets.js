const SAFE_TEMPLATE_BASENAMES = new Set([
  ".env.example",
  ".env.sample",
  ".env.template",
  "config.example.json",
  "config.sample.json",
  "config.template.json",
]);

const SENSITIVE_DIRS = new Set([
  ".ssh",
  ".aws",
  ".gnupg",
  ".kube",
  "secrets",
  "sessions",
  "auth_info",
]);

const SENSITIVE_BASENAMES = new Set([
  ".env",
  "config.json",
  "mcp-config.json",
  "mcp-oauth.json",
  "mcp-tunnel.json",
  "mcp-workspaces.json",
  "mcp-workspaces.json.bak",
  "ui-state.json",
  "secrets.json",
  "secret.json",
  "secrets.yaml",
  "secrets.yml",
  "credentials",
  ".npmrc",
  ".netrc",
  ".pypirc",
  ".htpasswd",
  "id_rsa",
  "id_ed25519",
  "id_ecdsa",
  "id_dsa",
]);

const SENSITIVE_EXTENSIONS = new Set([
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".ppk",
  ".jks",
  ".keystore",
  ".kdbx",
]);

export function isSensitiveDir(dirName) {
  return SENSITIVE_DIRS.has(String(dirName || "").toLowerCase());
}

export function isSensitiveBasename(name) {
  const lower = String(name || "").toLowerCase();
  if (!lower) return false;
  if (SAFE_TEMPLATE_BASENAMES.has(lower)) return false;
  if (lower === ".env" || lower.startsWith(".env.")) return true;
  if (SENSITIVE_BASENAMES.has(lower)) return true;
  if (/^credentials.*\.json$/i.test(lower)) return true;
  if (/service[-_]?account.*\.json$/i.test(lower)) return true;
  const dot = lower.lastIndexOf(".");
  if (dot > 0 && SENSITIVE_EXTENSIONS.has(lower.slice(dot))) return true;
  return false;
}

export function isSensitiveRelativePath(relPath) {
  const parts = String(relPath || "")
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean);
  for (let i = 0; i < parts.length; i += 1) {
    const seg = parts[i];
    if (isSensitiveDir(seg)) return true;
    if (i === parts.length - 1 && isSensitiveBasename(seg)) return true;
  }
  return false;
}

const SENSITIVE_ENV_KEY_RE =
  /(^|_)(API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_?KEY|ACCESS_?KEY|CLIENT_?SECRET)$/i;

const EXPLICIT_SENSITIVE_ENV_KEYS = new Set([
  "AUTH_PASSWORD",
  "CLOUDFLARE_TUNNEL_TOKEN",
]);

export function sanitizeChildEnv(baseEnv = process.env) {
  const clean = {};
  if (!baseEnv || typeof baseEnv !== "object") return clean;
  for (const [key, value] of Object.entries(baseEnv)) {
    if (EXPLICIT_SENSITIVE_ENV_KEYS.has(key) || SENSITIVE_ENV_KEY_RE.test(key)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

const SECRET_REDACT_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bgsk_[A-Za-z0-9_-]{16,}/g,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bxox[baprs]-[A-Za-z0-9-]{16,}/g,
  /\bmcp_(?:sec|tok|at|rt)_[A-Za-z0-9_-]{12,}/g,
  /\bmcp\.[A-Za-z0-9_-]+\.[a-f0-9]{24,}/g,
  /\bvrl_[A-Za-z0-9_-]{16,}/g,
];

export function redactSecrets(text) {
  if (typeof text !== "string" || text.length === 0) return text;
  let out = text;
  for (const re of SECRET_REDACT_PATTERNS) {
    out = out.replace(re, "[REDACTED]");
  }
  out = out.replace(
    /("(?:apiKey|oauthClientSecret|client_secret)"\s*:\s*")[^"]{6,}(")/gi,
    "$1[REDACTED]$2"
  );
  out = out.replace(/("token"\s*:\s*")[^"]{12,}(")/gi, "$1[REDACTED]$2");
  out = out.replace(/(AUTH_PASSWORD\s*=\s*)\S+/gi, "$1[REDACTED]");
  return out;
}
