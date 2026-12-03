import {describe,it,expect} from "vitest"
import {readFileSync} from "node:fs"
import {resolve} from "node:path"

const page=readFileSync(resolve(import.meta.dirname,"page.tsx"),"utf8")
const browser=readFileSync(resolve(import.meta.dirname,"topic-browser.tsx"),"utf8")

describe("public topic cache boundary",()=>{
  it("never accesses per-request searchParams or cookies while generating canonical public HTML",()=>{
    expect(page).toContain("export const revalidate = 1800")
    expect(page).toContain("generateStaticParams")
    expect(page).not.toMatch(/\bsearchParams\b\s*[:?]/)
    expect(page).not.toMatch(/(?:cookies|headers|connection)\s*\(/)
    expect(page).not.toContain("noStore")
    expect(page).toContain("<Suspense fallback=")
    expect(page).toContain("<TopicRows items={initialRecipes} />")
  })
  it("keeps query tab/pagination and public-only Supabase fetch in a browser island",()=>{
    expect(browser).toContain("useSearchParams()")
    expect(browser).toContain("window.history.pushState")
    expect(browser).toContain('.eq("is_public",true)')
    expect(browser).toContain('?tab=post')
    expect(browser).toContain("<TopicRows items={items} />")
    expect(browser).not.toContain("router.prefetch")
  })
})
