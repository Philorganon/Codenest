import { LLMError } from "./provider.js";

export const AXAI_MODELS = {
  "ai-coder": "/api/ai/ai-coder",
  "auto": "/api/ai/auto",
  "dots-3-note": "/api/ai/dots-3-note",
  "gemma-31b": "/api/ai/gemma-31b",
  "gemma": "/api/ai/gemma",
  "gpt-4o": "/api/ai/gpt-4o",
  "gpt-5-mini": "/api/ai/gpt-5-mini",
  "gpt-5-nano": "/api/ai/gpt-5-nano",
  "inkling-small": "/api/ai/inkling-small",
  "inkling": "/api/ai/inkling",
  "laguna-xs": "/api/ai/laguna-xs",
  "laguna": "/api/ai/laguna",
  "mathgpt-ai": "/api/ai/mathgpt-ai",
  "teach-anything": "/api/ai/teach-anything",
  "doraemon-ai": "/api/ai/doraemon-ai",
  "simsimi-ai": "/api/ai/simsimi-ai",
  "lfm": "/api/ai/lfm",
  "minimax-m3-flash": "/api/ai/minimax-m3-flash",
  "nemotron-lightning": "/api/ai/nemotron-lightning",
  "nemotron-omni": "/api/ai/nemotron-omni",
  "nemotron-super-vl": "/api/ai/nemotron-super-vl",
  "nemotron-super": "/api/ai/nemotron-super",
  "nemotron-ultra": "/api/ai/nemotron-ultra",
  "north-mini-code": "/api/ai/north-mini-code",
  "o4-mini": "/api/ai/o4-mini",
  "xing": "/api/ai/xing",
};

const DEFAULT_MAX_PROMPT = 3900;
const MAX_RETRIES = 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function resolveModelPath(model) {
  const key = String(model || "ai-coder").trim().toLowerCase();
  if (AXAI_MODELS[key]) return { key, path: AXAI_MODELS[key] };
  return { key, path: `/api/ai/${encodeURIComponent(key)}` };
}

function extractText(data) {
  if (data == null) return "";
  if (typeof data === "string") return data.trim();
  const candidates = [data.result, data.data, data.response, data];
  for (const c of candidates) {
    if (c == null) continue;
    if (typeof c === "string" && c.trim()) return c;
    const t =
      c.text ||
      c.response ||
      c.message ||
      c.answer ||
      c.output ||
      c.content ||
      c.generated_text;
    if (typeof t === "string" && t.length > 0) return t;
  }
  return "";
}

function flattenContent(content) {
  if (content == null) return "";
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part?.type === "text" && typeof part.text === "string") return part.text;
        return "";
      })
      .filter(Boolean)
      .join("\n");
  }
  if (typeof content === "object") return content.text || JSON.stringify(content);
  return String(content);
}

function buildPrompt(system, messages, budget = DEFAULT_MAX_PROMPT) {
  const normalized = (messages || []).map((m) => ({
    role: m.role || "user",
    content:
      m.role === "tool"
        ? `[Tool Result: ${m.toolCallId || "tool"}]: ${flattenContent(m.content)}`
        : flattenContent(m.content),
  }));

  const lastUserIdx = [...normalized].map((m) => m.role).lastIndexOf("user");
  const lastMsg =
    lastUserIdx >= 0 ? normalized[lastUserIdx] : normalized[normalized.length - 1];
  const lastUserStr = lastMsg ? lastMsg.content.trim() : "";
  if (!lastUserStr) return "";

  const sysCombined = String(system || "").trim();
  let sysTrim = "";
  if (sysCombined) {
    const reserved = Math.min(lastUserStr.length, Math.floor(budget * 0.6)) + 80;
    const sysBudget = Math.max(150, budget - reserved);
    if (sysCombined.length > sysBudget) {
      const headLen = Math.floor(sysBudget * 0.55);
      const tailLen = Math.max(20, sysBudget - headLen - 25);
      sysTrim = `${sysCombined.slice(0, headLen)}\n...[trimmed]...\n${sysCombined.slice(-tailLen)}`;
    } else {
      sysTrim = sysCombined;
    }
  }

  let prompt = "";
  if (sysTrim) prompt += `[System]\n${sysTrim}\n\n`;

  const histEnd = lastUserIdx >= 0 ? lastUserIdx : normalized.length - 1;
  const history = normalized.slice(0, histEnd).slice(-6);
  for (const m of history) {
    const roleLabel =
      m.role === "assistant" ? "Assistant" : m.role === "tool" ? "Tool" : "User";
    const line = `${roleLabel}: ${m.content.slice(0, 600)}\n`;
    if (prompt.length + line.length + lastUserStr.length + 80 > budget) break;
    prompt += line;
  }

  prompt += `User: ${lastUserStr}\nAssistant:`;

  if (prompt.length > budget) {
    const headKeep = Math.min(250, Math.floor(budget * 0.15));
    const tailKeep = budget - headKeep - 25;
    prompt = `${prompt.slice(0, headKeep)}\n...[truncated]...\n${prompt.slice(-tailKeep)}`;
  }

  return prompt;
}

