import { z } from "zod";

const MAX_TEXT = 32000;
const MAX_PATH = 4096;

const ChatSend = z.object({
  type: z.literal("chat.send"),
  text: z.string().min(1).max(MAX_TEXT),
  files: z.array(z.string().min(1).max(MAX_PATH)).max(15).optional(),
  contextTags: z.array(z.enum(["terminal", "diff"])).max(4).optional(),
});

const ModeSet = z.object({
  type: z.literal("mode.set"),
  mode: z.enum(["plan", "write", "full"]),
});

const ModelSet = z.object({
  type: z.literal("model.set"),
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(128),
});

const ModelTest = z.object({
  type: z.literal("model.test"),
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(128).optional(),
});

const ConfigProviderSave = z.object({
  type: z.literal("config.providerSave"),
  originalId: z.string().min(1).max(64).optional(),
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(128),
  providerType: z.enum(["openai-compatible", "anthropic", "axai"]),
  baseUrl: z.string().url().max(1024),
  apiKey: z.string().max(512).optional(),
  clearApiKey: z.boolean().optional(),
  textProtocol: z.boolean().optional(),
  fallbackModel: z.string().max(128).optional(),
  maxPrompt: z.number().int().positive().max(200000).optional(),
  maxTokens: z.number().int().positive().max(200000).optional(),
  models: z.array(z.string().min(1).max(128)).min(1).max(100),
});

const ConfigProviderDelete = z.object({
  type: z.literal("config.providerDelete"),
  id: z.string().min(1).max(64),
});

const ConfigModelAdd = z.object({
  type: z.literal("config.modelAdd"),
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(128),
});

const ConfigModelUpdate = z.object({
  type: z.literal("config.modelUpdate"),
  provider: z.string().min(1).max(64),
  oldModel: z.string().min(1).max(128),
  newModel: z.string().min(1).max(128),
});

const ConfigModelDelete = z.object({
  type: z.literal("config.modelDelete"),
  provider: z.string().min(1).max(64),
  model: z.string().min(1).max(128),
});

const ProjectSet = z.object({
  type: z.literal("project.set"),
  path: z.string().min(1).max(MAX_PATH),
});

const ProjectTree = z.object({
  type: z.literal("project.tree"),
  path: z.string().max(MAX_PATH).optional().default(""),
});

const FileRead = z.object({
  type: z.literal("file.read"),
  path: z.string().min(1).max(MAX_PATH),
});

const FileWrite = z.object({
  type: z.literal("file.write"),
  path: z.string().min(1).max(MAX_PATH),
  content: z.string().max(2_100_000),
});

const FileCreate = z.object({
  type: z.literal("file.create"),
  path: z.string().min(1).max(MAX_PATH),
  kind: z.enum(["file", "dir"]),
});

const FileDelete = z.object({
  type: z.literal("file.delete"),
  path: z.string().min(1).max(MAX_PATH),
});

const FileDiff = z.object({
  type: z.literal("file.diff"),
  path: z.string().min(1).max(MAX_PATH),
});

const FileRevert = z.object({
  type: z.literal("file.revert"),
  path: z.string().min(1).max(MAX_PATH),
});

const ThreadCreate = z.object({
  type: z.literal("thread.create"),
  title: z.string().max(80).optional(),
});

const ThreadSwitch = z.object({
  type: z.literal("thread.switch"),
  threadId: z.string().min(1).max(64),
});

const ThreadRename = z.object({
  type: z.literal("thread.rename"),
  threadId: z.string().min(1).max(64),
  title: z.string().min(1).max(80),
});

const ThreadDelete = z.object({
  type: z.literal("thread.delete"),
  threadId: z.string().min(1).max(64),
});

