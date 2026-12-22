import { LLMError, joinUrl, fetchWithTimeout, readWithIdleTimeout } from "./provider.js";

export function createAnthropicAdapter(provider) {
  return {
    id: provider.id,
    type: provider.type,

    async *stream({ model, system, messages, tools, signal }) {
      const url = joinUrl(provider.baseUrl, "messages");

      const body = {
        model,
        max_tokens: 8192,
        stream: true,
        messages: toAnthropicMessages(messages),
      };
      if (system) body.system = system;
      if (Array.isArray(tools) && tools.length > 0) {
        body.tools = tools.map((t) => ({
          name: t.name,
          description: t.description,
          input_schema: t.input_schema,
        }));
      }

      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": provider.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify(body),
          signal,
        },
        90000
      );

      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => "");
        throw new LLMError(
          `Provider ${provider.id} error ${res.status}: ${text.slice(0, 500)}`,
          res.status
        );
      }

      // index -> { id, name, argsStr }
      const toolBlocks = new Map();
      let finishReason = null;
      let sawDone = false;

      for await (const { event, data } of parseSSE(res.body.getReader(), signal)) {
        let parsed;
        try {
          parsed = JSON.parse(data);
        } catch {
          continue;
        }

        if (event === "content_block_start") {
          const block = parsed.content_block;
          if (block?.type === "tool_use") {
            toolBlocks.set(parsed.index, {
              id: block.id,
              name: block.name,
              argsStr: "",
            });
          }
        } else if (event === "content_block_delta") {
          const delta = parsed.delta;
          if (delta?.type === "text_delta" && typeof delta.text === "string") {
            yield { type: "text", text: delta.text };
          } else if (delta?.type === "thinking_delta" && typeof delta.thinking === "string") {
            yield { type: "reasoning", text: delta.thinking };
          } else if (delta?.type === "input_json_delta") {
            const acc = toolBlocks.get(parsed.index);
            if (acc) acc.argsStr += delta.partial_json || "";
          }
        } else if (event === "message_delta") {
          if (parsed.delta?.stop_reason) {
            finishReason =
              parsed.delta.stop_reason === "max_tokens" ? "length" : parsed.delta.stop_reason;
          }
        } else if (event === "message_stop") {
          sawDone = true;
        } else if (event === "error") {
          throw new LLMError(
            `Anthropic stream error: ${(parsed.error?.message || JSON.stringify(parsed)).slice(0, 300)}`
          );
        }
      }

      const sorted = [...toolBlocks.entries()].sort((a, b) => a[0] - b[0]);
      for (const [, acc] of sorted) {
        if (!acc.name) continue;
        yield {
          type: "tool_call",
          id: acc.id,
          name: acc.name,
          args: safeParseJson(acc.argsStr),
        };
      }

      yield { type: "meta", finishReason, sawDone, isSse: true };
    },
  };
}

function toAnthropicMessages(messages) {
  const out = [];
  let pending = [];
  let activeToolUseIds = new Set();

  const flush = () => {
    if (pending.length > 0) {
      out.push({ role: "user", content: pending });
      pending = [];
      activeToolUseIds = new Set();
    }
  };

  for (const m of messages) {
    if (m.role === "tool") {
      const contentStr =
        typeof m.content === "string" ? m.content : JSON.stringify(m.content);
      if (m.toolCallId && activeToolUseIds.has(m.toolCallId)) {
        pending.push({
          type: "tool_result",
          tool_use_id: m.toolCallId,
          content: contentStr,
          ...(m.isError ? { is_error: true } : {}),
        });
      } else {
        pending.push({
          type: "text",
          text: `[Tool Result: ${m.toolCallId || "tool"}]:\n${contentStr}`,
        });
      }
      continue;
    }

    flush();

    if (m.role === "user") {
      activeToolUseIds = new Set();
      out.push({ role: "user", content: [{ type: "text", text: String(m.content ?? "") }] });
    } else if (m.role === "assistant") {
      const blocks = [];
      const nextToolIds = new Set();
      if (typeof m.content === "string" && m.content.length > 0) {
        blocks.push({ type: "text", text: m.content });
      }
      if (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
        for (const tc of m.toolCalls) {
          if (tc.id) nextToolIds.add(tc.id);
          blocks.push({
            type: "tool_use",
            id: tc.id,
            name: tc.name,
            input: tc.args ?? {},
          });
        }
      }
      if (blocks.length === 0) continue;
      activeToolUseIds = nextToolIds;
      out.push({ role: "assistant", content: blocks });
    }
  }

  flush();
  return out;
}

async function* parseSSE(reader, signal = null) {
  const decoder = new TextDecoder();
  let buffer = "";
  let event = null;
  let dataLines = [];

  const flushEvent = function* () {
    if (event !== null && dataLines.length > 0) {
      yield { event, data: dataLines.join("\n") };
    }
  };

  while (true) {
    const { value, done } = await readWithIdleTimeout(reader, 75000, signal);
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let nl;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).replace(/\r$/, "");
      buffer = buffer.slice(nl + 1);

      if (line === "") {
        for (const evt of flushEvent()) yield evt;
        event = null;
        dataLines = [];
        continue;
      }
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
  }

  if (event !== null && dataLines.length > 0) {
    yield { event, data: dataLines.join("\n") };
  }
}

function safeParseJson(s) {
  if (!s) return {};
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}