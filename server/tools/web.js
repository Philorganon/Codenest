import { lookup } from "node:dns/promises";
import net from "node:net";

const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_RESULTS = 8;
const MAX_RESULTS_CAP = 15;
const DEFAULT_FETCH_CHARS = 16000;
const MAX_FETCH_CHARS = 32000;
const MAX_DOWNLOAD_BYTES = 2 * 1024 * 1024;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function decodeHtmlEntities(str) {
  if (!str) return "";
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return "";
      }
    });
}

function stripTags(html) {
  if (!html) return "";
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function htmlToReadableText(html) {
  if (!html) return "";
  let text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|template)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|pre|blockquote)>/gi, "\n")
    .replace(/<(h[1-6])[^>]*>/gi, "\n# ")
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(/<[^>]+>/g, " ");

  text = decodeHtmlEntities(text);
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0);

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (ip === "::1" || ip === "::" || ip.startsWith("fe80:") || ip.startsWith("fc") || ip.startsWith("fd")) {
    return true;
  }
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (!net.isIPv4(v4)) return false;
  const parts = v4.split(".").map((n) => parseInt(n, 10));
  if (parts.length !== 4) return true;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`URL tidak valid: ${rawUrl}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Protokol tidak diizinkan: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host === "0.0.0.0"
  ) {
    throw new Error(`Akses ke host lokal diblokir: ${host}`);
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error(`Akses ke IP privat diblokir: ${host}`);
    }
  } else {
    try {
      const addrs = await lookup(host, { all: true });
      for (const entry of addrs) {
        if (isPrivateIp(entry.address)) {
          throw new Error(`Host mengarah ke IP privat (${entry.address}), akses diblokir.`);
        }
      }
    } catch (err) {
      if (err.message?.includes("diblokir")) throw err;
      // If DNS lookup fails transiently, let fetch report the exact network error.
    }
  }
  return parsed;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: ac.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9,id;q=0.8",
        ...(options.headers || {}),
      },
    });
    return res;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Request timeout (${Math.round(timeoutMs / 1000)}s)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function unwrapDdgUrl(href) {
  if (!href) return "";
  const cleaned = decodeHtmlEntities(href.trim());
  if (cleaned.startsWith("//")) {
    try {
      const u = new URL("https:" + cleaned);
      const uddg = u.searchParams.get("uddg");
      if (uddg) return uddg;
      return u.toString();
    } catch {
      return "https:" + cleaned;
    }
  }
  if (cleaned.includes("duckduckgo.com/l/?")) {
    try {
      const u = new URL(cleaned.startsWith("http") ? cleaned : "https://duckduckgo.com" + cleaned);
      const uddg = u.searchParams.get("uddg");
      if (uddg) return uddg;
    } catch {}
  }
  return cleaned;
}

function unwrapBingUrl(href) {
  if (!href) return "";
  const cleaned = decodeHtmlEntities(href.trim());
  try {
    const u = new URL(cleaned);
    if (u.hostname.endsWith("bing.com") && u.pathname.startsWith("/ck/a")) {
      const encoded = u.searchParams.get("u");
      if (encoded && encoded.startsWith("a1")) {
        const b64 = encoded.slice(2).replace(/-/g, "+").replace(/_/g, "/");
        const decoded = Buffer.from(b64, "base64").toString("utf8");
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
  } catch {}
  return cleaned;
}

async function searchBingRss(query, maxResults) {
  const url = `https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, {
    method: "GET",
    headers: {
      "User-Agent": "curl/8.5.0",
      Accept: "application/rss+xml, application/xml, text/xml",
    },
  });
  if (!res.ok) {
    throw new Error(`Bing RSS HTTP ${res.status}`);
  }
  const xml = await res.text();
  const results = [];
  const seen = new Set();

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    if (results.length >= maxResults) break;
    const item = match[1];
    const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = item.match(/<description>([\s\S]*?)<\/description>/i);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim() : "";
    const resolvedUrl = linkMatch
      ? unwrapBingUrl(linkMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
      : "";
    const snippet = descMatch
      ? decodeHtmlEntities(descMatch[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).trim()
      : "";

    if (!title || !resolvedUrl || !/^https?:\/\//i.test(resolvedUrl) || seen.has(resolvedUrl)) {
      continue;
    }
    seen.add(resolvedUrl);
    results.push({ title, url: resolvedUrl, snippet });
  }

  return results;
}

async function searchDuckDuckGoHtml(query, maxResults) {
  const body = new URLSearchParams({ q: query, b: "", kl: "" });
  const res = await fetchWithTimeout("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html,application/xhtml+xml",
    },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`DuckDuckGo HTML HTTP ${res.status}`);
  }
  const html = await res.text();
  const results = [];

  const blocks = html.split(/class="result\s+results_links/i).slice(1);
  for (const block of blocks) {
    if (results.length >= maxResults) break;
    const linkMatch = block.match(/<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const url = unwrapDdgUrl(linkMatch[1]);
    const title = stripTags(linkMatch[2]);
    if (!url || !title || !/^https?:\/\//i.test(url)) continue;

    const snippetMatch = block.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]) : "";
    results.push({ title, url, snippet });
  }

  return results;
}

