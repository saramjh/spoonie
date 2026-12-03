import { afterEach, describe, expect, it, vi } from "vitest"
import { revalidateItemPage, revalidateItemPages } from "./revalidate-item"

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })
describe("item cache invalidation transport", () => {
  it("batches and deduplicates IDs, preserving all targets", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const ids = Array.from({ length: 21 }, (_, i) => `id-${i}`)
    expect(await revalidateItemPages([...ids, ids[0]])).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(3)
    const sent = fetchMock.mock.calls.flatMap(([, init]) => JSON.parse(String(init?.body)).itemIds)
    expect(sent).toEqual(ids)
    expect(fetchMock.mock.calls.every(([, init]) => init?.keepalive)).toBe(true)
  })
  it("retries one transient server failure without losing a public cache invalidation", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await revalidateItemPage("id", ["old"])).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { itemId: "id", previousTags: ["old"] }, { itemId: "id", previousTags: ["old"] },
    ])
  })
  it("retries a network failure once, but does not retry unauthorized requests", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await revalidateItemPage("id")).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    fetchMock.mockClear().mockResolvedValueOnce(new Response(null, { status: 401 }))
    expect(await revalidateItemPage("id")).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(warning).toHaveBeenCalledTimes(1)
  })
  it("reports a failed retry instead of silently treating stale caches as updated", async () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await revalidateItemPage("id")).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(warning).toHaveBeenCalledTimes(1)
  })
  it("preserves legacy single item payload including previous tags", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    await revalidateItemPage("id", ["old"])
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ itemId: "id", previousTags: ["old"] })
  })
})
