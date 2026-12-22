import { createOpenAICompatAdapter } from "./openai-compat.js";
import { createAnthropicAdapter } from "./anthropic.js";
import { createAxAIAdapter } from "./axai.js";

export class LLMError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "LLMError";
    this.status = status;
  }
}

export function createAdapter(provider) {
  switch (provider.type) {
    case "openai-compatible":
      return createOpenAICompatAdapter(provider);
    case "anthropic":
      return createAnthropicAdapter(provider);
    case "axai":
      return createAxAIAdapter(provider);
    default:
      throw new LLMError(`Provider type tidak dikenal: ${provider.type}`);
  }
}

export function joinUrl(base, path) {
  const b = String(base).replace(/\/+$/, "");
  const p = String(path).replace(/^\/+/, "");
  return `${b}/${p}`;
}

export async function fetchWithTimeout(url, init = {}, connectTimeoutMs = 90000) {
  const callerSignal = init.signal;
  if (callerSignal?.aborted) {
    const err = new Error("The operation was aborted");
    err.name = "AbortError";
    throw err;
  }

  const ac = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => ac.abort();
  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

  const timer = setTimeout(() => {
    timedOut = true;
    ac.abort();
  }, connectTimeoutMs);

  try {
    return await fetch(url, { ...init, signal: ac.signal });
  } catch (err) {
    if (callerSignal?.aborted) {
      const abortErr = new Error("The operation was aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    if (timedOut) {
      throw new LLMError(
        `Timeout menghubungkan ke provider LLM (${Math.round(connectTimeoutMs / 1000)}s)`,
        504
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

export async function readWithIdleTimeout(reader, idleTimeoutMs = 75000, signal = null) {
  if (signal?.aborted) {
    try {
      await reader.cancel();
    } catch {}
    const err = new Error("The operation was aborted");
    err.name = "AbortError";
    throw err;
  }

  let timer = null;
  let onAbort = null;

  try {
    return await new Promise((resolve, reject) => {
      timer = setTimeout(async () => {
        try {
          await reader.cancel();
        } catch {}
        reject(
          new LLMError(
            `Stream LLM macet / tidak ada data selama ${Math.round(idleTimeoutMs / 1000)} detik`,
            504
          )
        );
      }, idleTimeoutMs);

      if (signal) {
        onAbort = async () => {
          try {
            await reader.cancel();
          } catch {}
          const abortErr = new Error("The operation was aborted");
          abortErr.name = "AbortError";
          reject(abortErr);
        };
        signal.addEventListener("abort", onAbort, { once: true });
      }

      reader.read().then(resolve, reject);
    });
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  }
}