const McpSaveServer = z.object({
  type: z.literal("mcp.saveServer"),
  id: z.string().min(1).max(64),
  config: z.object({
    url: z.string().max(1024).optional(),
    httpUrl: z.string().max(1024).optional(),
    command: z.string().max(512).optional(),
    args: z.array(z.string().max(512)).max(64).optional(),
    env: z.record(z.string(), z.string().max(2048)).optional(),
    headers: z.record(z.string(), z.string().max(2048)).optional(),
    enabled: z.boolean().optional(),
  }),
});

const McpToggleServer = z.object({
  type: z.literal("mcp.toggleServer"),
  id: z.string().min(1).max(64),
  enabled: z.boolean(),
});

const McpDeleteServer = z.object({
  type: z.literal("mcp.deleteServer"),
  id: z.string().min(1).max(64),
});

const McpImportJson = z.object({
  type: z.literal("mcp.importJson"),
  json: z.string().min(2).max(128000),
});

const McpUpdateBridge = z.object({
  type: z.literal("mcp.updateBridge"),
  patch: z.object({
    enabled: z.boolean().optional(),
    allowWrite: z.boolean().optional(),
    allowShell: z.boolean().optional(),
    rateLimitPerMinute: z.number().int().min(0).max(10000).optional(),
    authMode: z.enum(["oauth", "none", "token"]).optional(),
    token: z.string().max(256).optional(),
    regenerateOAuth: z.boolean().optional(),
    regenerateToken: z.boolean().optional(),
  }),
});

const McpTunnelStart = z.object({
  type: z.literal("mcp.tunnelStart"),
  mode: z.enum(["quick", "token"]).optional(),
  token: z.string().max(1024).optional(),
  customHostname: z.string().max(256).optional(),
});

const McpTunnelSetHostname = z.object({
  type: z.literal("mcp.tunnelSetHostname"),
  hostname: z.string().max(256),
});

const FileRename = z.object({
  type: z.literal("file.rename"),
  oldPath: z.string().min(1).max(MAX_PATH),
  newPath: z.string().min(1).max(MAX_PATH),
});

const FileSearch = z.object({
  type: z.literal("file.search"),
  query: z.string().min(1).max(512),
  glob: z.string().max(256).optional(),
  caseSensitive: z.boolean().optional(),
  isRegex: z.boolean().optional(),
});

const TerminalExec = z.object({
  type: z.literal("terminal.exec"),
  command: z.string().min(1).max(8192),
  shell: z.enum(["powershell", "cmd", "bash", "sh"]).optional(),
});

const Approval = z.object({
  type: z.enum(["terminal.approve", "terminal.deny"]),
  toolCallId: z.string().min(1).max(128),
});

const SettingsSetConfirm = z.object({
  type: z.literal("settings.setConfirmCommands"),
  value: z.boolean(),
});

const SettingsSetMemory = z.object({
  type: z.literal("settings.setMemory"),
  value: z.boolean(),
});

const SettingsSetWebSearch = z.object({
  type: z.literal("settings.setWebSearch"),
  value: z.boolean(),
});

const SettingsSetAutoContinue = z.object({
  type: z.literal("settings.setAutoContinue"),
  value: z.boolean(),
});

const SettingsSetThinking = z.object({
  type: z.literal("settings.setThinking"),
  value: z.enum(["auto", "on", "off"]),
});

const SettingsUpdate = z.object({
  type: z.literal("settings.update"),
  patch: z.object({
    confirmCommands: z.boolean().optional(),
    memoryEnabled: z.boolean().optional(),
    webSearchEnabled: z.boolean().optional(),
    autoContinue: z.boolean().optional(),
    autoStitch: z.boolean().optional(),
    skillsEnabled: z.boolean().optional(),
    autoWatchFiles: z.boolean().optional(),
    thinkingMode: z.enum(["auto", "on", "off"]).optional(),
    replyLanguage: z.enum(["auto", "id", "en"]).optional(),
    maxIterations: z.number().int().min(1).max(200).optional(),
    maxLoopRounds: z.number().int().min(1).max(50).optional(),
    maxContextChars: z.number().int().min(0).max(500000).optional(),
    maxReadFileKB: z.number().int().min(32).max(51200).optional(),
    maxCommandLength: z.number().int().min(256).max(65536).optional(),
    shellTimeoutSec: z.number().int().min(5).max(3600).optional(),
    maxToolOutputChars: z.number().int().min(2000).max(200000).optional(),
  }),
});

