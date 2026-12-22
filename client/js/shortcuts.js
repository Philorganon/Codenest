export function installShortcuts({
  onClearChat,
  onFocusComposer,
  onCancel,
  onOpenProject,
  onSaveFile,
  onQuickOpen,
  onCommandPalette,
  onToggleSidebar,
  onShowExplorer,
  onShowSearch,
  onToggleTerminal,
  onToggleChat,
} = {}) {
  function isModifier(e) {
    return e.ctrlKey || e.metaKey;
  }

  function handler(e) {
    const key = String(e.key || "").toLowerCase();

    if (key === "p" && isModifier(e) && e.shiftKey && !e.altKey) {
      e.preventDefault();
      onCommandPalette?.();
      return;
    }
    if (key === "p" && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onQuickOpen?.();
      return;
    }
    if (key === "s" && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onSaveFile?.();
      return;
    }
    if (key === "b" && isModifier(e) && e.altKey && !e.shiftKey) {
      e.preventDefault();
      onToggleChat?.();
      return;
    }
    if (key === "b" && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onToggleSidebar?.();
      return;
    }
    if (key === "e" && isModifier(e) && e.shiftKey && !e.altKey) {
      e.preventDefault();
      onShowExplorer?.();
      return;
    }
    if (key === "f" && isModifier(e) && e.shiftKey && !e.altKey) {
      e.preventDefault();
      onShowSearch?.();
      return;
    }
    if ((e.key === "`" || e.code === "Backquote" || key === "j") && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onToggleTerminal?.();
      return;
    }
    if (key === "k" && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onFocusComposer?.();
      return;
    }
    if (key === "l" && isModifier(e) && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      onClearChat?.();
      return;
    }
    if (key === "o" && isModifier(e) && e.shiftKey) {
      e.preventDefault();
      onOpenProject?.();
      return;
    }
    if (e.key === "Escape") {
      onCancel?.();
    }
  }

  document.addEventListener("keydown", handler);
  return () => document.removeEventListener("keydown", handler);
}