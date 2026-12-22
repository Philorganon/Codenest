import { LLMError, joinUrl, fetchWithTimeout, readWithIdleTimeout } from "./provider.js";

/**
 * Adapter untuk provider dengan format OpenAI Chat Completions.
 * Bekerja untuk: OpenAI, OpenRouter, Groq, Together, DeepSeek,
 * Ollama, LM Studio, llama.cpp server, vLLM, dan lain-lain.
 */
export function createOpenAICompatAdapter(provider) {
  return {
    id: provider.id,
    type: provider.type,

    /**
     * @param {object} opts
     * @param {string} opts.model
     * @param {string} [opts.system]
     * @param {Array} opts.messages - canonical messages
     * @param {Array} [opts.tools] - [{ name, description, input_schema }]
     * @param {AbortSignal} [opts.signal]
     * @returns {AsyncGenerator<{type:"text",text:string}|{type:"tool_call",id:string,name:string,args:object}>}
     */
    async *stream({ model, system, messages, tools, signal }) {
      const cleanBase = String(provider.baseUrl || "").replace(/\/+$/, "");
      const url = /\/(chat\/completions|api\/chat|chat)$/i.test(cleanBase)
        ? cleanBase
        : joinUrl(cleanBase, "chat/completions");

      const isTextOnly = Boolean(provider.textProtocol || provider.id === "deepseek-web");
      const isVram = provider.id === "vram" || /vramless/i.test(String(provider.name || ""));

      let effectiveSystem = system;
      let effectiveMessages = toOpenAIMessages(messages, isTextOnly);
      if (isVram && !provider.fullSystemPrompt) {
        if (Array.isArray(tools) && tools.length > 0) {
          effectiveSystem = buildCompactVramToolSystem(tools);
          if (effectiveMessages.length > 10) {
            effectiveMessages = effectiveMessages.slice(-10);
          }
        } else {
          effectiveSystem =
            "You are a helpful AI coding assistant. Reply concisely and directly in the same language as the user.";
          if (effectiveMessages.length > 8) {
            effectiveMessages = effectiveMessages.slice(-8);
          }
        }
      }

      const body = {
        model,
        stream: true,
        messages: [
          ...(effectiveSystem ? [{ role: "system", content: effectiveSystem }] : []),
          ...effectiveMessages,
        ],
      };

      const connectTimeoutMs =
        typeof provider.connectTimeoutMs === "number" && provider.connectTimeoutMs > 0
          ? provider.connectTimeoutMs
          : isVram
            ? 300000
            : 90000;
      const idleTimeoutMs =
        typeof provider.idleTimeoutMs === "number" && provider.idleTimeoutMs > 0
          ? provider.idleTimeoutMs
          : isVram
            ? 300000
            : 75000;

      if (isVram) {
        body.repeat_penalty = typeof provider.repeatPenalty === "number" ? provider.repeatPenalty : 1.15;
      }

      if (typeof provider.maxTokens === "number" && provider.maxTokens > 0) {
        body.max_tokens = provider.maxTokens;
      }

      if (!isTextOnly && Array.isArray(tools) && tools.length > 0) {
        body.tools = tools.map((t) => ({
          type: "function",
          function: {
            name: t.name,
            description: t.description,
            parameters: t.input_schema,
          },
        }));
        body.tool_choice = "auto";
      }

      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${provider.apiKey}`,
          },
          body: JSON.stringify(body),
          signal,
        },
        connectTimeoutMs
      );

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        throw new LLMError(
          `Provider ${provider.id} error ${res.status}: ${text.slice(0, 500)}`,
          res.status
        );
      }

      // index -> { id, name, argsStr }
      const toolAcc = new Map();
      const contentType = (res.headers.get("content-type") || "").toLowerCase();

      if (contentType.includes("application/json")) {
        const parsed = await res.json();
        if (parsed?.error) {
          throw new LLMError(
            `Provider ${provider.id}: ${parsed.error.message || "unknown error"}`
          );
        }
        const msg = parsed?.choices?.[0]?.message || {};
        const finishReason = parsed?.choices?.[0]?.finish_reason || null;
        if (typeof msg.content === "string" && msg.content.length > 0) {
          yield { type: "text", text: msg.content };
        }
        if (Array.isArray(msg.tool_calls)) {
          for (let i = 0; i < msg.tool_calls.length; i++) {
            const tc = msg.tool_calls[i];
            const name = tc?.function?.name;
            if (!name) continue;
            yield {
              type: "tool_call",
              id: tc.id || `call_${i}_${Date.now()}`,
              name,
              args: safeParseJson(tc.function?.arguments),
            };
          }
        }
        yield { type: "meta", finishReason, sawDone: true, isSse: false };
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finishReason = null;
      let sawDone = false;

      const processSseLine = (rawLine) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return [];
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          sawDone = true;
          return [];
        }
        if (!data) return [];

        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          return [];
        }

        if (parsed.error) {
          throw new LLMError(
            `Provider ${provider.id}: ${parsed.error.message || "unknown error"}`
          );
        }

        const choice = parsed.choices?.[0];
        if (!choice) return [];
        if (choice.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice.delta || choice.message || {};
        const events = [];

        const reasoning = delta.reasoning_content ?? delta.reasoning;
        if (typeof reasoning === "string" && reasoning.length > 0) {
          events.push({ type: "reasoning", text: reasoning });
        }

        if (typeof delta.content === "string" && delta.content.length > 0) {
          events.push({ type: "text", text: delta.content });
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === "number" ? tc.index : 0;
            if (!toolAcc.has(idx)) {
              toolAcc.set(idx, { id: "", name: "", argsStr: "" });
            }
            const acc = toolAcc.get(idx);
            if (typeof tc.id === "string" && tc.id.length > 0) acc.id = tc.id;
            if (typeof tc.function?.name === "string" && tc.function.name.length > 0) {
              acc.name = tc.function.name;
            }
            if (typeof tc.function?.arguments === "string") {
              acc.argsStr += tc.function.arguments;
            }
          }
        }
        return events;
      };

      while (true) {
        const { value, done } = await readWithIdleTimeout(reader, idleTimeoutMs, signal);
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let nl;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          for (const ev of processSseLine(line)) {
            yield ev;
          }
        }
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const ev of processSseLine(buffer)) {
          yield ev;
        }
      }

      const sorted = [...toolAcc.entries()].sort((a, b) => a[0] - b[0]);
      for (const [idx, acc] of sorted) {
        if (!acc.name) continue;
        const args = safeParseJson(acc.argsStr);
        yield {
          type: "tool_call",
          id: acc.id || `call_${idx}_${Date.now()}`,
          name: acc.name,
          args,
        };
      }

      yield { type: "meta", finishReason, sawDone, isSse: true };
    },
  };
}

function buildCompactVramToolSystem(tools) {
  const names = new Set(tools.map((t) => t.name));
  const lines = [
    "You are an autonomous AI coding assistant connected to workspace tools.",
    "Reply concisely in the same language as the user.",
    "To call a tool, output ONLY valid JSON inside <tool_call>...</tool_call>, then stop and wait for the result:",
    '<tool_call>{"name":"tool_name","args":{...}}</tool_call>',
  ];
  if (names.has("write_file")) {
    lines.push('To create/overwrite a file you may also use: <write_file path="file.ext">content</write_file>');
  }
  if (names.has("run_command")) {
    lines.push("To run a shell command you may also write a line: cmd=<command>");
  }
  lines.push("When the whole task is completely done, include <task_complete/>.");
  lines.push("Available tools:");
  for (const t of tools) {
    const props = t.input_schema?.properties ? Object.keys(t.input_schema.properties).join(", ") : "";
    const desc = String(t.description || "").replace(/\s+/g, " ").trim().slice(0, 80);
    lines.push(`- ${t.name}(${props}): ${desc}`);
  }
  return lines.join("\n");
}

function toOpenAIMessages(messages, isTextOnly = false) {
  const out = [];
  const emittedToolCallIds = new Set();

  for (const m of messages) {
    if (m.role === "user") {
      out.push({ role: "user", content: m.content });
    } else if (m.role === "assistant") {
      const hasText = typeof m.content === "string" && m.content.trim().length > 0;
      const hasTools = !isTextOnly && Array.isArray(m.toolCalls) && m.toolCalls.length > 0;
      if (!hasText && !hasTools) continue;

      const entry = { role: "assistant" };
      entry.content = m.content && m.content.length > 0 ? m.content : "";
      if (hasTools) {
        entry.tool_calls = m.toolCalls.map((tc) => {
          if (tc.id) emittedToolCallIds.add(tc.id);
          return {
            id: tc.id,
            type: "function",
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.args ?? {}),
            },
          };
        });
      }
      out.push(entry);
    } else if (m.role === "tool") {
      const contentStr = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
      if (isTextOnly || !m.toolCallId || !emittedToolCallIds.has(m.toolCallId)) {
        out.push({
          role: "user",
          content: `[Tool Result: ${m.toolCallId || "tool"}]:\n${contentStr}`,
        });
      } else {
        out.push({
          role: "tool",
          tool_call_id: m.toolCallId,
          content: contentStr,
        });
      }
    }
  }
  return out;
}

function safeParseJson(s) {
  if (!s) return {};
  const trimmed = String(s).trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {}
    }
    return {};
  }
}