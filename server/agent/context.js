const CONTINUE_RE = /^(lanjut|lanjutkan|teruskan|continue|go on|keep going|lanjut bro|gas lanjut)[.!?]*$/i;
const RESUME_PROMPT_PREFIX = "Lanjutkan tugas sebelumnya dari titik terakhir kamu berhenti.";

/**
 * Returns true if the user message is a short continuation prompt like "lanjut" or "continue".
 */
export function isContinueIntent(text) {
  if (typeof text !== "string") return false;
  return CONTINUE_RE.test(text.trim());
}

function contentLength(content) {
  if (typeof content === "string") return content.length;
  if (content == null) return 0;
  try {
    return JSON.stringify(content).length;
  } catch {
    return String(content).length;
  }
}

function messageChars(m) {
  let len = contentLength(m?.content);
  if (Array.isArray(m?.toolCalls)) {
    try {
      len += JSON.stringify(m.toolCalls).length;
    } catch {}
  }
  return len;
}

function totalChars(messages) {
  let sum = 0;
  for (const m of messages) sum += messageChars(m);
  return sum;
}

function isAssistantEmpty(m) {
  if (!m || m.role !== "assistant") return false;
  const text = typeof m.content === "string" ? m.content.trim() : "";
  const hasTools = Array.isArray(m.toolCalls) && m.toolCalls.length > 0;
  return text.length === 0 && !hasTools;
}

function isAutoResumePrompt(m) {
  return (
    m &&
    m.role === "user" &&
    typeof m.content === "string" &&
    m.content.trim().startsWith(RESUME_PROMPT_PREFIX)
  );
}

/**
 * Returns a cleaned shallow copy of messages without mutating original elements.
 * Drops empty assistant messages and collapses consecutive identical auto-resume prompts.
 */
export function sanitizeMessages(messages) {
  if (!Array.isArray(messages)) return [];
  const out = [];
  for (const m of messages) {
    if (!m || typeof m !== "object") continue;
    if (isAssistantEmpty(m)) continue;
    if (isAutoResumePrompt(m) && out.length > 0 && isAutoResumePrompt(out[out.length - 1])) {
      continue;
    }
    out.push({ ...m });
  }
  return out;
}

function isToolResultText(m) {
  return (
    m &&
    m.role === "user" &&
    typeof m.content === "string" &&
    (m.content.startsWith("[Tool Result") || m.content.startsWith("[Hasil Terminal"))
  );
}

function isReadSkillResult(m) {
  if (!m) return false;
  if (m.role === "user" && typeof m.content === "string") {
    return m.content.startsWith('[Tool Result untuk "read_skill"]');
  }
  if (m.role === "tool" && typeof m.content === "string") {
    return m.content.includes('"SKILL.md"') && m.content.includes('"content"');
  }
  return false;
}

function compactHeadTail(text, maxLen = 1800, headLen = 900, tailLen = 500) {
  if (typeof text !== "string" || text.length <= maxLen) return text;
  return (
    text.slice(0, headLen) +
    `\n...[diringkas untuk hemat konteks (${text.length} chars)]...\n` +
    text.slice(-tailLen)
  );
}

function stripThinkBlocks(text) {
  if (typeof text !== "string") return text;
  return text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "").trim();
}

function isGenuineUserGoal(m) {
  if (!m || m.role !== "user" || typeof m.content !== "string") return false;
  const t = m.content.trim();
  if (!t) return false;
  if (isToolResultText(m)) return false;
  if (isAutoResumePrompt(m)) return false;
  if (isContinueIntent(t)) return false;
  return true;
}

/**
 * Group messages into atomic units so an assistant message with toolCalls
 * and its immediately following role==="tool" responses are never split apart.
 */
function groupAtomicUnits(messages) {
  const units = [];
  let i = 0;
  while (i < messages.length) {
    const m = messages[i];
    if (m.role === "assistant" && Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
      const group = [m];
      let j = i + 1;
      while (j < messages.length && messages[j].role === "tool") {
        group.push(messages[j]);
        j++;
      }
      units.push(group);
      i = j;
    } else {
      units.push([m]);
      i++;
    }
  }
  return units;
}

