import { afterEach, describe, expect, it, vi } from "vitest"
import { revalidatePath } from "next/cache"
import { revalidateProfilePaths, revalidateDiscoveryPaths } from "./revalidate-discovery"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
afterEach(() => vi.clearAllMocks())

describe("editorial curator profile cache", () => {
  it("invalidates the curator directory whenever official profile data changes", () => {
    revalidateProfilePaths(["235df2cb"])
    expect(revalidatePath).toHaveBeenCalledWith("/curators")
    expect(revalidatePath).toHaveBeenCalledWith("/profile/235df2cb")
  })
  it("immediately invalidates a recipe and its topic when content changes", () => {
    const itemId = "6eaa37a1-6c0f-4841-aadd-7a2d980fbdbf"
    revalidateDiscoveryPaths({ itemId, tags: ["김치"], profileIds: ["235df2cb"] })
    expect(revalidatePath).toHaveBeenCalledWith(`/recipes/${itemId}`)
    expect(revalidatePath).toHaveBeenCalledWith("/topics/%EA%B9%80%EC%B9%98")
    expect(revalidatePath).toHaveBeenCalledWith("/profile/235df2cb")
  })
  it("does not invalidate curator profiles or client-only RecipeBook on a content release", () => {
    revalidateDiscoveryPaths({ itemId: "6eaa37a1-6c0f-4841-aadd-7a2d980fbdbf", profileIds:["235df2cb"] })
    expect(revalidatePath).not.toHaveBeenCalledWith("/curators")
    expect(revalidatePath).not.toHaveBeenCalledWith("/recipes")
    expect(revalidatePath).toHaveBeenCalledWith("/sitemap.xml")
    expect(revalidatePath).toHaveBeenCalledWith("/llms.txt")
    expect(revalidatePath).toHaveBeenCalledWith("/recipes/6eaa37a1-6c0f-4841-aadd-7a2d980fbdbf")
  })
})

it("invalidates only the correct detail type while preserving search and topic assets", () => {
  revalidateDiscoveryPaths({ itemId: "recipe-1", itemType: "recipe", profileIds: ["owner"], tags: ["가정식"] })
  expect(revalidatePath).toHaveBeenCalledWith("/recipes/recipe-1")
  expect(revalidatePath).not.toHaveBeenCalledWith("/posts/recipe-1")
  expect(revalidatePath).toHaveBeenCalledWith("/topics/%EA%B0%80%EC%A0%95%EC%8B%9D")
  vi.clearAllMocks()
  revalidateDiscoveryPaths({ itemId: "post-1", itemType: "post", tags: ["가정식"] })
  expect(revalidatePath).toHaveBeenCalledWith("/posts/post-1")
  expect(revalidatePath).not.toHaveBeenCalledWith("/recipes/post-1")
  expect(revalidatePath).toHaveBeenCalledWith("/sitemap.xml")
})

it("deduplicates shared invalidations without losing detail or topic paths", async () => {
  const { revalidateDiscoveryBatch } = await import("./revalidate-discovery")
  const ids = Array.from({ length: 10 }, (_, i) => `recipe-${i}`)
  for (const itemId of ids) revalidateDiscoveryPaths({ itemId, profileIds: ["owner", "public"], tags: ["김치"] })
  const original = vi.mocked(revalidatePath).mock.calls.map(([path]) => path)
  vi.clearAllMocks()
  revalidateDiscoveryBatch({ items: ids.map(itemId => ({ itemId, tags: ["김치"] })), profileIds: ["owner", "public"] })
  const improved = vi.mocked(revalidatePath).mock.calls.map(([path]) => path)
  expect(new Set(improved)).toEqual(new Set(original))
  expect(improved.length).toBe(new Set(original).size)
  expect(original.length).toBe(90)
  expect(improved.length).toBe(27)
})
