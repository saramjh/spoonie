import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import edge from "../../../../netlify/edge-functions/public-topic-html-cache.js"
import { PUBLIC_TOPIC_COLUMNS, publicTopicFingerprint, TOPIC_CACHE_MARKER } from "@/shared/lib/public-topic-cache.mjs"

const tag = "감자 조림"
const url = "https://spoonie.kr/topics/" + encodeURIComponent(tag)
const rows = [{ id: "a", item_type: "recipe", title: "감자", description: "공개", tags: [tag], profiles: { display_name: "작성자", public_id: "cook" } }]
const saved = new Map<string, Response>()
const open = vi.fn(async () => ({
  match: async (r: Request) => saved.get(r.url)?.clone(),
  put: async (r: Request, v: Response) => { saved.set(r.url, v.clone()) },
}))
const fetchMock = vi.fn()
const context = (origin: Response) => ({ next: vi.fn(async () => origin), waitUntil: vi.fn<(task: Promise<unknown>) => void>() })
const get = (headers: HeadersInit = {}, suffix = "") => new Request(url + suffix, { headers })
const data = (items: unknown[], range = `0-${items.length-1}/${items.length}`) => new Response(JSON.stringify(items), { headers: { "content-range": range, "content-type": "application/json" } })
async function html(items: unknown[] = rows, headers: HeadersInit = {}, status=200) {
  const stamp = await publicTopicFingerprint(items)
  return new Response(`<!doctype html><html><head>${stamp ? `<meta name="${TOPIC_CACHE_MARKER}" content="${stamp}"/>` : ""}<title>#${tag}</title></head><body><h1>기존 SSR</h1></body></html>`, {
    status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public,max-age=0,must-revalidate", vary: "rsc, Accept-Encoding", ...headers },
  })
}
beforeEach(() => {
  saved.clear()
  vi.clearAllMocks()
  vi.stubGlobal("caches", { open })
  vi.stubGlobal("Netlify", { env: { get: (key: string) => key.endsWith("_URL") ? "https://fixture.supabase.co" : "fixture-anon" } })
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
})
afterEach(() => vi.unstubAllGlobals())

