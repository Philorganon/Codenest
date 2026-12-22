export function createSession(ws, config) {
  return {
    ws,
    mode: config.default?.mode || "full",
    providerId: config.default.provider,
    model: config.default.model,
    projectRoot: null,
    sandbox: null,
    messages: [],
    memory: null,
    projectNotes: [],
    busy: false,
    abortController: null,
    modelTestAbort: null,
    userTermAbort: null,
    pendingApprovals: new Map(),
    commandConfirm: config.agent.confirmCommands,
    memoryEnabled: config.agent.enableMemory !== false,
    webSearchEnabled: config.agent.enableWebSearch !== false,
    autoContinue: config.agent.autoContinue !== false,
    autoStitch: true,
    skillsEnabled: true,
    autoWatchFiles: true,
    thinkingMode: "auto",
    replyLanguage: config.agent.replyLanguage || "auto",
    maxIterations: config.agent.maxIterations || 40,
    maxLoopRounds: 25,
    maxContextChars: 0,
    maxReadFileKB: 3072,
    maxCommandLength: 8192,
    shellTimeoutSec: Math.round((config.shell.timeoutMs || 180000) / 1000),
    maxToolOutputChars: 24000,
    watcher: null,
    sessionLoaded: false,
  };
}

export function waitForApproval(session, toolCallId, timeoutMs = 5 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      session.pendingApprovals.delete(toolCallId);
      reject(new Error("Approval timeout."));
    }, timeoutMs);

    session.pendingApprovals.set(toolCallId, {
      resolve: (approved) => {
        clearTimeout(timer);
        session.pendingApprovals.delete(toolCallId);
        resolve(approved);
      },
    });
  });
}

export function resolveApproval(session, toolCallId, approved) {
  const pending = session.pendingApprovals.get(toolCallId);
  if (!pending) return false;
  pending.resolve(approved);
  return true;
}