async function searchDuckDuckGoLite(query, maxResults) {
  const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
  const res = await fetchWithTimeout(url, {
    method: "GET",
    headers: { Accept: "text/html" },
  });
  if (!res.ok) {
    throw new Error(`DuckDuckGo Lite HTTP ${res.status}`);
  }
  const html = await res.text();
  const results = [];

  const linkRegex = /<a[^>]+class=['"]result-link['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<td[^>]+class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;

  const links = [];
  let m;
  while ((m = linkRegex.exec(html)) !== null) {
    const resolved = unwrapDdgUrl(m[1]);
    const title = stripTags(m[2]);
    if (resolved && title && /^https?:\/\//i.test(resolved)) {
      links.push({ title, url: resolved });
    }
  }

  const snippets = [];
  while ((m = snippetRegex.exec(html)) !== null) {
    snippets.push(stripTags(m[1]));
  }

  for (let i = 0; i < Math.min(links.length, maxResults); i++) {
    results.push({
      title: links[i].title,
      url: links[i].url,
      snippet: snippets[i] || "",
    });
  }

  return results;
}

async function searchTavily(query, maxResults, apiKey) {
  const res = await fetchWithTimeout("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      max_results: maxResults,
      search_depth: "basic",
    }),
  });
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = await res.json();
  return (data.results || []).slice(0, maxResults).map((r) => ({
    title: String(r.title || ""),
    url: String(r.url || ""),
    snippet: String(r.content || ""),
  }));
}

async function searchBrave(query, maxResults, apiKey) {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;
  const res = await fetchWithTimeout(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
  });
  if (!res.ok) throw new Error(`Brave Search HTTP ${res.status}`);
  const data = await res.json();
  return (data.web?.results || []).slice(0, maxResults).map((r) => ({
    title: String(r.title || ""),
    url: String(r.url || ""),
    snippet: String(r.description || ""),
  }));
}

async function searchSearxng(query, maxResults, baseUrl) {
  const endpoint = baseUrl.replace(/\/+$/, "") + `/search?q=${encodeURIComponent(query)}&format=json`;
  const res = await fetchWithTimeout(endpoint, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json();
  return (data.results || []).slice(0, maxResults).map((r) => ({
    title: String(r.title || ""),
    url: String(r.url || ""),
    snippet: String(r.content || ""),
  }));
}

async function searchSerper(query, maxResults, apiKey) {
  const res = await fetchWithTimeout("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q: query, num: maxResults }),
  });
  if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
  const data = await res.json();
  return (data.organic || []).slice(0, maxResults).map((r) => ({
    title: String(r.title || ""),
    url: String(r.link || ""),
    snippet: String(r.snippet || ""),
  }));
}

async function searchWikipedia(query, maxResults) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${maxResults}&utf8=&format=json`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": "AICodingWeb/1.0 (https://localhost; local-coding-agent)",
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  const data = await res.json();
  return (data.query?.search || []).slice(0, maxResults).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
    snippet: stripTags(item.snippet || ""),
    source: "wikipedia",
  }));
}

async function searchGitHubRepos(query, maxResults) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${maxResults}`;
  const res = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": "AICodingWeb/1.0",
      Accept: "application/vnd.github+json",
    },
  });
  if (!res.ok) throw new Error(`GitHub Search HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || []).slice(0, maxResults).map((repo) => ({
    title: `${repo.full_name}${repo.stargazers_count ? ` (${repo.stargazers_count} stars)` : ""}`,
    url: String(repo.html_url || ""),
    snippet: String(repo.description || "").slice(0, 260),
    source: "github",
  }));
}

async function searchStackOverflow(query, maxResults) {
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=${maxResults}`;
  const res = await fetchWithTimeout(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`StackOverflow HTTP ${res.status}`);
  const data = await res.json();
  return (data.items || []).slice(0, maxResults).map((item) => ({
    title: decodeHtmlEntities(String(item.title || "")),
    url: String(item.link || ""),
    snippet: `Score: ${item.score ?? 0}, Answers: ${item.answer_count ?? 0}, Tags: ${(item.tags || []).join(", ")}`,
    source: "stackoverflow",
  }));
}

async function searchOpenMultiSource(query, maxResults) {
  const perSource = Math.max(2, Math.ceil(maxResults / 2));
  const settled = await Promise.allSettled([
    searchGitHubRepos(query, perSource),
    searchStackOverflow(query, perSource),
    searchWikipedia(query, perSource),
  ]);

  const buckets = settled
    .filter((s) => s.status === "fulfilled" && Array.isArray(s.value) && s.value.length > 0)
    .map((s) => s.value);

  // Interleave results across sources so top results are diverse and relevant
  const combined = [];
  const seen = new Set();
  let idx = 0;
  while (combined.length < maxResults) {
    let addedInRound = false;
    for (const bucket of buckets) {
      if (idx < bucket.length && combined.length < maxResults) {
        const item = bucket[idx];
        if (item.url && !seen.has(item.url)) {
          seen.add(item.url);
          combined.push(item);
          addedInRound = true;
        }
      }
    }
    if (!addedInRound) break;
    idx++;
  }
  return combined;
}

