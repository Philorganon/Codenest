export function createTerminal(rootEl, { onSendErrorToAI } = {}) {
  const entries = new Map(); // toolCallId -> { el, out, exitEl, command, chunks }

  function clearEmptyState() {
    const empty = rootEl.querySelector(".term-empty");
    if (empty) empty.remove();
  }

  function showEmptyIfNeeded() {
    if (rootEl.children.length === 0) {
      const div = document.createElement("div");
      div.className = "term-empty";
      div.textContent = "No commands executed yet.";
      rootEl.appendChild(div);
    }
  }

  function createEntry(toolCallId, command, shell) {
    clearEmptyState();
    const entry = document.createElement("div");
    entry.className = "term-entry";
    entry.dataset.id = toolCallId;

    const shellLabel = document.createElement("span");
    shellLabel.className = "term-shell";
    shellLabel.textContent = shell;
    entry.appendChild(shellLabel);

    const cmd = document.createElement("div");
    cmd.className = "term-cmd";
    cmd.textContent = command;
    entry.appendChild(cmd);

    const out = document.createElement("pre");
    out.className = "term-out";
    entry.appendChild(out);

    rootEl.appendChild(entry);
    scrollToBottom();

    const record = { el: entry, out, exitEl: null, command: String(command || ""), chunks: [] };
    entries.set(toolCallId, record);
    return record;
  }

  function append(toolCallId, text, isStderr) {
    const rec = entries.get(toolCallId);
    if (!rec) return;
    rec.chunks.push(String(text || ""));
    if (rec.chunks.length > 200) rec.chunks = rec.chunks.slice(-200);
    if (isStderr && rec.out.className === "term-out") {
      // Create a new pre element for stderr if not present
      const errOut = document.createElement("pre");
      errOut.className = "term-out stderr";
      rec.out.after(errOut);
      rec.out = errOut;
    } else if (!isStderr && rec.out.classList.contains("stderr")) {
      const newOut = document.createElement("pre");
      newOut.className = "term-out";
      rec.el.appendChild(newOut);
      rec.out = newOut;
    }
    rec.out.appendChild(document.createTextNode(text));
    scrollToBottom();
  }

  function setExit(toolCallId, code, killed, killReason) {
    const rec = entries.get(toolCallId);
    if (!rec) return;
    if (rec.exitEl) rec.exitEl.remove();
    const exit = document.createElement("div");
    exit.className = "term-exit";
    exit.dataset.code = String(code);
    let text = `exit ${code}`;
    if (killed) {
      text += ` (killed: ${killReason || "unknown"})`;
    }
    exit.textContent = text;
    if (code !== 0 && !killed && typeof onSendErrorToAI === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "term-ask-ai-btn";
      btn.textContent = "Send Error to AI";
      btn.addEventListener("click", () => {
        const output = rec.chunks.join("").slice(-5000);
        onSendErrorToAI({ command: rec.command, code, output });
      });
      exit.appendChild(btn);
    }
    rec.el.appendChild(exit);
    rec.exitEl = exit;
    scrollToBottom();
  }

  function scrollToBottom() {
    rootEl.scrollTop = rootEl.scrollHeight;
  }

  function clear() {
    entries.clear();
    rootEl.replaceChildren();
    showEmptyIfNeeded();
  }

  showEmptyIfNeeded();

  return {
    createEntry,
    append,
    setExit,
    clear,
  };
}