const SkillsInstall = z.object({
  type: z.literal("skills.install"),
  source: z.string().min(1).max(1024),
});

const SkillsCreate = z.object({
  type: z.literal("skills.create"),
  name: z.string().min(1).max(80),
  description: z.string().max(400).optional().default(""),
  instructions: z.string().min(1).max(32000),
});

const SkillsToggle = z.object({
  type: z.literal("skills.toggle"),
  id: z.string().min(1).max(128),
  enabled: z.boolean(),
});

const SkillsDelete = z.object({
  type: z.literal("skills.delete"),
  id: z.string().min(1).max(128),
});

const SkillsRead = z.object({
  type: z.literal("skills.read"),
  id: z.string().min(1).max(128),
});

const SessionClear = z.object({
  type: z.literal("session.clear"),
});

const MemoryNoteAdd = z.object({
  type: z.literal("memory.noteAdd"),
  text: z.string().min(1).max(500),
});

const MemoryNoteUpdate = z.object({
  type: z.literal("memory.noteUpdate"),
  id: z.string().min(1).max(64),
  text: z.string().min(1).max(500),
});

const MemoryNoteDelete = z.object({
  type: z.literal("memory.noteDelete"),
  id: z.string().min(1).max(64),
});

const Simple = z.object({
  type: z.enum([
    "chat.cancel",
    "chat.resume",
    "memory.dismiss",
    "memory.notesClear",
    "skills.list",
    "session.compact",
    "model.testCancel",
    "config.listProviders",
    "config.listEditable",
    "file.listAll",
    "thread.list",
    "mcp.list",
    "mcp.refresh",
    "mcp.discoverLocal",
    "mcp.tunnelStatus",
    "mcp.tunnelStop",
    "mcp.tunnelInstall",
    "terminal.kill",
    "ping",
  ]),
});

const AnyMessage = z.discriminatedUnion("type", [
  ChatSend,
  ModeSet,
  ModelSet,
  ModelTest,
  ConfigProviderSave,
  ConfigProviderDelete,
  ConfigModelAdd,
  ConfigModelUpdate,
  ConfigModelDelete,
  ProjectSet,
  ProjectTree,
  FileRead,
  FileWrite,
  FileCreate,
  FileDelete,
  FileDiff,
  FileRevert,
  ThreadCreate,
  ThreadSwitch,
  ThreadRename,
  ThreadDelete,
  McpSaveServer,
  McpToggleServer,
  McpDeleteServer,
  McpImportJson,
  McpUpdateBridge,
  McpTunnelStart,
  McpTunnelSetHostname,
  FileRename,
  FileSearch,
  TerminalExec,
  Approval,
  SettingsSetConfirm,
  SettingsSetMemory,
  SettingsSetWebSearch,
  SettingsSetAutoContinue,
  SettingsSetThinking,
  SettingsUpdate,
  SkillsInstall,
  SkillsCreate,
  SkillsToggle,
  SkillsDelete,
  SkillsRead,
  SessionClear,
  MemoryNoteAdd,
  MemoryNoteUpdate,
  MemoryNoteDelete,
  Simple,
]);

export function parseMessage(raw) {
  let obj;
  try {
    obj = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Pesan bukan JSON valid." };
  }
  const res = AnyMessage.safeParse(obj);
  if (!res.success) {
    const first = res.error.issues[0];
    const where = first?.path?.join(".") || "message";
    return {
      ok: false,
      error: `Field "${where}": ${first?.message || "invalid"}`,
    };
  }
  return { ok: true, data: res.data };
}