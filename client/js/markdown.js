const ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ESCAPE_MAP[c]);
}

function renderInline(text) {
  let out = text;

  // Links [label](url) - only http/https
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_m, label, url) => {
      const safe = url.replace(/"/g, "%22");
      return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
  );

  // Bare http/https URLs (not already inside an href="..." or tag)
  out = out.replace(
    /(^|[\s(>])(https?:\/\/[^\s<)"']+)/g,
    (_m, pre, url) => {
      const clean = url.replace(/[.,;:!?]+$/, "");
      const trail = url.slice(clean.length);
      const safe = clean.replace(/"/g, "%22");
      return `${pre}<a href="${safe}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
    }
  );

  // Bold (**text** or __text__ with word boundary)
  out = out.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w])__([^_\n]+)__(?=[^\w]|$)/g, "$1<strong>$2</strong>");

  // Italic (*text* or _text_ — never break snake_case identifiers!)
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  out = out.replace(/(^|[^_\w])_([^_\n]+)_(?=[^_\w]|$)/g, "$1<em>$2</em>");

  // Strikethrough
  out = out.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");

  return out;
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((c) => c.trim());
}

function parseTableAligns(sepLine) {
  return splitTableRow(sepLine).map((cell) => {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    return "left";
  });
}

export function renderMarkdown(raw) {
  if (typeof raw !== "string" || raw.length === 0) return "";

  // Normalize line endings and collapse 3+ blank lines to 2
  const normalized = raw.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
  const escaped = escapeHtml(normalized);

  // Extract fenced code blocks (closed or unclosed trailing fence during streaming)
  const codeBlocks = [];
  let withoutFences = escaped.replace(
    /```([a-zA-Z0-9_+.-]*)[ \t]*\n([\s\S]*?)```/g,
    (_m, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || "", code: code.replace(/\n$/, "") });
      return `\n\u0000CB${idx}\u0000\n`;
    }
  );
  // Handle unclosed code fence at the end (e.g. while streaming)
  withoutFences = withoutFences.replace(
    /```([a-zA-Z0-9_+.-]*)[ \t]*\n([\s\S]+)$/,
    (_m, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || "", code: code.replace(/\n$/, "") });
      return `\n\u0000CB${idx}\u0000\n`;
    }
  );

  // Extract inline code
  const inlineCodes = [];
  const withoutInline = withoutFences.replace(/`([^`\n]+)`/g, (_m, code) => {
    const idx = inlineCodes.length;
    inlineCodes.push(code);
    return `\u0000IC${idx}\u0000`;
  });

  // Line-based block parsing
  const lines = withoutInline.split("\n");
  const out = [];
  let para = [];
  let listType = null;
  let bqLines = [];

  const flushPara = () => {
    if (para.length > 0) {
      out.push(`<p>${para.map(renderInline).join("<br>")}</p>`);
      para = [];
    }
  };
  const flushList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };
  const flushBq = () => {
    if (bqLines.length > 0) {
      out.push(`<blockquote>${bqLines.map(renderInline).join("<br>")}</blockquote>`);
      bqLines = [];
    }
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushBq();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      flushAll();
      continue;
    }

    // Standalone code block placeholder (never wrap inside <p>)
    const cbMatch = line.trim().match(/^\u0000CB(\d+)\u0000$/);
    if (cbMatch) {
      flushAll();
      out.push(line.trim());
      continue;
    }

    // Headings (# to ######)
    const h = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*$/);
    if (h) {
      flushAll();
      const level = h[1].length;
      out.push(`<h${level}>${renderInline(h[2])}</h${level}>`);
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) {
      flushAll();
      out.push("<hr>");
      continue;
    }

    // Markdown Table (header row + separator row)
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      flushAll();
      const headers = splitTableRow(line);
      const aligns = parseTableAligns(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && !/^\s*$/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      i--; // compensate for loop increment

      const ths = headers
        .map((hCell, col) => {
          const al = aligns[col] ? ` style="text-align:${aligns[col]}"` : "";
          return `<th${al}>${renderInline(hCell)}</th>`;
        })
        .join("");
      const trs = rows
        .map((r) => {
          const tds = headers
            .map((_, col) => {
              const al = aligns[col] ? ` style="text-align:${aligns[col]}"` : "";
              return `<td${al}>${renderInline(r[col] || "")}</td>`;
            })
            .join("");
          return `<tr>${tds}</tr>`;
        })
        .join("");
      out.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
      );
      continue;
    }

    // Blockquote (escaped '>' is '&gt;')
    const bq = line.match(/^\s*&gt;\s?(.*)$/);
    if (bq) {
      flushPara();
      flushList();
      bqLines.push(bq[1]);
      continue;
    } else {
      flushBq();
    }

    // Unordered list (including task list - [x] / - [ ])
    const ul = line.match(/^(\s*)[-*+]\s+(.+)$/);
    if (ul) {
      flushPara();
      if (listType !== "ul") {
        flushList();
        listType = "ul";
        out.push("<ul>");
      }
      const indent = Math.min(2, Math.floor(ul[1].length / 2));
      const indentClass = indent > 0 ? ` class="md-li-indent-${indent}"` : "";
      const task = ul[2].match(/^\[([ xX])\]\s+(.+)$/);
      if (task) {
        const checked = task[1].toLowerCase() === "x";
        out.push(
          `<li class="md-task-item${indent > 0 ? ` md-li-indent-${indent}` : ""}"><span class="md-task-box${checked ? " is-checked" : ""}" aria-hidden="true">${checked ? '<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.5 5 9l4.5-6"/></svg>' : ""}</span><span>${renderInline(task[2])}</span></li>`
        );
      } else {
        out.push(`<li${indentClass}>${renderInline(ul[2])}</li>`);
      }
      continue;
    }

    // Ordered list
    const ol = line.match(/^(\s*)\d+\.\s+(.+)$/);
    if (ol) {
      flushPara();
      if (listType !== "ol") {
        flushList();
        listType = "ol";
        out.push("<ol>");
      }
      const indent = Math.min(2, Math.floor(ol[1].length / 2));
      const indentClass = indent > 0 ? ` class="md-li-indent-${indent}"` : "";
      out.push(`<li${indentClass}>${renderInline(ol[2])}</li>`);
      continue;
    }

    flushList();
    para.push(line);
  }
  flushAll();

  let html = out.join("\n");

  // Restore inline codes
  html = html.replace(/\u0000IC(\d+)\u0000/g, (_m, idx) => {
    return `<code>${inlineCodes[Number(idx)]}</code>`;
  });

  // Restore code blocks
  html = html.replace(/\u0000CB(\d+)\u0000/g, (_m, idx) => {
    const { lang, code } = codeBlocks[Number(idx)];
    const langAttr = lang ? ` data-lang="${lang}"` : "";
    return `<pre class="code-block"${langAttr}><code>${code}</code></pre>`;
  });

  return html;
}
