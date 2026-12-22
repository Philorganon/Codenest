import {
  readFileTool,
  readFilesTool,
  listDirTool,
  globTool,
  grepTool,
  writeFileTool,
  appendFileTool,
  editFileTool,
  multiEditTool,
  replaceLinesTool,
  insertLinesTool,
  deleteLinesTool,
  directoryTreeTool,
  deleteFileTool,
  undoFileTool,
} from "./file.js";
import { webSearchTool, fetchUrlTool } from "./web.js";
import { mcpManager } from "../mcp/client.js";

const READ_MODES = ["plan", "write", "full"];
const WRITE_MODES = ["write", "full"];
const SHELL_MODES = ["write", "full"];
const WEB_TOOL_NAMES = new Set(["web_search", "fetch_url"]);

const TOOLS = [
  {
    name: "save_memory",
    description:
      "Save an important long-term fact, convention, or user preference for this project so it is remembered in future turns.",
    input_schema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Concise fact or rule to remember (max 500 chars).",
        },
      },
      required: ["text"],
    },
    modes: READ_MODES,
    handler: null,
  },
  {
    name: "read_file",
    description:
      "Read a text file inside the project. Returns content with line numbers (1 | ...). Use start_line and end_line to inspect specific ranges.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path relative to project root." },
        start_line: { type: "integer", minimum: 1, description: "1-based starting line number." },
        end_line: { type: "integer", minimum: 1, description: "1-based ending line number." },
        offset: { type: "integer", minimum: 0, description: "0-based line offset (legacy)." },
        limit: { type: "integer", minimum: 1, description: "Number of lines to read." },
        line_numbers: { type: "boolean", description: "Whether to prefix output with line numbers (default true)." },
      },
      required: ["path"],
    },
    modes: READ_MODES,
    handler: readFileTool,
  },
  {
    name: "read_files",
    description:
      "Read MULTIPLE text files at once in a single call (up to 15 files). Use this whenever you need 2 or more files instead of calling read_file or shell commands one by one.",
    input_schema: {
      type: "object",
      properties: {
        paths: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 15,
          description: "Array of file paths relative to project root.",
        },
        max_lines_per_file: {
          type: "integer",
          minimum: 20,
          maximum: 1000,
          description: "Optional max lines per file (default 350).",
        },
        line_numbers: {
          type: "boolean",
          description: "Whether to prefix lines with line numbers (default true).",
        },
      },
      required: ["paths"],
    },
    modes: READ_MODES,
    handler: readFilesTool,
  },
  {
    name: "list_dir",
    description: "List entries in a directory. Directories first, then files.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: [],
    },
    modes: READ_MODES,
    handler: listDirTool,
  },
  {
    name: "directory_tree",
    description: "Display an ASCII directory tree of the project or a subfolder up to max_depth.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Folder path relative to project root." },
        max_depth: { type: "integer", minimum: 1, maximum: 8, description: "Max depth (default 3)." },
      },
      required: [],
    },
    modes: READ_MODES,
    handler: directoryTreeTool,
  },
  {
    name: "glob",
    description:
      "Find files by glob pattern (supports *, **, ?). Example: src/**/*.js",
    input_schema: {
      type: "object",
      properties: { pattern: { type: "string" } },
      required: ["pattern"],
    },
    modes: READ_MODES,
    handler: globTool,
  },
  {
    name: "grep",
    description:
      "Search file contents with a JavaScript regular expression. Returns matching lines with line numbers.",
    input_schema: {
      type: "object",
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        glob: { type: "string" },
        caseSensitive: { type: "boolean" },
      },
      required: ["pattern"],
    },
    modes: READ_MODES,
    handler: grepTool,
  },
  {
    name: "replace_lines",
    description:
      "Replace lines from start_line to end_line (1-indexed inclusive) with new_content. Perfect for surgical code edits without whitespace matching errors.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to file." },
        start_line: { type: "integer", minimum: 1, description: "Start line number (1-indexed)." },
        end_line: { type: "integer", minimum: 1, description: "End line number (1-indexed)." },
        new_content: { type: "string", description: "Replacement lines." },
      },
      required: ["path", "start_line", "end_line", "new_content"],
    },
    modes: WRITE_MODES,
    handler: replaceLinesTool,
  },
  {
    name: "insert_lines",
    description:
      "Insert lines before or after a specific line number (1-indexed). Use line: 0 to insert at top of file.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        line: { type: "integer", minimum: 0, description: "Target line number." },
        position: { type: "string", enum: ["before", "after"], description: "Default 'after'." },
        content: { type: "string", description: "Content to insert." },
      },
      required: ["path", "line", "content"],
    },
    modes: WRITE_MODES,
    handler: insertLinesTool,
  },
  {
    name: "delete_lines",
    description: "Delete lines between start_line and end_line (1-indexed inclusive).",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        start_line: { type: "integer", minimum: 1 },
        end_line: { type: "integer", minimum: 1 },
      },
      required: ["path", "start_line", "end_line"],
    },
    modes: WRITE_MODES,
    handler: deleteLinesTool,
  },
  {
    name: "write_file",
    description:
      "Create a new file. By default fails if the file exists; use edit_file or replace_lines for changes. Set overwrite=true to replace an entire file.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string" },
        overwrite: { type: "boolean" },
      },
      required: ["path", "content"],
    },
    modes: WRITE_MODES,
    handler: writeFileTool,
  },
  {
    name: "append_file",
    description:
      "Append text content to the end of an existing file (or create it if missing). Ideal for writing long reports or files in chunks so tool calls never truncate.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to file relative to project root." },
        content: { type: "string", description: "Text content to append." },
      },
      required: ["path", "content"],
    },
    modes: WRITE_MODES,
    handler: appendFileTool,
  },
  {
    name: "edit_file",
    description:
      "Replace an exact string in a file. old_string must be unique unless replace_all=true.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        old_string: { type: "string" },
        new_string: { type: "string" },
        replace_all: { type: "boolean" },
      },
      required: ["path", "old_string", "new_string"],
    },
    modes: WRITE_MODES,
    handler: editFileTool,
  },
  {
    name: "multi_edit",
    description:
      "Apply multiple sequential edits to the same file in a single call. Each edit uses old_string/new_string.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string" },
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              old_string: { type: "string" },
              new_string: { type: "string" },
              replace_all: { type: "boolean" },
            },
            required: ["old_string", "new_string"],
          },
        },
      },
      required: ["path", "edits"],
    },
    modes: WRITE_MODES,
    handler: multiEditTool,
  },
  {
    name: "delete_file",
    description: "Delete a file in the project (creates an automatic backup checkpoint first).",
    input_schema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
    modes: WRITE_MODES,
    handler: deleteFileTool,
  },
  {
    name: "undo_file",
    description: "Rollback a file to its previous checkpoint backup.",
    input_schema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
    modes: WRITE_MODES,
    handler: undoFileTool,
  },
  {
    name: "web_search",
    description:
      "Search the web for up-to-date information, documentation, error messages, libraries, or GitHub repos. Returns titles, URLs, and snippets.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query string." },
        max_results: {
          type: "integer",
          minimum: 1,
          maximum: 15,
          description: "Maximum number of results to return (default 8).",
        },
      },
      required: ["query"],
    },
    modes: READ_MODES,
    handler: webSearchTool,
  },
  {
    name: "fetch_url",
    description:
      "Fetch and read the text content of a public web page, documentation URL, or raw GitHub file (http/https).",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full http:// or https:// URL to fetch." },
        max_chars: {
          type: "integer",
          minimum: 500,
          maximum: 32000,
          description: "Maximum characters to return (default 16000).",
        },
      },
      required: ["url"],
    },
    modes: READ_MODES,
    handler: fetchUrlTool,
  },
  {
    name: "list_skills",
    description:
      "List all installed and project-local Agent Skills (SKILL.md) with their names, descriptions, and supporting files.",
    input_schema: {
      type: "object",
      properties: {},
      required: [],
    },
    modes: READ_MODES,
    handler: null,
  },
  {
    name: "read_skill",
    description:
      "Read the full SKILL.md instructions of an installed skill, or read a supporting reference/script file inside that skill's folder.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Skill name or id (e.g. 'reverse-engineer-anything')." },
        file: {
          type: "string",
          description: "Optional relative file path inside the skill folder (e.g. 'references/guide.md'). Defaults to SKILL.md.",
        },
      },
      required: ["name"],
    },
    modes: READ_MODES,
    handler: null,
  },
  {
    name: "install_skill",
    description:
      "Install an Agent Skill or AI Tool-Kit from a GitHub URL, owner/repo, or local folder (e.g. 'https://github.com/artosku/video-3d-kit' or 'https://github.com/morluto/rea'). Automatically clones tool-kits to ~/.<name> and registers slash skills.",
    input_schema: {
      type: "object",
      properties: {
        source: { type: "string", description: "GitHub URL, owner/repo, or local folder path." },
      },
      required: ["source"],
    },
    modes: WRITE_MODES,
    handler: null,
  },
  {
    name: "show_media",
    description:
      "Display a generated or local image (.png, .jpg, .webp), video (.mp4, .webm), or audio (.mp3, .wav) inline in the user's Chat UI and return its file/image dimensions. Use this for preview stills, contact sheets, and delivered MP4 videos.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Path to the media file (relative to project or inside managed kit/Videos folder)." },
        caption: { type: "string", description: "Optional short caption shown below the media." },
      },
      required: ["path"],
    },
    modes: READ_MODES,
    handler: null,
  },
  {
    name: "run_command",
    description:
      "Run a shell command in the project root (or custom cwd like '~/.video-3d-kit'). Output (stdout/stderr) is returned. Supports long commands and custom timeoutMs.",
    input_schema: {
      type: "object",
      properties: {
        command: { type: "string" },
        shell: {
          type: "string",
          enum: process.platform === "win32" ? ["powershell", "cmd"] : ["bash", "sh"],
        },
        cwd: { type: "string", description: "Optional working directory (e.g. '~/.video-3d-kit' or subfolder)." },
        timeoutMs: { type: "integer", minimum: 1000, description: "Timeout in milliseconds (e.g. 180000 for 3 mins)." },
      },
      required: ["command"],
    },
    modes: SHELL_MODES,
    handler: null,
  },
];

