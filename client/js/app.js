import { createModeSwitch } from "./modes.js";
import { createFileTree } from "./tree.js";
import { createTerminal } from "./terminal.js";
import { createChatPanel } from "./chat.js";
import { installShortcuts } from "./shortcuts.js";
import { createCodeEditor } from "./editor.js";
import { detectLanguageFromPath } from "./highlight.js";

const els = {
  workspace: document.getElementById("workspace"),
  modeSwitch: document.getElementById("mode-switch"),
  providerSelect: document.getElementById("provider-select"),
  modelSelect: document.getElementById("model-select"),
  thinkingSelect: document.getElementById("thinking-select"),
  btnThinkingPill: document.getElementById("btn-thinking-pill"),
  btnLoopPill: document.getElementById("btn-loop-pill"),
  btnWebPill: document.getElementById("btn-web-pill"),
  btnAttachFiles: document.getElementById("btn-attach-files"),
  composerAttachments: document.getElementById("composer-attachments"),
  modalAttachFiles: document.getElementById("modal-attach-files"),
  attachFilesSearch: document.getElementById("attach-files-search"),
  attachFilesList: document.getElementById("attach-files-list"),
  attachCountLabel: document.getElementById("attach-count-label"),
  btnAttachActiveFile: document.getElementById("btn-attach-modal-active"),
  btnAttachClearSel: document.getElementById("btn-attach-clear-sel"),
  btnAttachApply: document.getElementById("btn-attach-apply"),
  btnAttachSendNow: document.getElementById("btn-attach-send-now"),
  mentionSuggest: document.getElementById("mention-suggest"),
  threadSelect: document.getElementById("thread-select"),
  btnThreadNew: document.getElementById("btn-thread-new"),
  btnThreadRename: document.getElementById("btn-thread-rename"),
  btnThreadDelete: document.getElementById("btn-thread-delete"),
  modalFileDiff: document.getElementById("modal-file-diff"),
  modalDiffTitle: document.getElementById("modal-diff-title"),
  modalDiffMeta: document.getElementById("modal-diff-meta"),
  diffViewerContent: document.getElementById("diff-viewer-content"),
  diffStatsLabel: document.getElementById("diff-stats-label"),
  btnDiffOpenEditor: document.getElementById("btn-diff-open-editor"),
  btnDiffRevert: document.getElementById("btn-diff-revert"),
  activityScraperHub: document.getElementById("activity-scraper-hub"),
  modalScraperHub: document.getElementById("modal-scraper-hub"),
  scraperHubUrl: document.getElementById("scraper-hub-url"),
  scraperHubFrame: document.getElementById("scraper-hub-frame"),
  btnScraperLoad: document.getElementById("btn-scraper-load"),
  btnScraperOpenTab: document.getElementById("btn-scraper-open-tab"),
  viewSwitch: document.getElementById("view-switch"),
  brandNameLabel: document.getElementById("brand-name-label"),
  btnToggleChatHistory: document.getElementById("btn-toggle-chat-history"),
  chatSidebarList: document.getElementById("chat-sidebar-list"),
  chatSidebarSearch: document.getElementById("chat-sidebar-search"),
  btnChatSidebarNew: document.getElementById("btn-chat-sidebar-new"),
  btnChatOpenScraper: document.getElementById("btn-chat-open-scraper"),
  btnChatSwitchIde: document.getElementById("btn-chat-switch-ide"),
  confirmToggle: document.getElementById("confirm-toggle"),
  memoryToggle: document.getElementById("memory-toggle"),
  webSearchToggle: document.getElementById("web-search-toggle"),
  autoContinueToggle: document.getElementById("auto-continue-toggle"),
  btnOpenAgentSettings: document.getElementById("btn-open-agent-settings"),
  modalAgentSettings: document.getElementById("modal-agent-settings"),
  setAutoContinue: document.getElementById("set-auto-continue"),
  setAutoStitch: document.getElementById("set-auto-stitch"),
  setMaxIterations: document.getElementById("set-max-iterations"),
  setMaxLoopRounds: document.getElementById("set-max-loop-rounds"),
  setThinkingMode: document.getElementById("set-thinking-mode"),
  setReplyLanguage: document.getElementById("set-reply-language"),
  setMaxContext: document.getElementById("set-max-context"),
  setMaxReadKb: document.getElementById("set-max-read-kb"),
  setMaxCmdLen: document.getElementById("set-max-cmd-len"),
  setShellTimeout: document.getElementById("set-shell-timeout"),
  setMaxToolOutput: document.getElementById("set-max-tool-output"),
  setConfirmCommands: document.getElementById("set-confirm-commands"),
  setWebSearch: document.getElementById("set-web-search"),
  setSkillsEnabled: document.getElementById("set-skills-enabled"),
  setMemoryEnabled: document.getElementById("set-memory-enabled"),
  setAutoWatch: document.getElementById("set-auto-watch"),
  btnCompactContext: document.getElementById("btn-compact-context"),
  contextPillLabel: document.getElementById("context-pill-label"),
  settingsWrap: document.getElementById("settings-wrap"),
  btnSettings: document.getElementById("btn-settings"),
  settingsPopover: document.getElementById("settings-popover"),
  activeModelLabel: document.getElementById("active-model-label"),
  projectPath: document.getElementById("project-path"),
  btnPickFolder: document.getElementById("btn-pick-folder"),
  btnRefreshTree: document.getElementById("btn-refresh-tree"),
  btnClearChat: document.getElementById("btn-clear-chat"),
  exportWrap: document.getElementById("export-wrap"),
  btnExportChat: document.getElementById("btn-export-chat"),
  exportMenu: document.getElementById("export-menu"),
  exportCopyLabel: document.getElementById("export-copy-label"),
  btnClearTerm: document.getElementById("btn-clear-term"),
  btnToggleTerm: document.getElementById("btn-toggle-term"),
  btnCloseTerm: document.getElementById("btn-close-term"),
  terminalDrawer: document.getElementById("terminal-drawer"),
  darkToggle: document.getElementById("dark-toggle"),
  connStatus: document.getElementById("conn-status"),
  fileTree: document.getElementById("file-tree"),
  treeSearch: document.getElementById("tree-search"),
  btnToggleTree: document.getElementById("btn-toggle-tree"),
  btnCloseTree: document.getElementById("btn-close-tree"),
  drawerBackdrop: document.getElementById("drawer-backdrop"),
  resizerTree: document.getElementById("resizer-tree"),
  chat: document.getElementById("chat"),
  terminal: document.getElementById("terminal"),
  composer: document.getElementById("composer"),
  composerInput: document.getElementById("composer-input"),
  composerHint: document.getElementById("composer-hint"),
  btnSend: document.getElementById("btn-send"),
  btnCancel: document.getElementById("btn-cancel"),
  resumeBanner: document.getElementById("resume-banner"),
  resumeTitle: document.getElementById("resume-title"),
  resumeGoal: document.getElementById("resume-goal"),
  btnResume: document.getElementById("btn-resume"),
  btnDismissResume: document.getElementById("btn-dismiss-resume"),
  modalFolder: document.getElementById("modal-folder"),
  folderInput: document.getElementById("folder-input"),
  folderError: document.getElementById("folder-error"),
  btnOpenModelTest: document.getElementById("btn-open-model-test"),
  btnOpenApiManager: document.getElementById("btn-open-api-manager"),
  modalApiManager: document.getElementById("modal-api-manager"),
  apiManagerCount: document.getElementById("api-manager-count"),
  apiManagerError: document.getElementById("api-manager-error"),
  btnNewProvider: document.getElementById("btn-new-provider"),
  apiProviderForm: document.getElementById("api-provider-form"),
  apiFormTitle: document.getElementById("api-form-title"),
  apiFormId: document.getElementById("api-form-id"),
  apiFormName: document.getElementById("api-form-name"),
  apiFormType: document.getElementById("api-form-type"),
  apiFormBaseUrl: document.getElementById("api-form-baseurl"),
  apiFormApiKey: document.getElementById("api-form-apikey"),
  apiClearKeyWrap: document.getElementById("api-clear-key-wrap"),
  apiFormClearKey: document.getElementById("api-form-clear-key"),
  apiFormModels: document.getElementById("api-form-models"),
  apiFormTextProtocol: document.getElementById("api-form-text-protocol"),
  btnCancelProvider: document.getElementById("btn-cancel-provider"),
  apiProviderList: document.getElementById("api-provider-list"),
  modalModelTest: document.getElementById("modal-model-test"),
  modelTestProvider: document.getElementById("model-test-provider"),
  modelTestSummary: document.getElementById("model-test-summary"),
  modelTestList: document.getElementById("model-test-list"),
  btnRunModelTest: document.getElementById("btn-run-model-test"),
  btnStopModelTest: document.getElementById("btn-stop-model-test"),
  btnOpenMemory: document.getElementById("btn-open-memory"),
  memoryCountBadge: document.getElementById("memory-count-badge"),
  modalMemory: document.getElementById("modal-memory"),
  memoryStatusPill: document.getElementById("memory-status-pill"),
  memoryNoteForm: document.getElementById("memory-note-form"),
  memoryNoteInput: document.getElementById("memory-note-input"),
  memoryNotesList: document.getElementById("memory-notes-list"),
  btnClearMemoryNotes: document.getElementById("btn-clear-memory-notes"),
  memoryTaskBox: document.getElementById("memory-task-box"),
  btnOpenSkills: document.getElementById("btn-open-skills"),
  skillsCountBadge: document.getElementById("skills-count-badge"),
  modalSkills: document.getElementById("modal-skills"),
  skillsActivePill: document.getElementById("skills-active-pill"),
  skillInstallForm: document.getElementById("skill-install-form"),
  skillInstallInput: document.getElementById("skill-install-input"),
  btnInstallSkill: document.getElementById("btn-install-skill"),
  skillInstallStatus: document.getElementById("skill-install-status"),
  btnToggleCreateSkill: document.getElementById("btn-toggle-create-skill"),
  btnRefreshSkills: document.getElementById("btn-refresh-skills"),
  skillCreateForm: document.getElementById("skill-create-form"),
  skillCreateName: document.getElementById("skill-create-name"),
  skillCreateDesc: document.getElementById("skill-create-desc"),
  skillCreateBody: document.getElementById("skill-create-body"),
  btnCancelCreateSkill: document.getElementById("btn-cancel-create-skill"),
  skillsList: document.getElementById("skills-list"),
  skillPreviewBox: document.getElementById("skill-preview-box"),
  skillPreviewTitle: document.getElementById("skill-preview-title"),
  skillPreviewPre: document.getElementById("skill-preview-pre"),
  btnCloseSkillPreview: document.getElementById("btn-close-skill-preview"),
  // VS Code IDE workbench elements
  btnQuickOpen: document.getElementById("btn-quick-open"),
  quickOpenLabel: document.getElementById("quick-open-label"),
  btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
  btnToggleChatPanel: document.getElementById("btn-toggle-chat-panel"),
  activityExplorer: document.getElementById("activity-explorer"),
  activitySearch: document.getElementById("activity-search"),
  activitySkills: document.getElementById("activity-skills"),
  activityMemory: document.getElementById("activity-memory"),
  activitySkillsBadge: document.getElementById("activity-skills-badge"),
  activityMemoryBadge: document.getElementById("activity-memory-badge"),
  activityModelTest: document.getElementById("activity-model-test"),
  activitySettings: document.getElementById("activity-settings"),
  sidebarTitle: document.getElementById("sidebar-title"),
  btnNewFile: document.getElementById("btn-new-file"),
  btnNewFolder: document.getElementById("btn-new-folder"),
  btnCollapseTree: document.getElementById("btn-collapse-tree"),
  sidebarExplorerView: document.getElementById("sidebar-explorer-view"),
  sidebarSearchView: document.getElementById("sidebar-search-view"),
  openEditorsSection: document.getElementById("open-editors-section"),
  openEditorsList: document.getElementById("open-editors-list"),
  globalSearchForm: document.getElementById("global-search-form"),
  globalSearchInput: document.getElementById("global-search-input"),
  globalSearchGlob: document.getElementById("global-search-glob"),
  btnSearchCase: document.getElementById("btn-search-case"),
  btnSearchRegex: document.getElementById("btn-search-regex"),
  globalSearchSummary: document.getElementById("global-search-summary"),
  globalSearchResults: document.getElementById("global-search-results"),
  workbenchCenter: document.getElementById("workbench-center"),
  editorArea: document.getElementById("editor-area"),
  editorTabs: document.getElementById("editor-tabs"),
  btnEditorAskAi: document.getElementById("btn-editor-ask-ai"),
  btnEditorWrap: document.getElementById("btn-editor-wrap"),
  btnEditorReload: document.getElementById("btn-editor-reload"),
  btnEditorSave: document.getElementById("btn-editor-save"),
  editorBreadcrumbs: document.getElementById("editor-breadcrumbs"),
  editorBanner: document.getElementById("editor-banner"),
  editorWelcome: document.getElementById("editor-welcome"),
  welcomePickFolder: document.getElementById("welcome-pick-folder"),
  welcomeQuickOpen: document.getElementById("welcome-quick-open"),
  welcomeGlobalSearch: document.getElementById("welcome-global-search"),
  welcomeShortcutsBtn: document.getElementById("welcome-shortcuts-btn"),
  welcomeRecentWrap: document.getElementById("welcome-recent-wrap"),
  welcomeRecentFiles: document.getElementById("welcome-recent-files"),
  editorSurface: document.getElementById("editor-surface"),
  editorGutter: document.getElementById("editor-gutter"),
  editorHighlightPre: document.getElementById("editor-highlight-pre"),
  editorHighlightCode: document.getElementById("editor-highlight-code"),
  editorTextarea: document.getElementById("editor-textarea"),
  resizerBottom: document.getElementById("resizer-bottom"),
  resizerChat: document.getElementById("resizer-chat"),
  panelChat: document.getElementById("panel-chat"),
  tabBtnTerminal: document.getElementById("tab-btn-terminal"),
  tabBtnOutput: document.getElementById("tab-btn-output"),
  tabBtnChanges: document.getElementById("tab-btn-changes"),
  changesCountBadge: document.getElementById("changes-count-badge"),
  terminalShellSelect: document.getElementById("terminal-shell-select"),
  btnMaxTerm: document.getElementById("btn-max-term"),
  bottomTabTerminal: document.getElementById("bottom-tab-terminal"),
  bottomTabOutput: document.getElementById("bottom-tab-output"),
  bottomTabChanges: document.getElementById("bottom-tab-changes"),
  terminalForm: document.getElementById("terminal-form"),
  terminalCmdInput: document.getElementById("terminal-cmd-input"),
  btnTermRun: document.getElementById("btn-term-run"),
  btnTermKill: document.getElementById("btn-term-kill"),
  ideOutputLog: document.getElementById("ide-output-log"),
  ideChangedFiles: document.getElementById("ide-changed-files"),
  btnAttachActiveFile: document.getElementById("btn-attach-active-file"),
  btnMaximizeChat: document.getElementById("btn-maximize-chat"),
  statusConn: document.getElementById("status-conn"),
  statusConnLabel: document.getElementById("status-conn-label"),
  statusProject: document.getElementById("status-project"),
  statusProjectLabel: document.getElementById("status-project-label"),
  statusMode: document.getElementById("status-mode"),
  statusLoop: document.getElementById("status-loop"),
  statusAgent: document.getElementById("status-agent"),
  statusCursor: document.getElementById("status-cursor"),
  statusLang: document.getElementById("status-lang"),
  statusModel: document.getElementById("status-model"),
  modalQuickOpen: document.getElementById("modal-quick-open"),
  quickOpenInput: document.getElementById("quick-open-input"),
  quickOpenList: document.getElementById("quick-open-list"),
  modalInlinePrompt: document.getElementById("modal-inline-prompt"),
  inlinePromptTitle: document.getElementById("inline-prompt-title"),
  inlinePromptHint: document.getElementById("inline-prompt-hint"),
  inlinePromptInput: document.getElementById("inline-prompt-input"),
  inlinePromptError: document.getElementById("inline-prompt-error"),
  inlinePromptConfirm: document.getElementById("inline-prompt-confirm"),
  slashSuggest: document.getElementById("slash-suggest"),
  activityMcp: document.getElementById("activity-mcp"),
  activityMcpBadge: document.getElementById("activity-mcp-badge"),
  btnChatOpenMcp: document.getElementById("btn-chat-open-mcp"),
  modalMcpManager: document.getElementById("modal-mcp-manager"),
  mcpNotice: document.getElementById("mcp-notice"),
  mcpTabBtnClient: document.getElementById("mcp-tab-btn-client"),
  mcpTabBtnBridge: document.getElementById("mcp-tab-btn-bridge"),
  mcpPaneClient: document.getElementById("mcp-pane-client"),
  mcpPaneBridge: document.getElementById("mcp-pane-bridge"),
  btnMcpDiscover: document.getElementById("btn-mcp-discover"),
  btnMcpRefresh: document.getElementById("btn-mcp-refresh"),
  mcpToolsSummary: document.getElementById("mcp-tools-summary"),
  mcpAddId: document.getElementById("mcp-add-id"),
  mcpAddUrl: document.getElementById("mcp-add-url"),
  btnMcpAddUrl: document.getElementById("btn-mcp-add-url"),
  mcpImportTextarea: document.getElementById("mcp-import-textarea"),
  btnMcpImportJson: document.getElementById("btn-mcp-import-json"),
  mcpServerList: document.getElementById("mcp-server-list"),
  mcpBridgeEnabled: document.getElementById("mcp-bridge-enabled"),
  mcpBridgeAllowWrite: document.getElementById("mcp-bridge-allow-write"),
  mcpBridgeAllowShell: document.getElementById("mcp-bridge-allow-shell"),
  mcpBridgeRateLimit: document.getElementById("mcp-bridge-rate-limit"),
  mcpBridgeAuthMode: document.getElementById("mcp-bridge-auth-mode"),
  mcpOauthCredsWrap: document.getElementById("mcp-oauth-creds-wrap"),
  mcpBridgeClientId: document.getElementById("mcp-bridge-client-id"),
  mcpBridgeClientSecret: document.getElementById("mcp-bridge-client-secret"),
  btnMcpCopyCid: document.getElementById("btn-mcp-copy-cid"),
  btnMcpCopyCsec: document.getElementById("btn-mcp-copy-csec"),
  btnMcpRegenOauth: document.getElementById("btn-mcp-regen-oauth"),
  mcpBridgeTokenRow: document.getElementById("mcp-bridge-token-row"),
  mcpBridgeToken: document.getElementById("mcp-bridge-token"),
  btnMcpBridgeSave: document.getElementById("btn-mcp-bridge-save"),
  mcpBridgeUrlPreview: document.getElementById("mcp-bridge-url-preview"),
  mcpBridgeTunnelCmd: document.getElementById("mcp-bridge-tunnel-cmd"),
  mcpBridgeConfigJson: document.getElementById("mcp-bridge-config-json"),
  mcpTunnelBinInfo: document.getElementById("mcp-tunnel-bin-info"),
  mcpTunnelStatusBadge: document.getElementById("mcp-tunnel-status-badge"),
  btnMcpTunnelStart: document.getElementById("btn-mcp-tunnel-start"),
  btnMcpTunnelStop: document.getElementById("btn-mcp-tunnel-stop"),
  btnMcpTunnelInstall: document.getElementById("btn-mcp-tunnel-install"),
  mcpTunnelResult: document.getElementById("mcp-tunnel-result"),
  mcpTunnelResultLabel: document.getElementById("mcp-tunnel-result-label"),
  mcpTunnelUrlRow: document.getElementById("mcp-tunnel-url-row"),
  mcpTunnelUrlOutput: document.getElementById("mcp-tunnel-url-output"),
  mcpTunnelNote: document.getElementById("mcp-tunnel-note"),
  btnMcpSwitchQuick: document.getElementById("btn-mcp-switch-quick"),
  mcpTunnelQuickHost: document.getElementById("mcp-tunnel-quick-host"),
  btnMcpApplyHost: document.getElementById("btn-mcp-apply-host"),
  btnMcpTunnelCopy: document.getElementById("btn-mcp-tunnel-copy"),
  mcpTunnelToken: document.getElementById("mcp-tunnel-token"),
  mcpTunnelHostname: document.getElementById("mcp-tunnel-hostname"),
  btnMcpTunnelStartToken: document.getElementById("btn-mcp-tunnel-start-token"),
  mcpTunnelLogs: document.getElementById("mcp-tunnel-logs"),
};

const state = {
  ws: null,
  connected: false,
  reconnectTimer: null,
  pingTimer: null,
  mode: "full",
  providers: [],
  editableProviders: [],
  editingProviderId: null,
  providerId: null,
  model: null,
  projectRoot: null,
  confirmCommands: true,
  memoryEnabled: true,
  webSearchEnabled: true,
  autoContinue: true,
  autoStitch: true,
  skillsEnabled: true,
  autoWatchFiles: true,
  thinkingMode: "auto",
  replyLanguage: "auto",
  maxIterations: 40,
  maxLoopRounds: 25,
  maxContextChars: 0,
  maxReadFileKB: 3072,
  maxCommandLength: 8192,
  shellTimeoutSec: 180,
  maxToolOutputChars: 24000,
  fsRefreshTimer: null,
  skills: [],
  skillsInstalling: false,
  busy: false,
  memory: null,
  projectNotes: [],
  editingNoteId: null,
  modelTesting: false,
  modelHealth: new Map(),
  // IDE state
  allFiles: [],
  allFilesLoaded: false,
  attachedFiles: [],
  attachModalSelected: new Set(),
  attachedContextTags: new Set(),
  threads: [],
  activeThreadId: null,
  activeDiffPath: null,
  changedFiles: [],
  recentToolPaths: new Map(),
  termHistory: [],
  termHistoryIdx: -1,
  userTermRunning: false,
  searchCaseSensitive: false,
  searchRegex: false,
  sidebarView: "explorer",
  bottomTab: "terminal",
  quickOpenMode: "files",
  quickOpenIdx: 0,
  quickOpenItems: [],
  inlinePromptResolve: null,
  treeInitialized: false,
};

