import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const source = (path: string) => readFileSync(resolve(import.meta.dirname, "../../../../", path), "utf8")

describe("cache invalidation safety fallback", () => {
  it("retains a revalidation opportunity for formerly public content after private edits", () => {
    for (const path of ["src/components/items/PostForm.tsx", "src/features/recipe/components/RecipeForm.tsx"]) {
      expect(source(path)).toContain('await afterCommit("revalidate", () => revalidateItemPage(itemId, initialData?.tags ?? [])')
      expect(source(path)).not.toContain('if (values.is_public || initialData?.is_public) await afterCommit("revalidate"')
    }
  })
  it("keeps post-commit delete invalidation even if a formerly public item is private", () => {
    for (const path of ["src/components/items/PostCard.tsx", "src/components/common/ItemDetailView.tsx"]) {
      expect(source(path)).toContain("revalidateItemPage(")
      expect(source(path)).not.toContain("if (item.is_public) revalidateItemPage(")
    }
  })
})