const INDEX = new Map(TOOLS.map((t) => [t.name, t]));

const ALIASES = {
  writefile: "write_file",
  appendfile: "append_file",
  readfile: "read_file",
  readfiles: "read_files",
  getfiles: "read_files",
  get_files: "read_files",
  sendfiles: "read_files",
  send_files: "read_files",
  openfiles: "read_files",
  open_files: "read_files",
  editfile: "edit_file",
  replacelines: "replace_lines",
  insertlines: "insert_lines",
  deletelines: "delete_lines",
  deletefile: "delete_file",
  undofile: "undo_file",
  runcommand: "run_command",
  directorytree: "directory_tree",
  cmd: "run_command",
  shell: "run_command",
  terminal: "run_command",
  websearch: "web_search",
  searchweb: "web_search",
  google: "web_search",
  fetchurl: "fetch_url",
  webfetch: "fetch_url",
  geturl: "fetch_url",
  listskills: "list_skills",
  readskill: "read_skill",
  useskill: "read_skill",
  getskill: "read_skill",
  installskill: "install_skill",
  showmedia: "show_media",
  sendmedia: "show_media",
  viewmedia: "show_media",
  viewimage: "show_media",
  inspectimage: "show_media",
};

export function normalizeToolName(name) {
  if (!name || typeof name !== "string") return "";
  const clean = name.toLowerCase().replace(/[-_\s]/g, "");
  return ALIASES[clean] || name;
}

export function getToolsForMode(mode, { webSearchEnabled = true, includeMcp = true } = {}) {
  const builtIn = TOOLS.filter(
    (t) => t.modes.includes(mode) && (webSearchEnabled || !WEB_TOOL_NAMES.has(t.name))
  ).map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema,
  }));
  if (!includeMcp) return builtIn;
  const mcpTools = mcpManager.getActiveTools();
  return [...builtIn, ...mcpTools];
}

export function getTool(name) {
  const normalized = normalizeToolName(name);
  return INDEX.get(normalized) || INDEX.get(name) || mcpManager.getToolDefinition(name) || null;
}

export function isToolAllowed(mode, name, { webSearchEnabled = true } = {}) {
  const mcpTool = mcpManager.getToolDefinition(name);
  if (mcpTool) return true;
  const normalized = normalizeToolName(name);
  const t = INDEX.get(normalized) || INDEX.get(name);
  if (!t || !t.modes.includes(mode)) return false;
  if (!webSearchEnabled && WEB_TOOL_NAMES.has(t.name)) return false;
  return true;
}