const treeQueue = [];

const terminal = createTerminal(els.terminal, {
  onSendErrorToAI({ command, code, output }) {
    if (state.busy) return;
    if (!state.projectRoot) {
      chat.addError("Please select a project folder first.");
      return;
    }
    const prompt = `Command \`${command}\` failed with exit code ${code}. Please analyze the error below and fix it:\n\n\`\`\`\n${output || "(no output)"}\n\`\`\``;
    chat.addUserMessage(`Send terminal error to AI: \`${command}\` (exit ${code})`);
    send({ type: "chat.send", text: prompt });
  },
});

const chat = createChatPanel(els.chat, {
  onApproval: (toolCallId, approved) => {
    send({
      type: approved ? "terminal.approve" : "terminal.deny",
      toolCallId,
    });
  },
  onOpenFile: (path, line) => openFileInIde(path, line),
});

const tree = createFileTree(els.fileTree, {
  onRequestDir: (relPath) => requestTreeFifo(relPath),
  onOpenFile: (relPath) => {
    openFileInIde(relPath);
    if (window.innerWidth <= 768) {
      setSidebarOpen(false, { save: false });
    }
  },
  onDeleteEntry: (relPath, entryType) => confirmDeleteEntry(relPath, entryType),
  onRenameEntry: (relPath, entryType) => promptRenameEntry(relPath, entryType),
});

const editor = createCodeEditor(els, {
  onRequestRead: (path) => send({ type: "file.read", path }),
  onSaveFile: (path, content) => send({ type: "file.write", path, content }),
  onAskAiWithSelection: (ctx) => attachEditorContextToChat(ctx),
  onStateChange: (edState) => {
    renderOpenEditorsSidebar(edState);
    tree?.setActiveFile(edState.activePath);
    if (els.btnAttachActiveFile) {
      els.btnAttachActiveFile.disabled = !edState.activePath;
    }
  },
  onCursorChange: (cur) => {
    if (els.statusCursor) {
      els.statusCursor.textContent = cur.selectedChars > 0
        ? `Ln ${cur.line}, Col ${cur.col} (${cur.selectedChars} sel)`
        : `Ln ${cur.line}, Col ${cur.col}`;
    }
    if (els.statusLang) {
      els.statusLang.textContent = cur.language || "Plain Text";
    }
  },
});

const PREFS_KEY = "ai_coding_web_prefs";

function loadLocalPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveLocalPrefs() {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        providerId: state.providerId,
        model: state.model,
        mode: state.mode,
        projectRoot: state.projectRoot,
        confirmCommands: state.confirmCommands,
        memoryEnabled: state.memoryEnabled,
        webSearchEnabled: state.webSearchEnabled,
        autoContinue: state.autoContinue,
        autoStitch: state.autoStitch,
        skillsEnabled: state.skillsEnabled,
        autoWatchFiles: state.autoWatchFiles,
        thinkingMode: state.thinkingMode,
        replyLanguage: state.replyLanguage,
        maxIterations: state.maxIterations,
        maxLoopRounds: state.maxLoopRounds,
        maxContextChars: state.maxContextChars,
      })
    );
  } catch {}
}

const modeSwitch = createModeSwitch(els.modeSwitch, (mode) => {
  state.mode = mode;
  updateStatusMode();
  saveLocalPrefs();
  send({ type: "mode.set", mode });
});

// ---------- WebSocket ----------

function setConn(stateName) {
  els.connStatus.dataset.state = stateName;
  const label =
    {
      open: "Connected",
      connecting: "Connecting...",
      closed: "Disconnected",
    }[stateName] || stateName;
  els.connStatus.title = label;
  if (els.statusConn) els.statusConn.dataset.state = stateName;
  if (els.statusConnLabel) {
    els.statusConnLabel.textContent =
      { open: "Online", connecting: "Connecting", closed: "Offline" }[stateName] || stateName;
  }
}

function connect() {
  setConn("connecting");
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;

  ws.addEventListener("open", () => {
    state.connected = true;
    setConn("open");
    if (state.reconnectTimer) {
      clearTimeout(state.reconnectTimer);
      state.reconnectTimer = null;
    }
    if (state.pingTimer) clearInterval(state.pingTimer);
    state.pingTimer = setInterval(() => {
      if (state.connected && state.ws?.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ type: "ping" }));
      }
    }, 20000);
  });

  ws.addEventListener("close", () => {
    state.connected = false;
    if (state.pingTimer) {
      clearInterval(state.pingTimer);
      state.pingTimer = null;
    }
    setConn("closed");
    setBusy(false);
    scheduleReconnect();
  });

  ws.addEventListener("error", () => {
    try {
      ws.close();
    } catch {}
  });

  ws.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleServerMessage(msg);
  });
}

function scheduleReconnect() {
  if (state.reconnectTimer) return;
  state.reconnectTimer = setTimeout(() => {
    state.reconnectTimer = null;
    connect();
  }, 1500);
}

function send(data) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    chat.addError("Not connected to server.");
    return;
  }
  state.ws.send(JSON.stringify(data));
}

function normTreePath(p) {
  if (!p || p === ".") return "";
  return String(p).replace(/\\/g, "/").replace(/^\/+/, "");
}

function requestTreeFifo(relPath) {
  return new Promise((resolve, reject) => {
    if (!state.projectRoot) {
      reject(new Error("No project selected."));
      return;
    }
    const waiter = {
      relPath,
      normPath: normTreePath(relPath),
      resolve,
      reject,
      timer: setTimeout(() => {
        const idx = treeQueue.indexOf(waiter);
        if (idx >= 0) treeQueue.splice(idx, 1);
        reject(new Error("Timed out loading folder."));
      }, 8000),
    };
    treeQueue.push(waiter);
    send({ type: "project.tree", path: relPath });
  });
}

// ---------- Server message handling ----------

function handleServerMessage(msg) {
  switch (msg.type) {
    case "hello":
      return onHello(msg);
    case "chat.start":
      return onChatStart();
    case "chat.reasoning":
      return chat.appendReasoning(msg.text);
    case "chat.chunk":
      return chat.appendChunk(msg.text);
    case "chat.done":
      return onChatDone(msg);
    case "agent.step":
      chat.setStatusText(`Step ${msg.iteration} (round ${msg.round || 1})...`);
      if (state.busy && els.composerHint) {
        els.composerHint.textContent = `AI working \u00b7 step ${msg.iteration} (round ${msg.round || 1})`;
      }
      if (els.statusAgent) {
        els.statusAgent.textContent = `Step ${msg.iteration} (R${msg.round || 1})`;
        els.statusAgent.classList.add("is-busy");
      }
      return;
    case "agent.status":
      chat.setStatusText(msg.message);
      if (state.busy && els.composerHint && msg.message) {
        els.composerHint.textContent = msg.message;
      }
      if (els.statusAgent && msg.message) {
        els.statusAgent.textContent = msg.message.slice(0, 32);
      }
      appendIdeOutput("AGENT", msg.message || msg.state);
      return;
    case "context.stats":
      return updateContextPill(msg);
    case "session.compacted":
      if (els.composerHint && typeof msg.beforeChars === "number") {
        els.composerHint.textContent = `Context compacted: ${Math.round(msg.beforeChars / 1000)}k -> ${Math.round(msg.afterChars / 1000)}k chars`;
      }
      return;
    case "chat.terminalResult":
      return chat.addTerminalMessage(msg);
    case "chat.media":
      return chat.addMediaMessage(msg);
    case "tool.call": {
      chat.setStatusText(`Running ${msg.name}...`);
      if (typeof msg.args?.path === "string" && msg.id) {
        state.recentToolPaths.set(msg.id, { name: msg.name, path: msg.args.path });
      }
      appendIdeOutput("TOOL", `${msg.name}${msg.args?.path ? " -> " + msg.args.path : ""}`);
      return chat.addToolCall({ id: msg.id, name: msg.name, args: msg.args });
    }
    case "tool.result": {
      const tracked = state.recentToolPaths.get(msg.id);
      if (tracked) state.recentToolPaths.delete(msg.id);
      if (msg.ok && tracked?.path && FILE_MUTATION_TOOLS.has(tracked.name)) {
        recordIdeChangedFile(tracked.path, tracked.name);
        editor.handleFsChanged([tracked.path], { byAi: true });
        state.allFilesLoaded = false;
        scheduleTreeRefresh();
      }
      appendIdeOutput(msg.ok ? "OK" : "ERR", `${msg.name || tracked?.name || "tool"}: ${String(msg.summary || "").slice(0, 140)}`);
      return chat.updateToolResult(msg);
    }
    case "terminal.pending":
      return chat.addApprovalBlock({
        toolCallId: msg.toolCallId,
        command: msg.command,
        shell: msg.shell,
        dangerous: Boolean(msg.dangerous),
        reason: msg.reason || null,
      });
    case "terminal.run":
      termApi.openTab("terminal");
      if (String(msg.toolCallId || "").startsWith("manual_")) {
        setUserTermRunning(true);
      }
      return terminal.createEntry(msg.toolCallId, msg.command, msg.shell);
    case "terminal.stdout":
      return terminal.append(msg.toolCallId, msg.data, false);
    case "terminal.stderr":
      return terminal.append(msg.toolCallId, msg.data, true);
    case "terminal.exit":
      if (String(msg.toolCallId || "").startsWith("manual_")) {
        setUserTermRunning(false);
      }
      return terminal.setExit(msg.toolCallId, msg.code, msg.killed, msg.killReason);
    case "terminal.cancelled":
      return chat.markApprovalResult(msg.toolCallId, false);
    case "project.changed":
      return onProjectChanged(msg);
    case "project.fsChanged":
      state.allFilesLoaded = false;
      editor.handleFsChanged(msg.paths || []);
      return scheduleTreeRefresh();
    case "project.tree":
      return onProjectTree(msg);
    case "file.content":
      return editor.receiveFileContent(msg);
    case "file.saved":
      onFileSavedNotification(msg);
      return editor.receiveFileSaved(msg);
    case "file.created":
      return onFileCreated(msg);
    case "file.deleted":
      return onFileDeleted(msg);
    case "file.renamed":
      return onFileRenamed(msg);
    case "file.allList":
      return onFileAllList(msg);
    case "file.diffResult":
      return onFileDiffResult(msg);
    case "file.reverted":
      return onFileReverted(msg);
    case "thread.list":
      return onThreadList(msg);
    case "mcp.updated":
      return onMcpUpdated(msg);
    case "mcp.tunnelUpdated":
      return onMcpTunnelUpdated(msg);
    case "file.searchResults":
      return renderGlobalSearchResults(msg);
    case "session.loaded":
      return onSessionLoaded(msg);
    case "session.cleared":
      return onSessionCleared();
    case "memory.updated":
      renderResumeBanner(msg.memory);
      renderMemoryModal();
      return;
    case "memory.notesUpdated":
      setProjectNotes(msg.notes || []);
      return;
    case "skills.updated":
      setSkills(msg.skills || []);
      return;
    case "skills.installing":
      onSkillsInstalling(msg);
      return;
    case "skills.installed":
      onSkillsInstalled(msg);
      return;
    case "skills.created":
      onSkillsCreated(msg);
      return;
    case "skills.content":
      onSkillsContent(msg);
      return;
    case "settings.changed":
      return onSettingsChanged(msg);
    case "mode.changed":
      state.mode = msg.mode;
      modeSwitch.setMode(msg.mode);
      updateStatusMode();
      saveLocalPrefs();
      return;
    case "model.changed":
      state.providerId = msg.provider;
      state.model = msg.model;
      saveLocalPrefs();
      updateActiveModelLabel();
      renderModelTestList();
      return;
    case "model.test.start":
      return onModelTestStart(msg);
    case "model.test.result":
      return onModelTestResult(msg);
    case "model.test.done":
      return onModelTestDone(msg);
    case "config.providers":
      return onProviders(msg.providers);
    case "config.editable":
      state.editableProviders = msg.providers || [];
      renderApiManager();
      return;
    case "config.saved":
      if (msg.action === "providerSave") {
        hideApiProviderForm();
      }
      if (els.apiManagerError) {
        els.apiManagerError.hidden = true;
        els.apiManagerError.textContent = "";
      }
      return;
    case "config.error":
      if (els.apiManagerError) {
        els.apiManagerError.textContent = msg.message || "Failed to save configuration.";
        els.apiManagerError.hidden = false;
      } else {
        chat.addError(msg.message);
      }
      return;
    case "error":
      return chat.addError(msg.message);
    case "pong":
      return;
  }
}

function updateThinkingUI() {
  const mode = state.thinkingMode || "auto";
  if (els.thinkingSelect) els.thinkingSelect.value = mode;
  if (els.setThinkingMode) els.setThinkingMode.value = mode;
  if (els.btnAttachFiles) {
  els.btnAttachFiles.addEventListener("click", openAttachFilesModal);
}
if (els.modalAttachFiles) {
  els.modalAttachFiles.addEventListener("click", (e) => {
    if (e.target.closest("[data-close='true']")) closeAttachFilesModal();
  });
}
if (els.attachFilesSearch) {
  els.attachFilesSearch.addEventListener("input", renderAttachFilesList);
}
if (els.btnAttachActiveFile) {
  els.btnAttachActiveFile.addEventListener("click", () => {
    const active = editor?.getActivePath?.();
    if (active && state.attachModalSelected.size < 15) {
      state.attachModalSelected.add(active);
      renderAttachFilesList();
    }
  });
}
if (els.btnAttachClearSel) {
  els.btnAttachClearSel.addEventListener("click", () => {
    state.attachModalSelected.clear();
    renderAttachFilesList();
  });
}
if (els.btnAttachApply) {
  els.btnAttachApply.addEventListener("click", () => {
    state.attachedFiles = [...state.attachModalSelected];
    renderComposerAttachments();
    closeAttachFilesModal();
    els.composerInput?.focus();
  });
}
if (els.btnAttachSendNow) {
  els.btnAttachSendNow.addEventListener("click", () => {
    const picked = [...state.attachModalSelected];
    if (picked.length === 0) return;
    closeAttachFilesModal();
    const extraText = els.composerInput?.value.trim() || "";
    if (els.composerInput) {
      els.composerInput.value = "";
      autoResize();
    }
    state.attachedFiles = [];
    renderComposerAttachments();
    sendDirectFilesToAI(picked, extraText);
  });
}

if (els.btnThinkingPill) {
    const labelMap = { auto: "Think: Auto", on: "Think: On", off: "Think: Fast" };
    els.btnThinkingPill.textContent = labelMap[mode] || "Think: Auto";
    els.btnThinkingPill.dataset.mode = mode;
  }
}

function syncAllSettingsUI() {
  if (els.confirmToggle) els.confirmToggle.checked = state.confirmCommands;
  if (els.memoryToggle) els.memoryToggle.checked = state.memoryEnabled;
  if (els.webSearchToggle) els.webSearchToggle.checked = state.webSearchEnabled;
  if (els.autoContinueToggle) els.autoContinueToggle.checked = state.autoContinue;

  if (els.btnLoopPill) {
    els.btnLoopPill.textContent = state.autoContinue ? "Loop: ON" : "Loop: OFF";
    els.btnLoopPill.dataset.on = String(Boolean(state.autoContinue));
  }
  if (els.statusLoop) {
    els.statusLoop.textContent = state.autoContinue ? "Loop: ON" : "Loop: OFF";
  }
  if (els.btnWebPill) {
    els.btnWebPill.textContent = state.webSearchEnabled ? "Web: ON" : "Web: OFF";
    els.btnWebPill.dataset.on = String(Boolean(state.webSearchEnabled));
  }
  updateStatusMode();

  if (els.setAutoContinue) els.setAutoContinue.checked = state.autoContinue;
  if (els.setAutoStitch) els.setAutoStitch.checked = state.autoStitch;
  if (els.setMaxIterations) els.setMaxIterations.value = String(state.maxIterations || 40);
  if (els.setMaxLoopRounds) els.setMaxLoopRounds.value = String(state.maxLoopRounds || 25);
  if (els.setReplyLanguage) els.setReplyLanguage.value = state.replyLanguage || "auto";
  if (els.setMaxContext) els.setMaxContext.value = String(state.maxContextChars ?? 0);
  if (els.setMaxReadKb) els.setMaxReadKb.value = String(state.maxReadFileKB || 3072);
  if (els.setMaxCmdLen) els.setMaxCmdLen.value = String(state.maxCommandLength || 8192);
  if (els.setShellTimeout) els.setShellTimeout.value = String(state.shellTimeoutSec || 180);
  if (els.setMaxToolOutput) els.setMaxToolOutput.value = String(state.maxToolOutputChars || 24000);
  if (els.setConfirmCommands) els.setConfirmCommands.checked = state.confirmCommands;
  if (els.setWebSearch) els.setWebSearch.checked = state.webSearchEnabled;
  if (els.setSkillsEnabled) els.setSkillsEnabled.checked = state.skillsEnabled;
  if (els.setMemoryEnabled) els.setMemoryEnabled.checked = state.memoryEnabled;
  if (els.setAutoWatch) els.setAutoWatch.checked = state.autoWatchFiles;

  updateThinkingUI();
}

function applySettingsPatch(patch) {
  Object.assign(state, patch);
  if (!state.memoryEnabled) renderResumeBanner(null);
  syncAllSettingsUI();
  saveLocalPrefs();
  send({ type: "settings.update", patch });
}

function scheduleTreeRefresh() {
  if (!state.projectRoot) return;
  if (state.fsRefreshTimer) clearTimeout(state.fsRefreshTimer);
  state.fsRefreshTimer = setTimeout(() => {
    state.fsRefreshTimer = null;
    tree.refresh();
  }, 250);
}

function onHello(msg) {
  const local = loadLocalPrefs();
  state.providers = msg.providers || [];
  state.mode = msg.mode || "full";
  state.providerId = msg.default?.provider || null;
  state.model = msg.default?.model || null;
  state.projectRoot = msg.projectRoot || null;
  state.confirmCommands = Boolean(msg.confirmCommands);
  state.memoryEnabled = msg.memoryEnabled !== false;
  state.webSearchEnabled = msg.webSearchEnabled !== false;
  state.autoContinue = msg.autoContinue !== false;
  state.autoStitch = msg.autoStitch !== false;
  state.skillsEnabled = msg.skillsEnabled !== false;
  state.autoWatchFiles = msg.autoWatchFiles !== false;
  state.thinkingMode = msg.thinkingMode || "auto";
  state.replyLanguage = msg.replyLanguage || "auto";
  state.maxIterations = Number(msg.maxIterations || 40);
  state.maxLoopRounds = Number(msg.maxLoopRounds || 25);
  state.maxContextChars = Number(msg.maxContextChars ?? 0);
  state.maxReadFileKB = Number(msg.maxReadFileKB || 3072);
  state.maxCommandLength = Number(msg.maxCommandLength || 8192);
  state.shellTimeoutSec = Number(msg.shellTimeoutSec || 180);
  state.maxToolOutputChars = Number(msg.maxToolOutputChars || 24000);

  if (Array.isArray(msg.shells) && msg.shells.length > 0 && els.terminalShellSelect) {
    const labels = { powershell: "PowerShell", cmd: "CMD", bash: "Bash", sh: "sh" };
    els.terminalShellSelect.innerHTML = "";
    for (const sh of msg.shells) {
      const opt = document.createElement("option");
      opt.value = sh;
      opt.textContent = labels[sh] || sh;
      els.terminalShellSelect.appendChild(opt);
    }
    els.terminalShellSelect.value = msg.defaultShell || msg.shells[0];
    if (els.terminalCmdInput) {
      els.terminalCmdInput.placeholder =
        msg.platform === "win32"
          ? "Type a PowerShell/CMD command and press Enter..."
          : "Type a Bash/sh command and press Enter...";
    }
  }

  // Jika browser memiliki preferensi tersimpan yang valid dan server belum pernah menyimpannya
  if (local.providerId && local.model && local.providerId !== state.providerId) {
    const prov = state.providers.find((p) => p.id === local.providerId);
    if (prov && prov.models.includes(local.model)) {
      state.providerId = local.providerId;
      state.model = local.model;
      send({ type: "model.set", provider: state.providerId, model: state.model });
    }
  }

  modeSwitch.setMode(state.mode);
  syncAllSettingsUI();
  renderProviderOptions();
  renderModelOptions();
  renderProjectPath();

  if (state.projectRoot) {
    state.treeInitialized = true;
    saveLocalPrefs();
    tree.setRoot(state.projectRoot);
  } else {
    state.treeInitialized = false;
    const lastRoot = local.projectRoot || localStorage.getItem("lastProjectRoot");
    if (lastRoot) {
      send({ type: "project.set", path: lastRoot });
    }
  }
}

function onProviders(providers) {
  state.providers = providers || [];
  renderProviderOptions();
  renderModelOptions();
}

function renderProviderOptions() {
  const sel = els.providerSelect;
  sel.replaceChildren();
  for (const p of state.providers) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  }
  if (state.providerId) sel.value = state.providerId;
}

function updateActiveModelLabel() {
  if (els.activeModelLabel) {
    els.activeModelLabel.textContent = state.model || "Model";
  }
  if (els.statusModel) {
    els.statusModel.textContent = state.model || "Model";
  }
}

function renderModelOptions() {
  const provider = state.providers.find((p) => p.id === state.providerId);
  const sel = els.modelSelect;
  sel.replaceChildren();
  if (!provider) {
    updateActiveModelLabel();
    return;
  }
  for (const m of provider.models) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    sel.appendChild(opt);
  }
  if (state.model && provider.models.includes(state.model)) {
    sel.value = state.model;
  } else if (provider.models.length > 0) {
    state.model = provider.models[0];
    sel.value = state.model;
  }
  updateActiveModelLabel();
}

