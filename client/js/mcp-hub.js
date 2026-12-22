const root = document.getElementById("mcp-hub");
const $ = (id) => document.getElementById(id);

let loading = false;
let lastState = { workspaces: [], clients: [], servers: [], events: [], liveLogs: [], bridge: {}, tunnel: {} };
let openAccessDropdownKey = null;
let openActiveFolderMenu = false;
let openClientToolsId = null;
let expandedLogId = null;
let logFilter = "all";
let termuxOutput = "";
let selectedGuideWsId = "";
let selectedGuideClientId = "";
let selectedAiTab = "oauth"; // "oauth" (Claude/ChatGPT) | "gemini" (Gemini Web) | "local" (JSON/CLI)
let liveLogsTimer = null;
let liveLogsEnabled = true;
const sessionTokens = {};

try {
  const saved = JSON.parse(sessionStorage.getItem("mcpClientTokens") || "{}");
  if (saved && typeof saved === "object") Object.assign(sessionTokens, saved);
} catch {}

function saveSessionToken(clientId, secret) {
  if (!clientId) return;
  if (secret) sessionTokens[clientId] = secret;
  else delete sessionTokens[clientId];
  try {
    sessionStorage.setItem("mcpClientTokens", JSON.stringify(sessionTokens));
  } catch {}
}

const ACCESS_OPTIONS = [
  { value: "", label: "No access", desc: "AI cannot open this folder" },
  { value: "read", label: "read (Read-only)", desc: "AI can only read & search files" },
  { value: "read_write", label: "read_write (Read & Write)", desc: "AI can read and edit files" },
  { value: "full", label: "full (Full + Terminal)", desc: "AI can read, edit, & run commands" }
];

const esc = (value) => String(value ?? "").replace(
  /[&<>"']/g,
  (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]
);

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.error || data.message || `HTTP ${response.status}`
    );
  }

  return data;
}

function setVisible(visible) {
  if (!root) return;
  root.hidden = !visible;
  root.setAttribute("aria-hidden", String(!visible));
}

function showBanner(type, html) {
  const banner = $("mcp-hub-banner");
  if (!banner) return;
  if (!html) {
    banner.hidden = true;
    banner.innerHTML = "";
    banner.className = "mcp-hub-banner";
    return;
  }
  banner.className = `mcp-hub-banner mcp-hub-banner--${type}`;
  banner.innerHTML = html;
  banner.hidden = false;
}

function empty(message) {
  return `<div class="mcp-empty">${esc(message)}</div>`;
}

function showError(message) {
  const stats = $("mcp-stats");

  if (stats) {
    stats.innerHTML = `
      <div class="mcp-error" role="alert">
        <strong>Failed to load MCP Hub</strong>
        <span>${esc(message)}</span>
        <button id="mcp-retry" type="button">Try again</button>
      </div>
    `;
  }

  [
    "mcp-workspaces",
    "mcp-clients",
    "mcp-servers",
    "mcp-events"
  ].forEach((id) => {
    const element = $(id);
    if (element) element.innerHTML = empty("Data not available yet.");
  });
}

