/**
 * Parser untuk mengekstrak tool calls dari balasan teks LLM.
 * Sangat penting untuk web scraper / model tanpa native function calling API.
 * Dilengkapi dengan Tolerant Parsing agar tidak gagal ketika LLM menghasilkan
 * tanda kutip atau karakter kontrol yang tidak ter-escape secara sempurna dalam JSON.
 */

const ALIASES = {
  writefile: "write_file",
  appendfile: "append_file",
  readfile: "read_file",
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

export function extractTextToolCalls(text) {
  if (typeof text !== "string" || !text.trim()) return [];

  // 1. Buang bagian pemikiran model reasoning (misal DeepSeek-R1 <think>...</think>)
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, "");

  const calls = [];
  let callIdx = 0;

  // 2. Format standar tertutup: <tool_call> ... </tool_call>
  const closedTagRegex = /<tool_call>([\s\S]*?)<\/tool_call>/gi;
  let match;
  while ((match = closedTagRegex.exec(clean)) !== null) {
    const rawContent = match[1].trim();
    // Jika berisi DSML di dalam <tool_call>, lewati di sini agar diparsing oleh extractDSMLToolCalls
    if (/DSML/i.test(rawContent)) continue;
    const parsed = parseToolJson(rawContent);
    if (parsed) {
      callIdx++;
      calls.push({
        id: parsed.id || `call_txt_${Date.now()}_${callIdx}`,
        name: normalizeToolName(parsed.name),
        args: parsed.args || {},
      });
    }
  }

  // 2b. Trailing <tool_call> tanpa tag penutup: hanya terima jika JSON benar-benar valid utuh
  const lastOpen = clean.toLowerCase().lastIndexOf("<tool_call>");
  const lastClose = clean.toLowerCase().lastIndexOf("</tool_call>");
  if (lastOpen !== -1 && lastOpen > lastClose) {
    const trailingRaw = clean.slice(lastOpen + "<tool_call>".length).trim();
    const strictParsed = parseStrictToolJson(trailingRaw);
    if (strictParsed) {
      callIdx++;
      calls.push({
        id: strictParsed.id || `call_txt_${Date.now()}_${callIdx}`,
        name: normalizeToolName(strictParsed.name),
        args: strictParsed.args || {},
      });
    }
  }

  // 3. Format direct tag: <write_file path="foo.py">...</write_file> atau <append_file path="foo.py">...</append_file>
  const directWriteRegex = /<(?:write_file|writefile)\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:write_file|writefile)>/gi;
  while ((match = directWriteRegex.exec(clean)) !== null) {
    const path = match[1].trim();
    const content = match[2];
    callIdx++;
    calls.push({
      id: `call_txt_${Date.now()}_${callIdx}`,
      name: "write_file",
      args: { path, content, overwrite: true },
    });
  }

  const directAppendRegex = /<(?:append_file|appendfile)\s+path=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:append_file|appendfile)>/gi;
  while ((match = directAppendRegex.exec(clean)) !== null) {
    const path = match[1].trim();
    const content = match[2];
    callIdx++;
    calls.push({
      id: `call_txt_${Date.now()}_${callIdx}`,
      name: "append_file",
      args: { path, content },
    });
  }

  // 4. Format DeepSeek DSML: <ï½œDSMLï½œcalls> ... <ï½œDSMLï½œinvoke:tool> ... </ï½œï½œDSMLï½œï½œ invoke> </ï½œï½œDSMLï½œï½œ calls>
  const dsmlCalls = extractDSMLToolCalls(clean);
  for (const c of dsmlCalls) {
    calls.push(c);
  }

  // 4. Format markdown code block: ```tool_call ... ```
  if (calls.length === 0) {
    const fencedRegex = /```(?:tool_call|tool-call)\r?\n([\s\S]*?)```/gi;
    while ((match = fencedRegex.exec(clean)) !== null) {
      const rawContent = match[1].trim();
      const parsed = parseToolJson(rawContent);
      if (parsed) {
        callIdx++;
        calls.push({
          id: parsed.id || `call_txt_${Date.now()}_${callIdx}`,
          name: normalizeToolName(parsed.name),
          args: parsed.args || {},
        });
      }
    }
  }