function renderProjectPath() {
  if (state.projectRoot) {
    els.projectPath.textContent = state.projectRoot;
    els.projectPath.title = state.projectRoot;
    const parts = String(state.projectRoot).replace(/\\/g, "/").split("/").filter(Boolean);
    const shortName = parts[parts.length - 1] || state.projectRoot;
    if (els.statusProjectLabel) els.statusProjectLabel.textContent = shortName;
    if (els.statusProject) els.statusProject.title = state.projectRoot;
    if (els.quickOpenLabel) els.quickOpenLabel.textContent = `${shortName} \u2014 Search files or >command...`;
    document.title = `${shortName} \u2014 CodeNest`;
  } else {
    els.projectPath.textContent = "Not selected";
    els.projectPath.title = "";
    if (els.statusProjectLabel) els.statusProjectLabel.textContent = "No Folder";
    if (els.statusProject) els.statusProject.title = "Select project folder";
    if (els.quickOpenLabel) els.quickOpenLabel.textContent = "Search files or >command...";
    document.title = "CodeNest";
  }
  editor.setProjectName(state.projectRoot);
}

function onChatStart() {
  setBusy(true);
  chat.startAssistant();
}

function onChatDone(msg) {
  chat.endAssistant();
  setBusy(false);
  els.btnCancel.disabled = false;
  els.btnCancel.textContent = "Cancel";
  if (msg?.aborted) {
    chat.addError("Process cancelled.");
  } else {
    scheduleSuggestFilesUnderLastReply();
  }
}

function onProjectChanged(msg) {
  const prevRoot = state.projectRoot;
  const changed = prevRoot !== msg.root;
  state.projectRoot = msg.root;
  state.allFiles = [];
  state.allFilesLoaded = false;
  if (changed) {
    state.changedFiles = [];
    renderIdeChangedFiles();
    editor.clearAll();
  }
  if (msg.root) {
    try {
      localStorage.setItem("lastProjectRoot", msg.root);
    } catch {}
    saveLocalPrefs();
  }
  renderProjectPath();
  if (changed || !state.treeInitialized) {
    state.treeInitialized = Boolean(msg.root);
    tree.setRoot(msg.root);
  }
}

function updateContextPill(stats) {
  if (!els.btnCompactContext || !els.contextPillLabel) return;
  const chars = Number(stats?.finalChars || 0);
  const count = Number(stats?.finalCount || 0);
  if (count === 0 && chars === 0) {
    els.btnCompactContext.hidden = true;
    return;
  }
  const kLabel = chars >= 1000 ? `${Math.round(chars / 1000)}k` : `${chars}`;
  els.contextPillLabel.textContent = stats?.compacted ? `${kLabel} ctx (compact)` : `${kLabel} ctx`;
  els.btnCompactContext.dataset.compacted = String(Boolean(stats?.compacted));
  els.btnCompactContext.hidden = false;
}

function onProjectTree(msg) {
  if (treeQueue.length === 0) return;
  const target = normTreePath(msg.path);
  let idx = treeQueue.findIndex((w) => w.normPath === target);
  if (idx < 0) idx = 0;
  const [waiter] = treeQueue.splice(idx, 1);
  if (!waiter) return;
  clearTimeout(waiter.timer);
  waiter.resolve(msg.entries || []);
}

function onSessionLoaded(msg) {
  if (Array.isArray(msg.messages) && msg.messages.length > 0) {
    chat.loadHistory(msg.messages);
  }
  renderResumeBanner(msg.memory || null);
  setProjectNotes(msg.projectNotes || []);
}

function onSessionCleared() {
  chat.clear();
  terminal.clear();
  renderResumeBanner(null);
}

const RESUME_REASON_LABEL = {
  aborted: "Cancelled",
  error: "Stopped due to error",
  limit_reached: "Iteration limit reached",
  empty_response: "Provider response empty / interrupted",
  disconnected: "Connection lost",
};

function renderResumeBanner(memory) {
  state.memory = memory || null;
  if (!els.resumeBanner) return;
  if (!memory || memory.status !== "interrupted") {
    els.resumeBanner.hidden = true;
    return;
  }
  const reasonLabel = RESUME_REASON_LABEL[memory.reason] || "Task interrupted";
  const stepsPart =
    memory.stepCount > 0 ? ` \u00b7 ${memory.stepCount} steps saved` : "";
  if (els.resumeTitle) {
    els.resumeTitle.textContent = `${reasonLabel}${stepsPart}`;
  }
  if (els.resumeGoal) {
    els.resumeGoal.textContent = memory.goal || "Resume previous task";
    els.resumeGoal.title = memory.goal || "";
  }
  if (els.btnResume) els.btnResume.disabled = state.busy;
  els.resumeBanner.hidden = false;
}

function onSettingsChanged(msg) {
  if (typeof msg.confirmCommands === "boolean") state.confirmCommands = msg.confirmCommands;
  if (typeof msg.memoryEnabled === "boolean") {
    state.memoryEnabled = msg.memoryEnabled;
    if (!state.memoryEnabled) renderResumeBanner(null);
    renderMemoryModal();
  }
  if (typeof msg.webSearchEnabled === "boolean") state.webSearchEnabled = msg.webSearchEnabled;
  if (typeof msg.autoContinue === "boolean") state.autoContinue = msg.autoContinue;
  if (typeof msg.autoStitch === "boolean") state.autoStitch = msg.autoStitch;
  if (typeof msg.skillsEnabled === "boolean") state.skillsEnabled = msg.skillsEnabled;
  if (typeof msg.autoWatchFiles === "boolean") state.autoWatchFiles = msg.autoWatchFiles;
  if (msg.thinkingMode) state.thinkingMode = msg.thinkingMode;
  if (msg.replyLanguage) state.replyLanguage = msg.replyLanguage;
  if (typeof msg.maxIterations === "number") state.maxIterations = msg.maxIterations;
  if (typeof msg.maxLoopRounds === "number") state.maxLoopRounds = msg.maxLoopRounds;
  if (typeof msg.maxContextChars === "number") state.maxContextChars = msg.maxContextChars;
  syncAllSettingsUI();
  saveLocalPrefs();
}

const DEFAULT_COMPOSER_HINT = "Enter to send \u00b7 Shift+Enter for new line";

function setBusy(busy) {
  state.busy = busy;
  els.composerInput.disabled = busy;
  els.btnSend.disabled = busy;
  els.btnCancel.hidden = !busy;
  if (els.btnResume) els.btnResume.disabled = busy;
  els.composerHint.textContent = busy
    ? "AI is working..."
    : DEFAULT_COMPOSER_HINT;
  if (els.statusAgent) {
    els.statusAgent.textContent = busy ? "AI Working..." : "Ready";
    els.statusAgent.classList.toggle("is-busy", busy);
  }
  if (!busy && document.body.dataset.view !== "mcp") els.composerInput.focus();
}

function sendDirectFilesToAI(paths, customText = "", contextTags = []) {
  const cleanPaths = [...new Set((paths || []).map((p) => String(p || "").trim()).filter(Boolean))].slice(0, 15);
  const cleanTags = [...new Set((contextTags || []).filter((t) => t === "terminal" || t === "diff"))];
  if (cleanPaths.length === 0 && cleanTags.length === 0 && !customText.trim()) return;
  if (state.busy) return;
  if (!state.projectRoot) {
    chat.addError("Please select a project folder first.");
    return;
  }
  const promptText =
    customText.trim() ||
    `Here are ${cleanPaths.length} files I attached directly for review (${cleanPaths.join(", ")}):`;
  const tagNote = cleanTags.length ? ` [${cleanTags.map((t) => "@" + t).join(", ")}]` : "";
  const displaySummary =
    customText.trim()
      ? `${customText.trim()}${cleanPaths.length ? `\n\n[Attached files: ${cleanPaths.join(", ")}]` : ""}${tagNote}`
      : `Sent ${cleanPaths.length} file(s) directly: ${cleanPaths.join(", ")}${tagNote}`;
  chat.addUserMessage(displaySummary);
  send({
    type: "chat.send",
    text: promptText,
    ...(cleanPaths.length ? { files: cleanPaths } : {}),
    ...(cleanTags.length ? { contextTags: cleanTags } : {}),
  });
}

function renderComposerAttachments() {
  if (!els.composerAttachments) return;
  els.composerAttachments.replaceChildren();
  const list = state.attachedFiles || [];
  const tags = [...(state.attachedContextTags || [])];
  const totalCount = list.length + tags.length;
  if (els.btnAttachFiles) {
    if (totalCount > 0) {
      els.btnAttachFiles.textContent = `+ File (${totalCount})`;
      els.btnAttachFiles.dataset.count = String(totalCount);
    } else {
      els.btnAttachFiles.textContent = "+ File";
      delete els.btnAttachFiles.dataset.count;
    }
  }
  if (totalCount === 0) {
    els.composerAttachments.hidden = true;
    return;
  }
  els.composerAttachments.hidden = false;
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.className = "attach-chip";
    chip.title = `Context @${tag}`;
    const name = document.createElement("span");
    name.className = "attach-chip-name";
    name.textContent = `@${tag}`;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "attach-chip-remove";
    rm.setAttribute("aria-label", `Remove @${tag}`);
    rm.textContent = "\u00d7";
    rm.addEventListener("click", () => {
      state.attachedContextTags.delete(tag);
      renderComposerAttachments();
    });
    chip.append(name, rm);
    els.composerAttachments.appendChild(chip);
  }
  for (const path of list) {
    const chip = document.createElement("span");
    chip.className = "attach-chip";
    chip.title = path;
    const name = document.createElement("span");
    name.className = "attach-chip-name";
    name.textContent = path;
    const rm = document.createElement("button");
    rm.type = "button";
    rm.className = "attach-chip-remove";
    rm.setAttribute("aria-label", `Remove ${path}`);
    rm.textContent = "\u00d7";
    rm.addEventListener("click", () => {
      state.attachedFiles = state.attachedFiles.filter((p) => p !== path);
      renderComposerAttachments();
    });
    chip.append(name, rm);
    els.composerAttachments.appendChild(chip);
  }
}

function renderAttachFilesList() {
  if (!els.attachFilesList) return;
  const q = (els.attachFilesSearch?.value || "").trim().toLowerCase();
  const all = state.allFiles || [];
  const filtered = q ? all.filter((p) => p.toLowerCase().includes(q)) : all;
  els.attachFilesList.replaceChildren();

  if (els.attachCountLabel) {
    els.attachCountLabel.textContent = `${state.attachModalSelected.size} selected (max 15)`;
  }

  if (!state.allFilesLoaded) {
    const empty = document.createElement("div");
    empty.className = "attach-picker-empty";
    empty.textContent = "Loading project files...";
    els.attachFilesList.appendChild(empty);
    return;
  }

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "attach-picker-empty";
    empty.textContent = "No matching files.";
    els.attachFilesList.appendChild(empty);
    return;
  }

  for (const filePath of filtered.slice(0, 200)) {
    const row = document.createElement("label");
    row.className = "attach-picker-row";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = state.attachModalSelected.has(filePath);
    cb.addEventListener("change", () => {
      if (cb.checked) {
        if (state.attachModalSelected.size >= 15) {
          cb.checked = false;
          return;
        }
        state.attachModalSelected.add(filePath);
      } else {
        state.attachModalSelected.delete(filePath);
      }
      if (els.attachCountLabel) {
        els.attachCountLabel.textContent = `${state.attachModalSelected.size} selected (max 15)`;
      }
    });
    const span = document.createElement("span");
    span.textContent = filePath;
    row.append(cb, span);
    els.attachFilesList.appendChild(row);
  }
}

function openAttachFilesModal() {
  if (!els.modalAttachFiles) return;
  if (!state.projectRoot) {
    chat.addError("Please select a project folder first.");
    return;
  }
  state.attachModalSelected = new Set(state.attachedFiles || []);
  els.modalAttachFiles.hidden = false;
  if (els.attachFilesSearch) {
    els.attachFilesSearch.value = "";
    els.attachFilesSearch.focus();
  }
  if (!state.allFilesLoaded) {
    send({ type: "file.listAll" });
  }
  renderAttachFilesList();
}

function closeAttachFilesModal() {
  if (els.modalAttachFiles) els.modalAttachFiles.hidden = true;
}

