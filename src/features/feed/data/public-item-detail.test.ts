import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSupabasePublicClient } from "@/shared/infra/supabase-public"
import { fetchItemDetail, ItemNotFoundError } from "./item-detail"
import { loadPublicItemDetail } from "./public-item-detail"
import type { ItemDetail } from "@/types/item"

vi.mock("@/shared/infra/supabase-public", () => ({ createSupabasePublicClient: vi.fn() }))
vi.mock("./item-detail", async importOriginal => ({ ...await importOriginal<typeof import("./item-detail")>(), fetchItemDetail: vi.fn() }))
const id = "7a267c1d-b768-4694-bf9d-2b54d0a3e0a4"
const db = {} as ReturnType<typeof createSupabasePublicClient>
beforeEach(() => { vi.clearAllMocks(); vi.mocked(createSupabasePublicClient).mockReturnValue(db) })

describe("public server detail snapshot", () => {
  it("uses only anonymous public data and excludes viewer state", async () => {
    const item = { id, is_public: true, item_type: "recipe" } as ItemDetail
    vi.mocked(fetchItemDetail).mockResolvedValue(item)
    expect(await loadPublicItemDetail(id)).toBe(item)
    expect(fetchItemDetail).toHaveBeenCalledWith(db, id, { withViewer: false, publicOnly: true })
  })
  it("does not serialize a private item even if a backend unexpectedly returns it", async () => {
    vi.mocked(fetchItemDetail).mockResolvedValue({ id, is_public: false } as ItemDetail)
    expect(await loadPublicItemDetail(id)).toBeNull()
  })
  it("retains browser fallback for a missing or inaccessible item", async () => {
    vi.mocked(fetchItemDetail).mockRejectedValue(new ItemNotFoundError())
    expect(await loadPublicItemDetail(id)).toBeNull()
  })
})