export async function webSearchTool({ args = {}, config = null }) {
  const query = String(args.query || args.q || "").trim();
  if (!query) {
    throw new Error("Parameter 'query' tidak boleh kosong.");
  }

  const maxResults = Math.max(
    1,
    Math.min(MAX_RESULTS_CAP, Number(args.max_results || args.limit || DEFAULT_MAX_RESULTS) || DEFAULT_MAX_RESULTS)
  );

  const webCfg = config?.web || {};
  const errors = [];

  // Optional configured provider
  if (webCfg.provider === "tavily" && webCfg.apiKey) {
    try {
      const results = await searchTavily(query, maxResults, webCfg.apiKey);
      return { query, engine: "tavily", count: results.length, results };
    } catch (err) {
      errors.push(err.message);
    }
  } else if (webCfg.provider === "brave" && webCfg.apiKey) {
    try {
      const results = await searchBrave(query, maxResults, webCfg.apiKey);
      return { query, engine: "brave", count: results.length, results };
    } catch (err) {
      errors.push(err.message);
    }
  } else if (webCfg.provider === "serper" && webCfg.apiKey) {
    try {
      const results = await searchSerper(query, maxResults, webCfg.apiKey);
      return { query, engine: "serper", count: results.length, results };
    } catch (err) {
      errors.push(err.message);
    }
  } else if (webCfg.provider === "searxng" && webCfg.searxngUrl) {
    try {
      const results = await searchSearxng(query, maxResults, webCfg.searxngUrl);
      return { query, engine: "searxng", count: results.length, results };
    } catch (err) {
      errors.push(err.message);
    }
  }

  // Built-in zero-config engines: DuckDuckGo HTML -> DuckDuckGo Lite -> Open Multi-Source (GitHub + StackOverflow + Wikipedia)
  try {
    const results = await searchDuckDuckGoHtml(query, maxResults);
    if (results.length > 0) {
      return { query, engine: "duckduckgo", count: results.length, results };
    }
  } catch (err) {
    errors.push(err.message);
  }

  try {
    const results = await searchDuckDuckGoLite(query, maxResults);
    if (results.length > 0) {
      return { query, engine: "duckduckgo-lite", count: results.length, results };
    }
  } catch (err) {
    errors.push(err.message);
  }

  try {
    const results = await searchOpenMultiSource(query, maxResults);
    if (results.length > 0) {
      return { query, engine: "open-web (github+stackoverflow+wikipedia)", count: results.length, results };
    }
  } catch (err) {
    errors.push(err.message);
  }

  return {
    query,
    engine: "none",
    count: 0,
    results: [],
    note: errors.length > 0 ? `Pencarian gagal: ${errors.join("; ")}` : "Tidak ada hasil ditemukan.",
  };
}

export async function fetchUrlTool({ args = {} }) {
  const rawUrl = String(args.url || "").trim();
  if (!rawUrl) {
    throw new Error("Parameter 'url' tidak boleh kosong.");
  }

  const parsed = await assertSafePublicUrl(rawUrl);
  const maxChars = Math.max(
    500,
    Math.min(MAX_FETCH_CHARS, Number(args.max_chars || DEFAULT_FETCH_CHARS) || DEFAULT_FETCH_CHARS)
  );

  const res = await fetchWithTimeout(parsed.toString(), {
    method: "GET",
    headers: {
      Accept: "text/html,application/xhtml+xml,application/json,text/plain,text/markdown,*/*;q=0.8",
    },
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} saat mengambil ${parsed.toString()}`);
  }

  // Re-verify final redirected URL if redirected
  if (res.url && res.url !== parsed.toString()) {
    await assertSafePublicUrl(res.url);
  }

  const contentType = String(res.headers.get("content-type") || "").toLowerCase();
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_DOWNLOAD_BYTES) {
    throw new Error(`Respons terlalu besar (${buf.byteLength} bytes, maks ${MAX_DOWNLOAD_BYTES}).`);
  }

  const rawText = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  let title = "";
  let content = rawText;

  if (contentType.includes("text/html") || (!contentType && /<html[\s>]/i.test(rawText.slice(0, 500)))) {
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) title = stripTags(titleMatch[1]);
    content = htmlToReadableText(rawText);
  }

  const truncated = content.length > maxChars;
  if (truncated) {
    content = content.slice(0, maxChars) + `\n\n...[truncated ${content.length - maxChars} chars]`;
  }

  return {
    url: res.url || parsed.toString(),
    status: res.status,
    contentType: contentType || "unknown",
    title: title || undefined,
    truncated,
    content,
  };
}