function detectMentionedProjectFiles(text) {
  const files = state.allFiles || [];
  if (!text || files.length === 0) return [];
  const lowerText = text.toLowerCase();
  const baseCounts = new Map();
  for (const f of files) {
    const base = f.split("/").pop().toLowerCase();
    baseCounts.set(base, (baseCounts.get(base) || 0) + 1);
  }
  const matched = [];
  const seen = new Set();
  for (const f of files) {
    const norm = f.replace(/\\/g, "/");
    const lowerFull = norm.toLowerCase();
    const base = lowerFull.split("/").pop();
    const hasExt = base.includes(".") && base.length >= 4;
    let found = false;
    if (lowerText.includes(lowerFull)) {
      found = true;
    } else if (hasExt && baseCounts.get(base) === 1) {
      const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(?<![a-z0-9_\\-/])${escaped}(?![a-z0-9_\\-])`, "i").test(text)) {
        found = true;
      }
    }
    if (found && !seen.has(norm)) {
      seen.add(norm);
      matched.push(norm);
      if (matched.length >= 8) break;
    }
  }
  return matched;
}

function injectSuggestedFileBar() {
  const msgs = els.chat?.querySelectorAll(".msg--assistant");
  if (!msgs || msgs.length === 0) return;
  const lastMsg = msgs[msgs.length - 1];
  if (!lastMsg || lastMsg.querySelector(".ai-file-suggest-bar")) return;
  const body = lastMsg.querySelector(".msg-body") || lastMsg;
  const text = body.textContent || "";
  const matched = detectMentionedProjectFiles(text);
  if (matched.length === 0) return;

  const bar = document.createElement("div");
  bar.className = "ai-file-suggest-bar";
  const lbl = document.createElement("span");
  lbl.className = "ai-file-suggest-label";
  lbl.textContent = "Send directly to AI:";
  bar.appendChild(lbl);

  for (const f of matched) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ai-file-suggest-chip";
    btn.title = `Send contents of ${f} directly to AI`;
    btn.textContent = f;
    btn.addEventListener("click", () => {
      if (state.busy) return;
      bar.remove();
      sendDirectFilesToAI([f]);
    });
    bar.appendChild(btn);
  }

  if (matched.length > 1) {
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "ai-file-suggest-all";
    allBtn.textContent = `Send All (${matched.length})`;
    allBtn.addEventListener("click", () => {
      if (state.busy) return;
      bar.remove();
      sendDirectFilesToAI(matched);
    });
    bar.appendChild(allBtn);
  }

  body.appendChild(bar);
}

function scheduleSuggestFilesUnderLastReply() {
  if (!state.projectRoot) return;
  if (!state.allFilesLoaded) {
    state.pendingSuggestAfterList = true;
    send({ type: "file.listAll" });
    return;
  }
  injectSuggestedFileBar();
}

function submitComposer() {
  const text = els.composerInput.value.trim();
  const files = [...(state.attachedFiles || [])];
  const tags = [...(state.attachedContextTags || [])];
  if (!text && files.length === 0 && tags.length === 0) return;
  if (state.busy) return;
  if (!state.projectRoot) {
    chat.addError("Please select a project folder first.");
    return;
  }
  hideMentionSuggest();
  if (files.length > 0 || tags.length > 0) {
    state.attachedFiles = [];
    state.attachedContextTags.clear();
    renderComposerAttachments();
    els.composerInput.value = "";
    autoResize();
    sendDirectFilesToAI(files, text, tags);
    return;
  }
  chat.addUserMessage(text);
  send({ type: "chat.send", text });
  els.composerInput.value = "";
  autoResize();
}

function autoResize() {
  const ta = els.composerInput;
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
}

els.composer.addEventListener("submit", (e) => {
  e.preventDefault();
  submitComposer();
});

let slashMatches = [];
let slashActiveIdx = 0;

function hideSlashSuggest() {
  slashMatches = [];
  slashActiveIdx = 0;
  if (els.slashSuggest) {
    els.slashSuggest.hidden = true;
    els.slashSuggest.replaceChildren();
  }
}

function applySlashSuggestion(skill) {
  if (!skill || !els.composerInput) return;
  els.composerInput.value = `/${skill.name} `;
  autoResize();
  hideSlashSuggest();
  els.composerInput.focus();
}

function updateSlashSuggest() {
  if (!els.slashSuggest || !els.composerInput) return;
  const val = els.composerInput.value || "";
  const m = val.match(/^\/([a-zA-Z0-9_-]*)$/);
  if (!m) {
    hideSlashSuggest();
    return;
  }
  const query = m[1].toLowerCase();
  const enabledSkills = (state.skills || []).filter((s) => s.enabled !== false);
  slashMatches = enabledSkills
    .filter((s) => s.name.toLowerCase().includes(query) || String(s.description || "").toLowerCase().includes(query))
    .slice(0, 8);
  if (slashMatches.length === 0) {
    hideSlashSuggest();
    return;
  }
  slashActiveIdx = Math.min(slashActiveIdx, slashMatches.length - 1);
  const frag = document.createDocumentFragment();
  slashMatches.forEach((s, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = idx === slashActiveIdx ? "slash-suggest-item is-active" : "slash-suggest-item";
    btn.setAttribute("role", "option");

    const nameEl = document.createElement("span");
    nameEl.className = "slash-suggest-name";
    nameEl.textContent = `/${s.name}`;

    const descEl = document.createElement("span");
    descEl.className = "slash-suggest-desc";
    descEl.textContent = s.description || "";

    btn.appendChild(nameEl);
    btn.appendChild(descEl);
    btn.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      applySlashSuggestion(s);
    });
    frag.appendChild(btn);
  });
  els.slashSuggest.replaceChildren(frag);
  els.slashSuggest.hidden = false;
}

els.composerInput.addEventListener("keydown", (e) => {
  if (els.slashSuggest && !els.slashSuggest.hidden && slashMatches.length > 0) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      slashActiveIdx = (slashActiveIdx + 1) % slashMatches.length;
      updateSlashSuggest();
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      slashActiveIdx = (slashActiveIdx - 1 + slashMatches.length) % slashMatches.length;
      updateSlashSuggest();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      applySlashSuggestion(slashMatches[slashActiveIdx]);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      hideSlashSuggest();
      return;
    }
  }
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    hideSlashSuggest();
    submitComposer();
  }
});

els.composerInput.addEventListener("input", () => {
  autoResize();
  updateSlashSuggest();
});

els.btnCancel.addEventListener("click", () => {
  els.btnCancel.disabled = true;
  els.btnCancel.textContent = "Cancelling...";
  send({ type: "chat.cancel" });

  // Fallback pengaman agar UI langsung terbuka kembali
  setTimeout(() => {
    if (state.busy) {
      chat.endAssistant();
      setBusy(false);
    }
    els.btnCancel.disabled = false;
    els.btnCancel.textContent = "Cancel";
  }, 600);
});

els.providerSelect.addEventListener("change", () => {
  const providerId = els.providerSelect.value;
  const provider = state.providers.find((p) => p.id === providerId);
  if (!provider) return;
  state.providerId = providerId;
  state.model = provider.models[0];
  saveLocalPrefs();
  renderModelOptions();
  send({ type: "model.set", provider: state.providerId, model: state.model });
});

els.modelSelect.addEventListener("change", () => {
  const model = els.modelSelect.value;
  if (!model) return;
  state.model = model;
  saveLocalPrefs();
  updateActiveModelLabel();
  send({ type: "model.set", provider: state.providerId, model });
});

if (els.thinkingSelect) {
  els.thinkingSelect.addEventListener("change", () => {
    applySettingsPatch({ thinkingMode: els.thinkingSelect.value });
  });
}

if (els.btnAttachFiles) {
  els.btnAttachFiles.addEventListener("click", openAttachFilesModal);
}
if (els.modalAttachFiles) {
  els.modalAttachFiles.addEventListener("click", (e) => {
    if (e.target.closest("[data-close='true']")) closeAttachFilesModal();
  });
}
if (els.attachFilesSearch) {
  els.attachFilesSearch.addEventListener("input", renderAttachFilesList);
}
if (els.btnAttachActiveFile) {
  els.btnAttachActiveFile.addEventListener("click", () => {
    const active = editor?.getActivePath?.();
    if (active && state.attachModalSelected.size < 15) {
      state.attachModalSelected.add(active);
      renderAttachFilesList();
    }
  });
}
if (els.btnAttachClearSel) {
  els.btnAttachClearSel.addEventListener("click", () => {
    state.attachModalSelected.clear();
    renderAttachFilesList();
  });
}
if (els.btnAttachApply) {
  els.btnAttachApply.addEventListener("click", () => {
    state.attachedFiles = [...state.attachModalSelected];
    renderComposerAttachments();
    closeAttachFilesModal();
    els.composerInput?.focus();
  });
}
if (els.btnAttachSendNow) {
  els.btnAttachSendNow.addEventListener("click", () => {
    const picked = [...state.attachModalSelected];
    if (picked.length === 0) return;
    closeAttachFilesModal();
    const extraText = els.composerInput?.value.trim() || "";
    if (els.composerInput) {
      els.composerInput.value = "";
      autoResize();
    }
    state.attachedFiles = [];
    renderComposerAttachments();
    sendDirectFilesToAI(picked, extraText);
  });
}

if (els.btnThinkingPill) {
  els.btnThinkingPill.addEventListener("click", () => {
    const order = ["auto", "on", "off"];
    const next = order[(order.indexOf(state.thinkingMode || "auto") + 1) % order.length];
    applySettingsPatch({ thinkingMode: next });
  });
}

if (els.btnLoopPill) {
  els.btnLoopPill.addEventListener("click", () => {
    applySettingsPatch({ autoContinue: !state.autoContinue });
  });
}

if (els.btnWebPill) {
  els.btnWebPill.addEventListener("click", () => {
    applySettingsPatch({ webSearchEnabled: !state.webSearchEnabled });
  });
}

els.confirmToggle.addEventListener("change", () => {
  applySettingsPatch({ confirmCommands: els.confirmToggle.checked });
});

if (els.memoryToggle) {
  els.memoryToggle.addEventListener("change", () => {
    applySettingsPatch({ memoryEnabled: els.memoryToggle.checked });
  });
}

if (els.webSearchToggle) {
  els.webSearchToggle.addEventListener("change", () => {
    applySettingsPatch({ webSearchEnabled: els.webSearchToggle.checked });
  });
}

if (els.autoContinueToggle) {
  els.autoContinueToggle.addEventListener("change", () => {
    applySettingsPatch({ autoContinue: els.autoContinueToggle.checked });
  });
}

function openAgentSettingsModal() {
  if (!els.modalAgentSettings) return;
  settingsPopoverApi?.close();
  syncAllSettingsUI();
  els.modalAgentSettings.hidden = false;
}

function closeAgentSettingsModal() {
  if (!els.modalAgentSettings) return;
  els.modalAgentSettings.hidden = true;
}

if (els.btnOpenAgentSettings) {
  els.btnOpenAgentSettings.addEventListener("click", openAgentSettingsModal);
}
if (els.modalAgentSettings) {
  els.modalAgentSettings.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-agent-settings") closeAgentSettingsModal();
  });
}
if (els.setAutoContinue) {
  els.setAutoContinue.addEventListener("change", () => {
    applySettingsPatch({ autoContinue: els.setAutoContinue.checked });
  });
}
if (els.setAutoStitch) {
  els.setAutoStitch.addEventListener("change", () => {
    applySettingsPatch({ autoStitch: els.setAutoStitch.checked });
  });
}
if (els.setMaxIterations) {
  els.setMaxIterations.addEventListener("change", () => {
    const v = Math.max(1, Math.min(200, parseInt(els.setMaxIterations.value, 10) || 40));
    els.setMaxIterations.value = String(v);
    applySettingsPatch({ maxIterations: v });
  });
}
if (els.setMaxLoopRounds) {
  els.setMaxLoopRounds.addEventListener("change", () => {
    const v = Math.max(1, Math.min(50, parseInt(els.setMaxLoopRounds.value, 10) || 25));
    els.setMaxLoopRounds.value = String(v);
    applySettingsPatch({ maxLoopRounds: v });
  });
}
if (els.setThinkingMode) {
  els.setThinkingMode.addEventListener("change", () => {
    applySettingsPatch({ thinkingMode: els.setThinkingMode.value });
  });
}
if (els.setReplyLanguage) {
  els.setReplyLanguage.addEventListener("change", () => {
    applySettingsPatch({ replyLanguage: els.setReplyLanguage.value });
  });
}
if (els.setMaxContext) {
  els.setMaxContext.addEventListener("change", () => {
    const v = Math.max(0, Math.min(500000, parseInt(els.setMaxContext.value, 10) || 0));
    applySettingsPatch({ maxContextChars: v });
  });
}
if (els.setMaxReadKb) {
  els.setMaxReadKb.addEventListener("change", () => {
    const v = Math.max(32, Math.min(51200, parseInt(els.setMaxReadKb.value, 10) || 3072));
    els.setMaxReadKb.value = String(v);
    applySettingsPatch({ maxReadFileKB: v });
  });
}
if (els.setMaxCmdLen) {
  els.setMaxCmdLen.addEventListener("change", () => {
    const v = Math.max(256, Math.min(65536, parseInt(els.setMaxCmdLen.value, 10) || 8192));
    els.setMaxCmdLen.value = String(v);
    applySettingsPatch({ maxCommandLength: v });
  });
}
if (els.setShellTimeout) {
  els.setShellTimeout.addEventListener("change", () => {
    const v = Math.max(5, Math.min(3600, parseInt(els.setShellTimeout.value, 10) || 180));
    els.setShellTimeout.value = String(v);
    applySettingsPatch({ shellTimeoutSec: v });
  });
}
if (els.setMaxToolOutput) {
  els.setMaxToolOutput.addEventListener("change", () => {
    const v = Math.max(2000, Math.min(200000, parseInt(els.setMaxToolOutput.value, 10) || 24000));
    els.setMaxToolOutput.value = String(v);
    applySettingsPatch({ maxToolOutputChars: v });
  });
}
if (els.setConfirmCommands) {
  els.setConfirmCommands.addEventListener("change", () => {
    applySettingsPatch({ confirmCommands: els.setConfirmCommands.checked });
  });
}
if (els.setWebSearch) {
  els.setWebSearch.addEventListener("change", () => {
    applySettingsPatch({ webSearchEnabled: els.setWebSearch.checked });
  });
}
if (els.setSkillsEnabled) {
  els.setSkillsEnabled.addEventListener("change", () => {
    applySettingsPatch({ skillsEnabled: els.setSkillsEnabled.checked });
  });
}
if (els.setMemoryEnabled) {
  els.setMemoryEnabled.addEventListener("change", () => {
    applySettingsPatch({ memoryEnabled: els.setMemoryEnabled.checked });
  });
}
if (els.setAutoWatch) {
  els.setAutoWatch.addEventListener("change", () => {
    applySettingsPatch({ autoWatchFiles: els.setAutoWatch.checked });
  });
}

if (els.btnCompactContext) {
  els.btnCompactContext.addEventListener("click", () => {
    if (state.busy) return;
    send({ type: "session.compact" });
  });
}

function openFolderModal() {
  els.folderError.hidden = true;
  els.folderError.textContent = "";
  els.folderInput.value = state.projectRoot || "";
  els.modalFolder.hidden = false;
  requestAnimationFrame(() => {
    els.folderInput.focus();
    els.folderInput.select();
  });
}

function closeFolderModal() {
  els.modalFolder.hidden = true;
}

function confirmFolderModal() {
  const path = els.folderInput.value.trim();
  if (!path) {
    els.folderError.textContent = "Path cannot be empty.";
    els.folderError.hidden = false;
    return;
  }
  send({ type: "project.set", path });
  closeFolderModal();
}

els.btnPickFolder.addEventListener("click", openFolderModal);

els.modalFolder.addEventListener("click", (e) => {
  const action = e.target?.closest?.("[data-action]")?.dataset?.action;
  if (action === "cancel") closeFolderModal();
  if (action === "confirm") confirmFolderModal();
});

els.folderInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    confirmFolderModal();
  } else if (e.key === "Escape") {
    closeFolderModal();
  }
});

els.btnRefreshTree.addEventListener("click", () => {
  tree.refresh();
});

els.btnClearChat.addEventListener("click", () => {
  send({ type: "session.clear" });
});

els.btnClearTerm.addEventListener("click", () => {
  terminal.clear();
});

if (els.btnResume) {
  els.btnResume.addEventListener("click", () => {
    if (state.busy) return;
    if (!state.memory || state.memory.status !== "interrupted") return;
    renderResumeBanner(null);
    send({ type: "chat.resume" });
  });
}

if (els.btnDismissResume) {
  els.btnDismissResume.addEventListener("click", () => {
    renderResumeBanner(null);
    send({ type: "memory.dismiss" });
  });
}

// ---------- Resizers ----------

function setupResizers() {
  if (els.resizerTree) {
    let startX = 0;
    let startW = 0;
    const onMouseMove = (e) => {
      const dx = e.clientX - startX;
      const maxTree = Math.max(200, Math.min(460, window.innerWidth - 420));
      const newW = Math.max(180, Math.min(maxTree, startW + dx));
      document.documentElement.style.setProperty("--tree-w", `${newW}px`);
    };
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      els.resizerTree.classList.remove("is-dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      saveIdeLayoutPrefs();
    };
    els.resizerTree.addEventListener("mousedown", (e) => {
      e.preventDefault();
      startX = e.clientX;
      startW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tree-w")) || 260;
      els.resizerTree.classList.add("is-dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    });
  }

  if (els.resizerChat) {
    let startX = 0;
    let startW = 0;
    const onMouseMove = (e) => {
      const dx = e.clientX - startX;
      const maxChat = Math.max(280, Math.min(640, window.innerWidth - 420));
      const newW = Math.max(280, Math.min(maxChat, startW - dx));
      document.documentElement.style.setProperty("--chat-w", `${newW}px`);
    };
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      els.resizerChat.classList.remove("is-dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      saveIdeLayoutPrefs();
    };
    els.resizerChat.addEventListener("mousedown", (e) => {
      e.preventDefault();
      startX = e.clientX;
      startW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--chat-w")) || 410;
      els.resizerChat.classList.add("is-dragging");
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    });
  }

  if (els.resizerBottom) {
    let startY = 0;
    let startH = 0;
    const onMouseMove = (e) => {
      const dy = startY - e.clientY;
      const maxH = Math.max(240, Math.floor(window.innerHeight * 0.72));
      const newH = Math.max(120, Math.min(maxH, startH + dy));
      document.documentElement.style.setProperty("--bottom-h", `${newH}px`);
    };
    const onMouseUp = () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      els.resizerBottom.classList.remove("is-dragging");
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      saveIdeLayoutPrefs();
    };
    els.resizerBottom.addEventListener("mousedown", (e) => {
      e.preventDefault();
      startY = e.clientY;
      startH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bottom-h")) || 220;
      els.resizerBottom.classList.add("is-dragging");
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    });
  }
}

// ---------- Bottom Panel / Terminal Toggle ----------

const termApi = {
  open() {
    if (window.innerWidth <= 768) {
      setChatOpen(false, { save: false });
      setSidebarOpen(false, { save: false });
    }
    document.body.dataset.termOpen = "true";
    if (els.terminalDrawer) els.terminalDrawer.dataset.open = "true";
    if (els.btnToggleTerm) {
      els.btnToggleTerm.setAttribute("aria-expanded", "true");
      els.btnToggleTerm.dataset.open = "true";
      els.btnToggleTerm.dataset.active = "true";
    }
    saveIdeLayoutPrefs();
  },
  close() {
    document.body.dataset.termOpen = "false";
    document.body.dataset.termMax = "false";
    if (els.terminalDrawer) els.terminalDrawer.dataset.open = "false";
    if (els.btnToggleTerm) {
      els.btnToggleTerm.setAttribute("aria-expanded", "false");
      els.btnToggleTerm.dataset.open = "false";
      els.btnToggleTerm.dataset.active = "false";
    }
    saveIdeLayoutPrefs();
  },
  toggle() {
    if (document.body.dataset.termOpen === "true") termApi.close();
    else {
      termApi.open();
      if (state.bottomTab === "terminal") {
        requestAnimationFrame(() => els.terminalCmdInput?.focus());
      }
    }
  },
  openTab(tabName) {
    state.bottomTab = tabName || "terminal";
    const panes = {
      terminal: els.bottomTabTerminal,
      output: els.bottomTabOutput,
      changes: els.bottomTabChanges,
    };
    const btns = {
      terminal: els.tabBtnTerminal,
      output: els.tabBtnOutput,
      changes: els.tabBtnChanges,
    };
    for (const [k, pane] of Object.entries(panes)) {
      if (pane) pane.hidden = k !== state.bottomTab;
    }
    for (const [k, btn] of Object.entries(btns)) {
      if (btn) btn.setAttribute("aria-selected", String(k === state.bottomTab));
    }
    termApi.open();
  },
  toggleMax() {
    const next = document.body.dataset.termMax !== "true";
    document.body.dataset.termMax = String(next);
    if (next) termApi.open();
  },
};

function setupTerminalToggle() {
  if (els.btnToggleTerm) {
    els.btnToggleTerm.addEventListener("click", termApi.toggle);
  }
  if (els.btnCloseTerm) {
    els.btnCloseTerm.addEventListener("click", termApi.close);
  }
  if (els.btnMaxTerm) {
    els.btnMaxTerm.addEventListener("click", termApi.toggleMax);
  }
  if (els.tabBtnTerminal) {
    els.tabBtnTerminal.addEventListener("click", () => termApi.openTab("terminal"));
  }
  if (els.tabBtnOutput) {
    els.tabBtnOutput.addEventListener("click", () => termApi.openTab("output"));
  }
  if (els.tabBtnChanges) {
    els.tabBtnChanges.addEventListener("click", () => termApi.openTab("changes"));
  }
}

// ---------- Dark / Light Theme ----------

function setupThemeToggle() {
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        "content",
        isDark ? "#1f1f1f" : "#ffffff"
      );
    }
    if (els.darkToggle) els.darkToggle.setAttribute("aria-pressed", String(isDark));
    localStorage.setItem("theme", theme);
  }

  function initTheme() {
    const saved = localStorage.getItem("theme");
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
      return;
    }
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(prefersDark ? "dark" : "light");
  }

  initTheme();

  if (els.darkToggle) {
    els.darkToggle.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark"
        ? "light"
        : "dark";
      applyTheme(next);
    });
  }
}

// ---------- Mobile File Tree Drawer ----------

function setupTreeDrawer() {
  if (els.btnToggleTree) {
    els.btnToggleTree.addEventListener("click", () => {
      setSidebarOpen(document.body.dataset.sidebarOpen !== "true");
    });
  }
  if (els.btnCloseTree) {
    els.btnCloseTree.addEventListener("click", () => setSidebarOpen(false));
  }
  if (els.drawerBackdrop) {
    els.drawerBackdrop.addEventListener("click", () => setSidebarOpen(false));
  }
}

// ---------- Tree Search Filter ----------

function setupTreeSearch() {
  if (els.treeSearch) {
    els.treeSearch.addEventListener("input", (e) => {
      tree.filter(e.target.value);
    });
  }
}

// ---------- Settings Popover ----------

function setupSettingsPopover() {
  if (!els.btnSettings || !els.settingsPopover) return;

  const setOpen = (open) => {
    els.settingsPopover.hidden = !open;
    els.btnSettings.setAttribute("aria-expanded", String(open));
  };

  els.btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(els.settingsPopover.hidden);
  });

  document.addEventListener("click", (e) => {
    if (els.settingsPopover.hidden) return;
    if (!els.settingsWrap?.contains(e.target)) {
      setOpen(false);
    }
  });

  return { close: () => setOpen(false), isOpen: () => !els.settingsPopover.hidden };
}

const settingsPopoverApi = setupSettingsPopover();

// ---------- Model Availability Tester ----------

function healthKey(providerId, model) {
  return `${providerId}:${model}`;
}

function getCurrentProvider() {
  return state.providers.find((p) => p.id === state.providerId) || null;
}

function openModelTestModal() {
  if (!els.modalModelTest) return;
  settingsPopoverApi?.close();
  renderModelTestList();
  els.modalModelTest.hidden = false;
}

function closeModelTestModal() {
  if (!els.modalModelTest) return;
  if (state.modelTesting) {
    send({ type: "model.testCancel" });
  }
  els.modalModelTest.hidden = true;
}

function updateModelTestSummary() {
  if (!els.modelTestSummary) return;
  const provider = getCurrentProvider();
  if (!provider) {
    els.modelTestSummary.textContent = "No active provider.";
    return;
  }
  let ok = 0;
  let fail = 0;
  let testing = 0;
  for (const m of provider.models) {
    const rec = state.modelHealth.get(healthKey(provider.id, m));
    if (!rec) continue;
    if (rec.status === "ok") ok++;
    else if (rec.status === "fail") fail++;
    else if (rec.status === "testing") testing++;
  }
  if (ok === 0 && fail === 0 && testing === 0) {
    els.modelTestSummary.textContent = `${provider.models.length} models ready to test.`;
    return;
  }
  const parts = [`Passed: ${ok}`, `Failed: ${fail}`];
  if (testing > 0) parts.push(`Testing: ${testing}`);
  els.modelTestSummary.textContent = parts.join(" \u00b7 ");
}

function renderModelTestList() {
  if (!els.modelTestList) return;
  const provider = getCurrentProvider();
  if (els.modelTestProvider) {
    els.modelTestProvider.textContent = provider ? provider.name : "-";
  }
  els.modelTestList.replaceChildren();
  if (!provider) {
    updateModelTestSummary();
    return;
  }

  for (const m of provider.models) {
    const rec = state.modelHealth.get(healthKey(provider.id, m));
    const status = rec?.status || "idle";

    const row = document.createElement("div");
    row.className = "model-test-row";
    row.setAttribute("role", "listitem");
    row.dataset.status = status;
    row.dataset.active = String(m === state.model);

    const left = document.createElement("div");
    left.className = "model-test-left";

    const dot = document.createElement("span");
    dot.className = "model-test-dot";
    dot.setAttribute("aria-hidden", "true");
    left.appendChild(dot);

    const meta = document.createElement("div");
    meta.className = "model-test-meta";

    const nameEl = document.createElement("span");
    nameEl.className = "model-test-name";
    nameEl.textContent = m;
    meta.appendChild(nameEl);

    const detailEl = document.createElement("span");
    detailEl.className = "model-test-detail";
    if (status === "testing") {
      detailEl.textContent = "Testing connection...";
    } else if (status === "ok") {
      detailEl.textContent = `Available \u00b7 ${rec.latencyMs}ms`;
    } else if (status === "fail") {
      detailEl.textContent = rec.error || "Failed";
      detailEl.title = rec.error || "Failed";
    } else {
      detailEl.textContent = "Not tested";
    }
    meta.appendChild(detailEl);
    left.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "model-test-actions";

    const btnOne = document.createElement("button");
    btnOne.type = "button";
    btnOne.className = "btn btn-ghost";
    btnOne.textContent = "Test";
    btnOne.disabled = state.modelTesting;
    btnOne.addEventListener("click", () => {
      send({ type: "model.test", provider: provider.id, model: m });
    });

    const btnUse = document.createElement("button");
    btnUse.type = "button";
    btnUse.className = m === state.model ? "btn btn-primary" : "btn btn-ghost";
    btnUse.textContent = m === state.model ? "Active" : "Use";
    btnUse.disabled = m === state.model;
    btnUse.addEventListener("click", () => {
      state.model = m;
      if (els.modelSelect) els.modelSelect.value = m;
      updateActiveModelLabel();
      send({ type: "model.set", provider: provider.id, model: m });
      renderModelTestList();
    });

    actions.appendChild(btnOne);
    actions.appendChild(btnUse);
    row.appendChild(left);
    row.appendChild(actions);
    els.modelTestList.appendChild(row);
  }

  if (els.btnRunModelTest) els.btnRunModelTest.disabled = state.modelTesting;
  if (els.btnStopModelTest) els.btnStopModelTest.hidden = !state.modelTesting;
  updateModelTestSummary();
}

function onModelTestStart(msg) {
  state.modelTesting = true;
  for (const m of msg.models || []) {
    state.modelHealth.set(healthKey(msg.provider, m), { status: "testing" });
  }
  renderModelTestList();
}

function onModelTestResult(msg) {
  state.modelHealth.set(healthKey(msg.provider, msg.model), {
    status: msg.ok ? "ok" : "fail",
    latencyMs: msg.latencyMs,
    error: msg.error || null,
  });
  renderModelTestList();
}

function onModelTestDone(msg) {
  state.modelTesting = false;
  const provider = state.providers.find((p) => p.id === msg.provider);
  if (provider) {
    for (const m of provider.models) {
      const k = healthKey(provider.id, m);
      if (state.modelHealth.get(k)?.status === "testing") {
        state.modelHealth.delete(k);
      }
    }
  }
  renderModelTestList();
}

if (els.btnOpenModelTest) {
  els.btnOpenModelTest.addEventListener("click", openModelTestModal);
}
if (els.modalModelTest) {
  els.modalModelTest.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-test") closeModelTestModal();
  });
}
if (els.btnRunModelTest) {
  els.btnRunModelTest.addEventListener("click", () => {
    if (!state.providerId || state.modelTesting) return;
    send({ type: "model.test", provider: state.providerId });
  });
}
if (els.btnStopModelTest) {
  els.btnStopModelTest.addEventListener("click", () => {
    send({ type: "model.testCancel" });
  });
}

// ---------- API & Model Manager Modal ----------

function openApiManagerModal() {
  if (!els.modalApiManager) return;
  settingsPopoverApi?.close();
  if (els.apiManagerError) {
    els.apiManagerError.hidden = true;
    els.apiManagerError.textContent = "";
  }
  hideApiProviderForm();
  els.modalApiManager.hidden = false;
  send({ type: "config.listEditable" });
}

function closeApiManagerModal() {
  if (!els.modalApiManager) return;
  hideApiProviderForm();
  els.modalApiManager.hidden = true;
}

function showApiProviderForm(provider = null) {
  if (!els.apiProviderForm) return;
  if (els.apiManagerError) {
    els.apiManagerError.hidden = true;
    els.apiManagerError.textContent = "";
  }
  const isEdit = Boolean(provider);
  state.editingProviderId = isEdit ? provider.id : null;
  if (els.apiFormTitle) {
    els.apiFormTitle.textContent = isEdit
      ? `Edit API: ${provider.name}`
      : "Add API Provider";
  }
  if (els.apiFormId) els.apiFormId.value = isEdit ? provider.id : "";
  if (els.apiFormName) els.apiFormName.value = isEdit ? provider.name : "";
  if (els.apiFormType) {
    els.apiFormType.value = isEdit ? provider.type : "openai-compatible";
  }
  if (els.apiFormBaseUrl) els.apiFormBaseUrl.value = isEdit ? provider.baseUrl : "";
  if (els.apiFormApiKey) {
    els.apiFormApiKey.value = "";
    els.apiFormApiKey.placeholder = isEdit
      ? provider.hasApiKey
        ? `Leave blank to keep (${provider.apiKeyMask})`
        : "Enter API key to enable"
      : "sk-...";
  }
  if (els.apiClearKeyWrap) els.apiClearKeyWrap.hidden = !isEdit || !provider.hasApiKey;
  if (els.apiFormClearKey) els.apiFormClearKey.checked = false;
  if (els.apiFormModels) {
    els.apiFormModels.value = isEdit ? (provider.models || []).join(", ") : "";
  }
  if (els.apiFormTextProtocol) {
    els.apiFormTextProtocol.checked = isEdit ? Boolean(provider.textProtocol) : false;
  }
  els.apiProviderForm.hidden = false;
  requestAnimationFrame(() => els.apiFormId?.focus());
}

function hideApiProviderForm() {
  state.editingProviderId = null;
  if (els.apiProviderForm) els.apiProviderForm.hidden = true;
}

function parseModelsInput(raw) {
  return String(raw || "")
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderApiManager() {
  if (!els.apiProviderList) return;
  const list = state.editableProviders || [];
  if (els.apiManagerCount) {
    els.apiManagerCount.textContent = `${list.length} API`;
  }
  els.apiProviderList.replaceChildren();

  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "memory-empty";
    empty.textContent = "Loading APIs & models...";
    els.apiProviderList.appendChild(empty);
    return;
  }

  for (const p of list) {
    const card = document.createElement("div");
    card.className = "api-card";
    card.setAttribute("role", "listitem");
    card.dataset.active = String(p.id === state.providerId);

    const head = document.createElement("div");
    head.className = "api-card-head";

    const info = document.createElement("div");
    info.className = "api-card-info";

    const titleRow = document.createElement("div");
    titleRow.className = "api-card-title-row";

    const nameEl = document.createElement("span");
    nameEl.className = "api-card-name";
    nameEl.textContent = p.name;
    titleRow.appendChild(nameEl);

    const idBadge = document.createElement("span");
    idBadge.className = "api-card-id";
    idBadge.textContent = p.id;
    titleRow.appendChild(idBadge);

    const typeBadge = document.createElement("span");
    typeBadge.className = "api-card-type";
    typeBadge.textContent = p.type;
    titleRow.appendChild(typeBadge);

    const keyBadge = document.createElement("span");
    keyBadge.className = `api-card-key ${p.hasApiKey ? "is-ok" : "is-empty"}`;
    keyBadge.textContent = p.hasApiKey ? `Key: ${p.apiKeyMask}` : "No key (disabled)";
    titleRow.appendChild(keyBadge);

    info.appendChild(titleRow);

    const urlEl = document.createElement("div");
    urlEl.className = "api-card-url";
    urlEl.textContent = p.baseUrl;
    urlEl.title = p.baseUrl;
    info.appendChild(urlEl);

    const actions = document.createElement("div");
    actions.className = "api-card-actions";

    const btnEdit = document.createElement("button");
    btnEdit.type = "button";
    btnEdit.className = "btn btn-ghost";
    btnEdit.textContent = "Edit";
    btnEdit.addEventListener("click", () => showApiProviderForm(p));

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "btn btn-danger-ghost";
    btnDel.textContent = "Delete";
    btnDel.disabled = list.length <= 1;
    btnDel.addEventListener("click", () => {
      send({ type: "config.providerDelete", id: p.id });
    });

    actions.appendChild(btnEdit);
    actions.appendChild(btnDel);
    head.appendChild(info);
    head.appendChild(actions);
    card.appendChild(head);

    // Models section
    const modelsWrap = document.createElement("div");
    modelsWrap.className = "api-models-wrap";

    const chips = document.createElement("div");
    chips.className = "api-models-chips";

    for (const m of p.models || []) {
      const chip = document.createElement("span");
      chip.className = "api-model-chip";
      chip.dataset.selected = String(p.id === state.providerId && m === state.model);

      const label = document.createElement("span");
      label.textContent = m;
      chip.appendChild(label);

      const btnRename = document.createElement("button");
      btnRename.type = "button";
      btnRename.className = "api-chip-btn";
      btnRename.title = "Rename model";
      btnRename.setAttribute("aria-label", `Rename ${m}`);
      btnRename.textContent = "\u270E";
      btnRename.addEventListener("click", async () => {
        const next = await openInlinePrompt({
          title: `Rename Model (${p.name})`,
          hint: "Enter the new model name/ID.",
          value: m,
          placeholder: m,
        });
        const clean = String(next || "").trim();
        if (clean && clean !== m) {
          send({ type: "config.modelUpdate", provider: p.id, oldModel: m, newModel: clean });
        }
      });

      const btnRemove = document.createElement("button");
      btnRemove.type = "button";
      btnRemove.className = "api-chip-btn is-del";
      btnRemove.title = "Delete model";
      btnRemove.setAttribute("aria-label", `Delete ${m}`);
      btnRemove.textContent = "\u00d7";
      btnRemove.disabled = (p.models || []).length <= 1;
      btnRemove.addEventListener("click", () => {
        send({ type: "config.modelDelete", provider: p.id, model: m });
      });

      chip.appendChild(btnRename);
      chip.appendChild(btnRemove);
      chips.appendChild(chip);
    }

    const addRow = document.createElement("form");
    addRow.className = "api-model-add-row";
    const addInput = document.createElement("input");
    addInput.type = "text";
    addInput.placeholder = `Add model to ${p.name}...`;
    addInput.maxLength = 128;
    addInput.autocomplete = "off";
    const addBtn = document.createElement("button");
    addBtn.type = "submit";
    addBtn.className = "btn btn-ghost";
    addBtn.textContent = "+ Model";
    addRow.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = addInput.value.trim();
      if (!val) return;
      send({ type: "config.modelAdd", provider: p.id, model: val });
      addInput.value = "";
    });
    addRow.appendChild(addInput);
    addRow.appendChild(addBtn);

    modelsWrap.appendChild(chips);
    modelsWrap.appendChild(addRow);
    card.appendChild(modelsWrap);
    els.apiProviderList.appendChild(card);
  }
}

if (els.btnOpenApiManager) {
  els.btnOpenApiManager.addEventListener("click", openApiManagerModal);
}
if (els.modalApiManager) {
  els.modalApiManager.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-api-manager") closeApiManagerModal();
  });
}
if (els.btnNewProvider) {
  els.btnNewProvider.addEventListener("click", () => showApiProviderForm(null));
}
if (els.btnCancelProvider) {
  els.btnCancelProvider.addEventListener("click", hideApiProviderForm);
}
if (els.apiProviderForm) {
  els.apiProviderForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = els.apiFormId?.value.trim();
    const name = els.apiFormName?.value.trim();
    const providerType = els.apiFormType?.value || "openai-compatible";
    const baseUrl = els.apiFormBaseUrl?.value.trim();
    const apiKey = els.apiFormApiKey?.value.trim() || "";
    const clearApiKey = Boolean(els.apiFormClearKey?.checked);
    const models = parseModelsInput(els.apiFormModels?.value);
    const textProtocol = Boolean(els.apiFormTextProtocol?.checked);

    if (!id || !name || !baseUrl || models.length === 0) {
      if (els.apiManagerError) {
        els.apiManagerError.textContent = "ID, Name, Base URL, and at least 1 model are required.";
        els.apiManagerError.hidden = false;
      }
      return;
    }

    const payload = {
      type: "config.providerSave",
      id,
      name,
      providerType,
      baseUrl,
      models,
      textProtocol,
    };
    if (state.editingProviderId) payload.originalId = state.editingProviderId;
    if (apiKey) payload.apiKey = apiKey;
    if (clearApiKey) payload.clearApiKey = true;

    send(payload);
  });
}

// ---------- Memory Manager Modal ----------

function setProjectNotes(notes) {
  state.projectNotes = Array.isArray(notes) ? notes : [];
  const count = state.projectNotes.length;
  if (els.memoryCountBadge) {
    els.memoryCountBadge.textContent = String(count);
    els.memoryCountBadge.hidden = count === 0;
  }
  if (els.activityMemoryBadge) {
    els.activityMemoryBadge.textContent = String(count);
    els.activityMemoryBadge.hidden = count === 0;
  }
  renderMemoryModal();
}

function openMemoryModal() {
  if (!els.modalMemory) return;
  settingsPopoverApi?.close();
  state.editingNoteId = null;
  renderMemoryModal();
  els.modalMemory.hidden = false;
  requestAnimationFrame(() => els.memoryNoteInput?.focus());
}

function closeMemoryModal() {
  if (!els.modalMemory) return;
  state.editingNoteId = null;
  els.modalMemory.hidden = true;
}

function renderMemoryModal() {
  if (els.memoryStatusPill) {
    els.memoryStatusPill.textContent = state.memoryEnabled ? "Active" : "Disabled";
  }

  if (els.memoryNotesList) {
    els.memoryNotesList.replaceChildren();
    if (els.btnClearMemoryNotes) {
      els.btnClearMemoryNotes.hidden = state.projectNotes.length === 0;
    }

    if (state.projectNotes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "memory-empty";
      empty.textContent = state.projectRoot
        ? "No memory notes for this project yet."
        : "Select a project folder first to save memory.";
      els.memoryNotesList.appendChild(empty);
    } else {
      for (const note of state.projectNotes) {
        const row = document.createElement("div");
        row.className = "memory-note-row";
        row.setAttribute("role", "listitem");

        const main = document.createElement("div");
        main.className = "memory-note-main";

        const isEditing = state.editingNoteId === note.id;
        let editInput = null;

        if (isEditing) {
          editInput = document.createElement("input");
          editInput.type = "text";
          editInput.className = "memory-note-edit";
          editInput.maxLength = 500;
          editInput.value = note.text;
          editInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              saveEdit();
            } else if (e.key === "Escape") {
              e.stopPropagation();
              state.editingNoteId = null;
              renderMemoryModal();
            }
          });
          main.appendChild(editInput);
        } else {
          const textEl = document.createElement("div");
          textEl.className = "memory-note-text";
          textEl.textContent = note.text;
          main.appendChild(textEl);
        }

        const meta = document.createElement("div");
        meta.className = "memory-note-meta";
        const src = document.createElement("span");
        src.className = "memory-source-badge";
        src.dataset.source = note.source || "user";
        src.textContent = note.source === "agent" ? "AI" : "User";
        meta.appendChild(src);
        main.appendChild(meta);

        const actions = document.createElement("div");
        actions.className = "memory-note-actions";

        function saveEdit() {
          const next = editInput?.value.trim();
          state.editingNoteId = null;
          if (next && next !== note.text) {
            send({ type: "memory.noteUpdate", id: note.id, text: next });
          } else {
            renderMemoryModal();
          }
        }

        if (isEditing) {
          const btnSave = document.createElement("button");
          btnSave.type = "button";
          btnSave.className = "btn btn-primary";
          btnSave.textContent = "Save";
          btnSave.addEventListener("click", saveEdit);

          const btnCancelEdit = document.createElement("button");
          btnCancelEdit.type = "button";
          btnCancelEdit.className = "btn btn-ghost";
          btnCancelEdit.textContent = "Cancel";
          btnCancelEdit.addEventListener("click", () => {
            state.editingNoteId = null;
            renderMemoryModal();
          });

          actions.appendChild(btnCancelEdit);
          actions.appendChild(btnSave);
        } else {
          const btnEdit = document.createElement("button");
          btnEdit.type = "button";
          btnEdit.className = "btn btn-ghost";
          btnEdit.textContent = "Edit";
          btnEdit.addEventListener("click", () => {
            state.editingNoteId = note.id;
            renderMemoryModal();
          });

          const btnDel = document.createElement("button");
          btnDel.type = "button";
          btnDel.className = "btn btn-danger-ghost";
          btnDel.textContent = "Delete";
          btnDel.addEventListener("click", () => {
            send({ type: "memory.noteDelete", id: note.id });
          });

          actions.appendChild(btnEdit);
          actions.appendChild(btnDel);
        }

        row.appendChild(main);
        row.appendChild(actions);
        els.memoryNotesList.appendChild(row);
        if (editInput) requestAnimationFrame(() => editInput.focus());
      }
    }
  }

  if (els.memoryTaskBox) {
    els.memoryTaskBox.replaceChildren();
    const mem = state.memory;
    if (!state.memoryEnabled) {
      const empty = document.createElement("div");
      empty.className = "memory-empty";
      empty.textContent = "Memory is disabled. Enable it in Settings to save task progress.";
      els.memoryTaskBox.appendChild(empty);
      return;
    }
    if (!mem || mem.status !== "interrupted") {
      const empty = document.createElement("div");
      empty.className = "memory-empty";
      empty.textContent = "No interrupted tasks right now.";
      els.memoryTaskBox.appendChild(empty);
      return;
    }

    const card = document.createElement("div");
    card.className = "memory-task-card";

    const goal = document.createElement("div");
    goal.className = "memory-task-goal";
    goal.textContent = mem.goal || "(no goal)";
    card.appendChild(goal);

    const sub = document.createElement("div");
    sub.className = "memory-task-sub";
    const reasonLabel = RESUME_REASON_LABEL[mem.reason] || "Task interrupted";
    sub.textContent = `${reasonLabel} \u00b7 ${mem.stepCount || 0} steps saved`;
    card.appendChild(sub);

    if (mem.lastError) {
      const errEl = document.createElement("div");
      errEl.className = "memory-task-error";
      errEl.textContent = mem.lastError;
      card.appendChild(errEl);
    }

    if (Array.isArray(mem.changedFiles) && mem.changedFiles.length > 0) {
      const filesWrap = document.createElement("div");
      filesWrap.className = "memory-files";
      for (const f of mem.changedFiles) {
        const pill = document.createElement("span");
        pill.className = "memory-file-pill";
        pill.textContent = f;
        filesWrap.appendChild(pill);
      }
      card.appendChild(filesWrap);
    }

    if (Array.isArray(mem.steps) && mem.steps.length > 0) {
      const stepsWrap = document.createElement("div");
      stepsWrap.className = "memory-steps";
      for (const s of mem.steps) {
        const item = document.createElement("div");
        item.className = "memory-step-item";
        const badge = document.createElement("span");
        badge.className = s.ok === false ? "memory-step-status is-fail" : "memory-step-status";
        badge.textContent = s.ok === false ? "ERR" : "OK";
        const txt = document.createElement("span");
        txt.textContent = s.target ? `${s.name}: ${s.target}` : s.name;
        item.appendChild(badge);
        item.appendChild(txt);
        stepsWrap.appendChild(item);
      }
      card.appendChild(stepsWrap);
    }

    const actions = document.createElement("div");
    actions.className = "memory-task-actions";

    const btnDismiss = document.createElement("button");
    btnDismiss.type = "button";
    btnDismiss.className = "btn btn-ghost";
    btnDismiss.textContent = "Dismiss";
    btnDismiss.addEventListener("click", () => {
      renderResumeBanner(null);
      renderMemoryModal();
      send({ type: "memory.dismiss" });
    });

    const btnResumeNow = document.createElement("button");
    btnResumeNow.type = "button";
    btnResumeNow.className = "btn btn-primary";
    btnResumeNow.textContent = "Resume";
    btnResumeNow.disabled = state.busy;
    btnResumeNow.addEventListener("click", () => {
      closeMemoryModal();
      renderResumeBanner(null);
      send({ type: "chat.resume" });
    });

    actions.appendChild(btnDismiss);
    actions.appendChild(btnResumeNow);
    card.appendChild(actions);
    els.memoryTaskBox.appendChild(card);
  }
}

if (els.btnOpenMemory) {
  els.btnOpenMemory.addEventListener("click", openMemoryModal);
}
if (els.modalMemory) {
  els.modalMemory.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-memory") closeMemoryModal();
  });
}
if (els.memoryNoteForm) {
  els.memoryNoteForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.memoryNoteInput?.value.trim();
    if (!text) return;
    send({ type: "memory.noteAdd", text });
    els.memoryNoteInput.value = "";
  });
}
if (els.btnClearMemoryNotes) {
  els.btnClearMemoryNotes.addEventListener("click", () => {
    send({ type: "memory.notesClear" });
  });
}

// ---------- Skills Manager Modal ----------

function setSkills(skills) {
  state.skills = Array.isArray(skills) ? skills : [];
  const activeCount = state.skills.filter((s) => s.enabled).length;
  if (els.skillsCountBadge) {
    els.skillsCountBadge.textContent = String(activeCount);
    els.skillsCountBadge.hidden = activeCount === 0;
  }
  if (els.activitySkillsBadge) {
    els.activitySkillsBadge.textContent = String(activeCount);
    els.activitySkillsBadge.hidden = activeCount === 0;
  }
  if (els.skillsActivePill) {
    els.skillsActivePill.textContent = `${activeCount} active`;
  }
  renderSkillsList();
}

function setSkillStatus(text, kind = "info") {
  if (!els.skillInstallStatus) return;
  if (!text) {
    els.skillInstallStatus.hidden = true;
    els.skillInstallStatus.textContent = "";
    return;
  }
  els.skillInstallStatus.dataset.kind = kind;
  els.skillInstallStatus.textContent = text;
  els.skillInstallStatus.hidden = false;
}

function openSkillsModal() {
  if (!els.modalSkills) return;
  settingsPopoverApi?.close();
  if (els.skillPreviewBox) els.skillPreviewBox.hidden = true;
  renderSkillsList();
  els.modalSkills.hidden = false;
  send({ type: "skills.list" });
  requestAnimationFrame(() => els.skillInstallInput?.focus());
}

function closeSkillsModal() {
  if (!els.modalSkills) return;
  els.modalSkills.hidden = true;
}

function onSkillsInstalling(msg) {
  state.skillsInstalling = true;
  if (els.btnInstallSkill) {
    els.btnInstallSkill.disabled = true;
    els.btnInstallSkill.textContent = "Installing...";
  }
  setSkillStatus(`Downloading & scanning SKILL.md from ${msg.source}...`, "info");
}

function onSkillsInstalled(msg) {
  state.skillsInstalling = false;
  if (els.btnInstallSkill) {
    els.btnInstallSkill.disabled = false;
    els.btnInstallSkill.textContent = "Install";
  }
  if (msg.ok) {
    setSkills(msg.skills || []);
    const names = (msg.installed || []).map((s) => s.name).join(", ");
    setSkillStatus(`Installed ${msg.installed?.length || 0} skill(s): ${names}`, "ok");
    if (els.skillInstallInput) els.skillInstallInput.value = "";
  } else {
    setSkillStatus(msg.error || "Failed to install skill.", "error");
  }
}

function onSkillsCreated(msg) {
  if (msg.ok) {
    setSkills(msg.skills || []);
    if (els.skillCreateForm) {
      els.skillCreateForm.reset();
      els.skillCreateForm.hidden = true;
    }
    setSkillStatus(`Skill "${msg.skill?.name || ""}" created.`, "ok");
  } else {
    setSkillStatus(msg.error || "Failed to create skill.", "error");
  }
}

function onSkillsContent(msg) {
  if (!els.skillPreviewBox || !els.skillPreviewPre) return;
  if (!msg.ok) {
    setSkillStatus(msg.error || "Failed to read skill contents.", "error");
    return;
  }
  if (els.skillPreviewTitle) {
    els.skillPreviewTitle.textContent = `${msg.name} (${msg.file || "SKILL.md"})`;
  }
  els.skillPreviewPre.textContent = msg.content || "";
  els.skillPreviewBox.hidden = false;
}

function renderSkillsList() {
  if (!els.skillsList) return;
  els.skillsList.replaceChildren();

  if (state.skills.length === 0) {
    const empty = document.createElement("div");
    empty.className = "memory-empty";
    empty.textContent =
      "No skills installed yet. Install from GitHub (e.g. https://github.com/morluto/rea) or create your own.";
    els.skillsList.appendChild(empty);
    return;
  }

  for (const skill of state.skills) {
    const row = document.createElement("div");
    row.className = "skill-row";
    row.setAttribute("role", "listitem");
    row.dataset.enabled = String(Boolean(skill.enabled));

    const main = document.createElement("div");
    main.className = "skill-main";

    const headLine = document.createElement("div");
    headLine.className = "skill-head-line";

    const nameEl = document.createElement("span");
    nameEl.className = "skill-name";
    nameEl.textContent = skill.name;
    headLine.appendChild(nameEl);

    const scopeBadge = document.createElement("span");
    scopeBadge.className = "memory-source-badge";
    scopeBadge.dataset.source = skill.scope === "project" ? "agent" : "user";
    scopeBadge.textContent = skill.scope === "project" ? "Project" : "Global";
    headLine.appendChild(scopeBadge);

    if (Array.isArray(skill.files) && skill.files.length > 0) {
      const filesBadge = document.createElement("span");
      filesBadge.className = "memory-source-badge";
      filesBadge.textContent = `${skill.files.length} file`;
      headLine.appendChild(filesBadge);
    }

    main.appendChild(headLine);

    const descEl = document.createElement("div");
    descEl.className = "skill-desc";
    descEl.textContent = skill.description || "";
    main.appendChild(descEl);

    if (skill.sourceUrl && skill.sourceUrl !== "custom") {
      const srcEl = document.createElement("div");
      srcEl.className = "skill-source";
      srcEl.textContent = skill.sourceUrl;
      main.appendChild(srcEl);
    }

    const actions = document.createElement("div");
    actions.className = "memory-note-actions";

    const btnToggle = document.createElement("button");
    btnToggle.type = "button";
    btnToggle.className = skill.enabled ? "btn btn-primary" : "btn btn-ghost";
    btnToggle.textContent = skill.enabled ? "Active" : "Disabled";
    btnToggle.addEventListener("click", () => {
      send({ type: "skills.toggle", id: skill.id, enabled: !skill.enabled });
    });
    actions.appendChild(btnToggle);

    const btnView = document.createElement("button");
    btnView.type = "button";
    btnView.className = "btn btn-ghost";
    btnView.textContent = "View";
    btnView.addEventListener("click", () => {
      send({ type: "skills.read", id: skill.id });
    });
    actions.appendChild(btnView);

    if (skill.removable) {
      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "btn btn-danger-ghost";
      btnDel.textContent = "Delete";
      btnDel.addEventListener("click", () => {
        send({ type: "skills.delete", id: skill.id });
      });
      actions.appendChild(btnDel);
    }

    row.appendChild(main);
    row.appendChild(actions);
    els.skillsList.appendChild(row);
  }
}

if (els.btnOpenSkills) {
  els.btnOpenSkills.addEventListener("click", openSkillsModal);
}
if (els.modalSkills) {
  els.modalSkills.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-skills") closeSkillsModal();
  });
}
if (els.skillInstallForm) {
  els.skillInstallForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.skillsInstalling) return;
    const source = els.skillInstallInput?.value.trim();
    if (!source) return;
    send({ type: "skills.install", source });
  });
}
if (els.btnRefreshSkills) {
  els.btnRefreshSkills.addEventListener("click", () => {
    send({ type: "skills.list" });
  });
}
if (els.btnToggleCreateSkill && els.skillCreateForm) {
  els.btnToggleCreateSkill.addEventListener("click", () => {
    els.skillCreateForm.hidden = !els.skillCreateForm.hidden;
    if (!els.skillCreateForm.hidden) {
      requestAnimationFrame(() => els.skillCreateName?.focus());
    }
  });
}
if (els.btnCancelCreateSkill && els.skillCreateForm) {
  els.btnCancelCreateSkill.addEventListener("click", () => {
    els.skillCreateForm.hidden = true;
  });
}
if (els.skillCreateForm) {
  els.skillCreateForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = els.skillCreateName?.value.trim();
    const description = els.skillCreateDesc?.value.trim() || "";
    const instructions = els.skillCreateBody?.value.trim();
    if (!name || !instructions) {
      setSkillStatus("Skill name and instructions are required.", "error");
      return;
    }
    send({ type: "skills.create", name, description, instructions });
  });
}
if (els.btnCloseSkillPreview && els.skillPreviewBox) {
  els.btnCloseSkillPreview.addEventListener("click", () => {
    els.skillPreviewBox.hidden = true;
  });
}

// ---------- Export Chat Menu ----------

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setupExportMenu() {
  if (!els.btnExportChat || !els.exportMenu) return null;

  const setOpen = (open) => {
    els.exportMenu.hidden = !open;
    els.btnExportChat.setAttribute("aria-expanded", String(open));
  };

  els.btnExportChat.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(els.exportMenu.hidden);
  });

  els.exportMenu.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("[data-export]");
    if (!btn) return;
    const format = btn.dataset.export;

    if (!chat.hasMessages()) {
      setOpen(false);
      chat.addError("No conversation to export yet.");
      return;
    }

    const meta = {
      projectRoot: state.projectRoot,
      providerId: state.providerId,
      model: state.model,
      mode: state.mode,
    };
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

    if (format === "md") {
      triggerDownload(
        `chat-export-${stamp}.md`,
        chat.exportMarkdown(meta),
        "text/markdown;charset=utf-8"
      );
      setOpen(false);
    } else if (format === "json") {
      triggerDownload(
        `chat-export-${stamp}.json`,
        chat.exportJson(meta),
        "application/json;charset=utf-8"
      );
      setOpen(false);
    } else if (format === "copy") {
      navigator.clipboard?.writeText(chat.exportMarkdown(meta)).then(() => {
        if (els.exportCopyLabel) els.exportCopyLabel.textContent = "Copied!";
        setTimeout(() => {
          if (els.exportCopyLabel) els.exportCopyLabel.textContent = "Copy Markdown";
          setOpen(false);
        }, 900);
      });
    }
  });

  document.addEventListener("click", (e) => {
    if (els.exportMenu.hidden) return;
    if (!els.exportWrap?.contains(e.target)) {
      setOpen(false);
    }
  });

  return { close: () => setOpen(false), isOpen: () => !els.exportMenu.hidden };
}

const exportMenuApi = setupExportMenu();

const FILE_MUTATION_TOOLS = new Set([
  "write_file",
  "append_file",
  "edit_file",
  "multi_edit",
  "replace_lines",
  "insert_lines",
  "delete_lines",
  "delete_file",
  "undo_file",
]);

const IDE_LAYOUT_KEY = "ai_ide_layout_v1";

function saveIdeLayoutPrefs() {
  try {
    const cs = getComputedStyle(document.documentElement);
    localStorage.setItem(
      IDE_LAYOUT_KEY,
      JSON.stringify({
        sidebarOpen: document.body.dataset.sidebarOpen !== "false",
        chatOpen: document.body.dataset.chatOpen !== "false",
        termOpen: document.body.dataset.termOpen === "true",
        treeW: cs.getPropertyValue("--tree-w").trim(),
        chatW: cs.getPropertyValue("--chat-w").trim(),
        bottomH: cs.getPropertyValue("--bottom-h").trim(),
      })
    );
  } catch {}
}

function restoreIdeLayoutPrefs() {
  try {
    const raw = localStorage.getItem(IDE_LAYOUT_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    const treeN = parseInt(p.treeW, 10);
    if (!Number.isNaN(treeN)) {
      document.documentElement.style.setProperty("--tree-w", `${Math.max(180, Math.min(460, treeN))}px`);
    }
    const chatN = parseInt(p.chatW, 10);
    if (!Number.isNaN(chatN)) {
      document.documentElement.style.setProperty("--chat-w", `${Math.max(280, Math.min(600, chatN))}px`);
    }
    const bottomN = parseInt(p.bottomH, 10);
    if (!Number.isNaN(bottomN)) {
      document.documentElement.style.setProperty("--bottom-h", `${Math.max(120, Math.min(500, bottomN))}px`);
    }
    const isMobile = window.innerWidth <= 768;
    setSidebarOpen(isMobile ? false : p.sidebarOpen !== false, { save: false });
    setChatOpen(p.chatOpen !== false, { save: false });
    if (p.termOpen) termApi.open();
  } catch {}
}

function setSidebarOpen(open, { save = true } = {}) {
  const isOpen = Boolean(open);
  document.body.dataset.sidebarOpen = String(isOpen);
  if (els.workspace) els.workspace.dataset.treeOpen = String(isOpen);
  if (els.drawerBackdrop) {
    const showBackdrop =
      isOpen && window.innerWidth <= 768 && document.body.dataset.view === "ide";
    els.drawerBackdrop.hidden = !showBackdrop;
  }
  if (els.btnToggleTree) {
    els.btnToggleTree.setAttribute("aria-expanded", String(isOpen));
  }
  if (els.btnToggleSidebar) {
    els.btnToggleSidebar.dataset.active = String(isOpen);
  }
  if (save) saveIdeLayoutPrefs();
}

function setChatOpen(open, { save = true } = {}) {
  const isOpen = Boolean(open);
  document.body.dataset.chatOpen = String(isOpen);
  if (!isOpen) document.body.dataset.chatMax = "false";
  if (isOpen && window.innerWidth <= 768) {
    setSidebarOpen(false, { save: false });
  }
  if (els.btnToggleChatPanel) {
    els.btnToggleChatPanel.dataset.active = String(isOpen);
  }
  if (save) saveIdeLayoutPrefs();
}

function setChatMaximized(max) {
  const next = Boolean(max);
  document.body.dataset.chatMax = String(next);
  if (next) setChatOpen(true);
}

function switchSidebarView(view) {
  state.sidebarView = view;
  const isExplorer = view === "explorer";
  if (els.sidebarExplorerView) els.sidebarExplorerView.hidden = !isExplorer;
  if (els.sidebarSearchView) els.sidebarSearchView.hidden = isExplorer;
  if (els.sidebarTitle) els.sidebarTitle.textContent = isExplorer ? "Explorer" : "Search";
  if (els.activityExplorer) els.activityExplorer.dataset.active = String(isExplorer);
  if (els.activitySearch) els.activitySearch.dataset.active = String(!isExplorer);
  setSidebarOpen(true);
  if (!isExplorer) {
    requestAnimationFrame(() => els.globalSearchInput?.focus());
  }
}

function updateStatusMode() {
  if (!els.statusMode) return;
  const map = { plan: "Plan", write: "Write", full: "Full" };
  els.statusMode.textContent = `Mode: ${map[state.mode] || state.mode}`;
}

function openFileInIde(path, line = null) {
  if (!path) return;
  if (document.body.dataset.chatMax === "true") {
    setChatMaximized(false);
  }
  if (window.innerWidth <= 768) {
    setChatOpen(false, { save: false });
    setSidebarOpen(false, { save: false });
  }
  editor.openFile(path, { line });
}

function renderOpenEditorsSidebar(edState) {
  if (!els.openEditorsSection || !els.openEditorsList) return;
  const tabs = edState?.tabs || [];
  els.openEditorsSection.hidden = tabs.length === 0;
  els.openEditorsList.replaceChildren();

  for (const tab of tabs) {
    const lang = detectLanguageFromPath(tab.name);
    const row = document.createElement("div");
    row.className = tab.path === edState.activePath ? "open-editor-row is-active" : "open-editor-row";
    row.title = tab.path;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "open-editor-close";
    closeBtn.textContent = tab.dirty ? "\u25CF" : "\u00D7";
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      editor.closeTab(tab.path);
    });
    row.appendChild(closeBtn);

    const badge = document.createElement("span");
    badge.className = "file-badge";
    badge.textContent = lang.badge;
    badge.style.color = lang.color;
    row.appendChild(badge);

    const nameEl = document.createElement("span");
    nameEl.className = "open-editor-name";
    nameEl.textContent = tab.name;
    row.appendChild(nameEl);

    row.addEventListener("click", () => editor.activateTab(tab.path));
    els.openEditorsList.appendChild(row);
  }
}

function appendIdeOutput(tag, text) {
  if (!els.ideOutputLog || !text) return;
  const line = document.createElement("div");
  line.className = "output-line";
  const ts = document.createElement("span");
  ts.className = "output-ts";
  ts.textContent = new Date().toTimeString().slice(0, 8);
  const tagEl = document.createElement("span");
  tagEl.className = "output-tag";
  tagEl.textContent = `[${tag}]`;
  const msgEl = document.createElement("span");
  msgEl.textContent = text;
  line.append(ts, tagEl, msgEl);
  els.ideOutputLog.appendChild(line);
  while (els.ideOutputLog.children.length > 250) {
    els.ideOutputLog.firstElementChild.remove();
  }
  els.ideOutputLog.scrollTop = els.ideOutputLog.scrollHeight;
}

function recordIdeChangedFile(filePath, toolName) {
  const clean = String(filePath || "").replace(/\\/g, "/");
  if (!clean) return;
  const idx = state.changedFiles.findIndex((f) => f.path === clean);
  const rec = { path: clean, tool: toolName || "edit", at: new Date().toTimeString().slice(0, 8) };
  if (idx >= 0) state.changedFiles.splice(idx, 1);
  state.changedFiles.unshift(rec);
  if (state.changedFiles.length > 50) state.changedFiles.length = 50;
  renderIdeChangedFiles();
}

function renderIdeChangedFiles() {
  if (els.changesCountBadge) {
    els.changesCountBadge.textContent = String(state.changedFiles.length);
    els.changesCountBadge.hidden = state.changedFiles.length === 0;
  }

  if (els.ideChangedFiles) {
    els.ideChangedFiles.replaceChildren();
    if (state.changedFiles.length === 0) {
      const empty = document.createElement("div");
      empty.className = "term-empty";
      empty.textContent = "No files modified by AI in this session.";
      els.ideChangedFiles.appendChild(empty);
    } else {
      for (const item of state.changedFiles) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "changed-file-row";
        row.title = "Click to view diff & revert";
        row.addEventListener("click", () => openFileDiffModal(item.path));
        const left = document.createElement("span");
        left.textContent = item.path;
        const right = document.createElement("span");
        right.className = "output-ts";
        right.textContent = `${item.tool} \u00b7 ${item.at} \u00b7 Diff`;
        row.append(left, right);
        els.ideChangedFiles.appendChild(row);
      }
    }
  }

  if (els.welcomeRecentWrap && els.welcomeRecentFiles) {
    els.welcomeRecentFiles.replaceChildren();
    els.welcomeRecentWrap.hidden = state.changedFiles.length === 0;
    for (const item of state.changedFiles.slice(0, 6)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "welcome-recent-item";
      btn.textContent = `${item.path} (${item.tool})`;
      btn.addEventListener("click", () => openFileInIde(item.path));
      els.welcomeRecentFiles.appendChild(btn);
    }
  }
}

function onFileSavedNotification(msg) {
  if (!msg.ok) {
    chat.addError(msg.error || `Failed to save ${msg.path}`);
    return;
  }
  appendIdeOutput("SAVE", `Saved: ${msg.path}`);
}

function onFileCreated(msg) {
  if (!msg.ok) {
    chat.addError(msg.error || `Failed to create ${msg.path}`);
    return;
  }
  state.allFilesLoaded = false;
  tree.refresh();
  if (msg.kind === "file") {
    openFileInIde(msg.path);
  }
}

function onFileDeleted(msg) {
  if (!msg.ok) {
    chat.addError(msg.error || `Failed to delete ${msg.path}`);
    return;
  }
  state.allFilesLoaded = false;
  editor.handleFileDeleted(msg.path);
  tree.refresh();
}

function onFileRenamed(msg) {
  if (!msg.ok) {
    chat.addError(msg.error || "Failed to rename item.");
    return;
  }
  state.allFilesLoaded = false;
  editor.handleFileRenamed(msg.oldPath, msg.newPath);
  tree.refresh();
}

function onFileAllList(msg) {
  if (!msg.ok) return;
  state.allFiles = msg.files || [];
  state.allFilesLoaded = true;
  if (els.modalQuickOpen && !els.modalQuickOpen.hidden && state.quickOpenMode === "files") {
    renderQuickOpenList();
  }
  if (els.modalAttachFiles && !els.modalAttachFiles.hidden) {
    renderAttachFilesList();
  }
  if (state.pendingSuggestAfterList) {
    state.pendingSuggestAfterList = false;
    injectSuggestedFileBar();
  }
}

function renderGlobalSearchResults(msg) {
  if (!els.globalSearchSummary || !els.globalSearchResults) return;
  els.globalSearchResults.replaceChildren();
  if (!msg.ok) {
    els.globalSearchSummary.textContent = msg.error || "Search failed.";
    return;
  }
  const matches = msg.matches || [];
  els.globalSearchSummary.textContent = `${msg.count || 0} result(s) in ${msg.filesScanned || 0} file(s)${msg.truncated ? " (partial)" : ""}`;

  const grouped = new Map();
  for (const m of matches) {
    if (!grouped.has(m.path)) grouped.set(m.path, []);
    grouped.get(m.path).push(m);
  }

  for (const [filePath, items] of grouped) {
    const group = document.createElement("div");
    group.className = "search-file-group";

    const head = document.createElement("div");
    head.className = "search-file-head";
    const nameSpan = document.createElement("span");
    nameSpan.textContent = filePath;
    const countSpan = document.createElement("span");
    countSpan.className = "memory-badge";
    countSpan.textContent = String(items.length);
    head.append(nameSpan, countSpan);
    group.appendChild(head);

    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-match-row";
      const ln = document.createElement("span");
      ln.className = "search-match-ln";
      ln.textContent = `:${item.line}`;
      const txt = document.createElement("span");
      txt.className = "search-match-txt";
      txt.textContent = String(item.text || "").trim();
      btn.append(ln, txt);
      btn.addEventListener("click", () => openFileInIde(filePath, item.line));
      group.appendChild(btn);
    }
    els.globalSearchResults.appendChild(group);
  }
}

// ---------- Inline Prompt Modal (New File / New Folder / Rename) ----------

function openInlinePrompt({ title, hint = "", defaultValue = "", confirmText = "Save" }) {
  return new Promise((resolve) => {
    if (!els.modalInlinePrompt) {
      resolve(null);
      return;
    }
    state.inlinePromptResolve = resolve;
    if (els.inlinePromptTitle) els.inlinePromptTitle.textContent = title;
    if (els.inlinePromptHint) els.inlinePromptHint.textContent = hint;
    if (els.inlinePromptConfirm) els.inlinePromptConfirm.textContent = confirmText;
    if (els.inlinePromptError) {
      els.inlinePromptError.hidden = true;
      els.inlinePromptError.textContent = "";
    }
    if (els.inlinePromptInput) els.inlinePromptInput.value = defaultValue;
    els.modalInlinePrompt.hidden = false;
    requestAnimationFrame(() => {
      els.inlinePromptInput?.focus();
      els.inlinePromptInput?.select();
    });
  });
}

function closeInlinePrompt(result = null) {
  if (!els.modalInlinePrompt) return;
  els.modalInlinePrompt.hidden = true;
  const r = state.inlinePromptResolve;
  state.inlinePromptResolve = null;
  r?.(result);
}

function setupInlinePromptModal() {
  if (!els.modalInlinePrompt) return;
  const submit = () => {
    const val = els.inlinePromptInput?.value.trim() || "";
    if (!val) {
      if (els.inlinePromptError) {
        els.inlinePromptError.textContent = "Value cannot be empty.";
        els.inlinePromptError.hidden = false;
      }
      return;
    }
    closeInlinePrompt(val);
  };
  els.modalInlinePrompt.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-inline-prompt") closeInlinePrompt(null);
  });
  els.inlinePromptConfirm?.addEventListener("click", submit);
  els.inlinePromptInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      closeInlinePrompt(null);
    }
  });
}

async function promptCreateEntry(kind) {
  if (!state.projectRoot) {
    openFolderModal();
    return;
  }
  const baseDir = tree.getSelectedDir();
  const prefix = baseDir ? `${baseDir}/` : "";
  const val = await openInlinePrompt({
    title: kind === "dir" ? "New Folder" : "New File",
    hint: "Enter path relative to project root:",
    defaultValue: prefix,
    confirmText: "Create",
  });
  if (!val) return;
  send({ type: "file.create", path: val, kind });
}

async function promptRenameEntry(relPath, entryType) {
  const val = await openInlinePrompt({
    title: `Rename ${entryType === "dir" ? "Folder" : "File"}`,
    hint: `Current path: ${relPath}`,
    defaultValue: relPath,
    confirmText: "Rename",
  });
  if (!val || val === relPath) return;
  send({ type: "file.rename", oldPath: relPath, newPath: val });
}

function confirmDeleteEntry(relPath, entryType) {
  if (window.confirm(`Delete ${entryType === "dir" ? "folder" : "file"} "${relPath}"?`)) {
    send({ type: "file.delete", path: relPath });
  }
}

// ---------- Interactive Terminal ----------

function setUserTermRunning(running) {
  state.userTermRunning = Boolean(running);
  if (els.btnTermRun) els.btnTermRun.hidden = state.userTermRunning;
  if (els.btnTermKill) els.btnTermKill.hidden = !state.userTermRunning;
}

function setupInteractiveTerminal() {
  if (els.terminalForm) {
    els.terminalForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const cmd = els.terminalCmdInput?.value.trim();
      if (!cmd) return;
      state.termHistory.unshift(cmd);
      if (state.termHistory.length > 50) state.termHistory.length = 50;
      state.termHistoryIdx = -1;
      const shell = els.terminalShellSelect?.value || undefined;
      send({ type: "terminal.exec", command: cmd, shell });
      els.terminalCmdInput.value = "";
    });
  }
  if (els.terminalCmdInput) {
    els.terminalCmdInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp") {
        if (state.termHistory.length === 0) return;
        e.preventDefault();
        state.termHistoryIdx = Math.min(state.termHistory.length - 1, state.termHistoryIdx + 1);
        els.terminalCmdInput.value = state.termHistory[state.termHistoryIdx];
      } else if (e.key === "ArrowDown") {
        if (state.termHistoryIdx <= 0) {
          state.termHistoryIdx = -1;
          els.terminalCmdInput.value = "";
        } else {
          state.termHistoryIdx -= 1;
          els.terminalCmdInput.value = state.termHistory[state.termHistoryIdx];
        }
      }
    });
  }
  if (els.btnTermKill) {
    els.btnTermKill.addEventListener("click", () => {
      send({ type: "terminal.kill" });
    });
  }
}

// ---------- Quick Open & Command Palette ----------

function getPaletteCommands() {
  return [
    { id: "save", label: "File: Save Active File", kbd: "Ctrl+S", run: () => editor.saveActiveTab() },
    { id: "open-project", label: "File: Open Project Folder...", kbd: "Ctrl+Shift+O", run: () => openFolderModal() },
    { id: "new-file", label: "File: New File...", kbd: "", run: () => promptCreateEntry("file") },
    { id: "new-folder", label: "File: New Folder...", kbd: "", run: () => promptCreateEntry("dir") },
    { id: "sidebar", label: "View: Toggle Primary Sidebar", kbd: "Ctrl+B", run: () => setSidebarOpen(document.body.dataset.sidebarOpen !== "true") },
    { id: "search", label: "View: Search in Project", kbd: "Ctrl+Shift+F", run: () => switchSidebarView("search") },
    { id: "terminal", label: "View: Toggle Terminal / Bottom Panel", kbd: "Ctrl+`", run: () => termApi.toggle() },
    { id: "chat", label: "View: Toggle AI Assistant Panel", kbd: "Ctrl+Alt+B", run: () => setChatOpen(document.body.dataset.chatOpen !== "true") },
    { id: "chat-max", label: "View: Maximize / Restore AI Assistant", kbd: "", run: () => setChatMaximized(document.body.dataset.chatMax !== "true") },
    { id: "wrap", label: "Editor: Toggle Word Wrap", kbd: "", run: () => editor.toggleWordWrap() },
    { id: "settings", label: "AI: Agent & Loop Settings", kbd: "", run: () => openAgentSettingsModal() },
    { id: "skills", label: "AI: Manage Agent Skills", kbd: "", run: () => openSkillsModal() },
    { id: "memory", label: "AI: Manage Project Memory", kbd: "", run: () => openMemoryModal() },
    { id: "model-test", label: "AI: Test Model Availability", kbd: "", run: () => openModelTestModal() },
    { id: "api-manager", label: "AI: Manage APIs & Models", kbd: "", run: () => openApiManagerModal() },
    { id: "compact", label: "AI: Compact Conversation Context", kbd: "", run: () => !state.busy && send({ type: "session.compact" }) },
    { id: "clear-chat", label: "AI: Clear Chat", kbd: "Ctrl+L", run: () => send({ type: "session.clear" }) },
    { id: "theme", label: "Preferences: Toggle Dark/Light Theme", kbd: "", run: () => els.darkToggle?.click() },
    ...(state.skills || [])
      .filter((s) => s.enabled !== false)
      .map((s) => ({
        id: `skill-${s.name}`,
        label: `Skill: /${s.name}${s.description ? " \u2014 " + s.description.slice(0, 48) : ""}`,
        kbd: "",
        run: () => {
          if (els.composerInput) {
            els.composerInput.value = `/${s.name} `;
            autoResize();
            els.composerInput.focus();
          }
        },
      })),
  ];
}

function openQuickOpen(initialPrefix = "") {
  if (!els.modalQuickOpen || !els.quickOpenInput) return;
  els.quickOpenInput.value = initialPrefix;
  state.quickOpenIdx = 0;
  els.modalQuickOpen.hidden = false;
  if (!state.allFilesLoaded && state.projectRoot) {
    send({ type: "file.listAll" });
  }
  renderQuickOpenList();
  requestAnimationFrame(() => els.quickOpenInput.focus());
}

function closeQuickOpen() {
  if (!els.modalQuickOpen) return;
  els.modalQuickOpen.hidden = true;
}

function renderQuickOpenList() {
  if (!els.quickOpenList || !els.quickOpenInput) return;
  const raw = els.quickOpenInput.value;
  const isCommand = raw.startsWith(">");
  state.quickOpenMode = isCommand ? "commands" : "files";
  const q = (isCommand ? raw.slice(1) : raw).trim().toLowerCase();

  let items = [];
  if (isCommand) {
    items = getPaletteCommands()
      .filter((c) => !q || c.label.toLowerCase().includes(q))
      .map((c) => ({ kind: "cmd", label: c.label, kbd: c.kbd, run: c.run }));
  } else {
    const files = state.allFiles || [];
    items = files
      .filter((f) => !q || f.toLowerCase().includes(q))
      .slice(0, 60)
      .map((f) => {
        const name = f.split("/").pop() || f;
        const lang = detectLanguageFromPath(name);
        return { kind: "file", path: f, name, lang };
      });
  }

  state.quickOpenItems = items;
  if (state.quickOpenIdx >= items.length) state.quickOpenIdx = Math.max(0, items.length - 1);

  els.quickOpenList.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "memory-empty";
    empty.textContent = isCommand
      ? "No matching commands."
      : state.projectRoot
        ? state.allFilesLoaded
          ? "No matching files."
          : "Loading file list..."
        : "Please select a project folder first.";
    els.quickOpenList.appendChild(empty);
    return;
  }

  items.forEach((item, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = idx === state.quickOpenIdx ? "quick-open-item is-active" : "quick-open-item";
    btn.setAttribute("role", "option");

    const main = document.createElement("div");
    main.className = "quick-open-main";

    if (item.kind === "file") {
      const badge = document.createElement("span");
      badge.className = "file-badge";
      badge.textContent = item.lang.badge;
      badge.style.color = item.lang.color;
      const nameEl = document.createElement("span");
      nameEl.className = "quick-open-name";
      nameEl.textContent = item.name;
      const sub = document.createElement("span");
      sub.className = "quick-open-sub";
      sub.textContent = item.path;
      main.append(badge, nameEl, sub);
      btn.appendChild(main);
    } else {
      const nameEl = document.createElement("span");
      nameEl.className = "quick-open-name";
      nameEl.textContent = item.label;
      main.appendChild(nameEl);
      btn.appendChild(main);
      if (item.kbd) {
        const kbd = document.createElement("span");
        kbd.className = "quick-open-kbd";
        kbd.textContent = item.kbd;
        btn.appendChild(kbd);
      }
    }

    btn.addEventListener("click", () => executeQuickOpenItem(item));
    els.quickOpenList.appendChild(btn);
  });
}

