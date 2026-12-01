import { afterEach, describe, expect, it, vi } from "vitest"
import { revalidateItemPage, revalidateItemPages } from "./revalidate-item"

afterEach(() => vi.unstubAllGlobals())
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
  it("preserves legacy single item payload including previous tags", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    await revalidateItemPage("id", ["old"])
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({ itemId: "id", previousTags: ["old"] })
  })
})