function compactOlderMessage(m, seenReadSkillRef) {
  const copy = { ...m };
  if (copy.role === "assistant" && typeof copy.content === "string") {
    const stripped = stripThinkBlocks(copy.content);
    copy.content = stripped || (Array.isArray(copy.toolCalls) && copy.toolCalls.length > 0 ? "" : "[proses berpikir]");
    return copy;
  }

  if (isReadSkillResult(copy)) {
    if (seenReadSkillRef.seen) {
      copy.content = "[Ringkasan read_skill: instruksi skill sudah dimuat sebelumnya]";
      return copy;
    }
    seenReadSkillRef.seen = true;
    const raw = typeof copy.content === "string" ? copy.content : JSON.stringify(copy.content);
    if (raw.length > 1800) {
      copy.content = "[Ringkasan read_skill: instruksi skill sudah dimuat di awal percakapan]";
    }
    return copy;
  }

  if ((copy.role === "tool" || isToolResultText(copy)) && typeof copy.content === "string") {
    copy.content = compactHeadTail(copy.content, 1800, 900, 500);
  }
  return copy;
}

/**
 * Builds a bounded, valid message list for LLM calls without losing the original user goal
 * or breaking tool_call / tool_result pairing.
 */
export function buildContextWindow(messages, { maxChars = 96000, keepRecent = 14 } = {}) {
  const rawList = Array.isArray(messages) ? messages : [];
  const rawCount = rawList.length;
  const rawChars = totalChars(rawList);

  const sanitized = sanitizeMessages(rawList);
  if (sanitized.length === 0) {
    return {
      messages: [],
      stats: { rawCount, rawChars, finalCount: 0, finalChars: 0, compacted: false },
    };
  }

  const splitIdx = Math.max(0, sanitized.length - keepRecent);
  const older = sanitized.slice(0, splitIdx);
  const recent = sanitized.slice(splitIdx).map((m) => ({ ...m }));

  // Check if recent already contains a read_skill result
  const seenReadSkillRef = { seen: recent.some(isReadSkillResult) };

  // Compact older messages from newest-older to oldest-older so most recent read_skill survives if needed
  const compactedOlder = new Array(older.length);
  for (let i = older.length - 1; i >= 0; i--) {
    compactedOlder[i] = compactOlderMessage(older[i], seenReadSkillRef);
  }

  // Also compact duplicate read_skill inside recent if more than 1 exists
  let recentSkillSeen = false;
  for (let i = recent.length - 1; i >= 0; i--) {
    if (isReadSkillResult(recent[i])) {
      if (recentSkillSeen) {
        recent[i] = {
          ...recent[i],
          content: "[Ringkasan read_skill: instruksi skill sudah dimuat ulang di bawah]",
        };
      } else {
        recentSkillSeen = true;
      }
    }
  }

  let candidate = [...compactedOlder, ...recent];
  let currentChars = totalChars(candidate);

  if (currentChars > maxChars) {
    const units = groupAtomicUnits(candidate);
    let latestGoalIdx = -1;
    for (let idx = units.length - 1; idx >= 0; idx--) {
      if (units[idx].some(isGenuineUserGoal)) {
        latestGoalIdx = idx;
        break;
      }
    }

    const summaryMsg = {
      role: "user",
      content:
        "[Ringkasan Konteks Sebelumnya]: Beberapa langkah awal diringkas otomatis agar konteks tetap stabil. Fokus lanjutkan dari progres terbaru di bawah.",
    };
    const summaryChars = messageChars(summaryMsg);

    // Keep recent units at the end, plus always reserve the latest genuine user goal unit
    let keepTailStart = Math.max(0, units.length - Math.max(2, Math.floor(keepRecent / 2)));

    const pinnedGoalUnits = [];
    let pinnedGoalChars = 0;
    let pinnedGoalMsg = latestGoalIdx >= 0 ? units[latestGoalIdx].find(isGenuineUserGoal) : null;
    if (latestGoalIdx >= 0 && latestGoalIdx < keepTailStart) {
      const maxGoalChars = Math.max(1200, Math.floor(maxChars * 0.35));
      const gUnit = units[latestGoalIdx].map((m) => {
        if (m === pinnedGoalMsg && typeof m.content === "string" && m.content.length > maxGoalChars) {
          const compacted = { ...m, content: compactHeadTail(m.content, maxGoalChars, Math.floor(maxGoalChars * 0.65), Math.floor(maxGoalChars * 0.25)) };
          pinnedGoalMsg = compacted;
          return compacted;
        }
        return m;
      });
      pinnedGoalUnits.push(gUnit);
      pinnedGoalChars += totalChars(gUnit);
    }

    let tailUnits = units.slice(keepTailStart);
    let tailChars = tailUnits.reduce((acc, u) => acc + totalChars(u), 0);

    // Trim oldest tail units until pinnedGoal + summary + tail fits maxChars (preserve at least 2 tail units first)
    while (keepTailStart < units.length - 2 && pinnedGoalChars + summaryChars + tailChars > maxChars) {
      keepTailStart++;
      tailUnits = units.slice(keepTailStart);
      tailChars = tailUnits.reduce((acc, u) => acc + totalChars(u), 0);
    }

    // If still over budget with minimal tail units, compact oversized tool results in older tail units
    if (pinnedGoalChars + summaryChars + tailChars > maxChars && tailUnits.length > 1) {
      tailUnits = tailUnits.map((u, uIdx) => {
        if (uIdx === tailUnits.length - 1) return u;
        return u.map((m) => {
          if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 4000) {
            return { ...m, content: compactHeadTail(m.content, 3000, 1600, 1000) };
          }
          return m;
        });
      });
      tailChars = tailUnits.reduce((acc, u) => acc + totalChars(u), 0);
    }

    // Last resort: drop down to 1 final tail unit if needed so pinned goal still fits
    while (keepTailStart < units.length - 1 && pinnedGoalChars + summaryChars + tailChars > maxChars) {
      keepTailStart++;
      tailUnits = tailUnits.slice(1);
      tailChars = tailUnits.reduce((acc, u) => acc + totalChars(u), 0);
    }

    // Greedily keep as many middle units right before tail as budget allows (excluding pinnedGoalIdx so order stays clean)
    const keptMiddle = [];
    let middleChars = 0;
    const budgetForMiddle = Math.max(0, maxChars - pinnedGoalChars - tailChars - summaryChars);
    let droppedBeforeGoal = 0;
    let droppedAfterGoal = 0;
    let hittingBudget = false;

    for (let idx = keepTailStart - 1; idx >= 0; idx--) {
      if (idx === latestGoalIdx) continue;
      const u = units[idx];
      const uLen = totalChars(u);
      if (!hittingBudget && middleChars + uLen <= budgetForMiddle) {
        keptMiddle.unshift(u);
        middleChars += uLen;
      } else {
        hittingBudget = true;
        if (latestGoalIdx >= 0 && idx < latestGoalIdx) droppedBeforeGoal++;
        else droppedAfterGoal++;
      }
    }

    const rebuilt = [];
    if (droppedBeforeGoal > 0 || (pinnedGoalUnits.length === 0 && droppedAfterGoal > 0)) {
      rebuilt.push(summaryMsg);
    }
    for (const u of pinnedGoalUnits) rebuilt.push(...u);
    if (pinnedGoalUnits.length > 0 && droppedAfterGoal > 0 && droppedBeforeGoal === 0) {
      rebuilt.push(summaryMsg);
    }
    for (const u of keptMiddle) rebuilt.push(...u);
    for (const u of tailUnits) rebuilt.push(...u);

    candidate = rebuilt;
    currentChars = totalChars(candidate);

    // Extreme fallback: if single huge recent message still exceeds maxChars, trim oldest non-goal units
    while (currentChars > maxChars && candidate.length > 2) {
      let dropIdx = -1;
      for (let i = 0; i < candidate.length - 1; i++) {
        const m = candidate[i];
        if (m === pinnedGoalMsg || isGenuineUserGoal(m)) continue;
        dropIdx = i;
        break;
      }
      if (dropIdx < 0 || dropIdx >= candidate.length - 1) break;
      const removed = candidate[dropIdx];
      if (removed?.role === "assistant" && Array.isArray(removed.toolCalls) && removed.toolCalls.length > 0) {
        let end = dropIdx + 1;
        while (end < candidate.length && candidate[end].role === "tool") end++;
        if (candidate.length - (end - dropIdx) < 1) break;
        candidate.splice(dropIdx, end - dropIdx);
      } else {
        candidate.splice(dropIdx, 1);
      }
      currentChars = totalChars(candidate);
    }
  }

  return {
    messages: candidate,
    stats: {
      rawCount,
      rawChars,
      finalCount: candidate.length,
      finalChars: currentChars,
      compacted: currentChars < rawChars || candidate.length < rawCount,
    },
  };
}