function executeQuickOpenItem(item) {
  closeQuickOpen();
  if (!item) return;
  if (item.kind === "file") openFileInIde(item.path);
  else item.run?.();
}

function setupQuickOpen() {
  els.btnQuickOpen?.addEventListener("click", () => openQuickOpen(""));
  els.modalQuickOpen?.addEventListener("click", (e) => {
    const action = e.target?.closest?.("[data-action]")?.dataset?.action;
    if (action === "close-quick-open") closeQuickOpen();
  });
  els.quickOpenInput?.addEventListener("input", () => {
    state.quickOpenIdx = 0;
    renderQuickOpenList();
  });
  els.quickOpenInput?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (state.quickOpenItems.length > 0) {
        state.quickOpenIdx = (state.quickOpenIdx + 1) % state.quickOpenItems.length;
        renderQuickOpenList();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (state.quickOpenItems.length > 0) {
        state.quickOpenIdx = (state.quickOpenIdx - 1 + state.quickOpenItems.length) % state.quickOpenItems.length;
        renderQuickOpenList();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeQuickOpenItem(state.quickOpenItems[state.quickOpenIdx]);
    } else if (e.key === "Escape") {
      closeQuickOpen();
    }
  });
}

// ---------- Ask AI / Attach File Context ----------

function attachEditorContextToChat(ctx) {
  if (!ctx || !els.composerInput) return;
  setChatOpen(true);
  const snippet = ctx.selection
    ? `\n\`\`\`\n// ${ctx.path}:${ctx.startLine}-${ctx.endLine}\n${ctx.selection.slice(0, 4000)}\n\`\`\`\n`
    : `Review file \`${ctx.path}\` `;
  const curVal = els.composerInput.value;
  els.composerInput.value = curVal ? `${curVal}\n${snippet}` : snippet;
  autoResize();
  els.composerInput.focus();
}