const KNOWN_TOOLS = new Set([
  "save_memory",
  "read_file",
  "read_files",
  "list_dir",
  "directory_tree",
  "glob",
  "grep",
  "replace_lines",
  "insert_lines",
  "delete_lines",
  "write_file",
  "append_file",
  "edit_file",
  "multi_edit",
  "delete_file",
  "undo_file",
  "run_command",
  "web_search",
  "fetch_url",
  "list_skills",
  "read_skill",
  "install_skill",
  "show_media",
]);

function isKnownOrMcpTool(name) {
  return KNOWN_TOOLS.has(name) || String(name || "").startsWith("mcp__");
}

function extractBareJsonToolCalls(text) {
  const results = [];
  let idx = 0;
  while (idx < text.length) {
    const start = text.indexOf("{", idx);
    if (start === -1) break;
    // Cari pasangan kurung kurawal seimbang (abaikan karakter di dalam string)
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
    }
    if (end === -1) break;
    const candidate = text.slice(start, end + 1);
    if (candidate.includes('"name"') || candidate.includes('"tool"')) {
      const parsed = parseToolJson(candidate);
      if (parsed && isKnownOrMcpTool(parsed.name)) {
        results.push(parsed);
      }
    }
    idx = end + 1;
  }
  return results;
}

  // 5. Fallback jika AI menulis blok ```json yang berisi tool/name & args
  if (calls.length === 0) {
    const jsonFenced = /```(?:json)?\r?\n([\s\S]*?)```/gi;
    while ((match = jsonFenced.exec(clean)) !== null) {
      const rawContent = match[1].trim();
      if (rawContent.includes('"name"') || rawContent.includes('"tool"')) {
        const parsed = parseToolJson(rawContent);
        if (parsed && parsed.name) {
          callIdx++;
          calls.push({
            id: parsed.id || `call_txt_${Date.now()}_${callIdx}`,
            name: normalizeToolName(parsed.name),
            args: parsed.args || {},
          });
        }
      }
    }
  }

  // 6. Fallback jika web scraper menghilangkan backtick (misal Meta AI) sehingga tersisa JSON mentah {"name":"list_dir","args":{...}}
  if (calls.length === 0) {
    const bare = extractBareJsonToolCalls(clean);
    for (const parsed of bare) {
      callIdx++;
      calls.push({
        id: parsed.id || `call_txt_${Date.now()}_${callIdx}`,
        name: normalizeToolName(parsed.name),
        args: parsed.args || {},
      });
    }
  }

  return calls;
}

