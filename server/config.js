import { readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const CONFIG_PATH = join(ROOT, "config.json");

const ProviderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["openai-compatible", "anthropic", "axai"]),
  baseUrl: z.string().url(),
  apiKey: z.string(),
  models: z.array(z.string().min(1)).min(1),
  textProtocol: z.boolean().optional(),
  fallbackModel: z.string().min(1).optional(),
  maxPrompt: z.number().int().positive().optional(),
  maxTokens: z.number().int().positive().optional(),
});

const ConfigSchema = z.object({
  providers: z.array(ProviderSchema).min(1),
  default: z.object({
    provider: z.string().min(1),
    model: z.string().min(1),
  }),
  shell: z.object({
    allowed: z.array(z.enum(["powershell", "cmd", "bash", "sh"])).min(1),
    default: z.enum(["powershell", "cmd", "bash", "sh"]),
    timeoutMs: z.number().int().positive().max(600000),
    maxOutputBytes: z.number().int().positive().max(50 * 1024 * 1024),
  }),
  agent: z.object({
    maxIterations: z.number().int().positive().max(200).default(40),
    confirmCommands: z.boolean(),
    enableMemory: z.boolean().optional().default(true),
    enableWebSearch: z.boolean().optional().default(true),
    autoContinue: z.boolean().optional().default(true),
    maxContextChars: z.number().int().min(16000).max(500000).optional().default(96000),
    replyLanguage: z.enum(["auto", "id", "en"]),
  }),
  web: z
    .object({
      provider: z.enum(["auto", "duckduckgo", "tavily", "brave", "serper", "searxng"]).optional().default("auto"),
      apiKey: z.string().optional(),
      searxngUrl: z.string().url().optional(),
    })
    .optional(),
  server: z.object({
    port: z.number().int().min(1).max(65535),
  }),
  mcpServers: z.record(z.string(), z.any()).optional(),
  mcpBridge: z
    .object({
      enabled: z.boolean().optional(),
      allowWrite: z.boolean().optional(),
      token: z.string().optional(),
    })
    .optional(),
});

let cached = null;

function buildActiveConfig(parsed) {
  const result = ConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`config.json tidak valid:\n${issues}`);
  }

  const cfg = result.data;

  cfg.providers = cfg.providers.filter(
    (p) => typeof p.apiKey === "string" && p.apiKey.trim().length > 0
  );

  if (cfg.providers.length === 0) {
    throw new Error(
      "Tidak ada provider dengan apiKey terisi. Isi minimal satu di config.json."
    );
  }

  const defProvider = cfg.providers.find((p) => p.id === cfg.default.provider);
  if (!defProvider) {
    cfg.default.provider = cfg.providers[0].id;
    cfg.default.model = cfg.providers[0].models[0];
  } else if (!defProvider.models.includes(cfg.default.model)) {
    cfg.default.model = defProvider.models[0];
  }

  // Auto-adapt shell list to current OS so the same config.json works on Windows and Linux/Pterodactyl
  const isWin = process.platform === "win32";
  const osShells = isWin ? ["powershell", "cmd"] : ["bash", "sh"];
  const filteredShells = cfg.shell.allowed.filter((s) => osShells.includes(s));
  cfg.shell.allowed = filteredShells.length > 0 ? filteredShells : [...osShells];

  if (!cfg.shell.allowed.includes(cfg.shell.default)) {
    cfg.shell.default = cfg.shell.allowed[0];
  }

  return cfg;
}

async function readRawConfig() {
  let raw;
  try {
    raw = await readFile(CONFIG_PATH, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error(
        `config.json tidak ditemukan di ${CONFIG_PATH}. ` +
          `Salin dari config.example.json, lalu isi apiKey.`
      );
    }
    throw err;
  }

  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`config.json bukan JSON valid: ${err.message}`);
  }
}

export async function loadConfig() {
  if (cached) return cached;
  const parsed = await readRawConfig();
  cached = buildActiveConfig(parsed);
  return cached;
}

export async function reloadConfig() {
  const parsed = await readRawConfig();
  cached = buildActiveConfig(parsed);
  return cached;
}