// ---------- IDE Chrome Wiring ----------

function setupIdeChrome() {
  els.btnToggleSidebar?.addEventListener("click", () => {
    setSidebarOpen(document.body.dataset.sidebarOpen !== "true");
  });
  els.btnToggleChatPanel?.addEventListener("click", () => {
    setChatOpen(document.body.dataset.chatOpen !== "true");
  });
  els.btnMaximizeChat?.addEventListener("click", () => {
    setChatMaximized(document.body.dataset.chatMax !== "true");
  });
  els.btnAttachActiveFile?.addEventListener("click", () => {
    const ctx = editor.getActiveContext();
    if (ctx) attachEditorContextToChat(ctx);
  });

  // Activity bar
  els.activityExplorer?.addEventListener("click", () => {
    if (state.sidebarView === "explorer" && document.body.dataset.sidebarOpen === "true") {
      setSidebarOpen(false);
    } else {
      switchSidebarView("explorer");
    }
  });
  els.activitySearch?.addEventListener("click", () => {
    if (state.sidebarView === "search" && document.body.dataset.sidebarOpen === "true") {
      setSidebarOpen(false);
    } else {
      switchSidebarView("search");
    }
  });
  els.activitySkills?.addEventListener("click", openSkillsModal);
  els.activityMemory?.addEventListener("click", openMemoryModal);
  els.activityModelTest?.addEventListener("click", openModelTestModal);
  els.activitySettings?.addEventListener("click", openAgentSettingsModal);

  // Explorer toolbar actions
  els.btnNewFile?.addEventListener("click", () => promptCreateEntry("file"));
  els.btnNewFolder?.addEventListener("click", () => promptCreateEntry("dir"));
  els.btnCollapseTree?.addEventListener("click", () => tree.collapseAll());

  // Global search
  els.btnSearchCase?.addEventListener("click", () => {
    state.searchCaseSensitive = !state.searchCaseSensitive;
    els.btnSearchCase.setAttribute("aria-pressed", String(state.searchCaseSensitive));
  });
  els.btnSearchRegex?.addEventListener("click", () => {
    state.searchRegex = !state.searchRegex;
    els.btnSearchRegex.setAttribute("aria-pressed", String(state.searchRegex));
  });
  els.globalSearchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = els.globalSearchInput?.value.trim();
    if (!query) return;
    if (!state.projectRoot) {
      openFolderModal();
      return;
    }
    if (els.globalSearchSummary) els.globalSearchSummary.textContent = "Searching...";
    send({
      type: "file.search",
      query,
      glob: els.globalSearchGlob?.value.trim() || undefined,
      caseSensitive: state.searchCaseSensitive,
      isRegex: state.searchRegex,
    });
  });

  // Welcome view quick actions
  els.welcomePickFolder?.addEventListener("click", openFolderModal);
  els.welcomeQuickOpen?.addEventListener("click", () => openQuickOpen(""));
  els.welcomeGlobalSearch?.addEventListener("click", () => switchSidebarView("search"));
  els.welcomeShortcutsBtn?.addEventListener("click", () => openQuickOpen(">"));

  // Status bar click shortcuts
  els.statusProject?.addEventListener("click", openFolderModal);
  els.statusLoop?.addEventListener("click", () => applySettingsPatch({ autoContinue: !state.autoContinue }));
  els.statusModel?.addEventListener("click", () => els.btnSettings?.click());
  els.statusMode?.addEventListener("click", () => {
    const order = ["plan", "write", "full"];
    const next = order[(order.indexOf(state.mode) + 1) % order.length];
    state.mode = next;
    modeSwitch.setMode(next);
    updateStatusMode();
    saveLocalPrefs();
    send({ type: "mode.set", mode: next });
  });
  els.statusAgent?.addEventListener("click", () => setChatOpen(true));
}

