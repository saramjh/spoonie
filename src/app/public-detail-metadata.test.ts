import { beforeEach, describe, expect, it, vi } from "vitest"
import { generateMetadata as recipeMetadata } from "./recipes/[id]/page"
import { generateMetadata as postMetadata } from "./posts/[id]/page"
import { loadPublicItemDetail } from "@/features/feed/data/public-item-detail"
import type { ItemDetail } from "@/types/item"

vi.mock("./recipes/[id]/RecipeDetailClient", () => ({ default: vi.fn() }))
vi.mock("./posts/[id]/PostDetailClient", () => ({ default: vi.fn() }))
vi.mock("@/features/feed/data/public-item-detail", () => ({ loadPublicItemDetail: vi.fn() }))
const id = "7a267c1d-b768-4694-bf9d-2b54d0a3e0a4"
const props = (value = id) => ({ params: Promise.resolve({ id: value }) })
const base = process.env.NEXT_PUBLIC_APP_URL || "https://spoonie.kr"
const item = { id, is_public: true, title: "감자조림", description: "집에서 만든 감자조림", content: "감자 요리 기록", item_type: "recipe", image_urls: ["https://example.com/first.jpg", "https://example.com/cover.jpg"], thumbnail_index: 1, servings: 2, cooking_time_minutes: 30, tags: ["감자"], created_at: "2026-12-01T00:00:00Z", author: { display_name: "요리 기록", username: "cook" }, ingredients: [{ name: "소금", order_index: 1 }, { name: "감자", order_index: 0 }] } as unknown as ItemDetail
beforeEach(() => vi.clearAllMocks())

describe("metadata from the public detail snapshot", () => {
  it("preserves recipe canonical, title, ordered ingredients, author and selected cover", async () => {
    vi.mocked(loadPublicItemDetail).mockResolvedValue(item)
    const meta = await recipeMetadata(props())
    expect(meta.title).toBe("감자조림 - 요리 기록님의 레시피 | Spoonie")
    expect(meta.description).toContain("재료 감자, 소금")
    expect(meta.description).toContain("2인분")
    expect(meta.alternates?.canonical).toBe(`${base}/recipes/${id}`)
    expect(meta.openGraph?.images).toEqual([expect.objectContaining({ url: item.image_urls![1] })])
    expect(meta.robots).toMatchObject({ index: true, follow: true })
  })
  it("preserves post search policy, canonical, author and cover", async () => {
    vi.mocked(loadPublicItemDetail).mockResolvedValue({ ...item, item_type: "post" })
    const meta = await postMetadata(props())
    expect(meta.title).toBe("감자조림 - 요리 기록님의 레시피드 | Spoonie")
    expect(meta.alternates?.canonical).toBe(`${base}/posts/${id}`)
    expect(meta.openGraph?.images).toEqual([expect.objectContaining({ url: item.image_urls![1] })])
    expect(meta.robots).toMatchObject({ index: true, follow: true })
  })
  it("does not publish metadata for an absent or wrong-type snapshot", async () => {
    vi.mocked(loadPublicItemDetail).mockResolvedValue(null)
    expect((await recipeMetadata(props())).robots).toMatchObject({ index: false })
    expect((await postMetadata(props())).robots).toMatchObject({ index: false })
    vi.mocked(loadPublicItemDetail).mockResolvedValue(item)
    expect((await postMetadata(props())).robots).toMatchObject({ index: false })
    vi.mocked(loadPublicItemDetail).mockResolvedValue({ ...item, item_type: "post" })
    expect((await recipeMetadata(props())).robots).toMatchObject({ index: false })
  })
  it("does not invoke any public detail loader for malformed IDs", async () => {
    await recipeMetadata(props("invalid")); await postMetadata(props("invalid"))
    expect(loadPublicItemDetail).not.toHaveBeenCalled()
  })
})
