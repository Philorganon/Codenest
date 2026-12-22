const VALID = ["plan", "write", "full"];

export function createModeSwitch(rootEl, onChange) {
  const buttons = [...rootEl.querySelectorAll(".mode-btn")];
  let current = "plan";

  for (const btn of buttons) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      if (!VALID.includes(mode) || mode === current) return;
      setMode(mode);
      onChange?.(mode);
    });
  }

  function setMode(mode) {
    if (!VALID.includes(mode)) return;
    current = mode;
    for (const btn of buttons) {
      btn.setAttribute(
        "aria-selected",
        btn.dataset.mode === mode ? "true" : "false"
      );
    }
  }

  setMode(current);

  return {
    setMode,
    getMode: () => current,
  };
}