function renderQuickstart(state = {}) {
  const box = $("mcp-quickstart");
  if (!box) return;

  const workspaces = Array.isArray(state.workspaces) ? state.workspaces : [];
  const clients = Array.isArray(state.clients) ? state.clients : [];
  const bridge = state.bridge || {};
  const tunnel = state.tunnel || {};
  const activeRoot = String(state.activeProjectRoot || "").trim();
  const activeWs = workspaces.find(
    (w) => String(w.path || "").toLowerCase() === activeRoot.toLowerCase()
  );

  if (!selectedGuideClientId || !clients.some((c) => c.id === selectedGuideClientId)) {
    selectedGuideClientId = clients[0]?.id || "";
  }

  const origin = location.origin.replace("://localhost", "://127.0.0.1");
  const tunnelBase = tunnel.publicUrl ? String(tunnel.publicUrl).replace(/\/+$/, "") : "";
  const localBase = `${origin}/mcp`;
  // Gunakan satu URL stabil /mcp agar ganti folder tidak perlu konek ulang AI / ganti token
  const publicEndpoint = tunnelBase ? `${tunnelBase}/mcp` : "";
  const localEndpoint = localBase;

  const clientTok = selectedGuideClientId ? sessionTokens[selectedGuideClientId] : "";
  const displayBearer = bridge.token || clientTok || "<bridge-token>";
  const jsonSnippet = JSON.stringify(
    {
      mcpServers: {
        "agent-desk": {
          httpUrl: localEndpoint,
          headers: {
            Authorization: `Bearer ${displayBearer}`
          }
        }
      }
    },
    null,
    2
  );

  const tunnelBarHtml = `
    <div class="mcp-simple-tunnel ${tunnel.running ? "is-on" : ""}">
      <div class="mcp-simple-tunnel-info">
        <strong>${tunnel.running
          ? `Public Link Active (${tunnel.mode === "token" ? "Named Tunnel" : "Quick Tunnel"})`
          : (tunnel.starting ? "Starting Public Link..." : "Public Link Offline")}</strong>
        <small>${tunnel.running
          ? (tunnelBase ? esc(tunnelBase) : (tunnel.mode === "token"
              ? "Named Tunnel active - enter your Cloudflare domain below to display & copy the link."
              : "Waiting for Cloudflare URL..."))
          : (tunnel.hasSavedToken
              ? `Named Tunnel saved (${esc(tunnel.customHostname || "enter hostname")}) - click Start Named Tunnel.`
              : "Required when using Claude Web, ChatGPT Web, or Gemini Web.")}</small>
      </div>
      <div class="mcp-copy-row">
        ${tunnel.running || tunnel.starting
          ? `<button type="button" class="mcp-refresh mcp-danger" id="mcp-qs-tunnel-stop">Stop Link</button>`
          : `
            ${tunnel.hasSavedToken
              ? `<button type="button" class="mcp-refresh mcp-btn-accent" id="mcp-qs-tunnel-start-named">Start Named Tunnel</button>`
              : ""}
            <button type="button" class="mcp-refresh ${tunnel.hasSavedToken ? "" : "mcp-btn-accent"}" id="mcp-qs-tunnel-start">Quick Tunnel</button>
          `}
      </div>
    </div>
    ${tunnel.hasSavedToken ? `
      <div class="mcp-autostart-row">
        <label class="mcp-autostart-label">
          <input type="checkbox" id="mcp-tunnel-autostart" ${tunnel.autoStart ? "checked" : ""}>
          <span>Auto-start Named Tunnel when server starts</span>
        </label>
        <small>${esc(tunnel.customHostname || "Hostname not set")}</small>
      </div>
    ` : ""}
    ${tunnel.mode === "token" && tunnel.running && !tunnelBase ? `
      <div class="mcp-host-inline">
        <input type="text" id="mcp-qs-host-input" placeholder="Enter your Cloudflare domain (e.g. mcp.yourdomain.com)" value="${esc(tunnel.customHostname || "")}">
        <button type="button" class="mcp-refresh mcp-btn-accent" id="mcp-qs-host-save">Save &amp; Show Link</button>
      </div>
    ` : ""}
  `;

  const activeFolderLabel = activeWs ? activeWs.name : (activeRoot ? "Current IDE folder" : "(Not selected)");
  const activeFolderBarHtml = `
    <div class="mcp-active-folder-bar">
      <div class="mcp-active-folder-info">
        <strong>Active Folder (for /mcp Link):</strong>
        <code>${esc(activeRoot || "(Not selected)")}</code>
      </div>
      ${workspaces.length ? `
        <div class="mcp-access-dropdown mcp-active-folder-dd ${openActiveFolderMenu ? "is-open" : ""}">
          <button type="button" class="mcp-access-trigger" aria-expanded="${openActiveFolderMenu}" data-active-folder-toggle="true">
            <span>${esc(activeFolderLabel)}</span>
            <span class="mcp-caret" aria-hidden="true">&#9662;</span>
          </button>
          <div class="mcp-access-menu" role="menu" ${openActiveFolderMenu ? "" : "hidden"}>
            ${workspaces.map((w) => `
              <button type="button" role="menuitem"
                class="mcp-access-option ${activeWs?.id === w.id ? "is-selected" : ""}"
                data-pick-active-ws="${esc(w.id)}">
                <strong>${esc(w.name)}</strong>
                <small>${esc(w.path)}</small>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}
    </div>
  `;

  let tabContentHtml = "";
  if (selectedAiTab === "oauth") {
    const linkVal = publicEndpoint || localEndpoint;
    tabContentHtml = `
      <div class="mcp-simple-pane">
        <p class="mcp-simple-hint">
          <strong>Connect once - switch folders anytime without a new token!</strong>
          Paste this <code>/mcp</code> link into <strong>Claude</strong> or <strong>ChatGPT</strong> (Connector / MCP menu), then click <strong>Allow Connection</strong>.
        </p>
        <label class="mcp-field-label" for="mcp-qs-url">Stable MCP Link ${publicEndpoint ? "(Public - Ready to Use)" : "(Local - Start Public Link above for Web AI)"}</label>
        <div class="mcp-copy-row">
          <input type="text" readonly value="${esc(linkVal)}" id="mcp-qs-url">
          <button type="button" class="mcp-refresh mcp-btn-accent" data-copy-target="mcp-qs-url">Copy Link</button>
        </div>
      </div>
    `;
  } else if (selectedAiTab === "gemini") {
    const linkVal = publicEndpoint || localEndpoint;
    tabContentHtml = `
      <div class="mcp-simple-pane">
        <p class="mcp-simple-hint">
          For <strong>Gemini Web Custom Connector</strong>, connect once with the 3 values below. When you switch folders later, Gemini automatically reads the active folder.
        </p>
        <div class="mcp-connect-row">
          <label class="mcp-field-label" for="mcp-qs-url">1. Stable MCP Link ${publicEndpoint ? "(Public)" : "(Start Public Link first!)"}</label>
          <div class="mcp-copy-row">
            <input type="text" readonly value="${esc(linkVal)}" id="mcp-qs-url">
            <button type="button" class="mcp-refresh" data-copy-target="mcp-qs-url">Copy Link</button>
          </div>
        </div>
        <div class="mcp-connect-row">
          <label class="mcp-field-label" for="mcp-qs-cid">2. Client ID</label>
          <div class="mcp-copy-row">
            <input type="text" readonly value="${esc(bridge.oauthClientId || "")}" id="mcp-qs-cid">
            <button type="button" class="mcp-refresh" data-copy-target="mcp-qs-cid">Copy ID</button>
          </div>
        </div>
        <div class="mcp-connect-row">
          <label class="mcp-field-label" for="mcp-qs-csec">3. Client Secret</label>
          <div class="mcp-copy-row">
            <input type="text" readonly value="${esc(bridge.oauthClientSecret || "")}" id="mcp-qs-csec">
            <button type="button" class="mcp-refresh" data-copy-target="mcp-qs-csec">Copy Secret</button>
          </div>
        </div>
      </div>
    `;
  } else {
    tabContentHtml = `
      <div class="mcp-simple-pane">
        <p class="mcp-simple-hint">
          For apps on this computer (<strong>Cursor</strong>, <strong>Claude Desktop</strong>, or <strong>Gemini CLI</strong>). This single token &amp; link automatically follows the active folder.
        </p>
        <pre class="mcp-qs-pre" id="mcp-qs-json">${esc(jsonSnippet)}</pre>
        <div class="mcp-copy-row">
          <button type="button" class="mcp-refresh mcp-btn-accent" data-copy-target="mcp-qs-json">Copy JSON</button>
          <button type="button" class="mcp-refresh" data-open-manager="bridge">Advanced Settings</button>
        </div>
      </div>
    `;
  }

  box.innerHTML = `
    <div class="mcp-card-head">
      <div class="mcp-card-head-row">
        <div>
          <h2>Connect AI to This Computer</h2>
          <p>Connect once using the <code>/mcp</code> link. When you switch folders, the AI switches automatically without reconnecting or changing tokens.</p>
        </div>
        <button type="button" class="mcp-refresh" data-open-manager="bridge">Advanced Settings</button>
      </div>
    </div>

    ${tunnelBarHtml}
    ${activeFolderBarHtml}

    <div class="mcp-ai-tabs" role="tablist">
      <button type="button" role="tab" aria-selected="${selectedAiTab === "oauth"}" class="mcp-ai-tab ${selectedAiTab === "oauth" ? "is-active" : ""}" data-ai-tab="oauth">Claude / ChatGPT (Link Only)</button>
      <button type="button" role="tab" aria-selected="${selectedAiTab === "gemini"}" class="mcp-ai-tab ${selectedAiTab === "gemini" ? "is-active" : ""}" data-ai-tab="gemini">Gemini Web (Link + ID/Secret)</button>
      <button type="button" role="tab" aria-selected="${selectedAiTab === "local"}" class="mcp-ai-tab ${selectedAiTab === "local" ? "is-active" : ""}" data-ai-tab="local">Cursor / CLI (Local JSON)</button>
    </div>

    ${tabContentHtml}
  `;
}

function render(state = {}) {
  lastState = state;
  const workspaces = Array.isArray(state.workspaces) ? state.workspaces : [];
  const clients = Array.isArray(state.clients) ? state.clients : [];
  const servers = Array.isArray(state.servers) ? state.servers : [];
  const events = Array.isArray(state.events) ? state.events : [];
  const bridge = state.bridge || {};

  renderQuickstart(state);

  const stats = $("mcp-stats");
  if (stats) {
    stats.innerHTML = [
      ["Workspace", workspaces.length],
      ["AI Clients", clients.length],
      ["MCP Servers", servers.length],
      ["Active Tools", Number(state.totalTools) || 0]
    ].map(([label, value]) => `
      <div class="mcp-stat">
        <strong>${value}</strong>
        <span>${label}</span>
      </div>
    `).join("");
  }

  const workspaceList = $("mcp-workspaces");
  if (workspaceList) {
    workspaceList.innerHTML = workspaces.length
      ? workspaces.map((item) => {
        const accessRows = clients.length
          ? clients.map((client) => {
            const current = item.access?.[client.id] || "";
            const key = `${item.id}::${client.id}`;
            const isOpen = openAccessDropdownKey === key;
            const currentObj = ACCESS_OPTIONS.find((o) => o.value === current) || ACCESS_OPTIONS[0];
            return `
              <div class="mcp-access">
                <span class="mcp-access-name">${esc(client.name)} <small>(${esc(client.id)})</small></span>
                <div class="mcp-access-dropdown ${isOpen ? "is-open" : ""}" data-access-dropdown="${esc(key)}">
                  <button type="button" class="mcp-access-trigger" aria-expanded="${isOpen}" data-access-toggle="${esc(key)}">
                    <span>${esc(currentObj.label)}</span>
                    <span class="mcp-caret" aria-hidden="true">&#9662;</span>
                  </button>
                  <div class="mcp-access-menu" role="menu" ${isOpen ? "" : "hidden"}>
                    ${ACCESS_OPTIONS.map((opt) => `
                      <button type="button" role="menuitem"
                        class="mcp-access-option ${opt.value === current ? "is-selected" : ""}"
                        data-ws-access="${esc(item.id)}"
                        data-client-id="${esc(client.id)}"
                        data-access-value="${esc(opt.value)}">
                        <strong>${esc(opt.label)}</strong>
                        <small>${esc(opt.desc)}</small>
                      </button>
                    `).join("")}
                  </div>
                </div>
              </div>
            `;
          }).join("")
          : "<small>Add an AI client on the right to configure permissions.</small>";

        const isActiveWs = String(item.path || "").toLowerCase() === String(state.activeProjectRoot || "").toLowerCase();
        return `
          <article class="mcp-item ${isActiveWs ? "is-active-ws" : ""}">
            <div class="mcp-item-top">
              <div>
                <strong>${esc(item.name)} ${isActiveWs ? `<span class="mcp-active-badge">Active for AI</span>` : ""}</strong>
                <small>${esc(item.path)}</small>
              </div>
              <div class="mcp-client-actions">
                ${isActiveWs
                  ? ""
                  : `<button type="button" class="mcp-refresh mcp-btn-accent" data-activate-ws="${esc(item.id)}">Use Now</button>`}
                <button type="button" class="mcp-refresh mcp-danger" data-remove-ws="${esc(item.id)}">Remove</button>
              </div>
            </div>
            ${accessRows}
          </article>
        `;
      }).join("")
      : empty("No workspaces yet. Click '+ Use Active Folder' or fill out the form above.");
  }

  const clientList = $("mcp-clients");
  if (clientList) {
    const allTools = Array.isArray(state.allBridgeTools) && state.allBridgeTools.length
      ? state.allBridgeTools
      : ["list_directory", "read_file", "read_files", "search_text", "get_project_info", "write_file", "replace_lines", "run_command"];
    const tunnelBase = (state.tunnel?.publicUrl || "").replace(/\/+$/, "");
    const baseEndpoint = tunnelBase ? `${tunnelBase}/mcp` : `${location.origin.replace("://localhost", "://127.0.0.1")}/mcp`;
    clientList.innerHTML = clients.length
      ? clients.map((item) => {
        const cached = sessionTokens[item.id] || "";
        const assignedWs = workspaces.filter((w) => Boolean(w.access?.[item.id]));
        const primaryWs = assignedWs[0] || null;
        const aiEndpoint = assignedWs.length === 1 ? `${baseEndpoint}/${primaryWs.id}` : baseEndpoint;
        const assignedBadges = assignedWs.length
          ? assignedWs.map((w) => `<span class="mcp-folder-chip">${esc(w.name)} (${esc(w.access[item.id])})</span>`).join("")
          : `<span class="mcp-folder-chip is-muted">Follow Active Folder (/mcp)</span>`;
        const isToolsOpen = openClientToolsId === item.id;
        const hasCustomTools = Array.isArray(item.allowedTools);
        const toolsBadge = hasCustomTools
          ? `<span class="mcp-folder-chip is-custom">${item.allowedTools.length}/${allTools.length} tools</span>`
          : "";
        return `
          <article class="mcp-item">
            <div class="mcp-item-top">
              <div>
                <strong>${esc(item.name)}</strong>
                <small>Client ID: <code>${esc(item.id)}</code> &middot; ${item.credentialActive ? "Token active" : "No token yet"}</small>
                <div class="mcp-folder-chips">${assignedBadges}${toolsBadge}</div>
              </div>
              <div class="mcp-client-actions">
                <button type="button" class="mcp-refresh" data-toggle-tools="${esc(item.id)}">Tool Permissions</button>
                <button type="button" class="mcp-refresh" data-copy-raw="${esc(aiEndpoint)}" title="Copy MCP link for this AI">Copy AI Link</button>
                <button type="button" class="mcp-refresh" data-issue-token="${esc(item.id)}">
                  ${item.credentialActive ? "Regenerate Token" : "Create Token"}
                </button>
                ${item.credentialActive
                  ? `<button type="button" class="mcp-refresh mcp-danger" data-revoke-token="${esc(item.id)}">Revoke</button>`
                  : ""}
                <button type="button" class="mcp-refresh mcp-danger" data-remove-client="${esc(item.id)}">Remove</button>
              </div>
            </div>
            <div class="mcp-inline-token">
              <code>${esc(aiEndpoint)}</code>
            </div>
            ${cached ? `
              <div class="mcp-inline-token">
                <code>${esc(cached)}</code>
                <button type="button" class="mcp-refresh" data-copy-raw="${esc(cached)}">Copy</button>
              </div>
            ` : ""}
            ${isToolsOpen ? `
              <div class="mcp-tools-drawer" data-tools-drawer="${esc(item.id)}">
                <div class="mcp-tools-drawer-head">
                  <strong>Select tools ${esc(item.name)} can use</strong>
                  <small>${hasCustomTools ? "Custom mode active" : "Default: follows folder access level (read / read_write / full)"}</small>
                </div>
                <div class="mcp-tools-grid">
                  ${allTools.map((t) => {
                    const checked = hasCustomTools ? item.allowedTools.includes(t) : true;
                    return `<label class="mcp-tool-check"><input type="checkbox" value="${esc(t)}" ${checked ? "checked" : ""}> <code>${esc(t)}</code></label>`;
                  }).join("")}
                </div>
                <div class="mcp-tools-drawer-actions">
                  <button type="button" class="mcp-refresh mcp-btn-accent" data-save-tools="${esc(item.id)}">Save Tool Permissions</button>
                  <button type="button" class="mcp-refresh" data-reset-tools="${esc(item.id)}">Reset (Follow Folder Access)</button>
                </div>
              </div>
            ` : ""}
          </article>
        `;
      }).join("")
      : empty("No AI clients yet. Click + Gemini, + Claude, or + ChatGPT above.");
  }

  renderTermuxCard(state);

  const serverList = $("mcp-servers");
  if (serverList) {
    const bridgeCard = `
      <article class="mcp-item">
        <div class="mcp-item-top">
          <div>
            <strong>Local Bridge (/mcp)</strong>
            <small>Status: ${bridge.enabled ? "Active" : "Disabled"} &middot; Write: ${bridge.allowWrite ? "Yes" : "No"} &middot; Shell: ${bridge.allowShell ? "Yes" : "No"} &middot; Auth: ${esc(bridge.authMode || "oauth")}</small>
          </div>
          <button type="button" class="mcp-refresh" data-open-manager="bridge">Manage</button>
        </div>
      </article>
    `;
    const extCards = servers.length
      ? servers.map((item) => `
        <article class="mcp-item">
          <div class="mcp-item-top">
            <strong>${esc(item.id)}</strong>
            <span>${esc(item.status || "unknown")}</span>
          </div>
          <small>${Number(item.tools?.length) || 0} tools (${esc(item.transport || "mcp")})</small>
        </article>
      `).join("")
      : empty("No external MCP servers configured.");
    serverList.innerHTML = bridgeCard + extCards;
  }

  const eventList = $("mcp-events");
  if (eventList) {
    renderLiveLogs(state.liveLogs || [], events);
  }
}

function aiBadgeClass(name) {
  const n = String(name || "").toLowerCase();
  if (n.includes("claude")) return "is-claude";
  if (n.includes("gemini")) return "is-gemini";
  if (n.includes("chatgpt") || n.includes("openai")) return "is-chatgpt";
  return "is-other";
}

function renderTermuxCard(state = {}) {
  const card = $("mcp-termux-card");
  if (!card) return;
  const osText = state.osLabel || (state.isTermux ? "Android (Termux)" : "Desktop");
  card.innerHTML = `
    <div class="mcp-card-head">
      <div class="mcp-card-head-row">
        <div>
          <h2>Termux &amp; Device Quick Actions</h2>
          <p>Current system status: <strong>${esc(osText)}</strong>. Click a button for quick control.</p>
        </div>
        <span class="mcp-folder-chip ${state.isTermux ? "" : "is-muted"}">${state.isTermux ? "Termux Active" : "Non-Termux Mode"}</span>
      </div>
    </div>
    <div class="mcp-termux-actions">
      <button type="button" class="mcp-refresh" data-termux-action="memory">Memory</button>
      <button type="button" class="mcp-refresh" data-termux-action="uptime">Uptime</button>
      <button type="button" class="mcp-refresh" data-termux-action="wake_lock">Wake Lock</button>
      <button type="button" class="mcp-refresh" data-termux-action="wake_unlock">Wake Unlock</button>
      <button type="button" class="mcp-refresh" data-termux-action="battery">Battery</button>
      <button type="button" class="mcp-refresh" data-termux-action="storage">Storage</button>
      <button type="button" class="mcp-refresh" data-termux-action="info">System Info</button>
    </div>
    ${termuxOutput ? `<pre class="mcp-termux-output" id="mcp-termux-output">${esc(termuxOutput)}</pre>` : ""}
  `;
}

function renderLiveLogs(liveLogs = [], configEvents = []) {
  const eventList = $("mcp-events");
  if (!eventList) return;
  const filteredLogs = liveLogs.filter((item) => {
    if (logFilter === "all") return true;
    if (logFilter === "err") return !item.ok;
    const n = String(item.aiName || "").toLowerCase();
    return n.includes(logFilter);
  });
  const filterChips = [
    ["all", "All"],
    ["claude", "Claude"],
    ["gemini", "Gemini"],
    ["chatgpt", "ChatGPT"],
    ["err", "Error"],
  ]
    .map(
      ([val, label]) =>
        `<button type="button" class="mcp-log-chip ${logFilter === val ? "is-active" : ""}" data-log-filter="${val}">${label}</button>`
    )
    .join("");
  const controlsHtml = `
    <div class="mcp-log-toolbar">
      <div class="mcp-log-filters">
        <button type="button" class="mcp-log-live-btn ${liveLogsEnabled ? "is-on" : ""}" id="mcp-toggle-live-logs">
          ${liveLogsEnabled ? "Live" : "Paused"}
        </button>
        ${filterChips}
      </div>
      <button type="button" class="mcp-refresh" id="mcp-clear-live-logs">Clear</button>
    </div>
  `;
  const rowsHtml = filteredLogs.length
    ? filteredLogs.map((item) => {
      const isExpanded = expandedLogId === item.id;
      const payloadText = `Tool: ${item.tool}\nAI: ${item.aiName} (${item.clientId})\nWorkspace: ${item.workspaceName}\n\n--- Arguments ---\n${item.argsPreview || "(empty)"}\n\n--- Response ---\n${item.resultPreview || "(empty)"}`;
      return `
        <div class="mcp-log-item ${isExpanded ? "is-expanded" : ""}">
          <div class="mcp-log-row ${item.ok ? "is-ok" : "is-err"}" role="button" tabindex="0" data-toggle-log="${item.id}">
            <span class="mcp-log-time">${esc(item.at ? new Date(item.at).toLocaleTimeString() : "")}</span>
            <span class="mcp-ai-pill ${aiBadgeClass(item.aiName)}">${esc(item.aiName)}</span>
            <code class="mcp-log-tool">${esc(item.tool)}</code>
            <span class="mcp-log-target" title="${esc(item.target)}">${esc(item.target || item.workspaceName)}</span>
            <span class="mcp-log-meta">${esc(item.workspaceName)} &middot; ${item.durationMs !== null ? `${item.durationMs}ms` : "-"}</span>
            <span class="mcp-log-status ${item.ok ? "is-ok" : "is-err"}">${esc(item.ok ? "OK" : "ERR")}</span>
          </div>
          ${isExpanded ? `
            <div class="mcp-log-inspector">
              <div class="mcp-log-inspector-head">
                <strong>Payload Inspector</strong>
                <button type="button" class="mcp-refresh" data-copy-raw="${esc(payloadText)}">Copy Payload</button>
              </div>
              <div class="mcp-inspector-block">
                <small>Arguments</small>
                <pre>${esc(item.argsPreview || "(empty)")}</pre>
              </div>
              <div class="mcp-inspector-block">
                <small>Response / Error</small>
                <pre>${esc(item.resultPreview || "(empty)")}</pre>
              </div>
            </div>
          ` : ""}
        </div>
      `;
    }).join("")
    : (configEvents.length && logFilter === "all"
      ? configEvents.slice(0, 15).map((item) => `
        <div class="mcp-event">
          <strong>${esc(item.type)} &middot; ${esc(item.detail)}</strong>
          <span>${esc(item.at ? new Date(item.at).toLocaleString() : "")}</span>
        </div>
      `).join("")
      : empty("No matching AI activity yet. Click a log row to inspect its payload."));
  eventList.innerHTML = controlsHtml + `<div class="mcp-log-list">${rowsHtml}</div>`;
}

async function pollLiveLogs() {
  if (!liveLogsEnabled || document.body.dataset.view !== "mcp") return;
  try {
    const res = await api("/api/mcp/logs");
    if (Array.isArray(res.logs)) {
      lastState.liveLogs = res.logs;
      renderLiveLogs(res.logs, lastState.events || []);
    }
  } catch {}
}

function syncLiveLogsPolling(active) {
  if (active && !liveLogsTimer) {
    liveLogsTimer = setInterval(pollLiveLogs, 2000);
  } else if (!active && liveLogsTimer) {
    clearInterval(liveLogsTimer);
    liveLogsTimer = null;
  }
}

async function refresh() {
  if (loading) return;
  loading = true;

  const button = $("mcp-refresh");
  if (button) {
    button.disabled = true;
    button.textContent = "Loading...";
  }

  try {
    const state = await api("/api/mcp/dashboard");
    render(state);
  } catch (error) {
    showError(error.message || "Failed to reach MCP API.");
  } finally {
    loading = false;
    if (button) {
      button.disabled = false;
      button.textContent = "Refresh status";
    }
  }
}

function openHub() {
  setVisible(true);
  refresh();
}

function syncVisibility() {
  const active = document.body.dataset.view === "mcp";
  setVisible(active);
  syncLiveLogsPolling(active);
  if (active) refresh();
}

async function registerClientAndIssueToken(id, name) {
  await api("/api/workspaces/clients", {
    method: "POST",
    body: JSON.stringify({ id, name })
  });
  const res = await api(`/api/workspaces/clients/${encodeURIComponent(id)}/credential`, {
    method: "POST"
  });
  saveSessionToken(res.clientId, res.secret);
  selectedGuideClientId = res.clientId;
  showBanner(
    "token",
    `<strong>AI Client <code>${esc(name)}</code> is ready! Token saved for this session:</strong>
    <div class="mcp-token-row">
      <code id="mcp-issued-token">${esc(res.secret)}</code>
      <button type="button" class="mcp-refresh" id="mcp-copy-token">Copy Token</button>
      <button type="button" class="mcp-refresh" id="mcp-close-banner">Close</button>
    </div>`
  );
  await refresh();
}

$("mcp-workspace-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const name = String(fd.get("name") || "").trim();
  const path = String(fd.get("path") || "").trim();
  try {
    const created = await api("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, path })
    });
    if (created?.id) selectedGuideWsId = created.id;
    form.reset();
    showBanner(null);
    await refresh();
  } catch (error) {
    showBanner("error", `<strong>Failed to add workspace:</strong> ${esc(error.message)}`);
  }
});

