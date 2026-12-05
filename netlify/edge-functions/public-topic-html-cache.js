import { PUBLIC_TOPIC_COLUMNS, TOPIC_CACHE_MAX_ROWS, TOPIC_CACHE_MAX_BYTES, publicTopicFingerprint, TOPIC_CACHE_MARKER } from "../../src/shared/lib/public-topic-cache.mjs";

const CACHE_NAME = "spoonie-topic-document-v1";
const INTERNAL_FINGERPRINT = "x-spoonie-snapshot";
const MAX_HTML_BYTES = 1024 * 1024;
const TTL = 12 * 60 * 60;

function canonicalTag(request) {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.search || url.protocol !== "https:") return null;
  const h = request.headers;
  for (const key of h.keys()) {
    if (/^(cookie$|authorization$|range$|if-|rsc$|next-|x-next|x-middleware|purpose$|sec-purpose$)/i.test(key)) return null;
  }
  const accept = h.get("accept");
  if (accept && !accept.includes("text/html") && !accept.includes("*/*")) return null;
  if (h.get("sec-fetch-dest") && h.get("sec-fetch-dest") !== "document") return null;
  try {
    const tag = decodeURIComponent(url.pathname.slice("/topics/".length));
    if (!tag || tag.length > 80 || /[#,{}"%?\/\\\u0000-\u001f\u007f]/.test(tag) || tag.trim().replace(/\s+/g," ") !== tag
      || url.pathname !== "/topics/" + encodeURIComponent(tag)) return null;
    return tag;
  } catch { return null; }
}