/**
 * Permanently compacts session.messages in place when requested by the user ("Ringkas Konteks").
 */
export function compactSessionMessagesInPlace(messages, { keepRecent = 8 } = {}) {
  if (!Array.isArray(messages)) return { beforeChars: 0, afterChars: 0, beforeCount: 0, afterCount: 0 };
  const beforeCount = messages.length;
  const beforeChars = totalChars(messages);

  const sanitized = sanitizeMessages(messages);
  const splitIdx = Math.max(0, sanitized.length - keepRecent);
  const seenReadSkillRef = { seen: sanitized.slice(splitIdx).some(isReadSkillResult) };

  const out = [];
  for (let i = 0; i < sanitized.length; i++) {
    const m = sanitized[i];
    if (i < splitIdx) {
      const c = { ...m };
      if (c.role === "assistant" && typeof c.content === "string") {
        c.content = stripThinkBlocks(c.content) || "";
      } else if (isReadSkillResult(c)) {
        if (seenReadSkillRef.seen) {
          c.content = "[Ringkasan read_skill: instruksi skill sudah dimuat sebelumnya]";
        } else {
          seenReadSkillRef.seen = true;
          c.content = compactHeadTail(c.content, 1200, 600, 300);
        }
      } else if ((c.role === "tool" || isToolResultText(c)) && typeof c.content === "string") {
        c.content = compactHeadTail(c.content, 1200, 600, 350);
      }
      if (!isAssistantEmpty(c)) out.push(c);
    } else {
      out.push(m);
    }
  }

  messages.splice(0, messages.length, ...out);
  const afterCount = messages.length;
  const afterChars = totalChars(messages);
  return { beforeCount, afterCount, beforeChars, afterChars };
}