$("mcp-client-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const fd = new FormData(form);
  const id = String(fd.get("id") || "").trim();
  const name = String(fd.get("name") || "").trim();
  try {
    await registerClientAndIssueToken(id, name);
    form.reset();
  } catch (error) {
    showBanner("error", `<strong>Failed to add AI client:</strong> ${esc(error.message)}`);
  }
});

$("mcp-add-active-ws")?.addEventListener("click", async () => {
  const activePath = lastState?.activeProjectRoot || "";
  if (!activePath) {
    showBanner("error", "<strong>No active project folder is selected.</strong>");
    return;
  }
  const parts = activePath.replace(/[\\/]+$/, "").split(/[\\/]/);
  const name = parts[parts.length - 1] || "Active Project";
  try {
    const created = await api("/api/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, path: activePath })
    });
    if (created?.id) selectedGuideWsId = created.id;
    showBanner(null);
    await refresh();
  } catch (error) {
    showBanner("error", `<strong>Workspace Info:</strong> ${esc(error.message)}`);
  }
});

if (root) {
  root.addEventListener("click", async (event) => {
    const filterBtn = event.target.closest("[data-log-filter]");
    if (filterBtn) {
      logFilter = filterBtn.dataset.logFilter || "all";
      renderLiveLogs(lastState.liveLogs || [], lastState.events || []);
      return;
    }

    const logToggle = event.target.closest("[data-toggle-log]");
    if (logToggle) {
      const id = Number(logToggle.dataset.toggleLog);
      expandedLogId = expandedLogId === id ? null : id;
      renderLiveLogs(lastState.liveLogs || [], lastState.events || []);
      return;
    }

    const toggleToolsBtn = event.target.closest("[data-toggle-tools]");
    if (toggleToolsBtn) {
      const cid = toggleToolsBtn.dataset.toggleTools;
      openClientToolsId = openClientToolsId === cid ? null : cid;
      render(lastState);
      return;
    }

    const saveToolsBtn = event.target.closest("[data-save-tools]");
    if (saveToolsBtn) {
      const cid = saveToolsBtn.dataset.saveTools;
      const drawer = root.querySelector(`[data-tools-drawer="${cid}"]`);
      const checked = drawer
        ? [...drawer.querySelectorAll('input[type="checkbox"]:checked')].map((el) => el.value)
        : [];
      try {
        await api(`/api/workspaces/clients/${encodeURIComponent(cid)}/tools`, {
          method: "PUT",
          body: JSON.stringify({ allowedTools: checked }),
        });
        openClientToolsId = null;
        showBanner("token", `<strong>Tool permissions for <code>${esc(cid)}</code> updated (${checked.length} tools).</strong>`);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to save tool permissions:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const resetToolsBtn = event.target.closest("[data-reset-tools]");
    if (resetToolsBtn) {
      const cid = resetToolsBtn.dataset.resetTools;
      try {
        await api(`/api/workspaces/clients/${encodeURIComponent(cid)}/tools`, {
          method: "PUT",
          body: JSON.stringify({ allowedTools: null }),
        });
        openClientToolsId = null;
        showBanner("token", `<strong>Tool permissions for <code>${esc(cid)}</code> reset to follow folder access.</strong>`);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to reset tool permissions:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const termuxBtn = event.target.closest("[data-termux-action]");
    if (termuxBtn) {
      const action = termuxBtn.dataset.termuxAction;
      termuxBtn.disabled = true;
      try {
        const res = await api("/api/termux/action", {
          method: "POST",
          body: JSON.stringify({ action }),
        });
        termuxOutput = res.ok ? res.output : (res.error || res.output || "Failed to run action.");
      } catch (error) {
        termuxOutput = `Error: ${error.message}`;
      } finally {
        termuxBtn.disabled = false;
        renderTermuxCard(lastState);
      }
      return;
    }

    if (event.target.closest("#mcp-toggle-live-logs")) {
      liveLogsEnabled = !liveLogsEnabled;
      renderLiveLogs(lastState.liveLogs || [], lastState.events || []);
      return;
    }

    if (event.target.closest("#mcp-clear-live-logs")) {
      try {
        await api("/api/mcp/logs", { method: "DELETE" });
        lastState.liveLogs = [];
        renderLiveLogs([], lastState.events || []);
      } catch {}
      return;
    }

    const activeToggle = event.target.closest("[data-active-folder-toggle]");
    if (activeToggle) {
      event.stopPropagation();
      openActiveFolderMenu = !openActiveFolderMenu;
      openAccessDropdownKey = null;
      render(lastState);
      return;
    }

    const pickActiveBtn = event.target.closest("[data-pick-active-ws]");
    if (pickActiveBtn) {
      event.stopPropagation();
      const workspaceId = pickActiveBtn.dataset.pickActiveWs;
      openActiveFolderMenu = false;
      try {
        const res = await api("/api/mcp/active-workspace", {
          method: "POST",
          body: JSON.stringify({ workspaceId })
        });
        showBanner("token", `<strong>Active folder switched to:</strong> <code>${esc(res.activeProjectRoot)}</code> - AI connected to <code>/mcp</code> automatically reads this folder.`);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to switch folder:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const aiTabBtn = event.target.closest("[data-ai-tab]");
    if (aiTabBtn) {
      selectedAiTab = aiTabBtn.dataset.aiTab || "oauth";
      renderQuickstart(lastState);
      return;
    }

    const toggleBtn = event.target.closest("[data-access-toggle]");
    if (toggleBtn) {
      event.stopPropagation();
      openActiveFolderMenu = false;
      const key = toggleBtn.dataset.accessToggle;
      openAccessDropdownKey = openAccessDropdownKey === key ? null : key;
      render(lastState);
      return;
    }

    const optBtn = event.target.closest("[data-ws-access][data-access-value]");
    if (optBtn) {
      event.stopPropagation();
      const wsId = optBtn.dataset.wsAccess;
      const clientId = optBtn.dataset.clientId;
      const access = optBtn.dataset.accessValue;
      openAccessDropdownKey = null;
      try {
        if (!access) {
          const ws = (lastState.workspaces || []).find((w) => w.id === wsId);
          const nextAccess = { ...(ws?.access || {}) };
          delete nextAccess[clientId];
          await api(`/api/workspaces/${encodeURIComponent(wsId)}`, {
            method: "PATCH",
            body: JSON.stringify({ access: nextAccess })
          });
        } else {
          await api(
            `/api/workspaces/${encodeURIComponent(wsId)}/access/${encodeURIComponent(clientId)}`,
            {
              method: "PUT",
              body: JSON.stringify({ access })
            }
          );
        }
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to update access:</strong> ${esc(error.message)}`);
        await refresh();
      }
      return;
    }

    if ((openAccessDropdownKey || openActiveFolderMenu) && !event.target.closest(".mcp-access-dropdown")) {
      openAccessDropdownKey = null;
      openActiveFolderMenu = false;
      render(lastState);
    }

    const presetBtn = event.target.closest("[data-preset-client]");
    if (presetBtn) {
      const id = presetBtn.dataset.presetClient;
      const name = presetBtn.dataset.presetName || id;
      try {
        await registerClientAndIssueToken(id, name);
      } catch (error) {
        showBanner("error", `<strong>Failed to add ${esc(name)}:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const copyTargetBtn = event.target.closest("[data-copy-target]");
    if (copyTargetBtn) {
      const el = $(copyTargetBtn.dataset.copyTarget);
      const val = el ? ("value" in el ? el.value : el.textContent) : "";
      if (val && navigator.clipboard) {
        await navigator.clipboard.writeText(val).catch(() => {});
        const orig = copyTargetBtn.textContent;
        copyTargetBtn.textContent = "Copied!";
        setTimeout(() => { copyTargetBtn.textContent = orig; }, 1400);
      }
      return;
    }

    const copyRawBtn = event.target.closest("[data-copy-raw]");
    if (copyRawBtn) {
      const val = copyRawBtn.dataset.copyRaw || "";
      if (val && navigator.clipboard) {
        await navigator.clipboard.writeText(val).catch(() => {});
        copyRawBtn.textContent = "Copied!";
        setTimeout(() => { copyRawBtn.textContent = "Copy"; }, 1400);
      }
      return;
    }

    if (event.target.closest("#mcp-qs-tunnel-start")) {
      const btn = event.target.closest("#mcp-qs-tunnel-start");
      btn.disabled = true;
      btn.textContent = "Starting...";
      try {
        await api("/api/mcp/tunnel/start", {
          method: "POST",
          body: JSON.stringify({ mode: "quick" })
        });
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to start Tunnel:</strong> ${esc(error.message)}`);
        await refresh();
      }
      return;
    }

    if (event.target.closest("#mcp-qs-tunnel-start-named")) {
      const btn = event.target.closest("#mcp-qs-tunnel-start-named");
      btn.disabled = true;
      btn.textContent = "Starting...";
      try {
        await api("/api/mcp/tunnel/start", {
          method: "POST",
          body: JSON.stringify({ mode: "token" })
        });
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to start Named Tunnel:</strong> ${esc(error.message)}`);
        await refresh();
      }
      return;
    }

    if (event.target.closest("#mcp-qs-host-save")) {
      const hostname = ($("mcp-qs-host-input")?.value || "").trim();
      if (!hostname) return;
      try {
        await api("/api/mcp/tunnel/hostname", {
          method: "POST",
          body: JSON.stringify({ hostname })
        });
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to save hostname:</strong> ${esc(error.message)}`);
      }
      return;
    }

    if (event.target.closest("#mcp-qs-tunnel-stop")) {
      try {
        await api("/api/mcp/tunnel/stop", { method: "POST" });
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to stop Tunnel:</strong> ${esc(error.message)}`);
      }
      return;
    }

    if (event.target.closest("#mcp-retry")) {
      refresh();
      return;
    }

    const mgrBtn = event.target.closest("[data-open-manager], #mcp-open-manager");
    if (mgrBtn) {
      $("activity-mcp")?.click();
      return;
    }

    const activateBtn = event.target.closest("[data-activate-ws]");
    if (activateBtn) {
      const workspaceId = activateBtn.dataset.activateWs;
      try {
        const res = await api("/api/mcp/active-workspace", {
          method: "POST",
          body: JSON.stringify({ workspaceId })
        });
        showBanner("token", `<strong>Active folder switched to:</strong> <code>${esc(res.activeProjectRoot)}</code> - Connected AI automatically reads this folder without reconnecting.`);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to switch folder:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const rmWsBtn = event.target.closest("[data-remove-ws]");
    if (rmWsBtn) {
      const id = rmWsBtn.dataset.removeWs;
      try {
        await api(`/api/workspaces/${encodeURIComponent(id)}`, { method: "DELETE" });
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to remove workspace:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const issueBtn = event.target.closest("[data-issue-token]");
    if (issueBtn) {
      const id = issueBtn.dataset.issueToken;
      try {
        const res = await api(`/api/workspaces/clients/${encodeURIComponent(id)}/credential`, {
          method: "POST"
        });
        saveSessionToken(res.clientId, res.secret);
        selectedGuideClientId = res.clientId;
        showBanner(
          "token",
          `<strong>New token for ${esc(res.clientId)} (copy now!):</strong>
          <div class="mcp-token-row">
            <code id="mcp-issued-token">${esc(res.secret)}</code>
            <button type="button" class="mcp-refresh" id="mcp-copy-token">Copy Token</button>
            <button type="button" class="mcp-refresh" id="mcp-close-banner">Close</button>
          </div>`
        );
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to create token:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const rmClientBtn = event.target.closest("[data-remove-client]");
    if (rmClientBtn) {
      const id = rmClientBtn.dataset.removeClient;
      try {
        await api(`/api/workspaces/clients/${encodeURIComponent(id)}`, { method: "DELETE" });
        saveSessionToken(id, null);
        if (selectedGuideClientId === id) selectedGuideClientId = "";
        showBanner(null);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to remove AI client:</strong> ${esc(error.message)}`);
      }
      return;
    }

    const revokeBtn = event.target.closest("[data-revoke-token]");
    if (revokeBtn) {
      const id = revokeBtn.dataset.revokeToken;
      try {
        await api(`/api/workspaces/clients/${encodeURIComponent(id)}/credential`, {
          method: "DELETE"
        });
        saveSessionToken(id, null);
        showBanner(null);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to revoke token:</strong> ${esc(error.message)}`);
      }
      return;
    }

    if (event.target.closest("#mcp-copy-token")) {
      const tok = $("mcp-issued-token")?.textContent || "";
      if (tok && navigator.clipboard) {
        await navigator.clipboard.writeText(tok).catch(() => {});
        event.target.textContent = "Copied!";
      }
      return;
    }

    if (event.target.closest("#mcp-close-banner")) {
      showBanner(null);
    }
  });

  root.addEventListener("change", async (event) => {
    if (event.target.id === "mcp-tunnel-autostart") {
      try {
        await api("/api/mcp/tunnel/autostart", {
          method: "POST",
          body: JSON.stringify({ autoStart: Boolean(event.target.checked) }),
        });
        showBanner("token", event.target.checked
          ? "<strong>Auto-start Named Tunnel ON.</strong> Tunnel will connect automatically when the server starts."
          : "<strong>Auto-start Named Tunnel OFF.</strong>");
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to update auto-start:</strong> ${esc(error.message)}`);
      }
      return;
    }
    if (event.target.id === "mcp-active-ws-select") {
      const workspaceId = event.target.value;
      if (!workspaceId) return;
      try {
        const res = await api("/api/mcp/active-workspace", {
          method: "POST",
          body: JSON.stringify({ workspaceId })
        });
        showBanner("token", `<strong>Active folder switched to:</strong> <code>${esc(res.activeProjectRoot)}</code> - AI automatically reads this folder without reconnecting.`);
        await refresh();
      } catch (error) {
        showBanner("error", `<strong>Failed to switch folder:</strong> ${esc(error.message)}`);
      }
      return;
    }
    if (event.target.id === "mcp-qs-ws-pick") {
      selectedGuideWsId = event.target.value;
      renderQuickstart(lastState);
      return;
    }
    if (event.target.id === "mcp-qs-client-pick") {
      selectedGuideClientId = event.target.value;
      renderQuickstart(lastState);
    }
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && openAccessDropdownKey) {
    openAccessDropdownKey = null;
    render(lastState);
  }
});

$("mcp-refresh")?.addEventListener("click", refresh);

window.addEventListener("mcp-hub-open", openHub);

document.addEventListener("click", (event) => {
  if (event.target.closest('[data-view="mcp"]')) {
    requestAnimationFrame(syncVisibility);
  }
});

const observer = new MutationObserver(syncVisibility);
observer.observe(document.body, {
  attributes: true,
  attributeFilter: ["data-view"]
});

syncVisibility();

if (!root) {
  console.error("MCP Hub: #mcp-hub element not found.");
}
