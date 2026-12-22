const HTML_ESCAPE = { "&": "&amp;", "<": "&lt;", ">": "&gt;" };

function escapeMinimal(s) {
  return String(s).replace(/[&<>]/g, (c) => HTML_ESCAPE[c]);
}

const KEYWORDS = {
  js: new Set([
    "const","let","var","function","return","if","else","for","while","do",
    "switch","case","break","continue","new","class","extends","super","this",
    "typeof","instanceof","in","of","try","catch","finally","throw","async",
    "await","yield","import","export","from","default","as","null","undefined",
    "true","false","delete","void","static","get","set",
  ]),
  ts: null,
  json: new Set(["true","false","null"]),
  html: new Set([]),
  css: new Set([]),
  py: new Set([
    "def","class","return","if","elif","else","for","while","break","continue",
    "import","from","as","try","except","finally","raise","with","lambda",
    "yield","global","nonlocal","pass","assert","del","in","is","not","and",
    "or","None","True","False","async","await","self","__init__",
  ]),
  sh: new Set([
    "if","then","else","elif","fi","for","while","do","done","case","esac",
    "function","return","exit","export","local","readonly","set","unset",
    "echo","cd","pwd","ls","cat","grep","sed","awk",
  ]),
  c: new Set([
    "auto","break","case","char","const","continue","default","do","double",
    "else","enum","extern","float","for","goto","if","inline","int","long",
    "register","restrict","return","short","signed","sizeof","static","struct",
    "switch","typedef","union","unsigned","void","volatile","while","NULL",
    "true","false","bool","uint8_t","uint16_t","uint32_t","uint64_t","size_t",
  ]),
  cpp: null,
  cs: new Set([
    "abstract","as","base","bool","break","byte","case","catch","char","checked",
    "class","const","continue","decimal","default","delegate","do","double","else",
    "enum","event","explicit","extern","false","finally","fixed","float","for",
    "foreach","goto","if","implicit","in","int","interface","internal","is","lock",
    "long","namespace","new","null","object","operator","out","override","params",
    "private","protected","public","readonly","ref","return","sbyte","sealed",
    "short","sizeof","stackalloc","static","string","struct","switch","this",
    "throw","true","try","typeof","uint","ulong","unchecked","unsafe","ushort",
    "using","var","virtual","void","volatile","while","async","await","record",
  ]),
  rs: new Set([
    "as","async","await","break","const","continue","crate","dyn","else","enum",
    "extern","false","fn","for","if","impl","in","let","loop","match","mod",
    "move","mut","pub","ref","return","self","Self","static","struct","super",
    "trait","true","type","unsafe","use","where","while","Some","None","Ok","Err",
  ]),
  go: new Set([
    "break","case","chan","const","continue","default","defer","else","fallthrough",
    "for","func","go","goto","if","import","interface","map","package","range",
    "return","select","struct","switch","type","var","true","false","nil","iota",
  ]),
  java: new Set([
    "abstract","assert","boolean","break","byte","case","catch","char","class",
    "const","continue","default","do","double","else","enum","extends","final",
    "finally","float","for","goto","if","implements","import","instanceof","int",
    "interface","long","native","new","null","package","private","protected",
    "public","return","short","static","strictfp","super","switch","synchronized",
    "this","throw","throws","transient","true","false","try","void","volatile","while",
  ]),
  asm: new Set([
    "mov","movzx","movsx","movsxd","lea","call","jmp","je","jne","jz","jnz",
    "jg","jge","jl","jle","ja","jae","jb","jbe","cmp","test","push","pop",
    "ret","retn","sub","add","inc","dec","imul","mul","idiv","div","xor","and",
    "or","not","neg","shl","shr","sar","sal","nop","int","syscall","leave",
    "enter","xchg","cdq","cqo","rep","movsb","movsd","stosb","stosd","section",
    "global","extern","db","dw","dd","dq","resb","resw","resd","resq","equ",
  ]),
  sql: new Set([
    "SELECT","FROM","WHERE","INSERT","INTO","VALUES","UPDATE","SET","DELETE",
    "CREATE","TABLE","ALTER","DROP","INDEX","JOIN","INNER","LEFT","RIGHT",
    "ON","GROUP","BY","ORDER","ASC","DESC","LIMIT","OFFSET","HAVING","AS",
    "AND","OR","NOT","NULL","IS","IN","LIKE","PRIMARY","KEY","FOREIGN",
    "select","from","where","insert","into","values","update","set","delete",
    "create","table","alter","drop","join","inner","left","right","on","group",
    "by","order","limit","as","and","or","not","null","is","in","like",
  ]),
};

