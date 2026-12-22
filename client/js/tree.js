import { detectLanguageFromPath } from "./highlight.js";

const SVG_CHEVRON = `<svg class="tree-chevron" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`;
const SVG_FOLDER = `<svg class="tree-folder-ico" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>`;
const SVG_RENAME = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
const SVG_TRASH = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`;

export function createFileTree(
  rootEl,
  { onRequestDir, onOpenFile, onDeleteEntry, onRenameEntry } = {}
) {
  const state = {
    loaded: new Map(), // path -> entries array
    openDirs: new Set(),
    selectedPath: null,
    lastQuery: "",
    root: null,
    refreshing: false,
    pendingRefresh: false,
  };

  function clearEmptyState() {
    const empty = rootEl.querySelector(".tree-empty");
    if (empty) empty.remove();
  }

  function showEmpty(message) {
    rootEl.replaceChildren();
    const div = document.createElement("div");
    div.className = "tree-empty";
    div.textContent = message;
    rootEl.appendChild(div);
  }

  function buildNode(entry, depth, parentPath) {
    const relPath = parentPath
      ? `${parentPath}/${entry.name}`
      : entry.name;

    const node = document.createElement("div");
    node.className =
      "tree-node tree-item " + (entry.type === "dir" ? "is-dir" : "is-file");
    node.style.setProperty("--depth", String(depth));
    node.tabIndex = 0;
    node.setAttribute("role", "treeitem");
    node.setAttribute("aria-label", entry.name);

    const icon = document.createElement("span");
    icon.className = "tree-icon";
    icon.setAttribute("aria-hidden", "true");
    if (entry.type === "dir") {
      icon.innerHTML = SVG_CHEVRON;
      node.appendChild(icon);
      const folderIco = document.createElement("span");
      folderIco.className = "tree-folder";
      folderIco.setAttribute("aria-hidden", "true");
      folderIco.innerHTML = SVG_FOLDER;
      node.appendChild(folderIco);
    } else {
      const lang = detectLanguageFromPath(entry.name);
      icon.className = "tree-icon tree-file-badge";
      icon.textContent = lang.badge;
      icon.dataset.lang = lang.id;
      icon.title = lang.label;
      icon.style.color = lang.color;
      node.appendChild(icon);
    }

    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = entry.name;
    node.appendChild(label);

    const actions = document.createElement("span");
    actions.className = "tree-node-actions";

    if (onRenameEntry) {
      const btnRen = document.createElement("button");
      btnRen.type = "button";
      btnRen.className = "tree-node-btn";
      btnRen.title = "Rename";
      btnRen.setAttribute("aria-label", `Rename ${entry.name}`);
      btnRen.innerHTML = SVG_RENAME;
      btnRen.addEventListener("click", (e) => {
        e.stopPropagation();
        onRenameEntry(relPath, entry.type);
      });
      actions.appendChild(btnRen);
    }

    if (onDeleteEntry) {
      const btnDel = document.createElement("button");
      btnDel.type = "button";
      btnDel.className = "tree-node-btn is-danger";
      btnDel.title = "Delete";
      btnDel.setAttribute("aria-label", `Delete ${entry.name}`);
      btnDel.innerHTML = SVG_TRASH;
      btnDel.addEventListener("click", (e) => {
        e.stopPropagation();
        onDeleteEntry(relPath, entry.type);
      });
      actions.appendChild(btnDel);
    }

    if (actions.children.length > 0) {
      node.appendChild(actions);
    }

    node.dataset.path = relPath;
    node.dataset.type = entry.type;

    if (entry.type === "dir") {
      const isOpen = state.openDirs.has(relPath);
      node.dataset.open = isOpen ? "true" : "false";
      node.setAttribute("aria-expanded", isOpen ? "true" : "false");
      if (state.selectedPath === relPath) {
        node.classList.add("is-selected");
      }
      const toggle = () => {
        state.selectedPath = relPath;
        rootEl
          .querySelectorAll(".tree-node.is-selected")
          .forEach((el) => el.classList.remove("is-selected"));
        node.classList.add("is-selected");
        toggleDir(node, relPath, depth);
      };
      node.addEventListener("click", toggle);
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
    } else {
      if (state.selectedPath === relPath) {
        node.classList.add("is-selected");
      }
      const openIt = () => {
        state.selectedPath = relPath;
        rootEl
          .querySelectorAll(".tree-node.is-selected")
          .forEach((el) => el.classList.remove("is-selected"));
        node.classList.add("is-selected");
        onOpenFile?.(relPath);
      };
      node.addEventListener("click", openIt);
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openIt();
        }
      });
    }

    return node;
  }

  async function toggleDir(node, relPath, depth) {
    const isOpen = node.dataset.open === "true";
    if (isOpen) {
      state.openDirs.delete(relPath);
      node.dataset.open = "false";
      node.setAttribute("aria-expanded", "false");
      let next = node.nextElementSibling;
      while (next && !isSameOrShallower(next, depth)) {
        const cur = next;
        next = next.nextElementSibling;
        cur.remove();
      }
      return;
    }

    state.openDirs.add(relPath);
    node.dataset.open = "true";
    node.setAttribute("aria-expanded", "true");

    const loading = document.createElement("div");
    loading.className = "tree-loading";
    loading.style.paddingLeft = `calc(var(--sp-3) + ${(depth + 1) * 12}px)`;
    loading.textContent = "loading...";
    node.after(loading);

    try {
      const entries = await onRequestDir(relPath);
      state.loaded.set(relPath, entries);
      loading.remove();

      if (node.dataset.open !== "true") return;
      renderSubtree(node, entries, depth, relPath);
      if (state.lastQuery) applyFilter(state.lastQuery);
    } catch (err) {
      loading.textContent = `error: ${err.message || "failed to load"}`;
    }
  }

  function renderSubtree(anchorNode, entries, depth, parentPath) {
    let anchor = anchorNode;
    for (const entry of entries) {
      const child = buildNode(entry, depth + 1, parentPath);
      anchor.after(child);
      anchor = child;
      if (entry.type === "dir") {
        const childPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
        if (state.openDirs.has(childPath) && state.loaded.has(childPath)) {
          anchor = renderSubtree(child, state.loaded.get(childPath), depth + 1, childPath);
        }
      }
    }
    return anchor;
  }

  function isSameOrShallower(node, depth) {
    const d = Number(node.style.getPropertyValue("--depth") || 0);
    return d <= depth;
  }

  function setRoot(rootPath) {
    const rootChanged = state.root !== rootPath;
    state.root = rootPath;
    if (rootChanged) {
      state.loaded.clear();
      state.openDirs.clear();
      state.selectedPath = null;
    }
    if (!rootPath) {
      showEmpty("Select a project folder first.");
      return;
    }
    if (rootEl.children.length === 0 || rootChanged) {
      showEmpty("Loading...");
    }
    loadTopLevel();
  }

  async function loadTopLevel() {
    const prevScroll = rootEl.scrollTop;
    try {
      const topEntries = await onRequestDir("");
      state.loaded.set("", topEntries);

      const openList = [...state.openDirs].sort(
        (a, b) => a.split("/").length - b.split("/").length
      );
      if (openList.length > 0) {
        await Promise.all(
          openList.map(async (dirPath) => {
            try {
              const dirEntries = await onRequestDir(dirPath);
              state.loaded.set(dirPath, dirEntries);
            } catch {
              state.openDirs.delete(dirPath);
              state.loaded.delete(dirPath);
            }
          })
        );
      }

      const frag = document.createDocumentFragment();
      for (const entry of topEntries) {
        const node = buildNode(entry, 0, "");
        frag.appendChild(node);
        if (entry.type === "dir" && state.openDirs.has(entry.name) && state.loaded.has(entry.name)) {
          appendExpandedChildren(frag, state.loaded.get(entry.name), 1, entry.name);
        }
      }

      rootEl.replaceChildren(frag);
      clearEmptyState();
      if (topEntries.length === 0) {
        showEmpty("Empty folder.");
      } else {
        if (state.lastQuery) applyFilter(state.lastQuery);
        rootEl.scrollTop = prevScroll;
      }
    } catch (err) {
      showEmpty(`Failed to load: ${err.message || "error"}`);
    }
  }

  function appendExpandedChildren(frag, entries, depth, parentPath) {
    for (const entry of entries) {
      const child = buildNode(entry, depth, parentPath);
      frag.appendChild(child);
      if (entry.type === "dir") {
        const childPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
        if (state.openDirs.has(childPath) && state.loaded.has(childPath)) {
          appendExpandedChildren(frag, state.loaded.get(childPath), depth + 1, childPath);
        }
      }
    }
  }

  async function refresh() {
    if (!state.root) return;
    if (state.refreshing) {
      state.pendingRefresh = true;
      return;
    }
    state.refreshing = true;
    try {
      await loadTopLevel();
    } finally {
      state.refreshing = false;
      if (state.pendingRefresh) {
        state.pendingRefresh = false;
        refresh();
      }
    }
  }

  function applyFilter(query) {
    const q = String(query || "").trim().toLowerCase();
    const nodes = rootEl.querySelectorAll(".tree-node, .tree-item");
    for (const node of nodes) {
      if (!q) {
        node.style.display = "";
      } else {
        const text = (node.dataset.path || node.textContent).toLowerCase();
        node.style.display = text.includes(q) ? "" : "none";
      }
    }
  }

  function filter(query) {
    state.lastQuery = String(query || "");
    applyFilter(state.lastQuery);
  }

  function setActiveFile(relPath) {
    state.selectedPath = relPath ? String(relPath).replace(/\\/g, "/") : null;
    rootEl.querySelectorAll(".tree-node.is-selected").forEach((el) => {
      el.classList.remove("is-selected");
    });
    if (state.selectedPath) {
      for (const el of rootEl.querySelectorAll(".tree-node")) {
        if (el.dataset.path === state.selectedPath) {
          el.classList.add("is-selected");
          break;
        }
      }
    }
  }

  function collapseAll() {
    state.openDirs.clear();
    if (state.root) refresh();
  }

  function getSelectedDir() {
    if (!state.selectedPath) return "";
    const parts = state.selectedPath.split("/");
    for (const el of rootEl.querySelectorAll(".tree-node")) {
      if (el.dataset.path === state.selectedPath) {
        if (el.dataset.type === "dir") return state.selectedPath;
        break;
      }
    }
    parts.pop();
    return parts.join("/");
  }

  return {
    setRoot,
    refresh,
    filter,
    setActiveFile,
    collapseAll,
    getSelectedDir,
  };
}