// Bound the network payload before parsing or hashing. Never accept partial
// inventories, missing exact counts or stale/proxied validation responses.
async function boundedText(response, maxBytes) {
  if (Number(response.headers.get("content-length")) > maxBytes || !response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > maxBytes) { void reader.cancel().catch(() => {}); return null; }
      text += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

async function currentFingerprint(tag) {
  const url = globalThis.Netlify?.env?.get("NEXT_PUBLIC_SUPABASE_URL");
  const key = globalThis.Netlify?.env?.get("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!url || !key) return null;
  const lookup = new URL("/rest/v1/items", url);
  lookup.search = new URLSearchParams({
    select: PUBLIC_TOPIC_COLUMNS.replace(/\s/g, ""),
    is_public: "eq.true", order: "created_at.desc,id.desc",
    offset: "0", limit: String(TOPIC_CACHE_MAX_ROWS + 1), tags: "cs.{" + tag + "}"
  }).toString();
  const response = await fetch(lookup, {
    headers: { apikey: key, Authorization: "Bearer " + key, Prefer: "count=exact", "Cache-Control": "no-cache, no-store" },
    cache: "no-store", signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) return null;
  const range = /^0-(\d+)\/(\d+)$/.exec(response.headers.get("content-range") || "");
  if (!range || +range[2] !== +range[1] + 1 || +range[2] > TOPIC_CACHE_MAX_ROWS) return null;
  const text = await boundedText(response, TOPIC_CACHE_MAX_BYTES);
  if (text === null) return null;
  const rows = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length !== +range[2]) return null;
  return publicTopicFingerprint(rows);
}

function ineligibleReason(response) {
  const h = response.headers;
  if (response.status !== 200) return "status";
  if (!(h.get("content-type") || "").startsWith("text/html")) return "type";
  const cc = h.get("cache-control") || "";
  if (/\b(private|no-store|no-cache)\b/i.test(cc)) return "private";
  if (!/\bpublic\b/i.test(cc) && !/\bs-maxage=\d+/i.test(cc)) return "not-public";
  if (h.has("set-cookie") || h.has("x-middleware-set-cookie")) return "cookie";
  if (h.has("content-encoding") && h.get("content-encoding") !== "identity") return "encoding";
  // The adapter's inner Vary can include Next-Url even when the public
  // response moves it into Netlify-Vary. Every Next-* / X-Next* request is
  // already rejected at canonicalTag. Netlify adds X-NF-Inject to the inner
  // Vary (verified on real preview). Its exact request value is isolated
  // in the internal cache key; unknown/cookie variants stay out.
  const varyNames = (h.get("vary") || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  const unexpected = varyNames.filter(v => !/^(rsc|next-router-state-tree|next-router-prefetch|next-router-segment-prefetch|next-url|x-nextjs-data|x-next-debug-logging|x-nf-inject|accept-encoding)$/.test(v));
  if (unexpected.length) return "vary:" + unexpected.map(v => /^[a-z0-9-]{1,64}$/.test(v) ? v : "other").join("|").slice(0,128);
  return null;
}

// Only provider Deploy Previews expose diagnostic reason codes; no credentials,
// raw headers, content or internal exceptions are included.
function previewDiagnostic(request, response, reason) {
  if (!/^deploy-preview-\d+--spoonie-web\.netlify\.app$/.test(new URL(request.url).hostname)) return response;
  const headers = new Headers(response.headers);
  headers.set("x-spoonie-topic-probe", reason);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default async function publicTopicHtmlCache(request, context) {
  const tag = canonicalTag(request);
  const preview = /^deploy-preview-\d+--spoonie-web\.netlify\.app$/.test(new URL(request.url).hostname);
  if (!tag || !globalThis.caches) {
    if (preview) return previewDiagnostic(request, await context.next(), tag ? "cache-unavailable" : "request-ineligible");
    return;
  }
  // Netlify can add X-NF-Inject even to a normal anonymous request.
  // Distinguish absent, empty, and each exact value; never expose the raw
  // provider header in a URL, diagnostic, or cached response.
  const inject = request.headers.get("x-nf-inject");
  if (inject !== null && inject.length > 512) {
    if (preview) return previewDiagnostic(request, await context.next(), "inject-limit");
    return;
  }
  let cacheKey;
  let cache;
  let lookupState = "miss";
  try {
    const variant = await publicTopicFingerprint([{ inject }]);
    if (!variant) throw new Error("cache variant unavailable");
    cacheKey = new Request(new URL("/__spoonie-topic-document-v2/" + variant + "/" + encodeURIComponent(tag), request.url));
    cache = await globalThis.caches.open(CACHE_NAME);
    const saved = await cache.match(cacheKey);
    if (saved) {
      lookupState = "fingerprint-mismatch";
      const fingerprint = saved.headers.get(INTERNAL_FINGERPRINT);
      if (fingerprint && /^[a-f0-9]{64}$/.test(fingerprint) && fingerprint === await currentFingerprint(tag)) {
        const headers = new Headers(saved.headers);
        for (const name of [INTERNAL_FINGERPRINT, "age", "cache-status", "content-length"]) headers.delete(name);
        // An independent CDN/browser must not cache a response past the guard.
        headers.set("cache-control", "private, no-store");
        headers.set("netlify-cdn-cache-control", "no-store");
        headers.set("cdn-cache-control", "no-store");
        headers.set("x-spoonie-topic-cache", "hit-verified");
        return new Response(saved.body, { status: 200, headers });
      }
      void saved.body?.cancel().catch(() => {});
    }
  } catch {
    lookupState = "lookup-error";
    // Fall through to existing Next behavior, never return an unverified copy.
  }
  const origin = await context.next();
  const reason = ineligibleReason(origin);
  if (!cache || reason) return previewDiagnostic(request, origin, lookupState + ":" + (reason || "cache-open-error"));
  try {
    const copy = origin.clone();
    const html = await boundedText(copy, MAX_HTML_BYTES);
    if (!html) return previewDiagnostic(request, origin, lookupState + ":body-limit");
    const headEnd = html.indexOf("</head>");
    if (headEnd < 0) return previewDiagnostic(request, origin, lookupState + ":no-head");
    const marker = new RegExp('<meta name="' + TOPIC_CACHE_MARKER + '" content="([a-f0-9]{64})"\\s*/?>', "g");
    const matches = [...html.slice(0, headEnd).matchAll(marker)];
    if (matches.length !== 1) return previewDiagnostic(request, origin, lookupState + ":marker");
    const headers = new Headers(origin.headers);
    for (const name of ["age", "cache-status", "content-length", "netlify-cdn-cache-control", "cdn-cache-control", "netlify-vary"]) headers.delete(name);
    headers.set("cache-control", "public, max-age=" + TTL);
    headers.set(INTERNAL_FINGERPRINT, matches[0][1]);
    const write = cache.put(cacheKey, new Response(html, { status: 200, headers }));
    if (preview) {
      try {
        await write;
        const check = await cache.match(cacheKey);
        const stored = check?.headers.get(INTERNAL_FINGERPRINT) === matches[0][1];
        void check?.body?.cancel().catch(() => {});
        return previewDiagnostic(request, origin, lookupState + (stored ? ":stored" : ":store-missing"));
      } catch {
        return previewDiagnostic(request, origin, lookupState + ":store-error");
      }
    }
    if (context.waitUntil) context.waitUntil(write.catch(() => {})); else await write;
  } catch {
    return previewDiagnostic(request, origin, lookupState + ":response-error");
  }
  return origin;
}