function parseStrictToolJson(str) {
  if (!str) return null;
  const cleaned = str.replace(/^```(?:json|tool_call)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const tryObj = (obj) => {
    const name = obj?.name || obj?.tool || obj?.function;
    if (name && typeof name === "string") {
      let args = obj.args || obj.arguments || obj.parameters || obj.input;
      if (!args || typeof args !== "object") {
        const { name: _n, tool: _t, function: _f, id: _id, ...rest } = obj;
        args = rest;
      }
      if (!args.command && typeof args.cmd === "string") {
        args.command = args.cmd;
      }
      return {
        id: obj.id,
        name: normalizeToolName(name),
        args: typeof args === "object" && args !== null ? args : {},
      };
    }
    return null;
  };
  try {
    return tryObj(JSON.parse(cleaned));
  } catch {}
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    try {
      return tryObj(JSON.parse(cleaned.slice(start, end + 1)));
    } catch {}
  }
  return null;
}

export function detectTruncatedToolCall(text) {
  if (typeof text !== "string" || !text.trim()) {
    return { truncated: false, reason: null };
  }
  const clean = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const lower = clean.toLowerCase();

  const lastToolOpen = lower.lastIndexOf("<tool_call>");
  const lastToolClose = lower.lastIndexOf("</tool_call>");
  if (lastToolOpen !== -1 && lastToolOpen > lastToolClose) {
    const trailing = clean.slice(lastToolOpen + "<tool_call>".length).trim();
    if (!/DSML/i.test(trailing) && !parseStrictToolJson(trailing)) {
      return { truncated: true, reason: "tag <tool_call> terpotong sebelum JSON selesai" };
    }
  }

  const lastWriteOpen = Math.max(lower.lastIndexOf("<write_file"), lower.lastIndexOf("<writefile"));
  const lastWriteClose = Math.max(lower.lastIndexOf("</write_file>"), lower.lastIndexOf("</writefile>"));
  if (lastWriteOpen !== -1 && lastWriteOpen > lastWriteClose) {
    return { truncated: true, reason: "tag <write_file> terpotong sebelum penutup" };
  }

  const lastAppendOpen = Math.max(lower.lastIndexOf("<append_file"), lower.lastIndexOf("<appendfile"));
  const lastAppendClose = Math.max(lower.lastIndexOf("</append_file>"), lower.lastIndexOf("</appendfile>"));
  if (lastAppendOpen !== -1 && lastAppendOpen > lastAppendClose) {
    return { truncated: true, reason: "tag <append_file> terpotong sebelum penutup" };
  }

  const dsmlInvokeOpen = /<[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)\b/gi;
  let lastInvokePos = -1;
  let m;
  while ((m = dsmlInvokeOpen.exec(clean)) !== null) lastInvokePos = m.index;
  if (lastInvokePos !== -1) {
    const dsmlInvokeClose = /<\/[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)\s*>/gi;
    let lastClosePos = -1;
    while ((m = dsmlInvokeClose.exec(clean)) !== null) lastClosePos = m.index;
    if (lastInvokePos > lastClosePos) {
      return { truncated: true, reason: "blok DSML invoke terpotong sebelum penutup" };
    }
  }

  return { truncated: false, reason: null };
}

function parseToolJson(str) {
  if (!str) return null;
  let cleaned = str.replace(/^```(?:json|tool_call)?\s*/i, "").replace(/\s*```$/i, "").trim();

  // 1. Coba JSON.parse biasa
  try {
    const obj = JSON.parse(cleaned);
    const name = obj.name || obj.tool || obj.function;
    if (name && typeof name === "string") {
      let args = obj.args || obj.arguments || obj.parameters || obj.input;
      if (!args || typeof args !== "object") {
        const { name: _n, tool: _t, function: _f, id: _id, ...rest } = obj;
        args = rest;
      }
      if (!args.command && typeof args.cmd === "string") {
        args.command = args.cmd;
      }
      return {
        id: obj.id,
        name: normalizeToolName(name),
        args: typeof args === "object" && args !== null ? args : {},
      };
    }
  } catch {}

  // 2. Coba parse substring jika ada teks pengantar sebelum { dan sesudah }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    try {
      const sub = cleaned.slice(start, end + 1);
      const obj = JSON.parse(sub);
      const name = obj.name || obj.tool || obj.function;
      if (name && typeof name === "string") {
        const args = obj.args || obj.arguments || obj.parameters || obj.input || {};
        return {
          id: obj.id,
          name: normalizeToolName(name),
          args: typeof args === "object" && args !== null ? args : {},
        };
      }
    } catch {}
  }

  // 3. Tolerant Regex Parser: Menangani string yang unescaped (misal kode Python ber-tanda kutip di dalam "content")
  return tolerantParse(cleaned);
}

function tolerantParse(cleaned) {
  const nameMatch = cleaned.match(/"(?:name|tool|function)"\s*:\s*"([^"]+)"/i);
  if (!nameMatch) return null;
  const name = normalizeToolName(nameMatch[1]);

  const pathMatch = cleaned.match(/"path"\s*:\s*"([^"]+)"/i);
  const path = pathMatch ? pathMatch[1] : "";

  const args = {};
  if (path) args.path = path;

  for (const simpleField of ["query", "url", "file", "source", "caption", "cwd"]) {
    const m = cleaned.match(new RegExp(`"${simpleField}"\\s*:\\s*"([^"]+)"`, "i"));
    if (m) args[simpleField] = m[1];
  }
  if (name === "read_skill") {
    const skillNameMatch = cleaned.match(/"args"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/i);
    if (skillNameMatch) args.name = skillNameMatch[1];
  }

  // Tangani field teks panjang: content, new_content, old_string, command, cmd
  for (const field of ["content", "new_content", "old_string", "command", "cmd"]) {
    const fieldIdx = cleaned.indexOf(`"${field}"`);
    if (fieldIdx !== -1) {
      const afterField = cleaned.slice(fieldIdx + field.length + 2);
      const colonIdx = afterField.indexOf(":");
      if (colonIdx !== -1) {
        const afterColon = afterField.slice(colonIdx + 1).trim();
        if (afterColon.startsWith('"')) {
          let str = afterColon.slice(1);
          // Bersihkan penutup trailing quote dan braces
          str = str.replace(/"\s*}\s*}\s*$/s, "").replace(/"\s*}\s*$/s, "").replace(/"\s*$/s, "");
          const decoded = str
            .replace(/\\r\\n/g, "\n")
            .replace(/\\n/g, "\n")
            .replace(/\\t/g, "\t")
            .replace(/\\"/g, '"');
          args[field] = decoded;
        }
      }
    }
  }

  // Tangani argumen bilangan bulat (start_line, end_line, line, limit, offset, timeoutMs)
  for (const numField of ["start_line", "end_line", "line", "offset", "limit", "timeoutMs"]) {
    const numMatch = cleaned.match(new RegExp(`"${numField}"\\s*:\\s*(\\d+)`, "i"));
    if (numMatch) {
      args[numField] = parseInt(numMatch[1], 10);
    }
  }

  // Tangani argumen boolean
  const overwriteMatch = cleaned.match(/"overwrite"\s*:\s*(true|false)/i);
  if (overwriteMatch) {
    args.overwrite = overwriteMatch[1].toLowerCase() === "true";
  }

  if (!args.command && typeof args.cmd === "string") {
    args.command = args.cmd;
  }

  return {
    name,
    args,
  };
}