describe("verified anonymous public topic HTML cache", () => {
  it("stores the existing HTML on the first request, then skips the Next handler on a verified hit", async () => {
    const original = await html()
    const expected = await original.clone().text()
    const first = context(original)
    expect(await (await edge(get(), first))?.text()).toBe(expected)
    await first.waitUntil.mock.calls[0]?.[0]
    expect(first.next).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue(data(rows))
    const second = context(await html())
    const hit = await edge(get(), second)
    expect(hit?.headers.get("x-spoonie-topic-cache")).toBe("hit-verified")
    expect(hit?.headers.get("cache-control")).toBe("private, no-store")
    expect(hit?.headers.get("netlify-cdn-cache-control")).toBe("no-store")
    expect(await hit?.text()).toBe(expected)
    expect(second.next).not.toHaveBeenCalled()
    const query = new URL(fetchMock.mock.calls[0][0])
    expect(query.searchParams.get("select")).toBe(PUBLIC_TOPIC_COLUMNS.replace(/\s/g,""))
    expect(query.searchParams.get("is_public")).toBe("eq.true")
    expect(query.searchParams.get("tags")).toBe("cs.{" + tag + "}")
  })
  it.each([
    ["deleted", [], "*/0"],
    ["withdrawn", [], "*/0"],
    ["edited", [{...rows[0], title:"새 제목"}], "0-0/1"],
    ["author renamed", [{...rows[0], profiles:{...rows[0].profiles, display_name:"새 이름"}}], "0-0/1"],
    ["new matching item", [...rows, {...rows[0], id:"b"}], "0-1/2"],
    ["partial count", rows, "0-0/13"],
    ["unknown count", rows, "0-0/*"],
  ])("never serves the cached copy after %s", async (_name, items, range) => {
    const first = context(await html())
    await edge(get(), first)
    await first.waitUntil.mock.calls[0]?.[0]
    fetchMock.mockResolvedValue(data(items as unknown[], range as string))
    const fallback = await html(items as unknown[])
    const second = context(fallback)
    expect(await edge(get(), second)).toBe(fallback)
    expect(second.next).toHaveBeenCalledOnce()
  })
  it("falls back to the existing route on validation timeout/error", async () => {
    const first = context(await html())
    await edge(get(), first); await first.waitUntil.mock.calls[0]?.[0]
    fetchMock.mockRejectedValue(new Error("timeout"))
    const origin = await html()
    const second = context(origin)
    expect(await edge(get(), second)).toBe(origin)
    expect(second.next).toHaveBeenCalledOnce()
  })
  it("never enters the cache for cookie/auth/RSC/query/conditional/range requests", async () => {
    for (const request of [
      get({ cookie: "sb=private" }),get({authorization:"Bearer user"}),get({RSC:"1"}),
      get({"Next-Router-State-Tree":"[]"}),get({"Next-Url":"/search"}),get({"x-nextjs-data":"1"}),get({accept:"text/x-component"}),
      get({range:"bytes=0-10"}),get({"if-none-match":"a"}),get({"sec-fetch-dest":"script"}),
      get({},"?page=2"),get({},"?tab=post"),new Request(url,{method:"HEAD"}),
      new Request("https://spoonie.kr/topics/x%5C"),new Request("https://spoonie.kr/topics/x%2Cy")
    ]) expect(await edge(request, context(await html()))).toBeUndefined()
    expect(open).not.toHaveBeenCalled()
  })
  it("never caches cookies, private responses, compressed HTML, wrong content types or incomplete markers", async () => {
    for (const origin of [
      await html(rows, {"set-cookie":"private=1"}), await html(rows, {"cache-control":"private,no-store"}),
      await html(rows, {"content-encoding":"gzip"}), await html(rows, {"content-type":"text/x-component"}),
      await html(rows, {vary:"Cookie"}), await html(rows, {}, 404), await html([]),
      new Response("<html><head></head></html>",{headers:{"content-type":"text/html","cache-control":"public"}})
    ]) {
      const c = context(origin)
      expect(await edge(get(), c)).toBe(origin)
      expect(c.waitUntil).not.toHaveBeenCalled()
      expect(saved.size).toBe(0)
    }
  })
  it("has a stable fingerprint independent of JSON object key order, not row order or content", async () => {
    expect(await publicTopicFingerprint([{b:1,a:2}])).toBe(await publicTopicFingerprint([{a:2,b:1}]))
    expect(await publicTopicFingerprint([{a:3,b:1}])).not.toBe(await publicTopicFingerprint([{a:2,b:1}]))
    expect(await publicTopicFingerprint([{id:"a"},{id:"b"}])).not.toBe(await publicTopicFingerprint([{id:"b"},{id:"a"}]))
    expect(await publicTopicFingerprint(Array.from({length:13},(_,i)=>({id:i})))).toBeNull()
    expect(await publicTopicFingerprint([{content:"a".repeat(140000)}])).toBeNull()
  })
  it("reports bounded preview-only cache diagnostics, preserving the response", async () => {
    const req = new Request(url.replace("spoonie.kr", "deploy-preview-64--spoonie-web.netlify.app"))
    const c = context(await html(rows, {"cache-control":"s-maxage=600, stale-while-revalidate=60"}))
    const result = await edge(req,c)
    expect(result?.headers.get("x-spoonie-topic-probe")).toBe("miss:stored")
    expect(result?.headers.get("cache-control")).toContain("s-maxage=600")
    const adapter = await edge(new Request(req.url.replace("64","66")), context(await html(rows,{vary:"RSC, Next-Router-State-Tree, Next-Router-Prefetch, Next-Router-Segment-Prefetch, Next-Url, X-Nextjs-Data, X-Next-Debug-Logging, X-NF-Inject, Accept-Encoding"})))
    expect(adapter?.headers.get("x-spoonie-topic-probe")).toBe("miss:stored")
    expect(adapter?.headers.get("vary")).toContain("X-NF-Inject")
    const injectedReq = new Request(req.url.replace("64","66"),{headers:{"X-NF-Inject":"1"}})
    const injected = await edge(injectedReq, context(await html(rows,{vary:"X-NF-Inject"})))
    expect(injected?.headers.get("x-spoonie-topic-probe")).toBe("miss:stored")
    fetchMock.mockImplementation(async () => data(rows))
    const repeated = context(await html())
    expect((await edge(injectedReq, repeated))?.headers.get("x-spoonie-topic-cache")).toBe("hit-verified")
    expect(repeated.next).not.toHaveBeenCalled()
    for (const variant of ["", "2"]) {
      const different = context(await html(rows,{vary:"X-NF-Inject"}))
      expect((await edge(new Request(injectedReq.url,{headers:{"X-NF-Inject":variant}}),different))?.headers.get("x-spoonie-topic-probe")).toBe("miss:stored")
      expect(different.next).toHaveBeenCalledOnce()
    }
    const excessive = await edge(new Request(injectedReq.url,{headers:{"X-NF-Inject":"a".repeat(513)}}),context(await html()))
    expect(excessive?.headers.get("x-spoonie-topic-probe")).toBe("inject-limit")
    const unknown = await edge(new Request(req.url.replace("64","67")), context(await html(rows,{vary:"Accept-Encoding, Cookie, Accept-Language"})))
    expect(unknown?.headers.get("x-spoonie-topic-probe")).toBe("miss:vary:cookie|accept-language")
    const bypass = await edge(new Request(req.url,{headers:{RSC:"1"}}), context(await html()))
    expect(bypass?.headers.get("x-spoonie-topic-probe")).toBe("request-ineligible")
    const rejected = await edge(new Request(req.url.replace("64","65")), context(await html(rows,{"cache-control":"private,no-store"})))
    expect(rejected?.headers.get("x-spoonie-topic-probe")).toBe("miss:private")
  })
  it("declares the guard without automatic CDN caching", () => {
    const config=readFileSync("netlify.toml","utf8")
    const block=config.split("[[edge_functions]]").find(x=>x.includes('function = "public-topic-html-cache"'))!
    expect(block).toContain('pattern = "^/topics/[^/]+/?$"')
    expect(block).not.toMatch(/cache\s*=\s*"manual"/)
  })
})
