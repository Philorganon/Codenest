import { highlight, detectLanguageFromPath } from "./highlight.js";

function escapePlain(s) {
  return String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

function normPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function formatBytes(n) {
  const num = Number(n || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function createCodeEditor(
  els,
  {
    onRequestRead,
    onSaveFile,
    onAskAiWithSelection,
    onStateChange,
    onCursorChange,
  } = {}
) {
  const state = {
    tabs: [], // { path, name, content, savedContent, dirty, loading, binary, tooLarge, size, scrollTop, scrollLeft, selStart, selEnd, externalNotice, targetLine, error }
    activePath: null,
    wordWrap: false,
    projectName: "",
  };

  function getActiveTab() {
    if (!state.activePath) return null;
    return state.tabs.find((t) => t.path === state.activePath) || null;
  }

  function notifyStateChange() {
    onStateChange?.({
      tabs: state.tabs.map((t) => ({
        path: t.path,
        name: t.name,
        dirty: Boolean(t.dirty),
        loading: Boolean(t.loading),
        binary: Boolean(t.binary),
        tooLarge: Boolean(t.tooLarge),
      })),
      activePath: state.activePath,
      wordWrap: state.wordWrap,
    });
  }

  function renderTabs() {
    if (!els.editorTabs) return;
    els.editorTabs.replaceChildren();

    for (const tab of state.tabs) {
      const lang = detectLanguageFromPath(tab.name);
      const isActive = tab.path === state.activePath;

      const btn = document.createElement("div");
      btn.className = "editor-tab";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(isActive));
      btn.dataset.path = tab.path;
      btn.dataset.dirty = String(Boolean(tab.dirty));
      btn.title = tab.path;
      btn.tabIndex = 0;

      const badge = document.createElement("span");
      badge.className = "file-badge";
      badge.textContent = lang.badge;
      badge.dataset.lang = lang.id;
      badge.title = lang.label;
      badge.style.color = lang.color;
      btn.appendChild(badge);

      const nameEl = document.createElement("span");
      nameEl.className = "editor-tab-name";
      nameEl.textContent = tab.name;
      btn.appendChild(nameEl);

      const closeWrap = document.createElement("button");
      closeWrap.type = "button";
      closeWrap.className = "editor-tab-close";
      closeWrap.title = tab.dirty ? "Unsaved changes (click to close)" : "Close tab";
      closeWrap.setAttribute("aria-label", `Close ${tab.name}`);
      closeWrap.textContent = tab.dirty ? "\u25CF" : "\u00D7";
      closeWrap.addEventListener("click", (e) => {
        e.stopPropagation();
        closeTab(tab.path);
      });
      btn.appendChild(closeWrap);

      btn.addEventListener("click", () => {
        activateTab(tab.path);
      });
      btn.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          closeTab(tab.path);
        }
      });
      btn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          activateTab(tab.path);
        }
      });

      els.editorTabs.appendChild(btn);
    }

    if (els.btnEditorSave) {
      const active = getActiveTab();
      els.btnEditorSave.disabled = !active || !active.dirty || active.binary || active.tooLarge;
    }
    if (els.btnEditorReload) {
      els.btnEditorReload.disabled = !getActiveTab();
    }
    if (els.btnEditorAskAi) {
      els.btnEditorAskAi.disabled = !getActiveTab();
    }
  }

  function renderBreadcrumbs() {
    if (!els.editorBreadcrumbs) return;
    const active = getActiveTab();
    els.editorBreadcrumbs.replaceChildren();
    if (!active) {
      els.editorBreadcrumbs.hidden = true;
      return;
    }
    els.editorBreadcrumbs.hidden = false;

    const pathWrap = document.createElement("div");
    pathWrap.className = "breadcrumbs-path";

    const parts = [];
    if (state.projectName) parts.push(state.projectName);
    parts.push(...active.path.split("/").filter(Boolean));

    parts.forEach((seg, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "breadcrumb-sep";
        sep.textContent = "\u203A";
        pathWrap.appendChild(sep);
      }
      const item = document.createElement("span");
      item.className = idx === parts.length - 1 ? "breadcrumb-item is-file" : "breadcrumb-item";
      item.textContent = seg;
      pathWrap.appendChild(item);
    });

    els.editorBreadcrumbs.appendChild(pathWrap);

    const metaWrap = document.createElement("div");
    metaWrap.className = "breadcrumbs-meta";

    const lang = detectLanguageFromPath(active.name);
    const langPill = document.createElement("span");
    langPill.className = "breadcrumb-pill";
    langPill.textContent = lang.label;
    metaWrap.appendChild(langPill);

    if (active.binary || active.tooLarge) {
      const ro = document.createElement("span");
      ro.className = "breadcrumb-pill is-warn";
      ro.textContent = "Read-Only";
      metaWrap.appendChild(ro);
    } else if (active.externalNotice === "ai_updated") {
      const aiPill = document.createElement("span");
      aiPill.className = "breadcrumb-pill is-info";
      aiPill.textContent = "Updated by AI";
      metaWrap.appendChild(aiPill);
    }

    els.editorBreadcrumbs.appendChild(metaWrap);
  }

  function renderBanner(tab) {
    if (!els.editorBanner) return;
    els.editorBanner.replaceChildren();
    if (!tab) {
      els.editorBanner.hidden = true;
      return;
    }

    let msgText = "";
    let actionLabel = "";
    let onAction = null;

    if (tab.error) {
      msgText = `Failed to load file: ${tab.error}`;
      actionLabel = "Retry";
      onAction = () => reloadActiveTab();
    } else if (tab.loading) {
      msgText = `Loading ${tab.path}...`;
    } else if (tab.binary) {
      const mediaTarget = String(tab.absPath || tab.path || "");
      const mediaExt = (mediaTarget.split(".").pop() || "").toLowerCase();
      const imageExts = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"]);
      const videoExts = new Set(["mp4", "webm", "mov"]);
      const audioExts = new Set(["mp3", "wav", "flac", "ogg", "m4a"]);

      if (imageExts.has(mediaExt) || videoExts.has(mediaExt) || audioExts.has(mediaExt)) {
        const src = `/api/media?path=${encodeURIComponent(mediaTarget)}`;
        const wrap = document.createElement("div");
        wrap.className = "editor-media-preview-wrap";

        const label = document.createElement("div");
        label.className = "editor-media-label";
        label.textContent = `Media Preview (${formatBytes(tab.size)}) - ${tab.path}`;
        wrap.appendChild(label);

        if (videoExts.has(mediaExt)) {
          const v = document.createElement("video");
          v.className = "editor-media-preview";
          v.controls = true;
          v.preload = "metadata";
          v.src = src;
          wrap.appendChild(v);
        } else if (audioExts.has(mediaExt)) {
          const a = document.createElement("audio");
          a.className = "editor-media-audio";
          a.controls = true;
          a.src = src;
          wrap.appendChild(a);
        } else {
          const img = document.createElement("img");
          img.className = "editor-media-preview";
          img.src = src;
          img.alt = tab.path;
          wrap.appendChild(img);
        }

        els.editorBanner.appendChild(wrap);
        els.editorBanner.hidden = false;
        return;
      }

      msgText = `Binary file (${formatBytes(tab.size)}) cannot be edited in the text editor.`;
    } else if (tab.tooLarge) {
      msgText = `File is ${formatBytes(tab.size)} (>1 MB). Showing first 64 KB preview (Read-Only).`;
    } else if (tab.externalNotice === "disk_conflict") {
      msgText = "This file changed on disk while you have unsaved edits.";
      actionLabel = "Reload from Disk";
      onAction = () => reloadActiveTab();
    }

    if (!msgText) {
      els.editorBanner.hidden = true;
      return;
    }

    const span = document.createElement("span");
    span.textContent = msgText;
    els.editorBanner.appendChild(span);

    if (actionLabel && onAction) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-ghost editor-banner-btn";
      btn.textContent = actionLabel;
      btn.addEventListener("click", onAction);
      els.editorBanner.appendChild(btn);
    }
    els.editorBanner.hidden = false;
  }

  function renderGutterAndHighlight(tab, activeLine = 1) {
    const content = tab ? String(tab.content || "") : "";
    const lines = content.split("\n");
    const total = Math.max(1, lines.length);

    if (els.editorGutter) {
      const frag = document.createDocumentFragment();
      for (let i = 1; i <= total; i++) {
        const ln = document.createElement("div");
        ln.className = i === activeLine ? "gutter-ln is-active" : "gutter-ln";
        ln.textContent = String(i);
        frag.appendChild(ln);
      }
      els.editorGutter.replaceChildren(frag);
    }

    if (els.editorHighlightCode && tab) {
      const lang = detectLanguageFromPath(tab.name);
      // Skip regex highlight for very large files (>120KB) to keep typing instantaneous
      const rawHtml =
        content.length > 120000 ? escapePlain(content) : highlight(content, lang.id);
      els.editorHighlightCode.innerHTML = rawHtml + (content.endsWith("\n") ? "\n " : "\n");
    }
  }

  function computeCursor(tab) {
    const ta = els.editorTextarea;
    if (!tab || !ta) {
      return {
        path: null,
        line: 1,
        col: 1,
        selectedChars: 0,
        totalLines: 0,
        language: "Plain Text",
        dirty: false,
      };
    }
    const pos = ta.selectionStart || 0;
    const before = ta.value.slice(0, pos);
    const lines = before.split("\n");
    const line = lines.length;
    const col = lines[lines.length - 1].length + 1;
    const selectedChars = Math.max(0, (ta.selectionEnd || 0) - pos);
    const totalLines = Math.max(1, ta.value.split("\n").length);
    const lang = detectLanguageFromPath(tab.name);
    return {
      path: tab.path,
      line,
      col,
      selectedChars,
      totalLines,
      language: lang.label,
      dirty: Boolean(tab.dirty),
    };
  }

  function updateCursorUI() {
    const tab = getActiveTab();
    const cur = computeCursor(tab);
    if (els.editorGutter && tab) {
      const children = els.editorGutter.children;
      for (let i = 0; i < children.length; i++) {
        children[i].classList.toggle("is-active", i + 1 === cur.line);
      }
    }
    onCursorChange?.(cur);
  }

  function renderActiveSurface({ silent = false } = {}) {
    const tab = getActiveTab();
    renderTabs();
    renderBreadcrumbs();
    renderBanner(tab);

    if (!tab) {
      if (els.editorWelcome) els.editorWelcome.hidden = false;
      if (els.editorSurface) els.editorSurface.hidden = true;
      if (!silent) {
        onCursorChange?.({
          path: null,
          line: 1,
          col: 1,
          selectedChars: 0,
          totalLines: 0,
          language: "Plain Text",
          dirty: false,
        });
        notifyStateChange();
      }
      return;
    }

    if (els.editorWelcome) els.editorWelcome.hidden = true;
    if (els.editorSurface) {
      els.editorSurface.hidden = Boolean(tab.binary || tab.loading || tab.error);
      els.editorSurface.dataset.wrap = String(state.wordWrap);
    }

    if (els.editorTextarea && !tab.binary && !tab.loading && !tab.error) {
      els.editorTextarea.readOnly = Boolean(tab.tooLarge);
      if (els.editorTextarea.value !== tab.content) {
        els.editorTextarea.value = tab.content;
      }
      renderGutterAndHighlight(tab, 1);

      requestAnimationFrame(() => {
        if (!els.editorTextarea) return;
        if (typeof tab.targetLine === "number" && tab.targetLine > 0) {
          jumpToLine(tab.targetLine);
          tab.targetLine = null;
        } else {
          els.editorTextarea.scrollTop = tab.scrollTop || 0;
          els.editorTextarea.scrollLeft = tab.scrollLeft || 0;
          if (els.editorHighlightPre) {
            els.editorHighlightPre.scrollTop = tab.scrollTop || 0;
            els.editorHighlightPre.scrollLeft = tab.scrollLeft || 0;
          }
          if (els.editorGutter) {
            els.editorGutter.scrollTop = tab.scrollTop || 0;
          }
          if (typeof tab.selStart === "number" && typeof tab.selEnd === "number") {
            try {
              els.editorTextarea.setSelectionRange(tab.selStart, tab.selEnd);
            } catch {}
          }
        }
        updateCursorUI();
      });
    } else {
      if (!silent) {
        onCursorChange?.({
          path: tab.path,
          line: 1,
          col: 1,
          selectedChars: 0,
          totalLines: 0,
          language: detectLanguageFromPath(tab.name).label,
          dirty: Boolean(tab.dirty),
        });
      }
    }

    if (!silent) notifyStateChange();
  }

  function jumpToLine(lineNum) {
    const tab = getActiveTab();
    const ta = els.editorTextarea;
    if (!tab || !ta) return;
    const lines = ta.value.split("\n");
    const targetIdx = Math.max(0, Math.min(lines.length - 1, lineNum - 1));
    let charOffset = 0;
    for (let i = 0; i < targetIdx; i++) {
      charOffset += lines[i].length + 1;
    }
    const lineEnd = charOffset + lines[targetIdx].length;
    ta.focus();
    ta.setSelectionRange(charOffset, lineEnd);
    const lineH = 20;
    const desiredScroll = Math.max(0, targetIdx * lineH - Math.floor(ta.clientHeight / 3));
    ta.scrollTop = desiredScroll;
    if (els.editorHighlightPre) els.editorHighlightPre.scrollTop = desiredScroll;
    if (els.editorGutter) els.editorGutter.scrollTop = desiredScroll;
    tab.scrollTop = desiredScroll;
    updateCursorUI();
  }

  function saveCurrentScrollAndSelection() {
    const tab = getActiveTab();
    const ta = els.editorTextarea;
    if (!tab || !ta) return;
    tab.scrollTop = ta.scrollTop;
    tab.scrollLeft = ta.scrollLeft;
    tab.selStart = ta.selectionStart;
    tab.selEnd = ta.selectionEnd;
  }

  function activateTab(rawPath, targetLine = null) {
    const relPath = normPath(rawPath);
    const existing = state.tabs.find((t) => t.path === relPath);
    if (!existing) return;
    saveCurrentScrollAndSelection();
    state.activePath = relPath;
    if (typeof targetLine === "number" && targetLine > 0) {
      existing.targetLine = targetLine;
    }
    renderActiveSurface();
    if (!existing.loading && !existing.binary) {
      els.editorTextarea?.focus();
    }
  }

  function openFile(rawPath, { line = null } = {}) {
    const relPath = normPath(rawPath);
    if (!relPath) return;

    const existing = state.tabs.find((t) => t.path === relPath);
    if (existing) {
      activateTab(relPath, line);
      if (existing.error) {
        existing.loading = true;
        existing.error = null;
        renderActiveSurface();
        onRequestRead?.(relPath);
      }
      return;
    }

    saveCurrentScrollAndSelection();
    const name = relPath.split("/").pop() || relPath;
    const tab = {
      path: relPath,
      name,
      content: "",
      savedContent: "",
      dirty: false,
      loading: true,
      binary: false,
      tooLarge: false,
      size: 0,
      scrollTop: 0,
      scrollLeft: 0,
      selStart: 0,
      selEnd: 0,
      externalNotice: null,
      targetLine: typeof line === "number" && line > 0 ? line : null,
      error: null,
    };
    state.tabs.push(tab);
    state.activePath = relPath;
    renderActiveSurface();
    onRequestRead?.(relPath);
  }

  function receiveFileContent(msg) {
    const relPath = normPath(msg.path);
    const tab = state.tabs.find((t) => t.path === relPath);
    if (!tab) return;

    tab.loading = false;
    if (!msg.ok) {
      tab.error = msg.error || "Failed to read file.";
      if (state.activePath === relPath) renderActiveSurface();
      else notifyStateChange();
      return;
    }

    tab.error = null;
    tab.absPath = msg.absPath || null;
    tab.binary = Boolean(msg.binary);
    tab.tooLarge = Boolean(msg.tooLarge);
    tab.size = Number(msg.size || 0);
    tab.content = String(msg.content || "");
    tab.savedContent = tab.content;
    tab.dirty = false;
    if (tab.externalNotice !== "ai_updated") {
      tab.externalNotice = null;
    }

    if (state.activePath === relPath) {
      renderActiveSurface();
    } else {
      renderTabs();
      notifyStateChange();
    }
  }

  function receiveFileSaved(msg) {
    const relPath = normPath(msg.path);
    const tab = state.tabs.find((t) => t.path === relPath);
    if (!tab) return;
    if (!msg.ok) {
      tab.error = msg.error || "Failed to save file.";
      if (state.activePath === relPath) renderBanner(tab);
      return;
    }
    tab.savedContent = tab.content;
    tab.dirty = false;
    tab.size = Number(msg.size ?? tab.content.length);
    tab.externalNotice = null;
    if (state.activePath === relPath) {
      renderTabs();
      renderBreadcrumbs();
      renderBanner(tab);
      updateCursorUI();
    } else {
      renderTabs();
    }
    notifyStateChange();
  }

  function saveActiveTab() {
    const tab = getActiveTab();
    if (!tab || tab.loading || tab.binary || tab.tooLarge) return false;
    onSaveFile?.(tab.path, tab.content);
    return true;
  }

  function reloadActiveTab() {
    const tab = getActiveTab();
    if (!tab) return;
    tab.loading = true;
    tab.error = null;
    tab.externalNotice = null;
    renderActiveSurface();
    onRequestRead?.(tab.path);
  }

  function closeTab(rawPath) {
    const relPath = normPath(rawPath);
    const idx = state.tabs.findIndex((t) => t.path === relPath);
    if (idx < 0) return;

    state.tabs.splice(idx, 1);
    if (state.activePath === relPath) {
      const next = state.tabs[idx] || state.tabs[idx - 1] || null;
      state.activePath = next ? next.path : null;
    }
    renderActiveSurface();
  }

  function handleFsChanged(paths, { byAi = false } = {}) {
    if (!Array.isArray(paths) || paths.length === 0) return;
    const normalized = paths.map(normPath);

    for (const tab of state.tabs) {
      const touched = normalized.some(
        (p) => p === "." || p === tab.path || tab.path.endsWith(`/${p}`) || p.endsWith(`/${tab.path}`)
      );
      if (!touched) continue;

      if (tab.dirty) {
        tab.externalNotice = "disk_conflict";
        if (state.activePath === tab.path) renderBanner(tab);
      } else {
        if (byAi) tab.externalNotice = "ai_updated";
        onRequestRead?.(tab.path);
      }
    }
  }

  function handleFileDeleted(rawPath) {
    const relPath = normPath(rawPath);
    const prefix = `${relPath}/`;
    const toClose = state.tabs.filter((t) => t.path === relPath || t.path.startsWith(prefix));
    for (const t of toClose) {
      closeTab(t.path);
    }
  }

  function handleFileRenamed(rawOld, rawNew) {
    const oldPath = normPath(rawOld);
    const newPath = normPath(rawNew);
    for (const t of state.tabs) {
      if (t.path === oldPath) {
        t.path = newPath;
        t.name = newPath.split("/").pop() || newPath;
        if (state.activePath === oldPath) state.activePath = newPath;
      } else if (t.path.startsWith(`${oldPath}/`)) {
        t.path = `${newPath}${t.path.slice(oldPath.length)}`;
      }
    }
    renderActiveSurface();
  }

  function toggleWordWrap() {
    state.wordWrap = !state.wordWrap;
    if (els.editorSurface) {
      els.editorSurface.dataset.wrap = String(state.wordWrap);
    }
    if (els.btnEditorWrap) {
      els.btnEditorWrap.dataset.active = String(state.wordWrap);
    }
    notifyStateChange();
    return state.wordWrap;
  }

  function setProjectName(rootPath) {
    if (!rootPath) {
      state.projectName = "";
    } else {
      const parts = String(rootPath).replace(/\\/g, "/").split("/").filter(Boolean);
      state.projectName = parts[parts.length - 1] || rootPath;
    }
    renderBreadcrumbs();
  }

  function clearAll() {
    state.tabs = [];
    state.activePath = null;
    renderActiveSurface();
  }

  function getActiveContext() {
    const tab = getActiveTab();
    if (!tab) return null;
    const ta = els.editorTextarea;
    let selection = "";
    let startLine = 1;
    let endLine = 1;
    if (ta && state.activePath === tab.path) {
      const s = ta.selectionStart || 0;
      const e = ta.selectionEnd || 0;
      if (e > s) {
        selection = ta.value.slice(s, e);
        startLine = ta.value.slice(0, s).split("\n").length;
        endLine = ta.value.slice(0, e).split("\n").length;
      }
    }
    return {
      path: tab.path,
      content: tab.content,
      selection,
      startLine,
      endLine,
      dirty: Boolean(tab.dirty),
    };
  }

  function getOpenTabs() {
    return state.tabs.map((t) => ({
      path: t.path,
      name: t.name,
      dirty: Boolean(t.dirty),
      active: t.path === state.activePath,
    }));
  }

  // Bind textarea events
  if (els.editorTextarea) {
    const ta = els.editorTextarea;

    ta.addEventListener("input", () => {
      const tab = getActiveTab();
      if (!tab || tab.tooLarge || tab.binary) return;
      tab.content = ta.value;
      tab.dirty = tab.content !== tab.savedContent;
      if (!tab.dirty && tab.externalNotice === "ai_updated") {
        tab.externalNotice = null;
      }
      renderTabs();
      const cur = computeCursor(tab);
      renderGutterAndHighlight(tab, cur.line);
      onCursorChange?.(cur);
      notifyStateChange();
    });

    ta.addEventListener("scroll", () => {
      if (els.editorHighlightPre) {
        els.editorHighlightPre.scrollTop = ta.scrollTop;
        els.editorHighlightPre.scrollLeft = ta.scrollLeft;
      }
      if (els.editorGutter) {
        els.editorGutter.scrollTop = ta.scrollTop;
      }
      const tab = getActiveTab();
      if (tab) {
        tab.scrollTop = ta.scrollTop;
        tab.scrollLeft = ta.scrollLeft;
      }
    });

    for (const ev of ["keyup", "click", "select"]) {
      ta.addEventListener(ev, updateCursorUI);
    }

    ta.addEventListener("keydown", (e) => {
      const tab = getActiveTab();
      if (!tab || tab.tooLarge || tab.binary) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveActiveTab();
        return;
      }

      if (e.key === "Tab") {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const val = ta.value;

        if (start === end && !e.shiftKey) {
          ta.value = val.slice(0, start) + "  " + val.slice(end);
          ta.setSelectionRange(start + 2, start + 2);
        } else {
          const lineStart = val.lastIndexOf("\n", start - 1) + 1;
          const lineEndIdx = val.indexOf("\n", end);
          const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
          const block = val.slice(lineStart, blockEnd);
          const blockLines = block.split("\n");
          let nextLines;
          if (e.shiftKey) {
            nextLines = blockLines.map((ln) => ln.replace(/^  |^\t/, ""));
          } else {
            nextLines = blockLines.map((ln) => "  " + ln);
          }
          const replaced = nextLines.join("\n");
          ta.value = val.slice(0, lineStart) + replaced + val.slice(blockEnd);
          ta.setSelectionRange(lineStart, lineStart + replaced.length);
        }
        ta.dispatchEvent(new Event("input"));
        return;
      }

      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const val = ta.value;
        const lineStart = val.lastIndexOf("\n", start - 1) + 1;
        const currentLine = val.slice(lineStart, start);
        const indentMatch = currentLine.match(/^[ \t]+/);
        if (indentMatch) {
          e.preventDefault();
          const indent = indentMatch[0];
          ta.value = val.slice(0, start) + "\n" + indent + val.slice(end);
          const nextPos = start + 1 + indent.length;
          ta.setSelectionRange(nextPos, nextPos);
          ta.dispatchEvent(new Event("input"));
        }
      }
    });
  }

  if (els.btnEditorSave) {
    els.btnEditorSave.addEventListener("click", () => saveActiveTab());
  }
  if (els.btnEditorReload) {
    els.btnEditorReload.addEventListener("click", () => reloadActiveTab());
  }
  if (els.btnEditorWrap) {
    els.btnEditorWrap.addEventListener("click", () => toggleWordWrap());
  }
  if (els.btnEditorAskAi) {
    els.btnEditorAskAi.addEventListener("click", () => {
      const ctx = getActiveContext();
      if (ctx) onAskAiWithSelection?.(ctx);
    });
  }

  renderActiveSurface({ silent: true });

  return {
    init() {
      notifyStateChange();
      updateCursorUI();
    },
    openFile,
    activateTab,
    receiveFileContent,
    receiveFileSaved,
    handleFsChanged,
    handleFileDeleted,
    handleFileRenamed,
    saveActiveTab,
    reloadActiveTab,
    closeTab,
    toggleWordWrap,
    setProjectName,
    clearAll,
    getActiveContext,
    getOpenTabs,
  };
}