export function getConfig() {
  if (!cached) {
    throw new Error("Config belum dimuat. Panggil loadConfig() lebih dulu.");
  }
  return cached;
}

export function getProvider(id) {
  return getConfig().providers.find((p) => p.id === id) || null;
}

export function getPublicProviders() {
  return getConfig().providers.map((p) => ({
    id: p.id,
    name: p.name,
    type: p.type,
    models: p.models,
  }));
}

function maskApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 8) return "*".repeat(s.length);
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

export async function getEditableProviders() {
  const raw = await readRawConfig();
  const list = Array.isArray(raw.providers) ? raw.providers : [];
  return list.map((p) => ({
    id: String(p.id || ""),
    name: String(p.name || p.id || ""),
    type: String(p.type || "openai-compatible"),
    baseUrl: String(p.baseUrl || ""),
    hasApiKey: Boolean(typeof p.apiKey === "string" && p.apiKey.trim().length > 0),
    apiKeyMask: maskApiKey(p.apiKey),
    textProtocol: Boolean(p.textProtocol),
    fallbackModel: p.fallbackModel || "",
    maxPrompt: p.maxPrompt || null,
    maxTokens: p.maxTokens || null,
    models: Array.isArray(p.models) ? p.models.map(String) : [],
  }));
}

async function writeAndReloadRaw(raw) {
  const nextActive = buildActiveConfig(structuredClone(raw));
  await writeFile(CONFIG_PATH, JSON.stringify(raw, null, 2) + "\n", "utf8");
  cached = nextActive;
  return nextActive;
}

