import { describe, expect, it, vi, afterEach } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import { fetchItemDetail } from "./item-detail"

const itemId = "7a267c1d-b768-4694-bf9d-2b54d0a3e0a4"

function fakeDetailDb(viewerId: string | null, failure?: "likes" | "bookmarks") {
  const calls: Array<{ table: string; column: string; options?: unknown; filters: Array<[string, unknown]> }> = []
  const db = {
    auth: { getUser: async () => ({ data: { user: viewerId ? { id: viewerId } : null } }) },
    from(table: string) {
      const entry = { table, column: "", options: undefined as unknown, filters: [] as Array<[string, unknown]> }
      calls.push(entry)
      const result = () => {
        if (table === "items") return { data: { id: itemId, item_type: "post", user_id: "author", author: null }, error: null }
        if (table === "likes") {
          if (entry.filters.some(([column]) => column === "user_id"))
            return failure === "likes" ? { data: null, error: { message: "Personal like lookup unavailable" } } : { data: { user_id: viewerId }, error: null }
          return { data: null, count: 42, error: null }
        }
        if (table === "comments") return { data: null, count: 3, error: null }
        if (table === "bookmarks") return failure === "bookmarks"
          ? { data: null, error: { message: "Personal bookmark lookup unavailable" } }
          : { data: { item_id: itemId }, error: null }
        return { data: [], error: null }
      }
      const chain = {
        select(column: string, options?: unknown) { entry.column = column; entry.options = options; return chain },
        eq(column: string, value: unknown) { entry.filters.push([column, value]); return chain },
        order() { return chain },
        single: async () => result(),
        maybeSingle: async () => result(),
        then(resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) {
          return Promise.resolve(result()).then(resolve, reject)
        },
      }
      return chain
    },
  } as unknown as SupabaseClient
  return { db, calls }
}

afterEach(() => vi.restoreAllMocks())

describe("detail fetch uses count-only RLS reads instead of duplicate list payloads", () => {
  it("returns exact counters for guests without returning the comment list or user IDs", async () => {
    const { db, calls } = fakeDetailDb(null)
    const item = await fetchItemDetail(db, itemId, { withViewer: false })
    expect(item.likes_count).toBe(42)
    expect(item.comments_count).toBe(3)
    expect(item.comments_data).toBeUndefined()
    expect(item.comments).toBeUndefined()
    expect(item.is_liked).toBe(false)
    expect(item.is_bookmarked).toBe(false)
    expect(calls.filter(call => call.table === "likes")).toHaveLength(1)
    expect(calls.find(call => call.table === "likes")?.options).toEqual({ count: "exact", head: true })
    expect(calls.find(call => call.table === "comments")).toMatchObject({
      column: "id", options: { count: "exact", head: true }, filters: [["item_id", itemId], ["is_deleted", false]],
    })
    expect(calls.some(call => call.table === "bookmarks")).toBe(false)
  })

  it("filters anonymous public snapshots explicitly without restricting signed-in detail access", async () => {
    const guest = fakeDetailDb(null)
    await fetchItemDetail(guest.db, itemId, { withViewer: false, publicOnly: true })
    expect(guest.calls.find(call => call.table === "items")?.filters).toEqual([["id", itemId], ["is_public", true]])
    const viewer = fakeDetailDb("viewer-a")
    await fetchItemDetail(viewer.db, itemId)
    expect(viewer.calls.find(call => call.table === "items")?.filters).toEqual([["id", itemId]])
  })

  it("reads only current viewer like and bookmark records in parallel", async () => {
    const { db, calls } = fakeDetailDb("viewer-a")
    const item = await fetchItemDetail(db, itemId)
    expect(item.likes_count).toBe(42)
    expect(item.comments_count).toBe(3)
    expect(item.is_liked).toBe(true)
    expect(item.is_bookmarked).toBe(true)
    const likeQueries = calls.filter(call => call.table === "likes")
    expect(likeQueries).toHaveLength(2)
    expect(likeQueries[1].filters).toEqual([["item_id", itemId], ["user_id", "viewer-a"]])
    expect(calls.find(call => call.table === "bookmarks")?.filters).toEqual([["item_id", itemId], ["user_id", "viewer-a"]])
  })
})

describe("personalized detail lookup failure resilience", () => {
  it("keeps the recipe readable when the viewer-specific like lookup fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { db } = fakeDetailDb("viewer-a", "likes")
    const item = await fetchItemDetail(db, itemId)
    expect(item.id).toBe(itemId)
    expect(item.likes_count).toBe(42)
    expect(item.comments_count).toBe(3)
    expect(item.is_liked).toBe(false)
    expect(item.is_bookmarked).toBe(true)
    expect(warn).toHaveBeenCalledOnce()
  })
  it("keeps the recipe readable when the viewer-specific bookmark lookup fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { db } = fakeDetailDb("viewer-a", "bookmarks")
    const item = await fetchItemDetail(db, itemId)
    expect(item.id).toBe(itemId)
    expect(item.likes_count).toBe(42)
    expect(item.is_liked).toBe(true)
    expect(item.is_bookmarked).toBe(false)
    expect(warn).toHaveBeenCalledOnce()
  })
})
