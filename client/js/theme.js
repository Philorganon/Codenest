const root = document.documentElement;
const picker = document.getElementById("theme-select");
const allowed = new Set(["dark", "light", "graphite", "ocean"]);

let saved = "dark";
try {
  const value = localStorage.getItem("ide-theme");
  if (allowed.has(value)) saved = value;
} catch {}

function applyTheme(theme) {
  const next = allowed.has(theme) ? theme : "dark";
  root.dataset.theme = next;
  root.style.colorScheme = next === "light" ? "light" : "dark";
  if (picker) picker.value = next;
  try {
    localStorage.setItem("ide-theme", next);
  } catch {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.content = getComputedStyle(root).getPropertyValue("--bg-1").trim();
  }
}

if (picker) {
  picker.addEventListener("change", () => applyTheme(picker.value));
}

applyTheme(saved);