function normalizeModelsList(models) {
  const out = [];
  const seen = new Set();
  for (const m of models || []) {
    const clean = String(m || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export async function saveProviderConfig(input) {
  const raw = await readRawConfig();
  if (!Array.isArray(raw.providers)) raw.providers = [];

  const cleanId = String(input.id || "").trim();
  const originalId = input.originalId ? String(input.originalId).trim() : null;
  const cleanName = String(input.name || "").trim();
  const cleanBaseUrl = String(input.baseUrl || "").trim();
  const cleanModels = normalizeModelsList(input.models);

  if (!cleanId) throw new Error("ID provider tidak boleh kosong.");
  if (!cleanName) throw new Error("Nama provider tidak boleh kosong.");
  if (!cleanBaseUrl) throw new Error("Base URL tidak boleh kosong.");
  if (cleanModels.length === 0) throw new Error("Minimal harus ada 1 model.");

  const lookupId = originalId || cleanId;
  const existingIdx = raw.providers.findIndex((p) => p.id === lookupId);

  if (existingIdx !== -1 && originalId && originalId !== cleanId) {
    if (raw.providers.some((p, i) => i !== existingIdx && p.id === cleanId)) {
      throw new Error(`ID provider "${cleanId}" sudah digunakan.`);
    }
  } else if (existingIdx === -1 && raw.providers.some((p) => p.id === cleanId)) {
    throw new Error(`ID provider "${cleanId}" sudah ada.`);
  }

  const prev = existingIdx !== -1 ? raw.providers[existingIdx] : null;
  let nextApiKey = prev?.apiKey || "";
  if (input.clearApiKey) {
    nextApiKey = "";
  } else if (typeof input.apiKey === "string" && input.apiKey.trim().length > 0) {
    nextApiKey = input.apiKey.trim();
  }

  const nextProvider = {
    ...(prev || {}),
    id: cleanId,
    name: cleanName,
    type: input.providerType,
    baseUrl: cleanBaseUrl,
    apiKey: nextApiKey,
    models: cleanModels,
  };

  if (typeof input.textProtocol === "boolean") {
    if (input.textProtocol) nextProvider.textProtocol = true;
    else delete nextProvider.textProtocol;
  }
  if (typeof input.fallbackModel === "string") {
    const fb = input.fallbackModel.trim();
    if (fb) nextProvider.fallbackModel = fb;
    else delete nextProvider.fallbackModel;
  }
  if (typeof input.maxPrompt === "number" && input.maxPrompt > 0) {
    nextProvider.maxPrompt = Math.floor(input.maxPrompt);
  }
  if (typeof input.maxTokens === "number" && input.maxTokens > 0) {
    nextProvider.maxTokens = Math.floor(input.maxTokens);
  }

  if (existingIdx !== -1) {
    raw.providers[existingIdx] = nextProvider;
  } else {
    raw.providers.push(nextProvider);
  }

  if (raw.default) {
    if (originalId && raw.default.provider === originalId) {
      raw.default.provider = cleanId;
    }
    if (raw.default.provider === cleanId && !cleanModels.includes(raw.default.model)) {
      raw.default.model = cleanModels[0];
    }
  }

  await writeAndReloadRaw(raw);
  return {
    providers: getPublicProviders(),
    editable: await getEditableProviders(),
  };
}

export async function deleteProviderConfig(providerId) {
  const raw = await readRawConfig();
  if (!Array.isArray(raw.providers)) raw.providers = [];
  const idx = raw.providers.findIndex((p) => p.id === providerId);
  if (idx === -1) {
    throw new Error(`Provider "${providerId}" tidak ditemukan.`);
  }
  if (raw.providers.length <= 1) {
    throw new Error("Minimal harus ada 1 provider tersisa.");
  }

  raw.providers.splice(idx, 1);

  if (raw.default?.provider === providerId) {
    const fallback =
      raw.providers.find((p) => typeof p.apiKey === "string" && p.apiKey.trim().length > 0) ||
      raw.providers[0];
    if (fallback) {
      raw.default.provider = fallback.id;
      raw.default.model = fallback.models?.[0] || "";
    }
  }

  await writeAndReloadRaw(raw);
  return {
    providers: getPublicProviders(),
    editable: await getEditableProviders(),
  };
}

export async function addModelToProvider(providerId, modelName) {
  const raw = await readRawConfig();
  const prov = (raw.providers || []).find((p) => p.id === providerId);
  if (!prov) throw new Error(`Provider "${providerId}" tidak ditemukan.`);
  const clean = String(modelName || "").trim();
  if (!clean) throw new Error("Nama model tidak boleh kosong.");
  if (!Array.isArray(prov.models)) prov.models = [];
  if (prov.models.includes(clean)) {
    throw new Error(`Model "${clean}" sudah ada di ${prov.name}.`);
  }
  prov.models.push(clean);
  await writeAndReloadRaw(raw);
  return {
    providers: getPublicProviders(),
    editable: await getEditableProviders(),
  };
}

export async function updateModelInProvider(providerId, oldModel, newModel) {
  const raw = await readRawConfig();
  const prov = (raw.providers || []).find((p) => p.id === providerId);
  if (!prov) throw new Error(`Provider "${providerId}" tidak ditemukan.`);
  const cleanNew = String(newModel || "").trim();
  if (!cleanNew) throw new Error("Nama model baru tidak boleh kosong.");
  const idx = (prov.models || []).indexOf(oldModel);
  if (idx === -1) throw new Error(`Model "${oldModel}" tidak ditemukan.`);
  if (oldModel !== cleanNew && prov.models.includes(cleanNew)) {
    throw new Error(`Model "${cleanNew}" sudah ada.`);
  }
  prov.models[idx] = cleanNew;
  if (raw.default?.provider === providerId && raw.default?.model === oldModel) {
    raw.default.model = cleanNew;
  }
  await writeAndReloadRaw(raw);
  return {
    providers: getPublicProviders(),
    editable: await getEditableProviders(),
  };
}

export async function deleteModelFromProvider(providerId, modelName) {
  const raw = await readRawConfig();
  const prov = (raw.providers || []).find((p) => p.id === providerId);
  if (!prov) throw new Error(`Provider "${providerId}" tidak ditemukan.`);
  if (!Array.isArray(prov.models) || prov.models.length <= 1) {
    throw new Error("Minimal harus ada 1 model pada provider ini.");
  }
  const idx = prov.models.indexOf(modelName);
  if (idx === -1) throw new Error(`Model "${modelName}" tidak ditemukan.`);
  prov.models.splice(idx, 1);
  if (raw.default?.provider === providerId && raw.default?.model === modelName) {
    raw.default.model = prov.models[0];
  }
  await writeAndReloadRaw(raw);
  return {
    providers: getPublicProviders(),
    editable: await getEditableProviders(),
  };
}