installShortcuts({
  onFocusComposer: () => {
    setChatOpen(true);
    els.composerInput.focus();
  },
  onClearChat: () => send({ type: "session.clear" }),
  onOpenProject: () => openFolderModal(),
  onSaveFile: () => editor.saveActiveTab(),
  onQuickOpen: () => openQuickOpen(""),
  onCommandPalette: () => openQuickOpen(">"),
  onToggleSidebar: () => setSidebarOpen(document.body.dataset.sidebarOpen !== "true"),
  onShowExplorer: () => switchSidebarView("explorer"),
  onShowSearch: () => switchSidebarView("search"),
  onToggleTerminal: () => termApi.toggle(),
  onToggleChat: () => setChatOpen(document.body.dataset.chatOpen !== "true"),
  onCancel: () => {
    if (els.modalQuickOpen && !els.modalQuickOpen.hidden) closeQuickOpen();
    else if (els.modalInlinePrompt && !els.modalInlinePrompt.hidden) closeInlinePrompt(null);
    else if (els.modalAgentSettings && !els.modalAgentSettings.hidden) closeAgentSettingsModal();
    else if (els.modalSkills && !els.modalSkills.hidden) closeSkillsModal();
    else if (els.modalMemory && !els.modalMemory.hidden) closeMemoryModal();
    else if (els.modalModelTest && !els.modalModelTest.hidden) closeModelTestModal();
    else if (els.modalApiManager && !els.modalApiManager.hidden) closeApiManagerModal();
    else if (!els.modalFolder.hidden) closeFolderModal();
    else if (exportMenuApi?.isOpen()) exportMenuApi.close();
    else if (settingsPopoverApi?.isOpen()) settingsPopoverApi.close();
    else if (state.busy) send({ type: "chat.cancel" });
  },
});

// ---------- v2.0: Multi-Thread, @Mentions, Visual Diff, Scraper Hub ----------

function onThreadList(msg) {
  state.threads = Array.isArray(msg.threads) ? msg.threads : [];
  state.activeThreadId = msg.activeThreadId || state.threads[0]?.id || null;
  if (els.threadSelect) {
    els.threadSelect.replaceChildren();
    for (const t of state.threads) {
      const opt = document.createElement("option");
      opt.value = t.id;
      const countLabel = t.messageCount ? ` (${t.messageCount})` : "";
      opt.textContent = `${t.title || "New Chat"}${countLabel}`;
      els.threadSelect.appendChild(opt);
    }
    if (state.activeThreadId) {
      els.threadSelect.value = state.activeThreadId;
    }
  }
  renderChatSidebarThreads();
}

function renderChatSidebarThreads() {
  if (!els.chatSidebarList) return;
  const q = (els.chatSidebarSearch?.value || "").trim().toLowerCase();
  const list = (state.threads || []).filter(
    (t) => !q || String(t.title || "").toLowerCase().includes(q)
  );
  els.chatSidebarList.replaceChildren();
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "attach-picker-empty";
    empty.textContent = q ? "No matching chats." : "No chat history yet.";
    els.chatSidebarList.appendChild(empty);
    return;
  }
  for (const t of list) {
    const row = document.createElement("div");
    row.className = "chat-history-item" + (t.id === state.activeThreadId ? " is-active" : "");
    row.setAttribute("role", "listitem");

    const title = document.createElement("span");
    title.className = "chat-history-item-title";
    title.textContent = t.title || "New Chat";
    title.title = t.title || "New Chat";

    const acts = document.createElement("div");
    acts.className = "chat-history-item-actions";

    const ren = document.createElement("button");
    ren.type = "button";
    ren.className = "chat-history-act";
    ren.title = "Rename title";
    ren.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
    ren.addEventListener("click", (e) => {
      e.stopPropagation();
      const next = window.prompt("New chat title:", t.title || "New Chat");
      if (next && next.trim()) {
        send({ type: "thread.rename", threadId: t.id, title: next.trim() });
      }
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "chat-history-act";
    del.title = "Delete chat";
    del.textContent = "\u00d7";
    del.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!window.confirm(`Delete chat "${t.title || "New Chat"}"?`)) return;
      send({ type: "thread.delete", threadId: t.id });
    });

    acts.append(ren, del);
    row.append(title, acts);
    row.addEventListener("click", () => {
      if (t.id !== state.activeThreadId) {
        send({ type: "thread.switch", threadId: t.id });
      }
      if (window.innerWidth <= 768) {
        document.body.dataset.chatSidebarOpen = "false";
      }
    });
    els.chatSidebarList.appendChild(row);
  }
}

function setAppView(view) {
  const mode = ["chat", "mcp"].includes(view) ? view : "ide";
  document.body.dataset.view = mode;
  if (els.brandNameLabel) {
    els.brandNameLabel.textContent =
      mode === "chat" ? "CodeNest Chat" : mode === "mcp" ? "CodeNest MCP" : "CodeNest";
  }
  document.title =
    mode === "chat" ? "CodeNest \u2014 Chat" :
    mode === "mcp" ? "CodeNest \u2014 MCP Hub" : "CodeNest";
  if (els.viewSwitch) {
    for (const btn of els.viewSwitch.querySelectorAll(".view-switch-btn")) {
      btn.setAttribute("aria-selected", String(btn.dataset.view === mode));
    }
  }
  const mobileNav = document.getElementById("mobile-bottom-nav");
  if (mobileNav) {
    for (const btn of mobileNav.querySelectorAll("[data-mobile-nav]")) {
      const target = btn.dataset.mobileNav;
      const isCur = target === mode;
      btn.setAttribute("aria-current", String(isCur));
      btn.classList.toggle("is-active", isCur);
    }
  }
  if (window.innerWidth <= 768) {
    setSidebarOpen(false, { save: false });
    if (mode === "chat") {
      document.body.dataset.chatOpen = "true";
      document.body.dataset.chatSidebarOpen = "false";
    } else if (mode === "ide") {
      document.body.dataset.chatOpen = "false";
    }
  }
  try {
    localStorage.setItem("appViewMode", mode);
  } catch {}
  if (mode === "mcp") {
    window.dispatchEvent(new CustomEvent("mcp-hub-open"));
  } else {
    renderChatSidebarThreads();
  }
}

function initAppView() {
  const params = new URLSearchParams(location.search);
  const urlView =
    ["ide", "chat", "mcp"].includes(params.get("view")) ? params.get("view") :
    location.pathname === "/chat" ? "chat" : null;
  let saved = null;
  try { saved = localStorage.getItem("appViewMode"); } catch {}
  setAppView(urlView || saved || "ide");
}


function hideMentionSuggest() {
  if (els.mentionSuggest) {
    els.mentionSuggest.hidden = true;
    els.mentionSuggest.replaceChildren();
  }
}

function updateMentionSuggest() {
  if (!els.mentionSuggest || !els.composerInput) return;
  const val = els.composerInput.value;
  const pos = els.composerInput.selectionStart ?? val.length;
  const before = val.slice(0, pos);
  const match = before.match(/(?:^|\s)@([^\s@]*)$/);
  if (!match) {
    hideMentionSuggest();
    return;
  }
  const query = match[1].toLowerCase();
  if (!state.allFilesLoaded && state.projectRoot) {
    send({ type: "file.listAll" });
  }

  const items = [];
  if ("terminal".includes(query)) {
    items.push({ kind: "tag", value: "terminal", label: "@terminal", desc: "Attach latest terminal output/error" });
  }
  if ("diff".includes(query)) {
    items.push({ kind: "tag", value: "diff", label: "@diff", desc: "Attach current workspace git diff" });
  }
  const fileMatches = (state.allFiles || [])
    .filter((f) => !query || f.toLowerCase().includes(query))
    .slice(0, 10);
  for (const f of fileMatches) {
    items.push({ kind: "file", value: f, label: `@${f}`, desc: "Attach file" });
  }

  if (items.length === 0) {
    hideMentionSuggest();
    return;
  }

  els.mentionSuggest.replaceChildren();
  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "slash-suggest-item";
    const left = document.createElement("span");
    left.textContent = item.label;
    const right = document.createElement("span");
    right.style.opacity = "0.65";
    right.style.fontSize = "11px";
    right.textContent = item.desc;
    btn.append(left, right);
    btn.addEventListener("click", () => {
      const startIdx = pos - match[1].length - 1;
      els.composerInput.value = val.slice(0, startIdx) + val.slice(pos);
      if (item.kind === "tag") {
        state.attachedContextTags.add(item.value);
      } else if (!state.attachedFiles.includes(item.value) && state.attachedFiles.length < 15) {
        state.attachedFiles.push(item.value);
      }
      renderComposerAttachments();
      hideMentionSuggest();
      els.composerInput.focus();
    });
    els.mentionSuggest.appendChild(btn);
  }
  els.mentionSuggest.hidden = false;
}

function openFileDiffModal(path) {
  if (!els.modalFileDiff || !path) return;
  state.activeDiffPath = path;
  if (els.modalDiffTitle) els.modalDiffTitle.textContent = `Diff: ${path}`;
  if (els.modalDiffMeta) els.modalDiffMeta.textContent = "Loading file diff...";
  if (els.diffViewerContent) els.diffViewerContent.replaceChildren();
  if (els.diffStatsLabel) els.diffStatsLabel.textContent = "";
  if (els.btnDiffRevert) els.btnDiffRevert.hidden = true;
  els.modalFileDiff.hidden = false;
  send({ type: "file.diff", path });
}

function closeFileDiffModal() {
  if (els.modalFileDiff) els.modalFileDiff.hidden = true;
}

function onFileDiffResult(msg) {
  if (!els.modalFileDiff || els.modalFileDiff.hidden) return;
  if (!msg.ok) {
    if (els.modalDiffMeta) els.modalDiffMeta.textContent = msg.error || "Failed to load diff.";
    return;
  }
  const sourceLabel =
    msg.source === "checkpoint"
      ? "Compared against latest backup checkpoint"
      : msg.source === "git"
        ? "Compared against Git HEAD"
        : "New file (no prior backup)";
  if (els.modalDiffMeta) els.modalDiffMeta.textContent = sourceLabel;
  if (els.diffStatsLabel) {
    els.diffStatsLabel.textContent = `+${msg.added || 0} added \u00b7 -${msg.removed || 0} removed${msg.truncated ? " (truncated)" : ""}`;
  }
  if (els.btnDiffRevert) els.btnDiffRevert.hidden = !msg.canRevert;

  if (!els.diffViewerContent) return;
  els.diffViewerContent.replaceChildren();
  const hunks = msg.hunks || [];
  if (hunks.length === 0) {
    const empty = document.createElement("div");
    empty.className = "attach-picker-empty";
    empty.textContent = "No differences found.";
    els.diffViewerContent.appendChild(empty);
    return;
  }
  for (const h of hunks) {
    const row = document.createElement("div");
    if (h.type === "sep") {
      row.className = "diff-line diff-line--sep";
      row.textContent = h.text || "...";
      els.diffViewerContent.appendChild(row);
      continue;
    }
    row.className = `diff-line diff-line--${h.type}`;
    const oldLn = document.createElement("span");
    oldLn.className = "diff-ln";
    oldLn.textContent = h.oldLine != null ? String(h.oldLine) : "";
    const newLn = document.createElement("span");
    newLn.className = "diff-ln";
    newLn.textContent = h.newLine != null ? String(h.newLine) : "";
    const mark = document.createElement("span");
    mark.className = "diff-mark";
    mark.textContent = h.type === "add" ? "+" : h.type === "del" ? "-" : " ";
    const txt = document.createElement("span");
    txt.textContent = h.text || "";
    row.append(oldLn, newLn, mark, txt);
    els.diffViewerContent.appendChild(row);
  }
}

function onFileReverted(msg) {
  if (!msg.ok) {
    chat.addError(msg.error || `Failed to revert ${msg.path}`);
    return;
  }
  closeFileDiffModal();
  appendIdeOutput("REVERT", `File reverted from checkpoint: ${msg.path}`);
  if (editor?.getActivePath?.() === msg.path) {
    send({ type: "file.read", path: msg.path });
  }
}

function openScraperHubModal() {
  if (!els.modalScraperHub) return;
  els.modalScraperHub.hidden = false;
  const savedUrl = localStorage.getItem("scraperHubUrl");
  if (savedUrl && els.scraperHubUrl) els.scraperHubUrl.value = savedUrl;
  const url = (els.scraperHubUrl?.value || "http://node.shikimori.cloud:2479/v1").trim();
  if (els.scraperHubFrame && url) {
    els.scraperHubFrame.src = url;
  }
}

function closeScraperHubModal() {
  if (els.modalScraperHub) els.modalScraperHub.hidden = true;
}