KEYWORDS.ts = KEYWORDS.js;
KEYWORDS.cpp = new Set([
  ...KEYWORDS.c,
  "class","namespace","template","typename","public","private","protected",
  "virtual","override","final","using","new","delete","this","throw","try",
  "catch","nullptr","constexpr","noexcept","operator","friend","explicit",
  "mutable","std","string","vector","unique_ptr","shared_ptr","auto",
]);

const ALIASES = {
  javascript: "js",
  jsx: "js",
  mjs: "js",
  cjs: "js",
  typescript: "ts",
  tsx: "ts",
  py: "py",
  python: "py",
  bash: "sh",
  shell: "sh",
  zsh: "sh",
  powershell: "ps",
  ps1: "ps",
  h: "c",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hxx: "cpp",
  "c++": "cpp",
  csharp: "cs",
  rust: "rs",
  golang: "go",
  nasm: "asm",
  masm: "asm",
  s: "asm",
  inc: "asm",
  yml: "yaml",
  markdown: "md",
  svg: "html",
  xml: "html",
  htm: "html",
  scss: "css",
};

const FILE_LANG_TABLE = [
  { exts: [".js", ".mjs", ".cjs"], id: "js", label: "JavaScript", badge: "JS", color: "#f7df1e" },
  { exts: [".jsx"], id: "js", label: "JavaScript React", badge: "JSX", color: "#61dafb" },
  { exts: [".ts"], id: "ts", label: "TypeScript", badge: "TS", color: "#3178c6" },
  { exts: [".tsx"], id: "ts", label: "TypeScript React", badge: "TSX", color: "#3178c6" },
  { exts: [".json"], id: "json", label: "JSON", badge: "{}", color: "#cbcb41" },
  { exts: [".html", ".htm"], id: "html", label: "HTML", badge: "HTML", color: "#e34c26" },
  { exts: [".xml", ".svg"], id: "html", label: "XML / SVG", badge: "XML", color: "#e37933" },
  { exts: [".css", ".scss"], id: "css", label: "CSS", badge: "CSS", color: "#42a5f5" },
  { exts: [".py"], id: "py", label: "Python", badge: "PY", color: "#4b8bbe" },
  { exts: [".c", ".h"], id: "c", label: "C", badge: "C", color: "#558bc8" },
  { exts: [".cpp", ".cc", ".cxx", ".hpp", ".hxx"], id: "cpp", label: "C++", badge: "C++", color: "#f34b7d" },
  { exts: [".cs"], id: "cs", label: "C#", badge: "C#", color: "#3f9a72" },
  { exts: [".rs"], id: "rs", label: "Rust", badge: "RS", color: "#dea584" },
  { exts: [".go"], id: "go", label: "Go", badge: "GO", color: "#00add8" },
  { exts: [".java"], id: "java", label: "Java", badge: "JAVA", color: "#e76f00" },
  { exts: [".asm", ".s", ".inc"], id: "asm", label: "Assembly", badge: "ASM", color: "#d19a66" },
  { exts: [".md", ".markdown"], id: "md", label: "Markdown", badge: "MD", color: "#519aba" },
  { exts: [".yml", ".yaml"], id: "yaml", label: "YAML", badge: "YML", color: "#cb171e" },
  { exts: [".toml"], id: "toml", label: "TOML", badge: "TML", color: "#9c4221" },
  { exts: [".sql"], id: "sql", label: "SQL", badge: "SQL", color: "#dad8d8" },
  { exts: [".sh", ".bash", ".zsh"], id: "sh", label: "Shell", badge: "SH", color: "#89e051" },
  { exts: [".ps1", ".psm1"], id: "ps", label: "PowerShell", badge: "PS1", color: "#2671be" },
  { exts: [".bat", ".cmd"], id: "sh", label: "Batch", badge: "BAT", color: "#c1f12e" },
  { exts: [".php", ".phtml"], id: "txt", label: "PHP", badge: "PHP", color: "#8892bf" },
  { exts: [".rb"], id: "txt", label: "Ruby", badge: "RB", color: "#cc342d" },
  { exts: [".swift"], id: "txt", label: "Swift", badge: "SW", color: "#f05138" },
  { exts: [".kt", ".kts"], id: "txt", label: "Kotlin", badge: "KT", color: "#3f9edb" },
  { exts: [".dart"], id: "txt", label: "Dart", badge: "DART", color: "#00b4ab" },
  { exts: [".vue"], id: "txt", label: "Vue", badge: "VUE", color: "#41b883" },
  { exts: [".svelte"], id: "txt", label: "Svelte", badge: "SV", color: "#ff3e00" },
  { exts: [".astro"], id: "txt", label: "Astro", badge: "AST", color: "#ff5d01" },
  { exts: [".graphql", ".gql"], id: "txt", label: "GraphQL", badge: "GQL", color: "#e10098" },
  { exts: [".proto"], id: "txt", label: "Protocol Buffers", badge: "PB", color: "#4285f4" },
  { exts: [".dockerignore"], id: "txt", label: "Docker Ignore", badge: "DKR", color: "#2496ed" },
  { exts: [".make"], id: "txt", label: "Make", badge: "MK", color: "#6d9c00" },
  { exts: [".ini", ".cfg", ".conf"], id: "txt", label: "Configuration", badge: "CFG", color: "#a0a0a0" },
  { exts: [".lock"], id: "json", label: "Lock File", badge: "LCK", color: "#8c9eff" },
  { exts: [".diff", ".patch"], id: "txt", label: "Diff", badge: "DIFF", color: "#81b88b" },
  { exts: [".log"], id: "txt", label: "Log", badge: "LOG", color: "#a0a0a0" },
  { exts: [".gradle"], id: "txt", label: "Gradle", badge: "GR", color: "#02303a" },
  { exts: [".properties"], id: "txt", label: "Properties", badge: "PROP", color: "#a0a0a0" },
  { exts: [".ipynb"], id: "json", label: "Jupyter Notebook", badge: "NB", color: "#f37626" },
  { exts: [".jsonc", ".json5"], id: "json", label: "JSON", badge: "{}", color: "#cbcb41" },
  { exts: [".mdx"], id: "md", label: "MDX", badge: "MDX", color: "#519aba" },
  { exts: [".tf", ".hcl"], id: "txt", label: "Terraform", badge: "TF", color: "#4b9bd6" },
  { exts: [".ex", ".exs"], id: "txt", label: "Elixir", badge: "EX", color: "#e08a54" },
  { exts: [".lua"], id: "txt", label: "Lua", badge: "LUA", color: "#000080" },
  { exts: [".r"], id: "txt", label: "R", badge: "R", color: "#276dc3" },
  { exts: [".wasm"], id: "txt", label: "WebAssembly", badge: "WASM", color: "#4c8dd8" },
  { exts: [".webmanifest"], id: "json", label: "Web Manifest", badge: "WEB", color: "#f1e05a" },
];

