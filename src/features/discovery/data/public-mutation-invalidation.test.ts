import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

const source = (path: string) => readFileSync(resolve(import.meta.dirname, "../../../../", path), "utf8")

describe("public-only cache invalidation", () => {
  it("does not call the public revalidation endpoint for private-only composer saves", () => {
    for (const path of ["src/components/items/PostForm.tsx", "src/features/recipe/components/RecipeForm.tsx"]) {
      expect(source(path)).toContain('if (values.is_public || initialData?.is_public) await afterCommit("revalidate"')
    }
  })
  it("retains public-to-private deletion and publication SEO invalidation behavior", () => {
    for (const path of ["src/components/items/PostCard.tsx", "src/components/common/ItemDetailView.tsx"]) {
      expect(source(path)).toContain("if (item.is_public) revalidateItemPage(")
    }
  })
})
