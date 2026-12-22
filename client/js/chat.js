import { renderMarkdown } from "./markdown.js";
import { highlight } from "./highlight.js";

export function createChatPanel(rootEl, { onApproval, onOpenFile } = {}) {
  const state = {
    current: null,
    entries: [],
  };

  function scrollToBottom() {
    rootEl.scrollTop = rootEl.scrollHeight;
  }

  function clearEmptyState() {
    const empty = rootEl.querySelector(".chat-empty");
    if (empty) empty.remove();
  }

  function showEmpty() {
    rootEl.replaceChildren();
    const div = document.createElement("div");
    div.className = "chat-empty";

    const mark = document.createElement("div");
    mark.className = "chat-empty-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 8-4 4 4 4"/><path d="m17 8 4 4-4 4"/><path d="m14 4-4 16"/></svg>`;

    const strong = document.createElement("strong");
    strong.textContent = "Agent Desk";

    const p = document.createElement("p");
    p.textContent =
      "Select a project folder to start reading, analyzing, or editing code. Use cmd=<command> (e.g., cmd=npm test) to run a command directly in the terminal.";

    const shortcuts = document.createElement("div");
    shortcuts.className = "chat-empty-shortcuts";

    const items = [
      ["Ctrl+K", "Focus input"],
      ["Ctrl+L", "Clear chat"],
      ["Ctrl+Shift+O", "Select project"],
    ];
    for (const [key, desc] of items) {
      const chip = document.createElement("span");
      chip.className = "shortcut-chip";
      const kbd = document.createElement("kbd");
      kbd.textContent = key;
      const label = document.createTextNode(desc);
      chip.appendChild(kbd);
      chip.appendChild(label);
      shortcuts.appendChild(chip);
    }

    div.appendChild(mark);
    div.appendChild(strong);
    div.appendChild(p);
    div.appendChild(shortcuts);
    rootEl.appendChild(div);
  }

  function applyHighlight(root) {
    const blocks = root.querySelectorAll("pre.code-block");
    for (const pre of blocks) {
      const lang = pre.dataset.lang || "";
      const code = pre.querySelector("code");
      if (!code) continue;
      const raw = code.textContent;
      code.innerHTML = highlight(raw, lang);

      if (pre.parentElement?.classList.contains("code-wrap")) continue;

      const wrap = document.createElement("div");
      wrap.className = "code-wrap";

      const head = document.createElement("div");
      head.className = "code-head";

      const langEl = document.createElement("span");
      langEl.className = "code-lang";
      langEl.textContent = lang || "code";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "code-copy";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", () => {
        navigator.clipboard?.writeText(raw).then(() => {
          copyBtn.textContent = "Copied";
          setTimeout(() => {
            copyBtn.textContent = "Copy";
          }, 1500);
        });
      });

      head.appendChild(langEl);
      head.appendChild(copyBtn);

      pre.parentNode.insertBefore(wrap, pre);
      wrap.appendChild(head);
      wrap.appendChild(pre);
    }
  }

  function addUserMessage(text) {
    clearEmptyState();
    state.entries.push({
      type: "user",
      text: String(text || ""),
      at: new Date().toISOString(),
    });
    const wrap = document.createElement("div");
    wrap.className = "msg msg--user chat-message chat-user";

    const head = document.createElement("div");
    head.className = "msg-head";
    const role = document.createElement("div");
    role.className = "msg-role role";
    role.textContent = "You";
    head.appendChild(role);
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body";
    const p = document.createElement("p");
    p.textContent = text;
    body.appendChild(p);
    wrap.appendChild(body);

    rootEl.appendChild(wrap);
    scrollToBottom();
  }

  function addError(message) {
    clearEmptyState();
    state.entries.push({
      type: "error",
      text: String(message || ""),
      at: new Date().toISOString(),
    });
    const wrap = document.createElement("div");
    wrap.className = "msg msg--error chat-message chat-error";

    const head = document.createElement("div");
    head.className = "msg-head";
    const role = document.createElement("div");
    role.className = "msg-role role";
    role.textContent = "Error";
    head.appendChild(role);
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body";
    body.textContent = String(message);
    wrap.appendChild(body);

    rootEl.appendChild(wrap);
    scrollToBottom();
  }

  const KNOWN_TOOL_NAMES = new Set([
    "read_file", "read_files", "list_dir", "directory_tree", "glob", "grep",
    "write_file", "append_file", "edit_file", "multi_edit",
    "replace_lines", "insert_lines", "delete_lines", "delete_file", "undo_file",
    "run_command", "save_memory", "web_search", "fetch_url",
    "list_skills", "read_skill", "install_skill", "show_media",
  ]);

  function isToolCallJsonBlock(rawJson) {
    try {
      const obj = JSON.parse(rawJson.trim());
      const name = typeof obj?.name === "string" ? obj.name.toLowerCase() : "";
      return Boolean(
        obj &&
          typeof obj === "object" &&
          (KNOWN_TOOL_NAMES.has(name) || name.startsWith("mcp__")) &&
          obj.args &&
          typeof obj.args === "object"
      );
    } catch {
      return false;
    }
  }

  function stripRawToolTags(text) {
    if (typeof text !== "string") return "";
    let out = text
      .replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/gi, "")
      .replace(/<(?:write_file|writefile|append_file|appendfile)\s+path=["'][^"']+["'][^>]*>[\s\S]*?(?:<\/(?:write_file|writefile|append_file|appendfile)>|$)/gi, "")
      .replace(/```(?:tool_call|tool-call)\r?\n[\s\S]*?(?:```|$)/gi, "")
      .replace(/```(?:json)?\r?\n([\s\S]*?)```/gi, (full, inner) =>
        isToolCallJsonBlock(inner) ? "" : full
      )
      .replace(/^\s*(\{"name"\s*:\s*"[a-z_]+"[\s\S]*?\})\s*$/gim, (full, inner) =>
        isToolCallJsonBlock(inner) ? "" : full
      )
      .replace(/^\s*cmd=[^\r\n]+$/gim, "")
      .replace(/<[|\uff5c]{1,2}\s*DSML[\s\S]*$/gi, "")
      .replace(/<task_complete\s*\/?>|\[TASK_COMPLETE\]/gi, "");

    // Collapse excessive blank lines left after stripping tool calls
    out = out.replace(/\n{3,}/g, "\n\n").trim();
    return out;
  }

  function attachCopyAnswerButton(headEl, getRawText) {
    if (!headEl || headEl.querySelector(".msg-copy-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "msg-copy-btn";
    btn.title = "Copy full answer";
    btn.textContent = "Copy";
    btn.addEventListener("click", () => {
      const txt = String(getRawText() || "").trim();
      if (!txt) return;
      navigator.clipboard?.writeText(txt).then(() => {
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = "Copy";
        }, 1500);
      });
    });
    headEl.appendChild(btn);
  }

  function extractThinkAndBody(text) {
    if (typeof text !== "string") return { thoughts: "", body: "" };
    const parts = [];
    const withoutThink = text.replace(/<(?:think|thought)>([\s\S]*?)(?:<\/(?:think|thought)>|$)/gi, (_m, inner) => {
      if (inner && inner.trim()) parts.push(inner.trim());
      return "";
    });
    return {
      thoughts: parts.join("\n\n"),
      body: withoutThink.trim(),
    };
  }

  function formatCharCount(len) {
    if (len >= 1000) return `${(len / 1000).toFixed(1)}k chars`;
    return `${len} chars`;
  }

  function createThoughtElement(thoughts, open = false) {
    const details = document.createElement("details");
    details.className = "thought-block";
    if (open) details.open = true;

    const summary = document.createElement("summary");
    summary.className = "thought-summary";
    summary.textContent = thoughts
      ? `Thinking (${formatCharCount(thoughts.length)})`
      : "Thinking";
    details.appendChild(summary);

    const pre = document.createElement("pre");
    pre.className = "thought-pre";
    pre.textContent = thoughts || "";
    details.appendChild(pre);
    return { details, summary, pre };
  }

  function createStepsDrawer() {
    const details = document.createElement("details");
    details.className = "steps-drawer";
    details.hidden = true;

    const summary = document.createElement("summary");
    summary.className = "steps-summary";

    const left = document.createElement("span");
    left.className = "steps-summary-left";
    left.textContent = "Execution Steps (0 actions)";

    const latest = document.createElement("span");
    latest.className = "steps-summary-latest";

    summary.appendChild(left);
    summary.appendChild(latest);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "steps-body";
    details.appendChild(body);

    return { details, left, latest, body };
  }

  function createCompactTerminalCard({ command, exitCode, output, killed, killReason }) {
    const item = document.createElement("div");
    item.className = "step-term-item";

    const head = document.createElement("div");
    head.className = "step-term-head";

    const cmdLabel = document.createElement("code");
    cmdLabel.className = "chat-term-cmd";
    cmdLabel.textContent = `cmd=${command}`;
    head.appendChild(cmdLabel);

    const isOk = (exitCode === 0 || exitCode === "0") && !killed;
    const badge = document.createElement("span");
    badge.className = `chat-term-badge ${isOk ? "is-ok" : "is-err"}`;
    badge.textContent = isOk ? "exit 0" : `exit ${exitCode ?? -1}`;
    if (killed) badge.textContent += ` (${killReason || "killed"})`;
    head.appendChild(badge);

    item.appendChild(head);

    const pre = document.createElement("pre");
    pre.className = "step-term-pre";
    pre.textContent = output || "(no output)";
    item.appendChild(pre);

    return item;
  }

  function addAssistantHistory(content, pending = null) {
    clearEmptyState();
    state.entries.push({
      type: "assistant",
      text: typeof content === "string" ? content : "",
      tools: [],
      at: new Date().toISOString(),
    });

    const { thoughts, body: bodyWithoutThink } = extractThinkAndBody(content);
    const cleaned = stripRawToolTags(bodyWithoutThink);
    const allThoughts = [...(pending?.thoughts || []), ...(thoughts ? [thoughts] : [])]
      .filter(Boolean)
      .join("\n\n");
    const pendingSteps = pending?.steps || [];

    if (!cleaned && !allThoughts && pendingSteps.length === 0) {
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "msg msg--assistant chat-message chat-assistant";

    const head = document.createElement("div");
    head.className = "msg-head";
    const role = document.createElement("div");
    role.className = "msg-role role";
    role.textContent = "Assistant";
    head.appendChild(role);
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body";
    wrap.appendChild(body);

    if (allThoughts) {
      body.appendChild(createThoughtElement(allThoughts, false).details);
    }

    if (pendingSteps.length > 0) {
      const drawer = createStepsDrawer();
      drawer.details.hidden = false;
      drawer.left.textContent = `Execution Steps (${pendingSteps.length} ${pendingSteps.length === 1 ? "action" : "actions"})`;
      const last = pendingSteps[pendingSteps.length - 1];
      drawer.latest.textContent = last?.label || "";
      for (const s of pendingSteps) {
        if (s.kind === "terminal") {
          drawer.body.appendChild(createCompactTerminalCard(s.data));
        } else if (s.kind === "note") {
          const note = document.createElement("div");
          note.className = "step-note";
          note.textContent = s.text;
          drawer.body.appendChild(note);
        }
      }
      body.appendChild(drawer.details);
    }

    if (typeof cleaned === "string" && cleaned.length > 0) {
      const textPart = document.createElement("div");
      textPart.className = "text-block rendered";
      textPart.innerHTML = renderMarkdown(cleaned);
      applyHighlight(textPart);
      body.appendChild(textPart);
      attachCopyAnswerButton(head, () => cleaned);
    }

    rootEl.appendChild(wrap);
    scrollToBottom();
  }

  function startAssistant() {
    if (state.current) {
      return state.current;
    }
    clearEmptyState();
    const wrap = document.createElement("div");
    wrap.className = "msg msg--assistant chat-message chat-assistant streaming";

    const head = document.createElement("div");
    head.className = "msg-head";
    const role = document.createElement("div");
    role.className = "msg-role role";
    role.textContent = "Assistant";
    head.appendChild(role);
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body";

    const steps = createStepsDrawer();
    const approvalZone = document.createElement("div");
    approvalZone.className = "approval-zone";
    const answerWrap = document.createElement("div");
    answerWrap.className = "answer-wrap";

    body.appendChild(steps.details);
    body.appendChild(approvalZone);
    body.appendChild(answerWrap);
    wrap.appendChild(body);

    const indicator = document.createElement("div");
    indicator.className = "streaming-indicator";
    indicator.textContent = "Processing...";
    wrap.appendChild(indicator);

    rootEl.appendChild(wrap);
    scrollToBottom();

    const entry = {
      type: "assistant",
      text: "",
      tools: [],
      at: new Date().toISOString(),
    };
    state.entries.push(entry);
    state.current = {
      el: wrap,
      body,
      steps,
      stepCount: 0,
      approvalZone,
      answerWrap,
      indicator,
      parts: [],
      entry,
      thought: null,
      thoughtRaw: "",
      streamState: { mode: "text", buf: "", closeTag: "" },
    };
    return state.current;
  }

  function setStatusText(text) {
    const cur = state.current;
    if (!cur || !cur.indicator) return;
    cur.indicator.textContent = text || "Processing...";
  }

  function appendReasoning(text) {
    const cur = state.current;
    if (!cur || !text) return;
    if (!cur.thought) {
      cur.thought = createThoughtElement("", false);
      cur.body.prepend(cur.thought.details);
    }
    cur.thoughtRaw += text;
    cur.thought.pre.appendChild(document.createTextNode(text));
    cur.thought.pre.scrollTop = cur.thought.pre.scrollHeight;
    cur.thought.summary.textContent = `Thinking (${formatCharCount(cur.thoughtRaw.length)})`;
    setStatusText("Thinking...");
    scrollToBottom();
  }

  function currentTextPart() {
    const cur = state.current;
    if (!cur) return null;
    const last = cur.parts[cur.parts.length - 1];
    if (last && last.type === "text") return last;
    const part = {
      type: "text",
      el: document.createElement("div"),
      raw: "",
    };
    part.el.className = "text-block";
    cur.answerWrap.appendChild(part.el);
    cur.parts.push(part);
    return part;
  }

  function scheduleLiveRender(part) {
    if (!part || part.renderTimer) return;
    part.renderTimer = setTimeout(() => {
      part.renderTimer = null;
      if (!part.el || !part.el.isConnected) return;
      const cleaned = stripRawToolTags(extractThinkAndBody(part.raw).body);
      if (!cleaned) {
        part.el.replaceChildren();
        return;
      }
      part.el.classList.add("rendered");
      part.el.innerHTML = renderMarkdown(cleaned);
      scrollToBottom();
    }, 110);
  }

  function emitVisibleText(text) {
    if (!text) return;
    const cur = state.current;
    if (!cur) return;
    const part = currentTextPart();
    if (!part) return;
    if (text.trim().length > 0) {
      if (cur.thought?.details?.open) {
        cur.thought.details.open = false;
      }
      setStatusText("Writing response...");
    }
    part.raw += text;
    scheduleLiveRender(part);
    scrollToBottom();
  }

  const OPEN_TAGS = [
    { tag: "<think>", mode: "think", close: "</think>" },
    { tag: "<thought>", mode: "think", close: "</thought>" },
    { tag: "<tool_call>", mode: "suppressed", close: "</tool_call>" },
    { tag: "<write_file", mode: "suppressed", close: "</write_file>" },
    { tag: "<writefile", mode: "suppressed", close: "</writefile>" },
    { tag: "<append_file", mode: "suppressed", close: "</append_file>" },
    { tag: "<appendfile", mode: "suppressed", close: "</appendfile>" },
    { tag: "<task_complete", mode: "suppressed", close: ">" },
    { tag: "</task_complete", mode: "suppressed", close: ">" },
    { tag: "```tool_call", mode: "suppressed", close: "```" },
    { tag: "```tool-call", mode: "suppressed", close: "```" },
    {
      tag: "<ï½œdsmlï½œ",
      mode: "suppressed",
      closeRegex: /<\/[|\uff5c]{1,2}\s*dsml\s*[|\uff5c]{1,2}\s*(?:function_)?calls\s*>/i,
      holdLen: 28,
    },
    {
      tag: "<|dsml|",
      mode: "suppressed",
      closeRegex: /<\/[|\uff5c]{1,2}\s*dsml\s*[|\uff5c]{1,2}\s*(?:function_)?calls\s*>/i,
      holdLen: 28,
    },
  ];

  function appendChunk(text) {
    const cur = state.current;
    if (!cur || !text) return;
    if (cur.entry) {
      cur.entry.text += text;
    }

    const st = cur.streamState;
    st.buf += text;

    while (st.buf.length > 0) {
      if (st.mode === "text") {
        const lower = st.buf.toLowerCase();
        let bestIdx = -1;
        let bestSpec = null;

        for (const spec of OPEN_TAGS) {
          const idx = lower.indexOf(spec.tag);
          if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
            bestIdx = idx;
            bestSpec = spec;
          }
        }

        if (bestIdx === -1) {
          // Hold back a potential partial open tag at the very end of the buffer
          const holdIdx = Math.max(st.buf.lastIndexOf("<"), st.buf.lastIndexOf("`"));
          if (holdIdx !== -1 && st.buf.length - holdIdx < 16) {
            const safe = st.buf.slice(0, holdIdx);
            emitVisibleText(safe);
            st.buf = st.buf.slice(holdIdx);
            break;
          }
          emitVisibleText(st.buf);
          st.buf = "";
          break;
        }

        if (bestIdx > 0) {
          emitVisibleText(st.buf.slice(0, bestIdx));
        }
        st.buf = st.buf.slice(bestIdx + bestSpec.tag.length);
        st.mode = bestSpec.mode;
        st.closeTag = bestSpec.close || "";
        st.closeRegex = bestSpec.closeRegex || null;
        st.holdLen = bestSpec.holdLen || (st.closeTag.length + 2);
        if (st.mode === "suppressed") {
          setStatusText("Preparing tool call...");
        }
      } else {
        let closeIdx = -1;
        let closeLen = 0;
        if (st.closeRegex) {
          const m = st.closeRegex.exec(st.buf);
          if (m) {
            closeIdx = m.index;
            closeLen = m[0].length;
          }
        } else {
          const lower = st.buf.toLowerCase();
          closeIdx = lower.indexOf(st.closeTag);
          closeLen = st.closeTag.length;
        }
        if (closeIdx === -1) {
          const holdLen = st.holdLen || 16;
          if (st.buf.length > holdLen) {
            const chunk = st.buf.slice(0, st.buf.length - holdLen);
            if (st.mode === "think") appendReasoning(chunk);
            st.buf = st.buf.slice(st.buf.length - holdLen);
          }
          break;
        }

        const inner = st.buf.slice(0, closeIdx);
        if (st.mode === "think" && inner) {
          appendReasoning(inner);
        }
        st.buf = st.buf.slice(closeIdx + closeLen);
        st.mode = "text";
        st.closeTag = "";
        st.closeRegex = null;
        st.holdLen = 0;
      }
    }
  }

  function flushPreToolNarration(cur) {
    const textParts = cur.parts.filter((p) => p.type === "text");
    if (textParts.length === 0) return;
    const combined = textParts.map((p) => p.raw).join("").trim();
    const cleaned = stripRawToolTags(combined);
    for (const p of textParts) {
      p.el.remove();
    }
    cur.parts = cur.parts.filter((p) => p.type !== "text");
    if (cleaned) {
      const note = document.createElement("div");
      note.className = "step-note";
      note.textContent = cleaned.length > 320 ? cleaned.slice(0, 320) + "..." : cleaned;
      cur.steps.body.appendChild(note);
    }
  }

  function bumpStepCount(cur, latestLabel) {
    cur.stepCount += 1;
    cur.steps.details.hidden = false;
    cur.steps.left.textContent = `Execution Steps (${cur.stepCount} ${cur.stepCount === 1 ? "action" : "actions"})`;
    if (latestLabel) cur.steps.latest.textContent = latestLabel;
    cur.steps.body.scrollTop = cur.steps.body.scrollHeight;
  }

  /**
   * Menampilkan hasil terminal (terkelompok di steps drawer jika turn sedang berjalan,
   * atau sebagai pesan mandiri jika dipicu langsung oleh user)
   */
  function addTerminalMessage({ command, shell, exitCode, output, killed, killReason }) {
    clearEmptyState();

    state.entries.push({
      type: "terminal",
      command: String(command || ""),
      shell: shell || "",
      exitCode: exitCode ?? 0,
      output: String(output || ""),
      killed: Boolean(killed),
      killReason: killReason || null,
      at: new Date().toISOString(),
    });

    if (state.current) {
      const cur = state.current;
      flushPreToolNarration(cur);
      const card = createCompactTerminalCard({ command, exitCode, output, killed, killReason });
      cur.steps.body.appendChild(card);
      bumpStepCount(cur, `cmd: ${String(command || "").slice(0, 48)}`);
      scrollToBottom();
      return;
    }

    const wrap = document.createElement("div");
    wrap.className = "msg msg--terminal chat-message chat-terminal";

    const head = document.createElement("div");
    head.className = "msg-head chat-term-head";

    const left = document.createElement("div");
    left.className = "chat-term-title";

    const icon = document.createElement("span");
    icon.className = "chat-term-icon";
    icon.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 17 6-6-6-6"/><path d="M12 19h8"/></svg>`;
    left.appendChild(icon);

    const role = document.createElement("span");
    role.className = "msg-role";
    role.textContent = "Terminal";
    left.appendChild(role);

    const cmdLabel = document.createElement("code");
    cmdLabel.className = "chat-term-cmd";
    cmdLabel.textContent = `cmd=${command}`;
    left.appendChild(cmdLabel);

    head.appendChild(left);

    const right = document.createElement("div");
    right.className = "chat-term-meta";

    const isOk = (exitCode === 0 || exitCode === "0") && !killed;
    const badge = document.createElement("span");
    badge.className = `chat-term-badge ${isOk ? "is-ok" : "is-err"}`;
    badge.textContent = isOk ? "exit 0" : `exit ${exitCode ?? -1}`;
    if (killed) badge.textContent += ` (${killReason || "killed"})`;
    right.appendChild(badge);

    const copyBtn = document.createElement("button");
    copyBtn.className = "btn-icon chat-term-copy";
    copyBtn.title = "Copy output";
    copyBtn.setAttribute("aria-label", "Copy output");
    copyBtn.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`;
    copyBtn.addEventListener("click", () => {
      const textToCopy = output || "";
      navigator.clipboard?.writeText(textToCopy).then(() => {
        copyBtn.title = "Copied!";
        setTimeout(() => { copyBtn.title = "Copy output"; }, 1600);
      });
    });
    right.appendChild(copyBtn);

    head.appendChild(right);
    wrap.appendChild(head);

    const body = document.createElement("div");
    body.className = "msg-body chat-term-body";

    const pre = document.createElement("pre");
    pre.className = "chat-term-pre";
    const code = document.createElement("code");
    code.textContent = output || "(no output)";
    pre.appendChild(code);
    body.appendChild(pre);

    wrap.appendChild(body);
    rootEl.appendChild(wrap);
    scrollToBottom();
  }

  function addToolCall({ id, name, args }) {
    const cur = state.current;
    if (!cur) return null;

    flushPreToolNarration(cur);

    const card = document.createElement("div");
    card.className = "tool-call";
    card.dataset.id = id;
    card.dataset.status = "pending";

    const head = document.createElement("div");
    head.className = "tool-head";

    const toggle = document.createElement("span");
    toggle.className = "tool-toggle";
    toggle.textContent = "\u25B8";
    head.appendChild(toggle);

    const nameEl = document.createElement("span");
    nameEl.className = "tool-name";
    nameEl.textContent = name;
    head.appendChild(nameEl);

    if (typeof args?.path === "string" && args.path.trim() && onOpenFile) {
      const filePath = args.path.trim();
      const targetLine = Number(args.start_line) || null;
      const fileBtn = document.createElement("button");
      fileBtn.type = "button";
      fileBtn.className = "tool-file-link";
      fileBtn.title = `Open ${filePath} in editor`;
      fileBtn.textContent = targetLine ? `${filePath}:${targetLine}` : filePath;
      fileBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        onOpenFile(filePath, targetLine);
      });
      head.appendChild(fileBtn);
    }

    const statusEl = document.createElement("span");
    statusEl.className = "tool-status";
    statusEl.textContent = "running";
    head.appendChild(statusEl);

    head.addEventListener("click", () => {
      const open = card.dataset.open === "true";
      card.dataset.open = open ? "false" : "true";
    });

    card.appendChild(head);

    const body = document.createElement("div");
    body.className = "tool-body";

    if (args && Object.keys(args).length > 0) {
      const argsSec = document.createElement("div");
      argsSec.className = "tool-section";
      const argsLabel = document.createElement("div");
      argsLabel.className = "tool-label";
      argsLabel.textContent = "Arguments";
      argsSec.appendChild(argsLabel);
      const pre = document.createElement("pre");
      pre.className = "tool-pre";
      pre.textContent = safeJson(args);
      argsSec.appendChild(pre);
      body.appendChild(argsSec);
    }

    card.appendChild(body);
    cur.steps.body.appendChild(card);

    const targetHint = args?.path || args?.command || args?.query || args?.url || args?.name || "";
    const label = targetHint ? `${name} \u00b7 ${String(targetHint).slice(0, 42)}` : name;
    bumpStepCount(cur, label);

    const toolRecord = {
      id,
      name,
      args: args || {},
      ok: null,
      summary: null,
    };
    if (cur.entry) cur.entry.tools.push(toolRecord);

    const part = { type: "tool", id, el: card, statusEl, body, toolRecord };
    cur.parts.push(part);
    scrollToBottom();
    return part;
  }

  function updateToolResult({ id, ok, summary }) {
    const cur = state.current;
    if (!cur) return;
    const part = cur.parts.find((p) => p.type === "tool" && p.id === id);
    if (!part) return;

    if (part.toolRecord) {
      part.toolRecord.ok = Boolean(ok);
      part.toolRecord.summary = summary || (ok ? "ok" : "error");
    }

    part.el.dataset.status = ok ? "ok" : "error";
    part.statusEl.textContent = ok ? "ok" : "error";

    const sec = document.createElement("div");
    sec.className = "tool-section";
    const label = document.createElement("div");
    label.className = "tool-label";
    label.textContent = "Result";
    sec.appendChild(label);

    const el = document.createElement("div");
    el.className = "tool-summary";
    el.textContent = summary || (ok ? "ok" : "error");
    sec.appendChild(el);

    part.body.appendChild(sec);
    scrollToBottom();
  }

  function addApprovalBlock({ toolCallId, command, shell, dangerous = false, reason = null }) {
    const cur = state.current;
    if (!cur) return;

    const card = document.createElement("div");
    card.className = dangerous
      ? "tool-call tool-approval tool-approval--danger"
      : "tool-call tool-approval";
    card.dataset.id = toolCallId;
    card.dataset.status = "pending";
    card.dataset.open = "true";

    const head = document.createElement("div");
    head.className = "tool-head";
    const nameEl = document.createElement("span");
    nameEl.className = "tool-name";
    nameEl.textContent = dangerous ? "Confirm Dangerous Command" : "Confirm Command";
    head.appendChild(nameEl);
    const statusEl = document.createElement("span");
    statusEl.className = "tool-status";
    statusEl.textContent = dangerous ? "manual approval required" : "awaiting approval";
    head.appendChild(statusEl);
    card.appendChild(head);

    const body = document.createElement("div");
    body.className = "tool-body";

    const shellEl = document.createElement("div");
    shellEl.className = "approval-shell";
    shellEl.textContent = reason
      ? `shell: ${shell} \u00b7 risk: ${reason}`
      : `shell: ${shell}`;
    body.appendChild(shellEl);

    const cmd = document.createElement("div");
    cmd.className = "approval-cmd";
    cmd.textContent = command;
    body.appendChild(cmd);

    const actions = document.createElement("div");
    actions.className = "approval-actions";

    const cancel = document.createElement("button");
    cancel.className = "btn btn-ghost";
    cancel.textContent = "Deny";
    cancel.addEventListener("click", () => {
      disableActions();
      card.dataset.status = "denied";
      statusEl.textContent = "denied";
      onApproval?.(toolCallId, false);
    });

    const run = document.createElement("button");
    run.className = "btn btn-primary";
    run.textContent = "Run";
    run.addEventListener("click", () => {
      disableActions();
      card.dataset.status = "pending";
      statusEl.textContent = "running...";
      onApproval?.(toolCallId, true);
    });

    actions.appendChild(cancel);
    actions.appendChild(run);
    body.appendChild(actions);
    card.appendChild(body);

    cur.approvalZone.appendChild(card);
    scrollToBottom();

    function disableActions() {
      cancel.disabled = true;
      run.disabled = true;
    }
  }

  function markApprovalResult(toolCallId, approved) {
    const card = rootEl.querySelector(
      `.tool-approval[data-id="${cssEscape(toolCallId)}"]`
    );
    if (!card) return;
    if (!approved) card.dataset.status = "denied";
  }

  function endAssistant() {
    const cur = state.current;
    if (!cur) return;

    // Flush any remaining buffered text in streaming state
    if (cur.streamState.buf) {
      if (cur.streamState.mode === "think") {
        appendReasoning(cur.streamState.buf);
      } else if (cur.streamState.mode === "text") {
        emitVisibleText(cur.streamState.buf);
      }
      cur.streamState.buf = "";
    }

    cur.el.classList.remove("streaming");
    if (cur.indicator) cur.indicator.remove();
    if (cur.thought?.details) cur.thought.details.open = false;

    let hasVisibleContent = Boolean(cur.thoughtRaw && cur.thoughtRaw.trim());
    if (cur.stepCount > 0 || cur.parts.some((p) => p.type === "tool")) hasVisibleContent = true;

    const finalTextChunks = [];
    for (const part of cur.parts) {
      if (part.type === "text" && part.raw.length > 0) {
        if (part.renderTimer) {
          clearTimeout(part.renderTimer);
          part.renderTimer = null;
        }
        const { thoughts, body: bodyWithoutThink } = extractThinkAndBody(part.raw);
        if (thoughts) {
          hasVisibleContent = true;
          appendReasoning(thoughts);
          if (cur.thought?.details) cur.thought.details.open = false;
        }

        const cleaned = stripRawToolTags(bodyWithoutThink);
        if (!cleaned) {
          part.el.remove();
          continue;
        }
        finalTextChunks.push(cleaned);
        hasVisibleContent = true;
        part.el.classList.add("rendered");
        part.el.replaceChildren();
        part.el.innerHTML = renderMarkdown(cleaned);
        applyHighlight(part.el);
      }
    }

    if (finalTextChunks.length > 0) {
      const headEl = cur.el.querySelector(".msg-head");
      const fullCopy = finalTextChunks.join("\n\n");
      attachCopyAnswerButton(headEl, () => fullCopy);
    }

    if (!hasVisibleContent) {
      cur.el.remove();
      if (cur.entry && state.entries[state.entries.length - 1] === cur.entry) {
        state.entries.pop();
      }
    }
    state.current = null;
  }

  function clear() {
    state.current = null;
    state.entries = [];
    showEmpty();
  }

  function loadHistory(messages) {
    clear();
    if (!Array.isArray(messages) || messages.length === 0) return;
    const visible = messages.filter(
      (m) =>
        (m.role === "user" && typeof m.content === "string") ||
        (m.role === "assistant" && typeof m.content === "string" && m.content.length > 0)
    );

    let pending = { thoughts: [], steps: [] };
    const flushPendingAsCard = () => {
      if (pending.thoughts.length > 0 || pending.steps.length > 0) {
        addAssistantHistory("", pending);
        pending = { thoughts: [], steps: [] };
      }
    };

    for (const m of visible) {
      if (m.terminalResult) {
        pending.steps.push({
          kind: "terminal",
          label: `cmd: ${String(m.terminalResult.command || "").slice(0, 42)}`,
          data: m.terminalResult,
        });
        continue;
      }

      if (typeof m.content === "string" && m.content.startsWith("[Hasil Terminal")) {
        const cmdMatch = m.content.match(/\[Hasil Terminal untuk "(.*?)" \(exit (-?\d+)\)\]:\s*```(?:\w+)?\r?\n([\s\S]*?)\r?\n```/);
        if (cmdMatch) {
          pending.steps.push({
            kind: "terminal",
            label: cmdMatch[1].slice(0, 42),
            data: {
              command: cmdMatch[1].replace(/^cmd=/, ""),
              exitCode: parseInt(cmdMatch[2], 10),
              output: cmdMatch[3],
            },
          });
          continue;
        }
      }

      if (m.role === "user") {
        if (
          m.content.startsWith("[Tool Result") ||
          m.content.startsWith("[System Notice]") ||
          m.content.startsWith("Lanjutkan tugas sebelumnya dari titik terakhir kamu berhenti.") ||
          m.content.startsWith("Lanjutkan progres tugas sebelumnya hingga selesai.")
        ) {
          continue;
        }
        flushPendingAsCard();
        addUserMessage(m.content);
        continue;
      }

      // Assistant message
      const hasToolTags =
        /<tool_call>|<(?:write_file|writefile|append_file|appendfile)\b|<[|\uff5c]{1,2}\s*DSML/i.test(
          m.content
        );
      if (hasToolTags) {
        const { thoughts, body } = extractThinkAndBody(m.content);
        if (thoughts) pending.thoughts.push(thoughts);
        const note = stripRawToolTags(body);
        if (note) {
          pending.steps.push({
            kind: "note",
            label: note.slice(0, 42),
            text: note.length > 300 ? note.slice(0, 300) + "..." : note,
          });
        } else {
          pending.steps.push({
            kind: "note",
            label: "tool call",
            text: "Running tool...",
          });
        }
      } else {
        addAssistantHistory(m.content, pending);
        pending = { thoughts: [], steps: [] };
      }
    }

    flushPendingAsCard();
  }

  function safeJson(value) {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  function cssEscape(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return String(s).replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function hasMessages() {
    return state.entries.length > 0;
  }

  function exportMarkdown(meta = {}) {
    const lines = [
      "# Agent Desk - Chat Export",
      "",
      `- **Date**: ${new Date().toISOString()}`,
      `- **Project**: \`${meta.projectRoot || "Not selected"}\``,
      `- **Provider / Model**: \`${meta.providerId || "-"} / ${meta.model || "-"}\``,
      `- **Mode**: \`${meta.mode || "-"}\``,
      "",
      "---",
      "",
    ];

    for (const e of state.entries) {
      if (e.type === "user") {
        lines.push("### You", "", e.text, "");
      } else if (e.type === "assistant") {
        lines.push("### Assistant", "");
        if (e.text) lines.push(e.text, "");
        if (Array.isArray(e.tools) && e.tools.length > 0) {
          for (const t of e.tools) {
            const status = t.ok === false ? "ERROR" : t.ok === true ? "OK" : "PENDING";
            lines.push(`- **Tool** \`${t.name}\` [${status}]${t.summary ? `: ${t.summary}` : ""}`);
          }
          lines.push("");
        }
      } else if (e.type === "terminal") {
        lines.push(
          `### Terminal (\`cmd=${e.command}\` \u00b7 exit ${e.exitCode})`,
          "",
          "```",
          e.output || "(no output)",
          "```",
          ""
        );
      } else if (e.type === "error") {
        lines.push(`### Error`, "", `> ${e.text}`, "");
      }
    }

    return lines.join("\n");
  }

  function addMediaMessage({ path, mediaType, caption, size }) {
    clearEmptyState();
    const wrap = document.createElement("div");
    wrap.className = "msg msg--media chat-message";

    const card = document.createElement("div");
    card.className = "msg-media-card";

    const src = `/api/media?path=${encodeURIComponent(String(path || ""))}`;
    if (mediaType === "video") {
      const video = document.createElement("video");
      video.className = "chat-media-video";
      video.controls = true;
      video.preload = "metadata";
      video.src = src;
      card.appendChild(video);
    } else if (mediaType === "audio") {
      const audio = document.createElement("audio");
      audio.className = "chat-media-audio";
      audio.controls = true;
      audio.src = src;
      card.appendChild(audio);
    } else {
      const img = document.createElement("img");
      img.className = "chat-media-img";
      img.src = src;
      img.alt = caption || path || "Media preview";
      img.loading = "lazy";
      card.appendChild(img);
    }

    const meta = document.createElement("div");
    meta.className = "msg-media-meta";
    const capEl = document.createElement("span");
    capEl.className = "msg-media-caption";
    capEl.textContent = caption || path || "Media";
    meta.appendChild(capEl);

    if (typeof size === "number" && size > 0) {
      const sizeEl = document.createElement("span");
      sizeEl.className = "msg-media-size";
      const mb = size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
      sizeEl.textContent = mb;
      meta.appendChild(sizeEl);
    }

    card.appendChild(meta);
    wrap.appendChild(card);

    if (state.current?.body) {
      state.current.body.appendChild(wrap);
    } else {
      rootEl.appendChild(wrap);
    }
    scrollToBottom();
  }

  function exportJson(meta = {}) {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        projectRoot: meta.projectRoot || null,
        provider: meta.providerId || null,
        model: meta.model || null,
        mode: meta.mode || null,
        messages: state.entries,
      },
      null,
      2
    );
  }

  showEmpty();

  return {
    addUserMessage,
    addError,
    addAssistantHistory,
    addTerminalMessage,
    addMediaMessage,
    startAssistant,
    appendChunk,
    appendReasoning,
    setStatusText,
    addToolCall,
    updateToolResult,
    addApprovalBlock,
    markApprovalResult,
    endAssistant,
    clear,
    loadHistory,
    hasMessages,
    exportMarkdown,
    exportJson,
  };
}