function setupV2Features() {
  if (els.threadSelect) {
    els.threadSelect.addEventListener("change", () => {
      const id = els.threadSelect.value;
      if (id && id !== state.activeThreadId) {
        send({ type: "thread.switch", threadId: id });
      }
    });
  }
  if (els.btnThreadNew) {
    els.btnThreadNew.addEventListener("click", () => {
      send({ type: "thread.create" });
    });
  }
  if (els.btnThreadRename) {
    els.btnThreadRename.addEventListener("click", () => {
      const active = (state.threads || []).find((t) => t.id === state.activeThreadId);
      if (!active) return;
      const next = window.prompt("New chat thread title:", active.title || "New Chat");
      if (next && next.trim()) {
        send({ type: "thread.rename", threadId: active.id, title: next.trim() });
      }
    });
  }
  if (els.btnThreadDelete) {
    els.btnThreadDelete.addEventListener("click", () => {
      if (!state.activeThreadId) return;
      if (!window.confirm("Delete the active chat thread?")) return;
      send({ type: "thread.delete", threadId: state.activeThreadId });
    });
  }

  if (els.composerInput) {
    els.composerInput.addEventListener("input", updateMentionSuggest);
    els.composerInput.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && els.mentionSuggest && !els.mentionSuggest.hidden) {
        e.preventDefault();
        hideMentionSuggest();
      }
    });
  }

  if (els.modalFileDiff) {
    els.modalFileDiff.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='true']")) closeFileDiffModal();
    });
  }
  if (els.btnDiffOpenEditor) {
    els.btnDiffOpenEditor.addEventListener("click", () => {
      const p = state.activeDiffPath;
      closeFileDiffModal();
      if (p) openFileInIde(p);
    });
  }
  if (els.btnDiffRevert) {
    els.btnDiffRevert.addEventListener("click", () => {
      const p = state.activeDiffPath;
      if (!p) return;
      if (!window.confirm(`Revert file "${p}" to the latest backup checkpoint?`)) return;
      send({ type: "file.revert", path: p });
    });
  }

  if (els.activityScraperHub) {
    els.activityScraperHub.addEventListener("click", openScraperHubModal);
  }
  if (els.modalScraperHub) {
    els.modalScraperHub.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='true']")) closeScraperHubModal();
    });
  }
  if (els.btnScraperLoad) {
    els.btnScraperLoad.addEventListener("click", () => {
      const url = (els.scraperHubUrl?.value || "").trim();
      if (!url) return;
      try { localStorage.setItem("scraperHubUrl", url); } catch {}
      if (els.scraperHubFrame) els.scraperHubFrame.src = url;
    });
  }
  if (els.btnScraperOpenTab) {
    els.btnScraperOpenTab.addEventListener("click", () => {
      const url = (els.scraperHubUrl?.value || "").trim();
      if (url) window.open(url, "_blank", "noopener,noreferrer");
    });
  }

  // View Switcher (IDE <-> Chat) & Chat History Sidebar
  if (els.viewSwitch) {
    els.viewSwitch.addEventListener("click", (e) => {
      const btn = e.target.closest(".view-switch-btn");
      if (btn?.dataset.view) setAppView(btn.dataset.view);
    });
  }
  if (els.btnToggleChatHistory) {
    els.btnToggleChatHistory.addEventListener("click", () => {
      const open = document.body.dataset.chatSidebarOpen !== "false";
      document.body.dataset.chatSidebarOpen = String(!open);
    });
  }
  if (els.btnChatSidebarNew) {
    els.btnChatSidebarNew.addEventListener("click", () => {
      send({ type: "thread.create" });
      if (window.innerWidth <= 768) {
        document.body.dataset.chatSidebarOpen = "false";
      }
      els.composerInput?.focus();
    });
  }
  if (els.chatSidebarSearch) {
    els.chatSidebarSearch.addEventListener("input", renderChatSidebarThreads);
  }
  if (els.btnChatOpenScraper) {
    els.btnChatOpenScraper.addEventListener("click", openScraperHubModal);
  }
  if (els.btnChatSwitchIde) {
    els.btnChatSwitchIde.addEventListener("click", () => setAppView("ide"));
  }
  if (els.activityMcp) {
    els.activityMcp.addEventListener("click", openMcpModal);
  }
  if (els.btnChatOpenMcp) {
    els.btnChatOpenMcp.addEventListener("click", openMcpModal);
  }
  if (els.modalMcpManager) {
    els.modalMcpManager.addEventListener("click", (e) => {
      if (e.target.closest("[data-close='true']")) closeMcpModal();
    });
  }
  if (els.mcpTabBtnClient) {
    els.mcpTabBtnClient.addEventListener("click", () => setMcpTab("client"));
  }
  if (els.mcpTabBtnBridge) {
    els.mcpTabBtnBridge.addEventListener("click", () => setMcpTab("bridge"));
  }
  if (els.btnMcpDiscover) {
    els.btnMcpDiscover.addEventListener("click", () => send({ type: "mcp.discoverLocal" }));
  }
  if (els.btnMcpRefresh) {
    els.btnMcpRefresh.addEventListener("click", () => send({ type: "mcp.refresh" }));
  }
  if (els.btnMcpAddUrl) {
    els.btnMcpAddUrl.addEventListener("click", () => {
      const id = (els.mcpAddId?.value || "").trim();
      const url = (els.mcpAddUrl?.value || "").trim();
      if (!id || !url) return;
      send({ type: "mcp.saveServer", id, config: { url, enabled: true } });
      if (els.mcpAddId) els.mcpAddId.value = "";
      if (els.mcpAddUrl) els.mcpAddUrl.value = "";
    });
  }
  if (els.btnMcpImportJson) {
    els.btnMcpImportJson.addEventListener("click", () => {
      const json = (els.mcpImportTextarea?.value || "").trim();
      if (!json) return;
      send({ type: "mcp.importJson", json });
    });
  }
  if (els.mcpBridgeAuthMode) {
    els.mcpBridgeAuthMode.addEventListener("change", () => {
      syncMcpAuthModeUI();
      send({ type: "mcp.updateBridge", patch: { authMode: els.mcpBridgeAuthMode.value } });
    });
  }
  const sendBridgeTogglePatch = () => {
    send({
      type: "mcp.updateBridge",
      patch: {
        enabled: Boolean(els.mcpBridgeEnabled?.checked),
        allowWrite: Boolean(els.mcpBridgeAllowWrite?.checked),
        allowShell: Boolean(els.mcpBridgeAllowShell?.checked),
      },
    });
  };
  if (els.mcpBridgeEnabled) {
    els.mcpBridgeEnabled.addEventListener("change", sendBridgeTogglePatch);
  }
  if (els.mcpBridgeAllowWrite) {
    els.mcpBridgeAllowWrite.addEventListener("change", sendBridgeTogglePatch);
  }
  if (els.mcpBridgeAllowShell) {
    els.mcpBridgeAllowShell.addEventListener("change", sendBridgeTogglePatch);
  }
  if (els.btnMcpCopyCid) {
    els.btnMcpCopyCid.addEventListener("click", () => {
      const val = els.mcpBridgeClientId?.value || "";
      if (val) navigator.clipboard?.writeText(val);
    });
  }
  if (els.btnMcpCopyCsec) {
    els.btnMcpCopyCsec.addEventListener("click", () => {
      const val = els.mcpBridgeClientSecret?.value || "";
      if (val) navigator.clipboard?.writeText(val);
    });
  }
  if (els.btnMcpRegenOauth) {
    els.btnMcpRegenOauth.addEventListener("click", () => {
      send({ type: "mcp.updateBridge", patch: { regenerateOAuth: true } });
    });
  }
  if (els.btnMcpBridgeSave) {
    els.btnMcpBridgeSave.addEventListener("click", () => {
      send({
        type: "mcp.updateBridge",
        patch: {
          enabled: Boolean(els.mcpBridgeEnabled?.checked),
          allowWrite: Boolean(els.mcpBridgeAllowWrite?.checked),
          allowShell: Boolean(els.mcpBridgeAllowShell?.checked),
          rateLimitPerMinute: Math.max(0, Number.parseInt(els.mcpBridgeRateLimit?.value ?? "120", 10) || 0),
          authMode: els.mcpBridgeAuthMode?.value || "oauth",
          token: els.mcpBridgeToken?.value || "",
        },
      });
    });
  }
  if (els.btnMcpTunnelStart) {
    els.btnMcpTunnelStart.addEventListener("click", () => {
      send({ type: "mcp.tunnelStart", mode: "quick" });
    });
  }
  if (els.btnMcpTunnelStop) {
    els.btnMcpTunnelStop.addEventListener("click", () => {
      send({ type: "mcp.tunnelStop" });
    });
  }
  if (els.btnMcpTunnelInstall) {
    els.btnMcpTunnelInstall.addEventListener("click", () => {
      send({ type: "mcp.tunnelInstall" });
    });
  }
  if (els.btnMcpTunnelStartToken) {
    els.btnMcpTunnelStartToken.addEventListener("click", () => {
      const token = (els.mcpTunnelToken?.value || "").trim();
      const customHostname = (els.mcpTunnelHostname?.value || "").trim();
      send({ type: "mcp.tunnelStart", mode: "token", token, customHostname });
    });
  }
  if (els.btnMcpTunnelCopy) {
    els.btnMcpTunnelCopy.addEventListener("click", () => {
      const url = els.mcpTunnelUrlOutput?.value || "";
      if (!url) return;
      navigator.clipboard?.writeText(url).then(() => {
        els.btnMcpTunnelCopy.textContent = "Copied";
        setTimeout(() => {
          els.btnMcpTunnelCopy.textContent = "Copy MCP Link";
        }, 1500);
      });
    });
  }
  if (els.btnMcpSwitchQuick) {
    els.btnMcpSwitchQuick.addEventListener("click", () => {
      send({ type: "mcp.tunnelStart", mode: "quick" });
    });
  }
  if (els.btnMcpApplyHost) {
    els.btnMcpApplyHost.addEventListener("click", () => {
      const host = (els.mcpTunnelQuickHost?.value || "").trim();
      if (!host) return;
      send({ type: "mcp.tunnelSetHostname", hostname: host });
    });
  }

  // Mobile Bottom Navigation & PWA Install / Service Worker
  const mobileBottomNav = document.getElementById("mobile-bottom-nav");
  if (mobileBottomNav) {
    mobileBottomNav.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mobile-nav]");
      if (!btn) return;
      const target = btn.dataset.mobileNav;
      if (target === "ide" || target === "chat" || target === "mcp") {
        setAppView(target);
      } else if (target === "terminal") {
        if (document.body.dataset.view !== "ide") setAppView("ide");
        termApi?.toggle?.();
      } else if (target === "settings") {
        openAgentSettingsModal?.();
      }
    });
  }
  const btnInstallPwa = document.getElementById("btn-install-pwa");
  let deferredInstallPrompt = null;
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (btnInstallPwa) btnInstallPwa.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      if (btnInstallPwa) btnInstallPwa.hidden = true;
    });
  }
  if (btnInstallPwa) {
    btnInstallPwa.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
      btnInstallPwa.hidden = true;
    });
  }
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  initAppView();
}

function openMcpModal() {
  if (!els.modalMcpManager) return;
  els.modalMcpManager.hidden = false;
  if (els.mcpNotice) els.mcpNotice.hidden = true;
  send({ type: "mcp.list" });
  send({ type: "mcp.tunnelStatus" });
  renderMcpBridgeSnippets();
}

function onMcpTunnelUpdated(msg) {
  state.tunnelPublicUrl = msg.publicUrl || null;
  if (els.mcpTunnelHostname && msg.customHostname && !els.mcpTunnelHostname.value) {
    els.mcpTunnelHostname.value = msg.customHostname;
  }
  if (els.mcpTunnelToken && msg.hasSavedToken && !els.mcpTunnelToken.value) {
    els.mcpTunnelToken.placeholder = "Named Tunnel token is saved (leave blank to use saved token)";
  }
  if (els.mcpTunnelBinInfo) {
    els.mcpTunnelBinInfo.textContent = msg.binaryFound
      ? `cloudflared ready (${msg.binaryPath})`
      : "cloudflared not installed \u2014 click Download or Create Quick Tunnel Link directly (auto-downloads)";
  }
  if (els.btnMcpTunnelInstall) {
    els.btnMcpTunnelInstall.hidden = Boolean(msg.binaryFound) || msg.status === "downloading";
  }
  if (els.mcpTunnelStatusBadge) {
    const labelMap = {
      stopped: "Offline",
      downloading: "Downloading...",
      starting: "Connecting...",
      running: "Running",
      error: "Error",
    };
    els.mcpTunnelStatusBadge.textContent = labelMap[msg.status] || msg.status;
    els.mcpTunnelStatusBadge.className =
      "mcp-badge" +
      (msg.status === "running" ? " is-ok" : msg.status === "error" ? " is-err" : "");
  }
  const active = msg.status === "running" || msg.status === "starting";
  if (els.btnMcpTunnelStart) {
    els.btnMcpTunnelStart.disabled = active || msg.status === "downloading";
  }
  if (els.btnMcpTunnelStop) {
    els.btnMcpTunnelStop.hidden = !active;
  }
  if (els.mcpTunnelResult && els.mcpTunnelUrlOutput) {
    if (msg.mcpUrl) {
      els.mcpTunnelResult.hidden = false;
      if (els.mcpTunnelResultLabel) {
        els.mcpTunnelResultLabel.textContent = "MCP link for Gemini Web / Claude (ready to paste)";
      }
      if (els.mcpTunnelUrlRow) els.mcpTunnelUrlRow.hidden = false;
      els.mcpTunnelUrlOutput.value = msg.mcpUrl;
      if (els.mcpTunnelNote) els.mcpTunnelNote.hidden = true;
    } else if (msg.status === "running" && msg.mode === "token") {
      els.mcpTunnelResult.hidden = false;
      if (els.mcpTunnelResultLabel) {
        els.mcpTunnelResultLabel.textContent = "Named Tunnel Status";
      }
      if (els.mcpTunnelUrlRow) els.mcpTunnelUrlRow.hidden = true;
      els.mcpTunnelUrlOutput.value = "";
      if (els.mcpTunnelNote) els.mcpTunnelNote.hidden = false;
    } else {
      els.mcpTunnelResult.hidden = true;
      els.mcpTunnelUrlOutput.value = "";
      if (els.mcpTunnelNote) els.mcpTunnelNote.hidden = true;
    }
  }
  if (els.mcpTunnelLogs) {
    const lines = Array.isArray(msg.logs) ? msg.logs : [];
    if (lines.length > 0 || msg.error) {
      els.mcpTunnelLogs.hidden = false;
      els.mcpTunnelLogs.textContent = [
        ...(msg.error ? [`ERROR: ${msg.error}`] : []),
        ...lines.slice(-30),
      ].join("\n");
    } else {
      els.mcpTunnelLogs.hidden = true;
    }
  }
  renderMcpBridgeSnippets({ token: els.mcpBridgeToken?.value || "" });
}

function closeMcpModal() {
  if (els.modalMcpManager) els.modalMcpManager.hidden = true;
}

function syncMcpAuthModeUI() {
  const mode = els.mcpBridgeAuthMode?.value || "oauth";
  if (els.mcpOauthCredsWrap) els.mcpOauthCredsWrap.hidden = mode !== "oauth";
  if (els.mcpBridgeTokenRow) els.mcpBridgeTokenRow.hidden = mode !== "token";
}

function setMcpTab(tab) {
  const isBridge = tab === "bridge";
  if (els.mcpTabBtnClient) els.mcpTabBtnClient.setAttribute("aria-selected", String(!isBridge));
  if (els.mcpTabBtnBridge) els.mcpTabBtnBridge.setAttribute("aria-selected", String(isBridge));
  if (els.mcpPaneClient) els.mcpPaneClient.hidden = isBridge;
  if (els.mcpPaneBridge) els.mcpPaneBridge.hidden = !isBridge;
  if (isBridge) renderMcpBridgeSnippets();
}

function renderMcpBridgeSnippets(bridge = {}) {
  const origin = location.origin.replace("://localhost", "://127.0.0.1");
  const port = location.port || (location.protocol === "https:" ? "443" : "80");
  const localEndpoint = `${origin}/mcp`;
  if (els.mcpBridgeUrlPreview) {
    els.mcpBridgeUrlPreview.textContent = localEndpoint;
  }
  if (els.mcpBridgeTunnelCmd) {
    els.mcpBridgeTunnelCmd.textContent = `cloudflared tunnel --url http://127.0.0.1:${port}`;
  }
  if (els.mcpBridgeConfigJson) {
    const endpoint = state.tunnelPublicUrl ? `${state.tunnelPublicUrl}/mcp/<workspace-id>` :
      `${localEndpoint}/<workspace-id>`;
    const serverCfg = {
      httpUrl: endpoint,
      headers: { Authorization: "Bearer <per-client-token>" }
    };
    els.mcpBridgeConfigJson.textContent = JSON.stringify(
      { mcpServers: { "local-ide-bridge": serverCfg } },
      null,
      2
    );
  }

}

function onMcpUpdated(msg) {
  const totalTools = Number(msg.totalTools || 0);
  if (els.activityMcpBadge) {
    els.activityMcpBadge.textContent = String(totalTools);
    els.activityMcpBadge.hidden = totalTools === 0;
  }
  if (els.mcpToolsSummary) {
    els.mcpToolsSummary.textContent = `${totalTools} active tools`;
  }
  if (els.mcpNotice) {
    if (msg.notice) {
      els.mcpNotice.textContent = msg.notice;
      els.mcpNotice.hidden = false;
    } else {
      els.mcpNotice.hidden = true;
    }
  }
  if (msg.bridge) {
    if (els.mcpBridgeEnabled) els.mcpBridgeEnabled.checked = Boolean(msg.bridge.enabled);
    if (els.mcpBridgeAllowWrite) els.mcpBridgeAllowWrite.checked = Boolean(msg.bridge.allowWrite);
    if (els.mcpBridgeAllowShell) els.mcpBridgeAllowShell.checked = msg.bridge.allowShell === true;
    if (els.mcpBridgeRateLimit) {
      els.mcpBridgeRateLimit.value = String(
        typeof msg.bridge.rateLimitPerMinute === "number" ? msg.bridge.rateLimitPerMinute : 120
      );
    }
    if (els.mcpBridgeAuthMode) els.mcpBridgeAuthMode.value = msg.bridge.authMode || "oauth";
    if (els.mcpBridgeClientId) els.mcpBridgeClientId.value = msg.bridge.oauthClientId || "";
    if (els.mcpBridgeClientSecret) els.mcpBridgeClientSecret.value = msg.bridge.oauthClientSecret || "";
    if (els.mcpBridgeToken) els.mcpBridgeToken.value = msg.bridge.token || "";
    syncMcpAuthModeUI();
    renderMcpBridgeSnippets(msg.bridge);
  }
  if (!els.mcpServerList) return;
  const servers = Array.isArray(msg.servers) ? msg.servers : [];
  els.mcpServerList.replaceChildren();
  if (servers.length === 0) {
    const empty = document.createElement("div");
    empty.className = "attach-picker-empty";
    empty.textContent =
      "No external MCP servers yet. Click 'Auto-Import Claude / Gemini' or add a URL / paste mcpServers JSON above.";
    els.mcpServerList.appendChild(empty);
    return;
  }
  for (const s of servers) {
    const card = document.createElement("div");
    card.className = "mcp-server-card";

    const head = document.createElement("div");
    head.className = "mcp-server-head";

    const name = document.createElement("span");
    name.className = "mcp-server-name";
    name.textContent = s.id;

    const tr = document.createElement("span");
    tr.className = "mcp-badge";
    tr.textContent = s.transport;

    const statusBadge = document.createElement("span");
    statusBadge.className =
      "mcp-badge" +
      (s.status === "connected" ? " is-ok" : s.status === "error" ? " is-err" : "");
    statusBadge.textContent =
      s.status === "connected"
        ? `Connected (${(s.tools || []).length} tools)`
        : s.status === "error"
          ? "Error"
          : "Disabled";

    const acts = document.createElement("div");
    acts.className = "mcp-server-actions";

    const togBtn = document.createElement("button");
    togBtn.type = "button";
    togBtn.className = "btn btn-ghost";
    togBtn.textContent = s.enabled ? "Disable" : "Enable";
    togBtn.addEventListener("click", () => {
      send({ type: "mcp.toggleServer", id: s.id, enabled: !s.enabled });
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger-ghost";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      send({ type: "mcp.deleteServer", id: s.id });
    });

    acts.append(togBtn, delBtn);
    head.append(name, tr, statusBadge, acts);
    card.appendChild(head);

    const meta = document.createElement("div");
    meta.className = "mcp-server-meta";
    meta.textContent = s.url
      ? `${s.url} (source: ${s.source || "manual"})`
      : `${s.command} ${(s.args || []).join(" ")} (source: ${s.source || "manual"})`;
    card.appendChild(meta);

    if (s.error) {
      const errEl = document.createElement("div");
      errEl.className = "mcp-server-meta";
      errEl.style.color = "#ff9b9b";
      errEl.textContent = `Error: ${s.error}`;
      card.appendChild(errEl);
    }

    if (Array.isArray(s.tools) && s.tools.length > 0) {
      const chips = document.createElement("div");
      chips.className = "mcp-tool-chips";
      for (const t of s.tools) {
        const chip = document.createElement("span");
        chip.className = "mcp-tool-chip";
        chip.title = t.description || t.name;
        chip.textContent = t.remoteName || t.name;
        chips.appendChild(chip);
      }
      card.appendChild(chips);
    }

    els.mcpServerList.appendChild(card);
  }
}

// ---------- Boot ----------

setupThemeToggle();
restoreIdeLayoutPrefs();
setupResizers();
setupTerminalToggle();
setupTreeDrawer();
setupTreeSearch();
setupInlinePromptModal();
setupInteractiveTerminal();
setupQuickOpen();
setupIdeChrome();
setupV2Features();
renderIdeChangedFiles();
editor.init();

tree.setRoot(null);
connect();
autoResize();
els.composerInput.focus();