export function extractDSMLToolCalls(text) {
  if (!text || (!text.includes("DSML") && !text.includes("dsml"))) return [];

  const calls = [];
  let callIdx = 0;

  // Regex invoke block:
  // Mendukung:
  // <ï½œDSMLï½œinvoke:write_file> ... </ï½œï½œDSMLï½œï½œ invoke>
  // <ï½œDSMLï½œinvoke name="run_command"> ... </ï½œDSMLï½œinvoke>
  // <|DSML|invoke:write_file> ... </||DSML|| invoke>
  const invokeRegex = /<[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)(?::\s*([^>\s"']+)|\s+[^>]*?\bname=["']?([^>\s"']+)["']?)[^>]*>([\s\S]*?)<\/[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*(?:invoke|call)\s*>/gi;

  let invokeMatch;
  while ((invokeMatch = invokeRegex.exec(text)) !== null) {
    const rawName = (invokeMatch[1] || invokeMatch[2] || "").trim();
    const body = invokeMatch[3];

    const nameParts = rawName.split(":");
    const toolName = normalizeToolName(nameParts[nameParts.length - 1].trim());

    const args = {};

    // Parameter regex (menerima penutup explicit </...parameter>, parameter berikutnya, atau akhir invoke body)
    const paramRegex = /<[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*parameter(?::\s*([a-zA-Z0-9_\-]+)|\s+[^>]*?\bname=["']?([a-zA-Z0-9_\-]+)["']?)[^>]*>([\s\S]*?)(?:<\/[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*parameter\s*>|(?=<[|\uff5c]{1,2}\s*DSML\s*[|\uff5c]{1,2}\s*parameter\b)|$)/gi;

    let paramMatch;
    while ((paramMatch = paramRegex.exec(body)) !== null) {
      const pName = (paramMatch[1] || paramMatch[2] || "").trim();
      let pVal = paramMatch[3];

      if (pVal.startsWith("\r\n")) pVal = pVal.slice(2);
      else if (pVal.startsWith("\n")) pVal = pVal.slice(1);

      if (pVal.endsWith("\r\n")) pVal = pVal.slice(0, -2);
      else if (pVal.endsWith("\n")) pVal = pVal.slice(0, -1);

      const trimmed = pVal.trim();
      if (/^-?\d+$/.test(trimmed)) {
        args[pName] = parseInt(trimmed, 10);
      } else if (trimmed.toLowerCase() === "true") {
        args[pName] = true;
      } else if (trimmed.toLowerCase() === "false") {
        args[pName] = false;
      } else {
        if ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
            (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
          try {
            args[pName] = JSON.parse(trimmed);
          } catch {
            args[pName] = pVal;
          }
        } else {
          args[pName] = pVal;
        }
      }
    }

    if (!args.command && typeof args.cmd === "string") {
      args.command = args.cmd;
    }

    callIdx++;
    calls.push({
      id: `dsml_${Date.now()}_${callIdx}`,
      name: toolName,
      args,
    });
  }

  return calls;
}