export function detectLanguageFromPath(filePath) {
  const lower = String(filePath || "").toLowerCase();
  const base = lower.split("/").pop() || "";
  if (base === "dockerfile") return { id: "sh", label: "Dockerfile", badge: "DKR", color: "#2496ed" };
  if (base.startsWith(".env")) return { id: "yaml", label: "Environment", badge: "ENV", color: "#ecd53f" };
  const dot = base.lastIndexOf(".");
  if (dot >= 0) {
    const ext = base.slice(dot);
    for (const item of FILE_LANG_TABLE) {
      if (item.exts.includes(ext)) {
        return { id: item.id, label: item.label, badge: item.badge, color: item.color };
      }
    }
  }
  return { id: "txt", label: "Plain Text", badge: "TXT", color: "var(--text-3)" };
}

const SUPPORTED_LANGS = new Set([
  "js","ts","json","html","css","py","sh","ps",
  "c","cpp","cs","rs","go","java","asm","sql","yaml","md",
]);

function normalizeLang(lang) {
  if (!lang) return "";
  const l = String(lang).toLowerCase();
  return ALIASES[l] || l;
}

export function highlight(code, lang) {
  const L = normalizeLang(lang);
  if (!L || !SUPPORTED_LANGS.has(L)) {
    return escapeMinimal(code);
  }

  let s = escapeMinimal(code);
  const stash = [];
  const stashPush = (html) => {
    const idx = stash.length;
    stash.push(html);
    const encoded = String(idx).replace(/\d/g, (d) => String.fromCharCode(0xe010 + Number(d)));
    return `\ue000${encoded}\ue001`;
  };

  // Comments
  if (["js","ts","json","c","cpp","cs","rs","go","java"].includes(L)) {
    s = s.replace(/\/\*[\s\S]*?\*\//g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
    s = s.replace(/\/\/[^\n]*/g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
  } else if (L === "css") {
    s = s.replace(/\/\*[\s\S]*?\*\//g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
  } else if (L === "html") {
    s = s.replace(/&lt;!--[\s\S]*?--&gt;/g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
  } else if (["py","sh","ps","yaml"].includes(L)) {
    s = s.replace(/(^|[^\\])#[^\n]*/g, (_m, p1) => {
      return p1 + stashPush(`<span class="tok-com">#${_m.slice(p1.length + 1)}</span>`);
    });
  } else if (L === "asm") {
    s = s.replace(/;[^\n]*/g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
  } else if (L === "sql") {
    s = s.replace(/--[^\n]*/g, (m) =>
      stashPush(`<span class="tok-com">${m}</span>`)
    );
  } else if (L === "md") {
    s = s.replace(/^#{1,6}\s+[^\n]*/gm, (m) =>
      stashPush(`<span class="tok-kw">${m}</span>`)
    );
  }

  // C/C++ preprocessor directives
  if (["c","cpp"].includes(L)) {
    s = s.replace(/^\s*#\w+[^\n]*/gm, (m) =>
      stashPush(`<span class="tok-tag">${m}</span>`)
    );
  }

  if (L === "json") {
    s = s.replace(
      /"(?:\\.|[^"\\])*"(?=\s*:)/g,
      (m) => stashPush('<span class="tok-prop">' + m + "</span>")
    );
  }

  if (["js","ts","json"].includes(L)) {
    s = s.replace(/`(?:\\.|[^`\\])*`/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );

    s = s.replace(/"(?:\\.|[^"\\])*"/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
    s = s.replace(/'(?:\\.|[^'\\])*'/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
  } else if (["py","sh","ps","c","cpp","cs","rs","go","java","asm","sql","yaml"].includes(L)) {
    s = s.replace(/"(?:\\.|[^"\\])*"/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
    s = s.replace(/'(?:\\.|[^'\\])*'/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
  } else if (L === "css") {
    s = s.replace(/"(?:\\.|[^"\\])*"/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
    s = s.replace(/'(?:\\.|[^'\\])*'/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
  } else if (L === "html") {
    s = s.replace(/"[^"]*"/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
    s = s.replace(/'[^']*'/g, (m) =>
      stashPush(`<span class="tok-str">${m}</span>`)
    );
  }

  // Numbers & hex addresses
  if (["js","ts","json","py","css","sh","ps","c","cpp","cs","rs","go","java","asm","sql","yaml"].includes(L)) {
    s = s.replace(
      /\b(0x[0-9a-fA-F]+|0b[01]+|\d[0-9a-fA-F]*h|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g,
      (m) => stashPush(`<span class="tok-num">${m}</span>`)
    );
  }

  // Assembly registers
  if (L === "asm") {
    s = s.replace(
      /\b(r[abcd]x|r[sd]i|r[bs]p|r(?:1[0-5]|[89])[dwb]?|e[abcd]x|e[sd]i|e[bs]p|al|ah|ax|bl|bh|bx|cl|ch|cx|dl|dh|dx|xmm\d+|ymm\d+)\b/gi,
      (m) => stashPush(`<span class="tok-prop">${m}</span>`)
    );
  }

  if (["js","ts","py","c","cpp","cs","rs","go","java"].includes(L)) {
    s = s.replace(
      /\b(function|def)\s+([A-Za-z_$][\w$]*)/g,
      (_m, prefix, name) => prefix + " " +
        stashPush('<span class="tok-fn">' + name + "</span>")
    );
    s = s.replace(
      /\b(class|interface|type|enum|struct)\s+([A-Za-z_$][\w$]*)/g,
      (_m, prefix, name) => prefix + " " +
        stashPush('<span class="tok-type">' + name + "</span>")
    );
  }

  if (L === "html") {
    s = s.replace(
      /&lt;(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^&]|&(?!gt;))*?)(\/?&gt;)/g,
      (_m, slash, tag, attrs, close) => {
        const tagName = stashPush('<span class="tok-tag">' + tag + "</span>");
        const styledAttrs = attrs.replace(
          /([:\w-]+)(?=\s*=)/g,
          (name) => stashPush('<span class="tok-attr">' + name + "</span>")
        );
        return stashPush("&lt;" + slash + tagName + styledAttrs + close);
      }
    );
  }

  if (L === "css") {
    s = s.replace(
      /(^|[}\s])([^{};]+)(?=\s*\{)/gm,
      (_m, lead, selector) => lead +
        stashPush('<span class="tok-selector">' + selector.trim() + "</span>")
    );
  }

  if (["js","ts","py","c","cpp","cs","rs","go","java"].includes(L)) {
    s = s.replace(
      /\b([A-Za-z_$][\w$]*)(?=\s*\()/g,
      (name) => KEYWORDS[L]?.has(name)
        ? name
        : stashPush('<span class="tok-fn">' + name + "</span>")
    );
    s = s.replace(
      /\.([A-Za-z_$][\w$]*)/g,
      (_m, name) => "." +
        stashPush('<span class="tok-prop">' + name + "</span>")
    );
    s = s.replace(
      /\b([A-Z][A-Z0-9_]{1,})\b/g,
      (name) => stashPush('<span class="tok-const">' + name + "</span>")
    );
  }

  const kw = KEYWORDS[L];
  if (kw && kw.size > 0) {
    const kwList = [...kw].sort((a, b) => b.length - a.length);
    const escapedList = kwList.map((k) =>
      k.replace(/[.*+?^$()|[\]\\]/g, "\\$&")
    );
    const re = new RegExp("\\b(" + escapedList.join("|") + ")\\b", L === "asm" ? "gi" : "g");
    s = s.replace(re, (m) => stashPush('<span class="tok-kw">' + m + "</span>"));
  }

  if (L === "yaml") {
    s = s.replace(/^(\s*)([a-zA-Z0-9_.-]+)(\s*:)/gm, (_m, sp, key, col) => {
      return sp + stashPush('<span class="tok-prop">' + key + "</span>") + col;
    });
  }

  if (L === "css") {
    s = s.replace(
      /\b([a-z-]+)\s*:/g,
      (_m, prop) => stashPush('<span class="tok-prop">' + prop + "</span>") + ":"
    );
  }

  const restoreTokens = (value) => value.replace(
    /\ue000([\ue010-\ue019]+)\ue001/g,
    (_m, enc) => {
      const dec = enc.replace(/[\ue010-\ue019]/g, (c) =>
        String(c.charCodeAt(0) - 0xe010)
      );
      return stash[Number(dec)] ?? "";
    }
  );

  s = restoreTokens(s);
  while (/\ue000[\ue010-\ue019]+\ue001/.test(s)) {
    s = restoreTokens(s);
  }
  return s;
}