function splitChunks(text, targetSize = 40) {
  const chunks = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + targetSize, text.length);
    if (end < text.length) {
      const nextSpace = text.indexOf(" ", end);
      if (nextSpace !== -1 && nextSpace - end < 15) end = nextSpace + 1;
      // Jangan potong di tengah pasangan surrogate UTF-16 (emoji / simbol Unicode)
      const code = text.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff && end < text.length) {
        end += 1;
      }
    }
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

/**
 * Adapter langsung untuk AxAI API (https://api.axai.my.id/api/ai/<model>).
 */
export function createAxAIAdapter(provider) {
  const baseUrl = String(provider.baseUrl || "https://api.axai.my.id").replace(/\/+$/, "");
  const apiKey = provider.apiKey || "AxAPI";
  const maxPrompt = provider.maxPrompt || DEFAULT_MAX_PROMPT;
  const fallbackModel = provider.fallbackModel || "auto";

  async function fetchOnce(modelKey, prompt, signal) {
    const { path } = resolveModelPath(modelKey);
    const url = new URL(`${baseUrl}${path}`);
    url.searchParams.set("prompt", prompt);
    url.searchParams.set("apikey", apiKey);

    const res = await fetch(url, {
      method: "GET",
      headers: { "user-agent": "ai-agent-web/axai-adapter" },
      signal,
    });

    const rawText = await res.text();
    let data = rawText;
    try {
      data = JSON.parse(rawText);
    } catch {
      // keep plain text
    }
    return { status: res.status, data };
  }

  async function callSmart(modelKey, prompt, messages, signal) {
    let attempt = 0;
    let lastError = null;
    let currentPrompt = prompt;

    while (attempt <= MAX_RETRIES) {
      try {
        const res = await fetchOnce(modelKey, currentPrompt, signal);

        if (
          res.status === 400 &&
          String(res.data?.msg || "").toLowerCase().includes("panjang")
        ) {
          const lastUser = [...(messages || [])]
            .reverse()
            .find((m) => m.role === "user");
          const minimal = lastUser
            ? flattenContent(lastUser.content).slice(0, 3200)
            : currentPrompt.slice(-3200);
          if (!minimal) throw new LLMError("Prompt kosong setelah pemotongan.", 400);
          currentPrompt = minimal;
          return await fetchOnce(modelKey, currentPrompt, signal);
        }

        if (res.status === 429 || res.status >= 500) {
          lastError = new LLMError(
            `AxAI HTTP ${res.status}: ${res.data?.msg || "server error"}`,
            res.status
          );
          if (attempt < MAX_RETRIES) {
            await sleep(500 * Math.pow(2, attempt));
            attempt++;
            continue;
          }
        }

        return res;
      } catch (err) {
        if (err.name === "AbortError" || signal?.aborted) throw err;
        lastError = err;
        if (attempt < MAX_RETRIES) {
          await sleep(500 * Math.pow(2, attempt));
          attempt++;
          continue;
        }
        break;
      }
    }

    throw lastError || new LLMError("AxAI upstream request failed");
  }

  return {
    id: provider.id,
    type: provider.type,

    async *stream({ model, system, messages, signal, noFallback = false }) {
      const prompt = buildPrompt(system, messages, maxPrompt);
      if (!prompt) {
        throw new LLMError("Pesan tidak boleh kosong.", 400);
      }

      const requested = resolveModelPath(model).key;
      let res;
      try {
        res = await callSmart(requested, prompt, messages, signal);
        if (res.status !== 200 || !extractText(res.data)) {
          throw new LLMError(
            `AxAI ${requested} (${res.status}): ${res.data?.msg || "empty response"}`,
            res.status
          );
        }
      } catch (primaryErr) {
        if (primaryErr.name === "AbortError" || signal?.aborted) throw primaryErr;
        if (
          !noFallback &&
          fallbackModel &&
          AXAI_MODELS[fallbackModel] &&
          fallbackModel !== requested
        ) {
          res = await callSmart(fallbackModel, prompt, messages, signal);
          if (res.status !== 200) {
            throw new LLMError(
              `AxAI fallback ${fallbackModel} gagal (${res.status}): ${res.data?.msg || "error"}`,
              res.status
            );
          }
        } else {
          throw primaryErr;
        }
      }

      const aiText = extractText(res.data);
      if (!aiText) {
        throw new LLMError("AxAI mengembalikan respons kosong.");
      }

      for (const chunk of splitChunks(aiText, 48)) {
        if (signal?.aborted) return;
        yield { type: "text", text: chunk };
      }
    },
  };
}