/**
 * Detects whether a streamed assistant prose response was cut off mid-sentence,
 * mid-code-fence, mid-parenthesis, or due to token/stream limit.
 */
export function detectCutOffProse(visibleText, streamMeta = null) {
  const text = String(visibleText || "");
  const trimmed = text.trimEnd();
  if (!trimmed) {
    return { cutOff: false, reason: null, inCodeFence: false };
  }

  const fenceMatches = trimmed.match(/```/g);
  const inCodeFence = Boolean(fenceMatches && fenceMatches.length % 2 === 1);

  if (streamMeta?.finishReason === "length" || streamMeta?.finishReason === "max_tokens") {
    return { cutOff: true, reason: "batas token output (length)", inCodeFence };
  }

  if (streamMeta?.isSse && !streamMeta?.sawDone && !streamMeta?.finishReason && trimmed.length > 0) {
    return { cutOff: true, reason: "koneksi stream terputus sebelum [DONE]", inCodeFence };
  }

  if (inCodeFence) {
    return { cutOff: true, reason: "blok kode belum tertutup", inCodeFence: true };
  }

  const lastPara = trimmed.split(/\n\s*\n/).pop() || "";
  const lastLine = trimmed.split(/\r?\n/).pop() || "";

  const backticksOnLastLine = (lastLine.match(/`/g) || []).length;
  if (backticksOnLastLine % 2 === 1) {
    return { cutOff: true, reason: "inline code terpotong", inCodeFence: false };
  }

  const paraNoInlineCode = lastPara.replace(/`[^`\n]+`/g, "");
  const openParen = (paraNoInlineCode.match(/\(/g) || []).length;
  const closeParen = (paraNoInlineCode.match(/\)/g) || []).length;
  const openBracket = (paraNoInlineCode.match(/\[/g) || []).length;
  const closeBracket = (paraNoInlineCode.match(/\]/g) || []).length;
  if (openParen > closeParen || openBracket > closeBracket) {
    return { cutOff: true, reason: "tanda kurung belum tertutup", inCodeFence: false };
  }

  if (trimmed.length >= 120) {
    if (/(?:,\s*|\s+(?:dan|atau|serta|yang|untuk|pada|dengan|di|ke|dari|apakah|yaitu|seperti|karena|jika|sehingga|and|or|with|to|from|in|of|the|a|an))$/i.test(trimmed)) {
      return { cutOff: true, reason: "kalimat menggantung", inCodeFence: false };
    }
    if (trimmed.length >= 250 && /:\s*$/.test(trimmed) && !/\?\s*$/.test(trimmed)) {
      return { cutOff: true, reason: "kalimat menggantung", inCodeFence: false };
    }
  }

  return { cutOff: false, reason: null, inCodeFence: false };
}

/**
 * Removes duplicate prefix characters when stitching a continuation onto an existing tail.
 */
export function dedupeStitchOverlap(existingText, incomingText) {
  if (!incomingText) return "";
  if (!existingText) return String(incomingText);

  let next = String(incomingText);
  if (!existingText.trimEnd().endsWith(".")) {
    next = next.replace(/^(?:\.\.\.|…)\s*/, "");
  }

  const tail = existingText.slice(-140);
  const maxLen = Math.min(tail.length, next.length);

  for (let len = maxLen; len >= 2; len--) {
    const suffix = tail.slice(tail.length - len);
    if (next.slice(0, len) === suffix) {
      if (len >= 4 || (len >= 2 && /[a-zA-Z0-9_(]{2}$/.test(suffix))) {
        return next.slice(len);
      }
    }
  }

  return next;
}
